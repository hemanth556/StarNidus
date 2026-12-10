const express = require("express");
const mongoose = require("mongoose");
const Project = require("../models/project");
const ProjectReaction = require("../models/projectReaction");
const ProjectComment = require("../models/projectComment");
const { optionalUserAuth } = require("../Midleware/userAuth");
const { getAuthorConnectionStates } = require("../Utils/connectionState");
const { createImageUpload } = require("../Midleware/contentImageUpload");
const { getBlogEngagement } = require("../Utils/blogEngagement");
const { validateProjectDetails } = require("../Utils/projectDetails");
const { createContentInteractions } = require("./blogInteractionRouter");

const publicProjects = express.Router();
const projects = express.Router();
const pageSize = 20;
const authorFields = "firstName lastName photoUrl";
const activeStatus = { $in: ["draft", "published"] };
const cardFields = { title: 1, problem: 1, techStack: 1, screenshots: 1, liveUrl: 1, githubUrl: 1, status: 1, authorId: 1, publishedAt: 1 };
const detailFields = "title problem solution features techStack body githubUrl liveUrl screenshots status authorId publishedAt updatedAt";

function card({ _id, title, problem, techStack, screenshots, liveUrl, githubUrl, status, authorId, publishedAt }) {
  return {
    postId: _id, title, tags: techStack, photos: screenshots, status, liveUrl, githubUrl, publishedAt,
    authorId: authorId?._id ?? null,
    authorPhotoUrl: authorId?.photoUrl ?? null,
    authorName: authorId ? [authorId.firstName, authorId.lastName].filter(Boolean).join(" ") : null,
    excerpt: problem?.length > 220 ? `${problem.slice(0, 217).trimEnd()}...` : problem,
  };
}

const { publicComments, interactions } = createContentInteractions({
  Post: Project,
  Reaction: ProjectReaction,
  Comment: ProjectComment,
  summaryFields: cardFields,
  makePreviews: (rows) => rows,
  formatPost: card,
});

async function listProjects(req, res, filter, sort) {
  const page = Number(req.query.page ?? 1);
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }

  const rows = await Project.find(filter).select(cardFields).sort(sort).skip(offset).limit(pageSize + 1).populate("authorId", authorFields).lean();
  const pageRows = rows.slice(0, pageSize);
  const [engagement, connectionStates] = await Promise.all([
    getBlogEngagement(pageRows.filter((row) => row.status === "published").map((row) => row._id), req.user?._id, ProjectReaction),
    getAuthorConnectionStates(req.user?._id, pageRows),
  ]);
  return res.json({
    data: pageRows.map((row) => ({
      ...card(row),
      engagement: engagement.get(String(row._id)),
      connectionStatus: connectionStates.get(String(row.authorId?._id)),
    })),
    page,
    hasMore: rows.length > pageSize,
  });
}

publicProjects.use(publicComments);
publicProjects.get("/", optionalUserAuth, (req, res) => {
  const { authorId } = req.query;
  if (authorId !== undefined && !mongoose.isObjectIdOrHexString(authorId)) {
    return res.status(400).json({ message: "Choose a valid author." });
  }
  res.set("Cache-Control", "private, no-store");
  return listProjects(req, res, { status: "published", ...(authorId && { authorId }) }, { publishedAt: -1, _id: -1 });
});

publicProjects.get("/:projectId", optionalUserAuth, async (req, res) => {
  const { projectId } = req.params;
  if (!mongoose.isObjectIdOrHexString(projectId)) return res.status(404).json({ message: "Project not found." });

  res.set("Cache-Control", "private, no-store");
  const fields = req.user ? `${detailFields} +testAccounts` : detailFields;
  const project = await Project.findOne({ _id: projectId, status: "published" }).select(fields).populate("authorId", authorFields).lean();
  if (!project) return res.status(404).json({ message: "Project not found." });

  const engagement = await getBlogEngagement([project._id], req.user?._id, ProjectReaction);
  const { _id, authorId, testAccounts, ...details } = project;
  return res.json({
    ...details,
    ...card({ _id, authorId, ...details }),
    ...(req.user && { testAccounts: testAccounts ?? [] }),
    engagement: engagement.get(String(_id)),
  });
});

projects.use(interactions);
projects.post("/images", createImageUpload("project-screenshots"));
projects.get("/me/projects", (req, res) => {
  const { status } = req.query;
  if (status !== undefined && !["draft", "published"].includes(status)) {
    return res.status(400).json({ message: "Choose draft or published projects." });
  }
  res.set("Cache-Control", "private, no-store");
  return listProjects(req, res, { authorId: req.user._id, status: status ?? activeStatus }, { updatedAt: -1, _id: -1 });
});

projects.param("projectId", (req, res, next, projectId) => {
  if (!mongoose.isObjectIdOrHexString(projectId)) return res.status(404).json({ message: "Project not found." });
  req.projectOwnerFilter = { _id: projectId, authorId: req.user._id, status: activeStatus };
  return next();
});

projects.get("/me/projects/:projectId", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const project = await Project.findOne(req.projectOwnerFilter).select(`${detailFields} +testAccounts`).lean();
  return project ? res.json(project) : res.status(404).json({ message: "Project not found." });
});

function publicationFields(publish) {
  return publish === true ? { status: "published", publishedAt: new Date() } : {};
}

projects.post("/", async (req, res) => {
  const { details, error } = validateProjectDetails(req.body);
  if (error) return res.status(400).json({ message: error });
  const project = await Project.create({ ...details, ...publicationFields(req.body.publish), authorId: req.user._id });
  return res.status(201).json({ projectId: project._id, status: project.status });
});

projects.patch("/me/projects/:projectId", async (req, res) => {
  const { details, error } = validateProjectDetails(req.body);
  if (error) return res.status(400).json({ message: error });
  const revision = new Date(typeof req.body.expectedUpdatedAt === "string" ? req.body.expectedUpdatedAt : NaN);
  if (Number.isNaN(revision.getTime())) return res.status(400).json({ message: "Reopen this project before saving." });

  const owner = req.projectOwnerFilter;
  const publish = req.body.publish === true;
  const filter = { ...owner, updatedAt: revision, ...(publish && { status: "draft" }) };
  const project = await Project.findOneAndUpdate(filter, { $set: { ...details, ...publicationFields(publish) } }, { new: true, runValidators: true }).select("status").lean();
  if (project) return res.json({ projectId: project._id, status: project.status });
  if (!await Project.exists(owner)) return res.status(404).json({ message: "Project not found." });
  return res.status(409).json({ message: "This project changed. Reopen it before saving your edits." });
});

projects.delete("/me/projects/:projectId", async (req, res) => {
  const result = await Project.updateOne(req.projectOwnerFilter, { $set: { status: "deleted", deletedAt: new Date() } });
  if (!result.matchedCount) {
    const deleted = await Project.exists({ ...req.projectOwnerFilter, status: "deleted" });
    if (!deleted) return res.status(404).json({ message: "Project not found." });
  }
  return res.status(204).end();
});

module.exports = { publicProjects, projects };
