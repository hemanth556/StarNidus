const mongoose = require("mongoose");
const validator = require("validator");

const { ObjectId } = mongoose.Schema.Types;

const projectUrlField = {
  type: String,
  trim: true,
  maxlength: 500,
  validate: {
    validator: (value) => validator.isURL(value, {
      protocols: ["http", "https"], require_protocol: true, disallow_auth: true,
    }),
    message: "Enter a project URL starting with http:// or https://.",
  },
};
const contributionField = { type: String, trim: true, maxlength: 2000 };

const evidenceRequirementSchema = new mongoose.Schema({
  requirementId: { type: ObjectId, required: true },
  description: { type: String, required: true, trim: true, maxlength: 300 },
}, { _id: false });

const projectEvidenceSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  projectUrl: { ...projectUrlField, required: true },
  portfolioProjectId: { type: ObjectId, ref: "Project" },
  liveUrl: projectUrlField,
  contribution: { ...contributionField, required: true },
  requirements: {
    type: [evidenceRequirementSchema],
    validate: {
      validator: (items) => items.length >= 1 && items.length <= 10,
      message: "Select at least one job requirement for each project.",
    },
  },
});

function needsLegacyEvidence() {
  return !this.projects?.length;
}

const interviewSchema = new mongoose.Schema({
  startsAt: { type: Date, required: true },
  timeZone: { type: String, required: true, maxlength: 100 },
  location: { type: String, required: true, trim: true, maxlength: 500 },
}, { _id: false });

const reviewEmailSchema = new mongoose.Schema({
  type: { type: String, enum: ["interview_invited", "declined"], required: true },
  deliveryStatus: { type: String, enum: ["queued", "sent", "failed"], required: true },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: Date,
  sentAt: Date,
});

const jobApplicationSchema = new mongoose.Schema(
  {
    jobId: { type: ObjectId, ref: "Job", required: true },
    applicantId: { type: ObjectId, ref: "user", required: true },
    requirementId: { type: ObjectId, required: needsLegacyEvidence },
    requirementDescription: { type: String, trim: true, maxlength: 300 },
    projectUrl: { ...projectUrlField, required: needsLegacyEvidence },
    contribution: { ...contributionField, required: needsLegacyEvidence },
    projects: {
      type: [projectEvidenceSchema],
      default: undefined,
      validate: {
        validator: (items) => items.length >= 1 && items.length <= 3,
        message: "Attach between one and three projects.",
      },
    },
    status: {
      type: String,
      enum: ["submitted", "in_review", "interview_invited", "declined"],
      default: "submitted",
    },
    statusChangedAt: Date,
    statusChangedBy: { type: ObjectId, ref: "user" },
    shortlistedAt: Date,
    interview: interviewSchema,
    reviewEmail: reviewEmailSchema,
  },
  { timestamps: true }
);

jobApplicationSchema.index({ jobId: 1, applicantId: 1 }, { unique: true });
jobApplicationSchema.index({ applicantId: 1, createdAt: -1, _id: -1 });
jobApplicationSchema.index({ jobId: 1, createdAt: -1, _id: -1 });
jobApplicationSchema.index({ "reviewEmail.nextAttemptAt": 1 }, {
  partialFilterExpression: { "reviewEmail.deliveryStatus": "queued" },
});

module.exports = mongoose.model("JobApplication", jobApplicationSchema);
