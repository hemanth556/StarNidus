const mongoose = require("mongoose");

const text = (maxlength) => ({ type: String, required: true, trim: true, maxlength });
const screenshotSchema = new mongoose.Schema({ url: text(1000), alt: text(160) }, { _id: false });
const testAccountSchema = new mongoose.Schema({
  role: { type: String, default: "", maxlength: 60 },
  username: text(150),
  password: { type: String, required: true, maxlength: 200 },
}, { _id: false });

const schema = new mongoose.Schema({
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  title: text(120),
  problem: text(2000),
  solution: text(2000),
  techStack: { type: [String], validate: (items) => items.length >= 1 && items.length <= 20 },
  features: { type: [String], validate: (items) => items.length >= 1 && items.length <= 20 },
  body: text(30000),
  githubUrl: text(500),
  liveUrl: { type: String, default: "", maxlength: 500 },
  screenshots: { type: [screenshotSchema], validate: (items) => items.length >= 1 && items.length <= 12 },
  testAccounts: { type: [testAccountSchema], select: false },
  status: { type: String, enum: ["draft", "published", "deleted"], default: "draft" },
  publishedAt: Date,
  deletedAt: Date,
}, { timestamps: true });

schema.index({ authorId: 1, status: 1, updatedAt: -1, _id: -1 });
schema.index({ status: 1, publishedAt: -1, _id: -1 });

module.exports = mongoose.model("Project", schema);
