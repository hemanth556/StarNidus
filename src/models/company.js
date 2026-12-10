const mongoose = require("mongoose");
const validator = require("validator");

function isWebsiteUrl(value) {
  try {
    const url = new URL(value);

    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      validator.isFQDN(url.hostname)
    );
  } catch {
    return false;
  }
}

function isLinkedInCompanyUrl(value) {
  if (!isWebsiteUrl(value)) return false;

  const url = new URL(value);

  return (
    url.protocol === "https:" &&
    ["linkedin.com", "www.linkedin.com"].includes(url.hostname) &&
    /^\/company\/[a-z0-9-]+\/?$/i.test(url.pathname)
  );
}

const companySchema = new mongoose.Schema(
  {
    legalName: { type: String, required: true, trim: true, maxlength: 160 },
    websiteUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
      validate: [isWebsiteUrl, "Enter a valid company website URL."],
    },
    linkedinCompanyUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
      validate: [isLinkedInCompanyUrl, "Enter a LinkedIn company page URL."],
    },
    verifiedLinkedinCompanyUrl: { type: String, select: false },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true,
    },
    requesterWorkEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      validate: [validator.isEmail, "Enter a valid work email address."],
    },
    requesterTitle: { type: String, required: true, trim: true, maxlength: 100 },
    verificationStatus: {
      type: String,
      enum: ["pending", "changes_requested", "verified", "rejected", "suspended"],
      default: "pending",
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    reviewedAt: { type: Date },
    reviewReason: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

companySchema.index({ verificationStatus: 1, createdAt: 1 });
companySchema.index({ requestedBy: 1, updatedAt: -1, _id: -1 });

companySchema.pre("validate", function normalizeLinkedInCompanyUrl() {
  if (!isLinkedInCompanyUrl(this.linkedinCompanyUrl)) return;

  const { pathname } = new URL(this.linkedinCompanyUrl);
  const companyPath = pathname.replace(/\/$/, "").toLowerCase();

  this.linkedinCompanyUrl = `https://www.linkedin.com${companyPath}`;
});

companySchema.index(
  { requestedBy: 1, linkedinCompanyUrl: 1 },
  { unique: true }
);
companySchema.index(
  { verifiedLinkedinCompanyUrl: 1 },
  { unique: true, sparse: true }
);
module.exports = mongoose.model("Company", companySchema);
