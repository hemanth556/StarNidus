const express = require("express");
const mongoose = require("mongoose");
const Company = require("../models/company");
const CompanyMember = require("../models/companyMember");
const { isPlatformAdmin } = require("../Midleware/adminAuth");

const companyRouter = express.Router();
const PAGE_SIZE = 20;
const companyFields = ["legalName", "websiteUrl", "linkedinCompanyUrl", "requesterWorkEmail", "requesterTitle"];

function getCompanyDetails(body) {
  return Object.fromEntries(companyFields.map((field) => [field, body?.[field]]));
}

function sendSubmissionError(error, res, fallback) {
  if (error.name === "ValidationError") {
    const errors = Object.fromEntries(
      Object.entries(error.errors).map(([field, issue]) => [field, issue.message])
    );

    return res.status(400).json({ message: "Check the company details and try again.", errors });
  }

  if (error.code === 11000) {
    return res.status(409).json({ message: "You already submitted this company for verification." });
  }

  console.error(fallback, error);
  return res.status(500).json({ message: fallback });
}

companyRouter.post("/", async (req, res) => {
  try {
    const company = await Company.create({
      ...getCompanyDetails(req.body),
      requestedBy: req.user._id,
    });

    return res.status(201).json({
      companyId: company.id,
      legalName: company.legalName,
      verificationStatus: company.verificationStatus,
    });
  } catch (error) {
    return sendSubmissionError(error, res, "Could not submit the company.");
  }
});

companyRouter.get("/verification-requests", async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }

  try {
    const companies = await Company.find({ requestedBy: req.user._id })
      .select([...companyFields, "verificationStatus", "reviewedAt", "reviewReason", "updatedAt"].join(" "))
      .sort({ updatedAt: -1, _id: -1 })
      .skip(offset)
      .limit(PAGE_SIZE + 1)
      .lean();

    return res.json({
      data: companies.slice(0, PAGE_SIZE),
      page,
      hasMore: companies.length > PAGE_SIZE,
      canReviewCompanies: isPlatformAdmin(req.user._id),
    });
  } catch (error) {
    console.error("Loading company verification requests failed", error);
    return res.status(500).json({ message: "Could not load your verification requests." });
  }
});

companyRouter.patch("/verification-requests/:companyId", async (req, res) => {
  const { companyId } = req.params;
  if (!mongoose.isObjectIdOrHexString(companyId)) {
    return res.status(404).json({ message: "Company request not found." });
  }

  const filter = { _id: companyId, requestedBy: req.user._id };
  try {
    const company = await Company.findOne(filter);
    if (!company) return res.status(404).json({ message: "Company request not found." });
    if (company.verificationStatus !== "changes_requested") {
      return res.status(409).json({ message: "This request is not waiting for changes." });
    }

    company.set(getCompanyDetails(req.body));
    await company.validate();

    const details = Object.fromEntries(companyFields.map((field) => [field, company[field]]));
    const updated = await Company.findOneAndUpdate(
      { ...filter, verificationStatus: "changes_requested", updatedAt: company.updatedAt },
      {
        $set: { ...details, verificationStatus: "pending" },
        $unset: { reviewedBy: 1, reviewedAt: 1, reviewReason: 1 },
      },
      { returnDocument: "after", runValidators: true }
    ).select("legalName verificationStatus").lean();

    if (!updated) {
      return res.status(409).json({ message: "This request changed. Refresh and try again." });
    }

    return res.json({
      companyId: updated._id,
      legalName: updated.legalName,
      verificationStatus: updated.verificationStatus,
    });
  } catch (error) {
    return sendSubmissionError(error, res, "Could not resubmit the company.");
  }
});

companyRouter.get("/mine", async (req, res) => {
  try {
    const memberships = await CompanyMember.find({
      userId: req.user._id,
      status: "active",
      role: { $in: ["owner", "hiring_manager"] },
    })
      .select("companyId role")
      .populate({
        path: "companyId",
        match: { verificationStatus: "verified" },
        select: "legalName",
      })
      .lean();

    const companies = memberships
      .filter(({ companyId }) => companyId)
      .map(({ companyId, role }) => ({
        companyId: companyId._id,
        legalName: companyId.legalName,
        role,
      }));

    return res.json({ companies });
  } catch (error) {
    console.error("Loading hiring companies failed", error);
    return res.status(500).json({
      message: "Could not load your hiring companies.",
    });
  }
});

module.exports = companyRouter;
