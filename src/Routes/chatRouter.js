const express = require("express");
const multer = require("multer");
const Conversation = require("../models/chatConversation");
const Message = require("../models/chatMessage");
const Photo = require("../models/chatPhoto");
const { canInvite, createDirect, createGroup, findConversation, formatConversations, memberOf, readMemberIds, readName, validId } = require("../Services/chat/conversations");
const { changeGroup } = require("../Services/chat/groups");
const { MAX_PHOTO_BYTES, identifyPhoto, formatMessage, saveMessage } = require("../Services/chat/messages");

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 2, fieldSize: 20 * 1024 } });
const PAGE_SIZE = 30;
const missing = (res) => res.status(404).json({ message: "Conversation not found." });
const invalid = (res, message) => res.status(400).json({ message });
const changeEvent = (realtime, id, kind, audience) => realtime.changed(id, kind, audience).catch((error) => console.error("Chat update broadcast failed", error));

function readCursor(value) {
  if (typeof value !== "string") return null;
  const [date, id, extra] = value.split("|");
  const activityAt = new Date(date);
  return !extra && validId(id) && Number.isFinite(activityAt.getTime()) ? { activityAt, id } : null;
}

module.exports = function chatRouter(realtime) {
  const router = express.Router();
  const view = (rows, userId) => formatConversations(rows, userId, realtime.isOnline);
  router.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const origin = req.get("Origin");
    if (req.method !== "GET" && req.method !== "HEAD" && origin && origin !== realtime.origin) {
      return res.status(403).json({ message: "This origin cannot use chat." });
    }
    next();
  });

  router.get("/conversations", async (req, res) => {
    const cursor = req.query.before === undefined ? null : readCursor(req.query.before);
    if (req.query.before !== undefined && !cursor) return invalid(res, "Choose a valid conversation cursor.");
    const filter = { "members.userId": req.user._id };
    if (cursor) filter.$or = [
      { activityAt: { $lt: cursor.activityAt } },
      { activityAt: cursor.activityAt, _id: { $lt: cursor.id } },
    ];
    const rows = await Conversation.find(filter).sort({ activityAt: -1, _id: -1 }).limit(PAGE_SIZE + 1).lean();
    const page = rows.slice(0, PAGE_SIZE);
    const last = page.at(-1);
    return res.json({
      data: await view(page, req.user._id),
      nextCursor: rows.length > PAGE_SIZE ? `${last.activityAt.toISOString()}|${last._id}` : null,
    });
  });

  router.get("/unread", async (req, res) => {
    const [summary] = await Conversation.aggregate([
      { $match: { "members.userId": req.user._id } },
      { $unwind: "$members" },
      { $match: { "members.userId": req.user._id } },
      { $group: { _id: null, count: { $sum: { $max: [0, { $subtract: ["$messageCount", "$members.readSequence"] }] } } } },
    ]);
    return res.json({ count: summary?.count ?? 0 });
  });

  router.post("/direct", async (req, res) => {
    const conversation = await createDirect(req.user._id, req.body?.peerId);
    if (!conversation) return res.status(403).json({ message: "Connect with this developer before starting a chat." });
    const [data] = await view([conversation], req.user._id);
    changeEvent(realtime, conversation._id, "conversation");
    return res.json(data);
  });

  router.post("/groups", async (req, res) => {
    const name = readName(req.body?.name);
    const ids = readMemberIds(req.body?.memberIds, req.user._id);
    if (!name || !ids?.length) return invalid(res, "Enter a group name and choose at least one connection.");
    if (!await canInvite(req.user._id, ids)) return res.status(403).json({ message: "Choose members from your accepted connections." });
    const conversation = await createGroup(req.user._id, name, ids);
    const [data] = await view([conversation], req.user._id);
    changeEvent(realtime, conversation._id, "conversation");
    return res.status(201).json(data);
  });

  router.use("/conversations/:conversationId", async (req, res, next) => {
    const id = req.params.conversationId;
    if (!validId(id)) return missing(res);
    const conversation = await findConversation(id, req.user._id).lean();
    if (!conversation) return missing(res);
    req.chat = conversation;
    req.chatMember = memberOf(conversation, req.user._id);
    return next();
  });

  router.get("/conversations/:conversationId", async (req, res) => {
    const [data] = await view([req.chat], req.user._id);
    return res.json(data);
  });

  router.patch("/conversations/:conversationId/group", async (req, res) => {
    const data = req.body ?? {};
    let change;
    if (data.action === "rename" && readName(data.name)) change = { kind: "rename", name: readName(data.name) };
    if (data.action === "leave") change = { kind: "leave" };
    if (data.action === "remove" && validId(data.memberId)) change = { kind: "remove", memberId: data.memberId };
    if (data.action === "invite") {
      const ids = readMemberIds(data.memberIds, req.user._id);
      if (!ids?.length) return invalid(res, "Choose connections to add.");
      if (req.chatMember.role !== "owner" || !await canInvite(req.user._id, ids)) {
        return res.status(403).json({ message: "Only the group owner can add accepted connections." });
      }
      change = { kind: "invite", ids };
    }
    if (!change) return invalid(res, "Choose a valid group action.");
    const result = await changeGroup(req.chat._id, req.user._id, change);
    if (result.message) return res.status(result.status).json({ message: result.message });
    changeEvent(realtime, req.chat._id, "membership", result.notify);
    return res.sendStatus(204);
  });

  router.get("/conversations/:conversationId/messages", async (req, res) => {
    const { before, after } = req.query;
    const raw = after ?? before;
    const sequence = Number(raw);
    if ((before !== undefined && after !== undefined) || (raw !== undefined &&
      (typeof raw !== "string" || !/^\d+$/.test(raw) || !Number.isSafeInteger(sequence) || sequence < 0))) {
      return invalid(res, "Choose a valid message cursor.");
    }
    const floor = req.chatMember.joinedSequence;
    const range = after !== undefined ? { $gt: Math.max(sequence, floor) } : { $gt: floor, ...(before !== undefined && { $lt: sequence }) };
    const rows = await Message.find({ conversationId: req.chat._id, sequence: range })
      .sort({ sequence: after !== undefined ? 1 : -1 }).limit(PAGE_SIZE + 1).lean();
    const page = rows.slice(0, PAGE_SIZE);
    if (after === undefined) page.reverse();
    return res.json({ data: page.map(formatMessage), hasMore: rows.length > PAGE_SIZE });
  });

  router.post("/conversations/:conversationId/messages", upload.single("photo"), async (req, res) => {
    const { clientId, text = "" } = req.body ?? {};
    const photo = req.file;
    const contentType = photo && identifyPhoto(photo);
    if (typeof clientId !== "string" || !/^[a-z0-9-]{12,80}$/i.test(clientId)) return invalid(res, "The message identifier is invalid.");
    if (typeof text !== "string" || text.length > 4000 || (!text.trim() && !photo)) return invalid(res, "Send a photo or a message of up to 4,000 characters.");
    if (photo && !contentType) return invalid(res, "Use a JPEG, PNG, or WebP photo.");
    const result = await saveMessage(req.chat._id, req.user._id, { clientId, text: text.trim(), photo, contentType });
    if (!result) return missing(res);
    changeEvent(realtime, req.chat._id, "message");
    return res.status(result.created ? 201 : 200).json(formatMessage(result.message));
  });

  router.get("/conversations/:conversationId/photos/:messageId", async (req, res) => {
    if (!validId(req.params.messageId)) return res.sendStatus(404);
    const photo = await Photo.findOne({
      _id: req.params.messageId, conversationId: req.chat._id, sequence: { $gt: req.chatMember.joinedSequence },
    });
    if (!photo) return res.sendStatus(404);
    return res.set("X-Content-Type-Options", "nosniff").type(photo.contentType).send(photo.bytes);
  });

  router.post("/conversations/:conversationId/read", async (req, res) => {
    const sequence = req.body?.sequence;
    if (!Number.isSafeInteger(sequence) || sequence < 0 || sequence > req.chat.messageCount) return invalid(res, "The read position is invalid.");
    const result = await Conversation.updateOne({
      _id: req.chat._id,
      members: { $elemMatch: { userId: req.user._id, readSequence: { $lt: sequence } } },
    }, { $max: { "members.$.readSequence": sequence } }, { timestamps: false });
    if (result.modifiedCount) changeEvent(realtime, req.chat._id, "read");
    return res.sendStatus(204);
  });

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof multer.MulterError) return invalid(res, "Attach one JPEG, PNG, or WebP photo up to 5 MB.");
    console.error("Chat request failed", error);
    return res.status(500).json({ message: "Chat is temporarily unavailable. Try again." });
  });

  return router;
};
