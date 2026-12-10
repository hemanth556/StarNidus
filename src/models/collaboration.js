const mongoose = require("mongoose");

const text = (maxlength) => ({ type: String, required: true, trim: true, maxlength });
const roleSchema = new mongoose.Schema({
  title: text(100),
  responsibilities: text(1500),
  skills: [String],
  capacity: { type: Number, required: true, min: 1, max: 50, validate: Number.isInteger },
  filled: { type: Number, default: 0, min: 0, validate: Number.isInteger },
  closed: { type: Boolean, default: false },
});

const collaborationSchema = new mongoose.Schema({
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project" },
  title: text(120),
  description: text(4000),
  roles: { type: [roleSchema], validate: (roles) => roles.length >= 1 && roles.length <= 10 },
}, { timestamps: true });

collaborationSchema.index({ createdAt: -1, _id: -1 });
collaborationSchema.index({ authorId: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model("Collaboration", collaborationSchema);
