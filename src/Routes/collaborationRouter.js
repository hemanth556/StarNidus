const express = require("express");
const mongoose = require("mongoose");
const Collaboration = require("../models/collaboration");
const CollaborationSave = require("../models/collaborationSave");
const Request = require("../models/collaborationRequest");
const Project = require("../models/project");
const { optionalUserAuth } = require("../Midleware/userAuth");
const { getAuthorConnectionStates } = require("../Utils/connectionState");
const { PAGE_SIZE, getCollaborationPage, formatOpening, formatRole, openingPopulation } = require("../Utils/collaborationView");

const publicCollaborations = express.Router();
const collaborations = express.Router();
const validId = mongoose.isObjectIdOrHexString;
const validText = (text, max) => typeof text === "string" && text.trim().length > 0 && text.trim().length <= max;
const validCapacity = (capacity) => Number.isInteger(capacity) && capacity >= 1 && capacity <= 50;

function readRoles(roles) {
  if (!Array.isArray(roles) || roles.length < 1 || roles.length > 10) return null;
  if (roles.some((role) => !validText(role?.title, 100) || !validText(role.responsibilities, 1500) ||
    !validCapacity(role.capacity) || !Array.isArray(role.skills) || role.skills.length > 15 ||
    role.skills.some((skill) => !validText(skill, 60)))) return null;

  return roles.map(({ title, responsibilities, skills, capacity }) => ({
    title: title.trim(), responsibilities: responsibilities.trim(), skills: [...new Set(skills.map((skill) => skill.trim()))], capacity,
  }));
}

publicCollaborations.get("/", optionalUserAuth, async (req, res) => {
  const pagination = getCollaborationPage(req.query);
  const { authorId } = req.query;
  if (!pagination || (authorId !== undefined && !validId(authorId))) return res.status(400).json({ message: "Choose a valid page and author." });
  res.set("Cache-Control", "private, no-store");

  const rows = await Collaboration.find(authorId ? { authorId } : {}).sort({ createdAt: -1, _id: -1 })
    .skip(pagination.offset).limit(PAGE_SIZE + 1).populate(openingPopulation).lean();
  const pageRows = rows.slice(0, PAGE_SIZE);
  const [bookmarks, connectionStates] = await Promise.all([
    req.user && pageRows.length
      ? CollaborationSave.find({ userId: req.user._id, collaborationId: { $in: pageRows.map((row) => row._id) } }).select("collaborationId").lean()
      : [],
    getAuthorConnectionStates(req.user?._id, pageRows),
  ]);
  const savedIds = new Set(bookmarks.map(({ collaborationId }) => String(collaborationId)));
  return res.json({
    data: pageRows.map((row) => ({
      ...formatOpening(row, savedIds.has(String(row._id))),
      connectionStatus: connectionStates.get(String(row.authorId?._id)),
    })),
    page: pagination.page,
    hasMore: rows.length > PAGE_SIZE,
  });
});

publicCollaborations.get("/:collaborationId", optionalUserAuth, async (req, res) => {
  const { collaborationId } = req.params;
  if (!validId(collaborationId)) return res.status(404).json({ message: "Collaboration not found." });
  res.set("Cache-Control", "private, no-store");

  const opening = await Collaboration.findById(collaborationId).populate(openingPopulation).lean();
  if (!opening) return res.status(404).json({ message: "Collaboration not found." });

  const [saved, requests] = req.user ? await Promise.all([
    CollaborationSave.exists({ userId: req.user._id, collaborationId }),
    Request.find({ collaborationId, applicantId: req.user._id }).select("roleId status").lean(),
  ]) : [false, []];

  return res.json({
    ...formatOpening(opening, Boolean(saved)),
    own: Boolean(req.user && opening.authorId && String(opening.authorId._id) === String(req.user._id)),
    myRequests: requests.map(({ _id, roleId, status }) => ({ requestId: _id, roleId, status })),
  });
});

collaborations.post("/", async (req, res) => {
  const { title, description, roles, projectId } = req.body ?? {};
  if (!validText(title, 120) || !validText(description, 4000)) return res.status(400).json({ message: "Add a title and describe what you are building." });

  const roleDetails = readRoles(roles);
  if (!roleDetails) return res.status(400).json({ message: "Add 1 to 10 roles with responsibilities and 1 to 50 spots each." });

  if (projectId != null && (!validId(projectId) || !await Project.exists({ _id: projectId, authorId: req.user._id, status: "published" }))) {
    return res.status(400).json({ message: "Choose one of your published projects to link." });
  }

  const opening = await Collaboration.create({ title, description, authorId: req.user._id, roles: roleDetails, projectId: projectId ?? undefined });
  return res.status(201).json({ collaborationId: opening._id });
});

collaborations.patch("/:collaborationId/roles/:roleId", async (req, res) => {
  const { collaborationId, roleId } = req.params;
  const { capacity, closed } = req.body ?? {};
  if (!validId(collaborationId) || !validId(roleId)) return res.status(404).json({ message: "Collaboration role not found." });
  if ((capacity === undefined && closed === undefined) || (capacity !== undefined && !validCapacity(capacity)) || (closed !== undefined && typeof closed !== "boolean")) {
    return res.status(400).json({ message: "Enter 1 to 50 people needed or choose whether to close the role." });
  }

  const authorId = req.user._id;
  const opening = await Collaboration.findOne({ _id: collaborationId, authorId, "roles._id": roleId }).select("_id").lean();
  if (!opening) return res.status(404).json({ message: "Collaboration role not found." });

  const filter = { _id: collaborationId, authorId, roles: { $elemMatch: { _id: roleId, ...(capacity !== undefined && { filled: { $lte: capacity } }) } } };
  const changes = { ...(capacity !== undefined && { "roles.$.capacity": capacity }), ...(closed !== undefined && { "roles.$.closed": closed }) };
  const updated = await Collaboration.findOneAndUpdate(filter, { $set: changes }, { returnDocument: "after", runValidators: true }).select("roles").lean();
  if (!updated) return res.status(409).json({ message: "People needed cannot be less than the number of active members." });
  return res.json(formatRole(updated.roles.find((role) => String(role._id) === roleId.toLowerCase())));
});

async function changeBookmark(req, res) {
  const { collaborationId } = req.params;
  if (!validId(collaborationId) || !await Collaboration.exists({ _id: collaborationId })) return res.status(404).json({ message: "Collaboration not found." });
  const filter = { userId: req.user._id, collaborationId };
  const saved = req.method === "PUT";
  if (saved) {
    try {
      await CollaborationSave.updateOne(filter, { $setOnInsert: filter }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  } else await CollaborationSave.deleteOne(filter);
  return res.json({ saved });
}

collaborations.route("/:collaborationId/save").put(changeBookmark).delete(changeBookmark);
collaborations.get("/me/saved", async (req, res) => {
  const pagination = getCollaborationPage(req.query);
  if (!pagination) return res.status(400).json({ message: "Choose a valid page." });
  res.set("Cache-Control", "private, no-store");

  const rows = await CollaborationSave.aggregate([
    { $match: { userId: req.user._id } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $lookup: { from: Collaboration.collection.name, localField: "collaborationId", foreignField: "_id", as: "opening" } },
    { $unwind: "$opening" },
    { $skip: pagination.offset },
    { $limit: PAGE_SIZE + 1 },
    { $replaceWith: "$opening" },
  ]);
  const populated = await Collaboration.populate(rows.slice(0, PAGE_SIZE), openingPopulation);
  const connectionStates = await getAuthorConnectionStates(req.user._id, populated);
  return res.json({
    data: populated.map((row) => ({ ...formatOpening(row, true), connectionStatus: connectionStates.get(String(row.authorId?._id)) })),
    page: pagination.page,
    hasMore: rows.length > PAGE_SIZE,
  });
});

module.exports = { publicCollaborations, collaborations };
