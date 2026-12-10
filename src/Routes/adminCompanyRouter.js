const express = require("express");
const Company = require("../models/company");
const { adminAuth } = require("../Midleware/adminAuth");
const mongoose = require("mongoose");
const CompanyMember = require("../models/companyMember");
const adminCompanyRouter = express.Router();

adminCompanyRouter.use(adminAuth);

adminCompanyRouter.get("/pending", async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const limit = 25;
  const offset = (page - 1) * limit;

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }

  try {
    const companies = await Company.find({ verificationStatus: "pending" })
      .select(
        "legalName websiteUrl linkedinCompanyUrl requesterWorkEmail " +
        "requesterTitle requestedBy verificationStatus createdAt updatedAt"
      )
      .sort({ createdAt: 1, _id: 1 })
      .skip(offset)
      .limit(limit + 1)
      .lean();

    return res.json({
      companies: companies.slice(0, limit),
      page,
      hasMore: companies.length > limit,
    });
  } catch (error) {
    console.error("Loading company review queue failed", error);
    return res.status(500).json({ message: "Could not load the review queue." });
  }
});

const reviewStatuses = new Set(["verified", "changes_requested", "rejected"]);

adminCompanyRouter.patch("/:companyId/review", async (req, res) => {
  const { companyId } = req.params;
  const { decision, reason, expectedUpdatedAt } = req.body ?? {};
  const reviewReason = typeof reason === "string" ? reason.trim() : "";

  if (!mongoose.isObjectIdOrHexString(companyId)) {
    return res.status(400).json({ message: "Invalid company ID." });
  }

  if (!reviewStatuses.has(decision) || !reviewReason || reviewReason.length > 1000) {
    return res.status(400).json({
      message: "Choose a valid decision and give a reason of up to 1,000 characters.",
    });
  }

  const expectedUpdate = typeof expectedUpdatedAt === "string" ? Date.parse(expectedUpdatedAt) : NaN;
  if (expectedUpdatedAt !== undefined && !Number.isFinite(expectedUpdate)) {
    return res.status(400).json({ message: "Invalid request revision." });
  }

  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const company = await Company.findById(companyId).session(session);

      if (!company) return { status: 404, message: "Company not found." };
      if (company.verificationStatus !== "pending") {
        return { status: 409, message: "This request is no longer pending." };
      }
      if (expectedUpdatedAt !== undefined && company.updatedAt?.getTime() !== expectedUpdate) {
        return { status: 409, message: "The request was updated. Reload it before reviewing." };
      }

      company.verificationStatus = decision;
      company.reviewedBy = req.user._id;
      company.reviewedAt = new Date();
      company.reviewReason = reviewReason;

      if (decision === "verified") {
        company.verifiedLinkedinCompanyUrl = company.linkedinCompanyUrl;

        await CompanyMember.updateOne(
          { companyId: company._id, userId: company.requestedBy },
          { $set: { role: "owner", status: "active" } },
          { upsert: true, runValidators: true, session }
        );
      }

      await company.save({ session });

      return {
        status: 200,
        companyId: company.id,
        verificationStatus: company.verificationStatus,
      };
    });

    if (result.status !== 200) {
      return res.status(result.status).json({ message: result.message });
    }

    return res.json({
      companyId: result.companyId,
      verificationStatus: result.verificationStatus,
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.verifiedLinkedinCompanyUrl) {
      return res.status(409).json({
        message: "That LinkedIn company page is already claimed by another company.",
      });
    }

    console.error("Company review failed", error);
    return res.status(500).json({ message: "Could not save the company review." });
  }
});

module.exports = adminCompanyRouter;
