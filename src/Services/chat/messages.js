const mongoose = require("mongoose");
const Conversation = require("../../models/chatConversation");
const Message = require("../../models/chatMessage");
const Photo = require("../../models/chatPhoto");
const { memberOf } = require("./conversations");

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function identifyPhoto({ buffer, mimetype }) {
  const png = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpeg = buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const webp = buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  const actual = png ? "image/png" : jpeg ? "image/jpeg" : webp ? "image/webp" : null;
  return actual === mimetype ? actual : null;
}

function formatMessage({ _id, conversationId, senderId, sequence, clientId, text, hasPhoto, createdAt }) {
  return { id: String(_id), conversationId, senderId, sequence, clientId, text, hasPhoto, createdAt };
}

async function saveMessage(conversationId, senderId, { clientId, text, photo, contentType }) {
  const key = { conversationId, senderId, clientId };
  try {
    return await mongoose.connection.transaction(async (session) => {
      const existing = await Message.findOne(key).session(session).lean();
      if (existing) {
        const chat = await Conversation.findOne({ _id: conversationId, "members.userId": senderId }).session(session).lean();
        const member = memberOf(chat, senderId);
        return member && existing.sequence > member.joinedSequence ? { message: existing, created: false } : null;
      }
      const conversation = await Conversation.findOneAndUpdate(
        { _id: conversationId, "members.userId": senderId },
        { $inc: { messageCount: 1 } },
        { session, returnDocument: "after", timestamps: false },
      );
      if (!conversation) return null;

      const createdAt = new Date();
      const sequence = conversation.messageCount;
      const [message] = await Message.create([{ ...key, sequence, text, hasPhoto: Boolean(photo), createdAt }], { session });
      if (photo) await Photo.create([{ _id: message._id, conversationId, sequence, contentType, bytes: photo.buffer }], { session });
      await Conversation.updateOne({ _id: conversationId, "members.userId": senderId }, {
        $set: { activityAt: createdAt, lastMessage: { sequence, senderId, text: text.slice(0, 140), hasPhoto: Boolean(photo), createdAt } },
        $max: { "members.$.readSequence": sequence },
      }, { session });
      return { message, created: true };
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const [message, conversation] = await Promise.all([
      Message.findOne(key).lean(),
      Conversation.findOne({ _id: conversationId, "members.userId": senderId }).select("members").lean(),
    ]);
    if (!message) throw error;
    const member = memberOf(conversation, senderId);
    return member && message.sequence > member.joinedSequence ? { message, created: false } : null;
  }
}

module.exports = { MAX_PHOTO_BYTES, identifyPhoto, formatMessage, saveMessage };
