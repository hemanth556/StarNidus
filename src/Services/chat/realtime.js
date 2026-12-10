const { Server } = require("socket.io");
const cookieParser = require("cookie-parser");
const { readSessionUser } = require("../../Midleware/userAuth");
const Conversation = require("../../models/chatConversation");
const { findConversation, validId } = require("./conversations");

const room = (id) => `chat-user:${id}`;

function attachChat(server, origin, socketPath = "/chat/socket") {
  const io = new Server(server, {
    path: socketPath,
    cors: { origin, credentials: true },
    allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === origin),
    maxHttpBufferSize: 16 * 1024,
  });
  const sessions = new Map();
  const isOnline = (id) => Boolean(sessions.get(String(id))?.size);
  const publish = (ids, event, data) => {
    if (ids.length) io.to([...new Set(ids.map(room))]).emit(event, data);
  };

  async function presence(id, online) {
    const audience = await Conversation.distinct("members.userId", { "members.userId": id });
    if (isOnline(id) === online) publish(audience.filter((person) => String(person) !== id), "chat:presence", { userId: id, online });
  }

  const initialOnly = (middleware) => (req, res, next) => req._query.sid === undefined ? middleware(req, res, next) : next();
  io.engine.use(initialOnly(cookieParser()));
  io.use(async (socket, next) => {
    try {
      const user = await readSessionUser(socket.request.cookies?.token);
      if (!user) return next(new Error("Sign in to use chat."));
      socket.data.userId = String(user._id);
      return next();
    } catch (error) {
      console.error("Chat session validation failed", error);
      return next(new Error("Chat connection unavailable."));
    }
  });

  io.on("connection", (socket) => {
    const id = socket.data.userId;
    const active = sessions.get(id) ?? new Set();
    active.add(socket.id);
    sessions.set(id, active);
    socket.join(room(id));
    if (active.size === 1) presence(id, true).catch((error) => console.error("Chat presence update failed", error));
    let lastTypingAt = 0;

    socket.on("chat:typing", async (data) => {
      if (!validId(data?.conversationId) || typeof data.typing !== "boolean" || !Object.keys(data).every((key) => ["conversationId", "typing"].includes(key))) return;
      const now = Date.now();
      if (now - lastTypingAt < 250) return;
      lastTypingAt = now;
      try {
        const conversation = await findConversation(data.conversationId, id).select("members").lean();
        if (!conversation) return;
        const others = conversation.members.map(({ userId }) => String(userId)).filter((person) => person !== id);
        publish(others, "chat:typing", { conversationId: String(conversation._id), userId: id, typing: data.typing });
      } catch (error) {
        console.error("Chat typing update failed", error);
      }
    });

    socket.on("disconnect", () => {
      active.delete(socket.id);
      if (!active.size) {
        sessions.delete(id);
        presence(id, false).catch((error) => console.error("Chat presence update failed", error));
      }
    });
  });

  async function changed(conversationId, kind, audience) {
    const conversation = audience ? null : await Conversation.findById(conversationId).select("members").lean();
    const ids = audience ?? conversation?.members.map(({ userId }) => String(userId)) ?? [];
    publish(ids, "chat:changed", { conversationId: String(conversationId), kind });
  }

  return { io, isOnline, changed, origin };
}

module.exports = { attachChat };
