const express = require("express");
const mongoose = require("mongoose");
const ConnectionRequest = require("../models/connectionRequest");
const User = require("../models/user");
const { connectionState } = require("../Utils/connectionState");

const people = express.Router();
const pageSize = 12;
const publicFields = { _id: 1, firstName: 1, lastName: 1, photoUrl: 1, role: 1, location: 1, skills: 1 };
const displayName = { $trim: { input: { $concat: [{ $ifNull: ["$firstName", ""] }, " ", { $ifNull: ["$lastName", ""] }] } } };
const searchableFields = ["displayName", "role", "skills", "location"];

function searchStages(query) {
  if (!query) return [];
  const words = query.split(/\s+/u);
  return [
    { $set: { displayName } },
    { $match: { $and: words.map((word) => ({ $or: searchableFields.map((field) => ({
      [field]: { $regex: word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" },
    })) })) } },
  ];
}

function pagination(offset) {
  return [{ $sort: { firstName: 1, lastName: 1, _id: 1 } }, { $facet: {
    data: [{ $skip: offset }, { $limit: pageSize }],
    count: [{ $count: "total" }],
  } }];
}

function connectedPeople(viewerId, query, offset) {
  return ConnectionRequest.aggregate([
    { $match: { status: "accepted", $or: [{ fromUserId: viewerId }, { toUserId: viewerId }] } },
    { $group: { _id: { $cond: [{ $eq: ["$fromUserId", viewerId] }, "$toUserId", "$fromUserId"] } } },
    { $lookup: { from: User.collection.name, localField: "_id", foreignField: "_id", as: "person", pipeline: [{ $project: publicFields }] } },
    { $unwind: "$person" },
    { $replaceWith: "$person" },
    ...searchStages(query),
    { $project: publicFields },
    ...pagination(offset),
  ]);
}

function discoverPeople(viewerId, query, offset) {
  return User.aggregate([
    { $match: { _id: { $ne: viewerId } } },
    { $project: publicFields },
    ...searchStages(query),
    { $lookup: {
      from: ConnectionRequest.collection.name,
      let: { personId: "$_id" },
      pipeline: [
        { $match: { status: { $ne: "ignored" }, $or: [{ fromUserId: viewerId }, { toUserId: viewerId }] } },
        { $match: { $expr: { $or: [{ $eq: ["$fromUserId", "$$personId"] }, { $eq: ["$toUserId", "$$personId"] }] } } },
        { $project: { _id: 0, status: 1, toUserId: 1 } },
      ],
      as: "relationships",
    } },
    { $match: { "relationships.status": { $nin: ["accepted", "rejected"] } } },
    { $project: { ...publicFields, relationships: 1 } },
    ...pagination(offset),
  ]);
}

people.get("/people", async (req, res) => {
  const { q = "", scope = "connected" } = req.query;
  const page = Number(req.query.page ?? 1);
  const offset = (page - 1) * pageSize;
  if (typeof q !== "string" || q.length > 80 || !["connected", "discover"].includes(scope) || !Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid search, scope, and page." });
  }

  const viewerId = new mongoose.Types.ObjectId(req.user._id);
  const connected = scope === "connected";
  const [results] = await (connected ? connectedPeople(viewerId, q.trim(), offset) : discoverPeople(viewerId, q.trim(), offset));
  const total = results?.count[0]?.total ?? 0;
  const data = (results?.data ?? []).map(({ relationships, ...person }) => ({
    ...person,
    connectionStatus: connected ? "connected" : connectionState(relationships ?? [], viewerId),
  }));

  res.set("Cache-Control", "private, no-store");
  return res.json({ data, page, total, hasMore: offset + data.length < total });
});

module.exports = people;
