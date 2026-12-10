const mongoose = require("mongoose");

const status = ["pending", "accepted", "declined", "withdrawn", "left"];
const historySchema = new mongoose.Schema({
  status: { type: String, enum: status, required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  at: { type: Date, required: true },
}, { _id: false });

const requestSchema = new mongoose.Schema({
  collaborationId: { type: mongoose.Schema.Types.ObjectId, ref: "Collaboration", required: true },
  roleId: { type: mongoose.Schema.Types.ObjectId, required: true },
  applicantId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  note: { type: String, required: true, trim: true, maxlength: 2000 },
  projects: [{ type: mongoose.Schema.Types.ObjectId, ref: "Project" }],
  status: { type: String, enum: status, default: "pending" },
  history: [historySchema],
}, { timestamps: true });

requestSchema.index({ collaborationId: 1, roleId: 1, applicantId: 1 }, { unique: true });
requestSchema.index({ collaborationId: 1, updatedAt: -1, _id: -1 });
requestSchema.index({ applicantId: 1, updatedAt: -1, _id: -1 });

module.exports = mongoose.model("CollaborationRequest", requestSchema);
