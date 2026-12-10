const express = require("express");
const mongoose = require("mongoose");
const Company = require("../models/company");
const Job = require("../models/job");

const publicJobRouter = express.Router();
const PAGE_SIZE = 20;
const MAX_SEARCH_LENGTH = 120;
const WORK_ARRANGEMENTS = new Set(["remote", "hybrid", "on_site"]);

const verifiedCompanyStages = [
  {
    $lookup: {
      from: Company.collection.name,
      localField: "companyId",
      foreignField: "_id",
      as: "company",
    },
  },
  { $unwind: "$company" },
  { $match: { "company.verificationStatus": "verified" } },
];

const publicJobFields = {
  _id: 1,
  title: 1,
  description: 1,
  workArrangement: 1,
  location: 1,
  requirements: 1,
  publishedAt: 1,
  company: {
    _id: "$company._id",
    legalName: "$company.legalName",
    websiteUrl: "$company.websiteUrl",
    verificationStatus: "$company.verificationStatus",
  },
};

publicJobRouter.get("/", async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;
  const { q = "", workArrangement } = req.query;

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }
  if (typeof q !== "string" || q.length > MAX_SEARCH_LENGTH) {
    return res.status(400).json({ message: "Enter a search of 120 characters or fewer." });
  }
  if (workArrangement !== undefined && !WORK_ARRANGEMENTS.has(workArrangement)) {
    return res.status(400).json({ message: "Choose a valid work arrangement." });
  }

  const jobFilter = { status: "published" };
  if (workArrangement) jobFilter.workArrangement = workArrangement;
  const keyword = q.trim();
  const searchStages = [];
  if (keyword) {
    const text = { $regex: keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    searchStages.push({ $match: { $or: [{ title: text }, { "company.legalName": text }] } });
  }

  try {
    const jobs = await Job.aggregate([
      { $match: jobFilter },
      { $sort: { publishedAt: -1, _id: -1 } },
      ...verifiedCompanyStages,
      ...searchStages,
      { $skip: offset },
      { $limit: PAGE_SIZE + 1 },
      { $project: publicJobFields },
    ]);

    return res.json({
      data: jobs.slice(0, PAGE_SIZE),
      page,
      hasMore: jobs.length > PAGE_SIZE,
    });
  } catch (error) {
    console.error("Loading public jobs failed", error);
    return res.status(500).json({ message: "Could not load jobs." });
  }
});

publicJobRouter.get("/:jobId", async (req, res) => {
  const { jobId } = req.params;

  if (!mongoose.isObjectIdOrHexString(jobId)) {
    return res.status(404).json({ message: "Job not found." });
  }

  try {
    const [job] = await Job.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(jobId),
          status: "published",
        },
      },
      ...verifiedCompanyStages,
      { $project: publicJobFields },
    ]);

    if (!job) {
      return res.status(404).json({ message: "Job not found." });
    }

    return res.json(job);
  } catch (error) {
    console.error("Loading public job details failed", error);
    return res.status(500).json({ message: "Could not load the job." });
  }
});

module.exports = publicJobRouter;
