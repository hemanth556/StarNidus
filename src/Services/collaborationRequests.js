const mongoose = require("mongoose");
const Collaboration = require("../models/collaboration");
const Request = require("../models/collaborationRequest");
const Project = require("../models/project");

const sameId = (left, right) => String(left) === String(right);
const failure = (status, message) => ({ status, body: { message } });
const event = (status, actorId) => ({ status, actorId, at: new Date() });

function roleIn(opening, roleId) {
  return opening?.roles.find((role) => sameId(role._id, roleId));
}

function updateRoleCounter(opening, role, change, session) {
  return Collaboration.updateOne(
    { _id: opening._id, roles: { $elemMatch: { _id: role._id, filled: role.filled, capacity: role.capacity, closed: role.closed } } },
    { $inc: change === 0 ? { __v: 1 } : { "roles.$.filled": change } },
    { session, ...(change === 0 && { timestamps: false }) }
  );
}

async function sendJoinRequest({ collaborationId, roleId, applicantId, note, projects }) {
  return mongoose.connection.transaction(async (session) => {
    const opening = await Collaboration.findById(collaborationId).session(session).lean();
    const role = roleIn(opening, roleId);
    if (!role) return failure(404, "Collaboration role not found.");
    if (sameId(opening.authorId, applicantId)) return failure(403, "You already manage this collaboration.");

    const key = { collaborationId, roleId, applicantId };
    const existing = await Request.findOne(key).session(session).select("status").lean();
    if (existing?.status === "pending" || existing?.status === "accepted") {
      return failure(409, "You already have an active request for this role.");
    }
    if (role.closed || role.filled >= role.capacity) return failure(409, "This role is no longer accepting requests.");

    if (projects.length) {
      const owned = await Project.countDocuments({ _id: { $in: projects }, authorId: applicantId, status: "published" }).session(session);
      if (owned !== projects.length) return failure(400, "Choose projects you have published on your profile.");
    }

    // Write the opening in the same transaction so a concurrent approval or closure cannot race this request.
    const confirmed = await updateRoleCounter(opening, role, 0, session);
    if (!confirmed.matchedCount) return failure(409, "This role changed. Refresh it before sending a request.");

    const request = await Request.findOneAndUpdate(key, {
      $set: { note, projects, status: "pending" },
      $push: { history: event("pending", applicantId) },
    }, { session, upsert: true, returnDocument: "after", runValidators: true }).select("status").lean();
    return { status: 201, body: { requestId: request._id, status: request.status } };
  });
}

const transitions = {
  accept: { from: "pending", to: "accepted", seats: 1 },
  decline: { from: "pending", to: "declined", seats: 0 },
  withdraw: { from: "pending", to: "withdrawn", seats: 0 },
  leave: { from: "accepted", to: "left", seats: -1 },
};

async function changeJoinRequest({ collaborationId, requestId, actorId, action }) {
  if (!Object.hasOwn(transitions, action)) return failure(400, "Choose a valid request action.");

  return mongoose.connection.transaction(async (session) => {
    const opening = await Collaboration.findById(collaborationId).session(session).lean();
    if (!opening) return failure(404, "Collaboration not found.");
    const request = await Request.findOne({ _id: requestId, collaborationId }).session(session).lean();
    if (!request) return failure(404, "Request not found.");

    const owner = sameId(opening.authorId, actorId);
    const applicant = sameId(request.applicantId, actorId);
    const allowed = action === "leave" ? owner || applicant : action === "withdraw" ? applicant : owner;
    if (!allowed) return failure(403, "You do not have access to change this request.");

    const role = roleIn(opening, request.roleId);
    if (!role) return failure(404, "Collaboration role not found.");
    const { from, to, seats } = transitions[action];
    if (request.status === to) return { status: 200, body: { requestId: request._id, status: to } };
    if (request.status !== from) return failure(409, "This request has already changed. Refresh it before continuing.");

    if (seats === 1 && (role.closed || role.filled >= role.capacity)) {
      return failure(409, "No spots are available for this role. Reopen it or increase the number of spots before accepting.");
    }
    if (seats === -1 && role.filled < 1) return failure(409, "This role has no occupied spot to release.");

    if (seats) {
      const counter = await updateRoleCounter(opening, role, seats, session);
      if (!counter.matchedCount) return failure(409, "This role changed. Refresh it before continuing.");
    }

    const changed = await Request.updateOne({ _id: request._id, status: from }, {
      $set: { status: to },
      $push: { history: event(to, actorId) },
    }, { session, runValidators: true });
    if (!changed.matchedCount) throw new Error("The request changed during the transaction.");
    return { status: 200, body: { requestId: request._id, status: to } };
  });
}

module.exports = { sendJoinRequest, changeJoinRequest };
