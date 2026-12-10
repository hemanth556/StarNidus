const Collaboration = require("../models/collaboration");
const CollaborationRequest = require("../models/collaborationRequest");
const Project = require("../models/project");
const { PAGE_SIZE } = require("./collaborationView");

async function getProfileCollaborations(userId, { page, offset }) {
  const rows = await CollaborationRequest.aggregate([
    { $match: {
      applicantId: userId,
      $or: [{ status: { $in: ["accepted", "left"] } }, { "history.status": "accepted" }],
    } },
    { $group: { _id: "$collaborationId", roleIds: { $addToSet: "$roleId" }, lastActivity: { $max: "$updatedAt" } } },
    { $lookup: {
      from: Collaboration.collection.name, localField: "_id", foreignField: "_id", as: "opening",
      pipeline: [{ $match: { authorId: { $ne: userId } } }, { $project: { title: 1, authorId: 1, roles: 1, projectId: 1 } }],
    } },
    { $unwind: "$opening" },
    { $sort: { lastActivity: -1, _id: -1 } },
    { $skip: offset },
    { $limit: PAGE_SIZE + 1 },
    { $lookup: {
      from: Project.collection.name, localField: "opening.projectId", foreignField: "_id", as: "project",
      pipeline: [{ $match: { status: "published" } }, { $project: { title: 1, authorId: 1, screenshots: { $slice: [{ $ifNull: ["$screenshots", []] }, 1] } } }],
    } },
  ]);

  const data = rows.slice(0, PAGE_SIZE).map(({ _id, roleIds, opening, project: [linked] }) => {
    const joinedRoles = new Set(roleIds.map(String));
    const project = linked && String(linked.authorId) === String(opening.authorId) ? linked : null;
    return {
      postId: _id,
      title: opening.title,
      roles: opening.roles.filter((role) => joinedRoles.has(String(role._id))).map((role) => role.title),
      project: project ? { projectId: project._id, title: project.title } : null,
      photos: project?.screenshots ?? [],
    };
  });

  return { data, page, hasMore: rows.length > PAGE_SIZE };
}

module.exports = { getProfileCollaborations };
