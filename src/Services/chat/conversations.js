const mongoose = require("mongoose");
const Conversation = require("../../models/chatConversation");
const Connection = require("../../models/connectionRequest");
const User = require("../../models/user");

const MAX_GROUP_SIZE = 32;
const sameId = (a, b) => String(a) === String(b);
const validId = mongoose.isObjectIdOrHexString;
const memberOf = (conversation, userId) => conversation?.members.find((member) => sameId(member.userId, userId));
const findConversation = (id, userId) => Conversation.findOne({ _id: id, "members.userId": userId });

async function findConnections(userId, ids) {
  const rows = await Connection.find({ status: "accepted", $or: [
    { fromUserId: userId, toUserId: { $in: ids } },
    { toUserId: userId, fromUserId: { $in: ids } },
  ] }).select("fromUserId toUserId").lean();
  return new Set(rows.map((row) => String(sameId(row.fromUserId, userId) ? row.toUserId : row.fromUserId)));
}

async function createDirect(userId, peerId) {
  if (!validId(peerId) || sameId(userId, peerId)) return null;
  const other = String(peerId).toLowerCase();
  const [connections, userExists] = await Promise.all([findConnections(userId, [other]), User.exists({ _id: other })]);
  if (!userExists || !connections.has(other)) return null;

  const directKey = [String(userId), other].sort().join(":");
  try {
    return await Conversation.findOneAndUpdate({ directKey }, {
      $setOnInsert: { kind: "direct", directKey, members: [{ userId }, { userId: other }], activityAt: new Date() },
    }, { upsert: true, returnDocument: "after", timestamps: false }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Conversation.findOne({ directKey }).lean();
  }
}

function readMemberIds(value, actorId) {
  if (!Array.isArray(value) || value.length < 1 || value.length >= MAX_GROUP_SIZE || !value.every(validId)) return null;
  return [...new Set(value.map((id) => String(id).toLowerCase()))].filter((id) => !sameId(id, actorId));
}

async function canInvite(actorId, ids) {
  const [connections, userCount] = await Promise.all([findConnections(actorId, ids), User.countDocuments({ _id: { $in: ids } })]);
  return connections.size === ids.length && userCount === ids.length;
}

function readName(name) {
  return typeof name === "string" && name.trim().length > 0 && name.trim().length <= 80 ? name.trim() : null;
}

async function createGroup(userId, name, ids) {
  return Conversation.create({ kind: "group", name, members: [{ userId, role: "owner" }, ...ids.map((id) => ({ userId: id }))] });
}

async function formatConversations(conversations, userId, isOnline) {
  const ids = [...new Set(conversations.flatMap((conversation) => conversation.members.map((member) => String(member.userId))))];
  const people = await User.find({ _id: { $in: ids } }).select("firstName lastName photoUrl").lean();
  const byId = new Map(people.map((person) => [String(person._id), person]));
  return conversations.map((conversation) => {
    const mine = memberOf(conversation, userId);
    const members = conversation.members.map((member) => {
      const id = String(member.userId);
      const person = byId.get(id);
      return {
        userId: id,
        role: member.role,
        name: [person?.firstName, person?.lastName].filter(Boolean).join(" ") || "Unavailable user",
        photoUrl: person?.photoUrl,
        online: Boolean(person) && isOnline(id),
        readSequence: member.readSequence,
      };
    });
    const peer = members.find((member) => !sameId(member.userId, userId));
    const lastMessage = conversation.lastMessage?.sequence > mine.joinedSequence ? conversation.lastMessage : null;
    return {
      id: String(conversation._id),
      kind: conversation.kind,
      title: conversation.kind === "group" ? conversation.name : peer.name,
      members,
      photoUrl: conversation.kind === "direct" ? peer.photoUrl : undefined,
      activityAt: conversation.activityAt,
      joinedSequence: mine.joinedSequence,
      lastMessage,
      unreadCount: Math.max(0, conversation.messageCount - mine.readSequence),
    };
  });
}

module.exports = { MAX_GROUP_SIZE, canInvite, createDirect, createGroup, findConversation, formatConversations, memberOf, readMemberIds, readName, sameId, validId };
