const ConnectionRequest = require("../models/connectionRequest");
const BlogPost = require("../models/blogPost");
const Project = require("../models/project");
const User = require("../models/user");
const Collaboration = require("../models/collaboration");

const publicProfileFields = [
  "firstName", "lastName", "photoUrl", "role", "location", "about", "skills",
  "experience", "github", "linkedin", "portfolio",
];

async function getProfileStats(userId) {
  const published = { authorId: userId, status: "published" };
  const [connections, projects, blogs, collaborations] = await Promise.all([
    ConnectionRequest.aggregate([
      { $match: { status: "accepted", $or: [{ fromUserId: userId }, { toUserId: userId }] } },
      { $group: { _id: { $cond: [{ $eq: ["$fromUserId", userId] }, "$toUserId", "$fromUserId"] } } },
      { $lookup: { from: User.collection.name, localField: "_id", foreignField: "_id", as: "user" } },
      { $match: { "user.0": { $exists: true } } },
      { $count: "count" },
    ]),
    Project.countDocuments(published),
    BlogPost.countDocuments(published),
    Collaboration.countDocuments({ authorId: userId }),
  ]);

  return { connections: connections[0]?.count ?? 0, projects, blogs, collaborations };
}

function formatPublicProfile(user) {
  return {
    userId: user._id,
    ...Object.fromEntries(publicProfileFields.map((field) => [field, user[field]])),
    experience: (user.experience ?? []).filter(Boolean).map(({ _id, role, company, startDate, endDate, description, isCurrent }) => ({
      _id, role, company, startDate, endDate, description, isCurrent,
    })),
  };
}

module.exports = { publicProfileFields, getProfileStats, formatPublicProfile };
