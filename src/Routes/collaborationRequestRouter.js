const express = require("express");
const mongoose = require("mongoose");
const Collaboration = require("../models/collaboration");
const Request = require("../models/collaborationRequest");
const { publicProfileFields, formatPublicProfile } = require("../Utils/profileOverview");
const { PAGE_SIZE, getCollaborationPage, formatRole } = require("../Utils/collaborationView");
const { sendJoinRequest, changeJoinRequest } = require("../Services/collaborationRequests");

const router = express.Router();
const validId = mongoose.isObjectIdOrHexString;
const requestStatuses = ["pending", "accepted", "declined", "withdrawn", "left"];

function formatRequest({ _id, roleId, note, status, history, updatedAt }) {
  return { requestId: _id, roleId, note, status, history, updatedAt };
}

const reviewPopulation = [
  { path: "applicantId", select: publicProfileFields.join(" ") },
  { path: "projects", match: { status: "published" }, select: "title authorId githubUrl liveUrl screenshots" },
];

function formatReceivedRequest(request) {
  return {
    ...formatRequest(request),
    candidate: request.applicantId ? formatPublicProfile(request.applicantId) : null,
    projects: (request.projects ?? []).filter((project) => project && request.applicantId && String(project.authorId) === String(request.applicantId._id))
      .map(({ _id, title, githubUrl, liveUrl, screenshots }) => ({ projectId: _id, title, githubUrl, liveUrl, screenshot: screenshots?.[0] })),
  };
}

router.get("/me/requests/received", async (req, res) => {
  const pagination = getCollaborationPage(req.query);
  if (!pagination) return res.status(400).json({ message: "Choose a valid page." });
  res.set("Cache-Control", "private, no-store");

  const rows = await Collaboration.aggregate([
    { $match: { authorId: req.user._id } },
    { $project: { title: 1, roles: 1 } },
    { $lookup: { from: Request.collection.name, localField: "_id", foreignField: "collaborationId", as: "request" } },
    { $unwind: "$request" },
    { $sort: { "request.updatedAt": -1, "request._id": -1 } },
    { $skip: pagination.offset },
    { $limit: PAGE_SIZE + 1 },
    { $project: { title: 1, roles: 1, request: 1 } },
  ]);
  const pageRows = rows.slice(0, PAGE_SIZE);
  await Request.populate(pageRows.map(({ request }) => request), reviewPopulation);
  const data = pageRows.map(({ _id, title, roles, request }) => {
    const role = roles.find(({ _id: roleId }) => String(roleId) === String(request.roleId));
    return { ...formatReceivedRequest(request), collaborationId: _id, collaborationTitle: title, role: role ? formatRole(role) : null };
  });

  return res.json({ data, page: pagination.page, hasMore: rows.length > PAGE_SIZE });
});

router.get("/me/requests", async (req, res) => {
  const pagination = getCollaborationPage(req.query);
  if (!pagination) return res.status(400).json({ message: "Choose a valid page." });
  res.set("Cache-Control", "private, no-store");

  const rows = await Request.find({ applicantId: req.user._id }).sort({ updatedAt: -1, _id: -1 })
    .skip(pagination.offset).limit(PAGE_SIZE + 1).populate("collaborationId", "title roles").lean();
  const data = rows.slice(0, PAGE_SIZE).map((request) => {
    const opening = request.collaborationId;
    const role = opening?.roles.find((item) => String(item._id) === String(request.roleId));
    return { ...formatRequest(request), collaborationId: opening?._id, collaborationTitle: opening?.title, roleTitle: role?.title };
  });
  return res.json({ data, page: pagination.page, hasMore: rows.length > PAGE_SIZE });
});

router.post("/:collaborationId/roles/:roleId/requests", async (req, res) => {
  const { collaborationId, roleId } = req.params;
  const { note, projects = [] } = req.body ?? {};
  if (!validId(collaborationId) || !validId(roleId)) return res.status(404).json({ message: "Collaboration role not found." });
  if (typeof note !== "string" || !note.trim() || note.trim().length > 2000) return res.status(400).json({ message: "Describe what you can contribute in up to 2,000 characters." });
  if (!Array.isArray(projects) || projects.length > 3 || !projects.every(validId)) return res.status(400).json({ message: "Choose up to three published projects." });

  const result = await sendJoinRequest({ collaborationId, roleId, applicantId: req.user._id, note: note.trim(), projects: [...new Set(projects.map((id) => id.toLowerCase()))] });
  return res.status(result.status).json(result.body);
});

router.patch("/:collaborationId/requests/:requestId", async (req, res) => {
  const { collaborationId, requestId } = req.params;
  if (!validId(collaborationId) || !validId(requestId)) return res.status(404).json({ message: "Request not found." });
  const result = await changeJoinRequest({ collaborationId, requestId, actorId: req.user._id, action: req.body?.action });
  return res.status(result.status).json(result.body);
});

router.get("/:collaborationId/requests", async (req, res) => {
  const { collaborationId } = req.params;
  if (!validId(collaborationId)) return res.status(404).json({ message: "Collaboration not found." });
  const opening = await Collaboration.findOne({ _id: collaborationId, authorId: req.user._id }).select("title roles").lean();
  if (!opening) return res.status(404).json({ message: "Collaboration not found." });

  const pagination = getCollaborationPage(req.query);
  const { roleId, status } = req.query;
  if (!pagination || (roleId !== undefined && !validId(roleId)) || (status !== undefined && !requestStatuses.includes(status))) {
    return res.status(400).json({ message: "Choose a valid role, status, and page." });
  }
  res.set("Cache-Control", "private, no-store");

  const rows = await Request.find({ collaborationId, ...(roleId && { roleId }), ...(status && { status }) })
    .sort({ updatedAt: -1, _id: -1 }).skip(pagination.offset).limit(PAGE_SIZE + 1)
    .populate(reviewPopulation)
    .lean();

  const data = rows.slice(0, PAGE_SIZE).map(formatReceivedRequest);
  return res.json({ collaboration: { title: opening.title, roles: opening.roles.map(formatRole) }, data, page: pagination.page, hasMore: rows.length > PAGE_SIZE });
});

module.exports = router;
