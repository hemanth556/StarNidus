const mongoose = require("mongoose");

const { ObjectId } = mongoose.Schema.Types;

const requirementSchema = new mongoose.Schema({
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 300,
  },
});

const jobSchema = new mongoose.Schema(
  {
    companyId: { type: ObjectId, ref: "Company", required: true },
    createdBy: { type: ObjectId, ref: "user", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    workArrangement: {
      type: String,
      enum: ["remote", "hybrid", "on_site"],
      required: true,
    },
    location: { type: String, trim: true, maxlength: 160 },
    requirements: {
      type: [requirementSchema],
      validate: {
        validator: (items) => items.length >= 1 && items.length <= 10,
        message: "Add between 1 and 10 job requirements.",
      },
    },
    status: {
      type: String,
      enum: ["draft", "published", "closed"],
      default: "draft",
    },
    publishedAt: { type: Date },
    closedAt: { type: Date },
  },
  { timestamps: true }
);

jobSchema.index({ companyId: 1, createdAt: -1 });
jobSchema.index({ status: 1, publishedAt: -1, _id: -1 });
jobSchema.index({ status: 1, workArrangement: 1, publishedAt: -1, _id: -1 });

module.exports = mongoose.model("Job", jobSchema);
