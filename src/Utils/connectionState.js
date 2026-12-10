const ConnectionRequest = require("../models/connectionRequest");

function relationshipFilter(viewerId, personId) {
  return { $or: [{ fromUserId: viewerId, toUserId: personId }, { fromUserId: personId, toUserId: viewerId }] };
}

function connectionState(rows, viewerId) {
  if (rows.some(({ status }) => status === "accepted")) return "connected";
  if (rows.some(({ status, toUserId }) => status === "interested" && String(toUserId) === String(viewerId))) return "request_received";
  if (rows.some(({ status }) => status === "interested")) return "request_sent";
  if (rows.some(({ status }) => status === "rejected")) return "unavailable";
  return "none";
}

async function getConnectionState(viewerId, personId) {
  const rows = await ConnectionRequest.find(relationshipFilter(viewerId, personId)).select("status toUserId").lean();
  return connectionState(rows, viewerId);
}

async function getAuthorConnectionStates(viewerId, posts) {
  const states = new Map();
  if (!viewerId) return states;

  const ids = [...new Set(posts.map((post) => post.authorId?._id).filter(Boolean).map(String))]
    .filter((id) => id !== String(viewerId));
  if (!ids.length) return states;

  const rows = await ConnectionRequest.find({ $or: [
    { fromUserId: viewerId, toUserId: { $in: ids } },
    { toUserId: viewerId, fromUserId: { $in: ids } },
  ] }).select("fromUserId toUserId status").lean();
  const byAuthor = new Map(ids.map((id) => [id, []]));
  for (const row of rows) {
    const otherId = String(row.fromUserId) === String(viewerId) ? row.toUserId : row.fromUserId;
    byAuthor.get(String(otherId)).push(row);
  }
  for (const [id, relationships] of byAuthor) states.set(id, connectionState(relationships, viewerId));
  return states;
}

module.exports = { relationshipFilter, connectionState, getConnectionState, getAuthorConnectionStates };
