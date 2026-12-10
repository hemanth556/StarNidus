const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  collaborationId: { type: mongoose.Schema.Types.ObjectId, ref: "Collaboration", required: true },
}, { timestamps: true });

schema.index({ userId: 1, collaborationId: 1 }, { unique: true });
schema.index({ userId: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model("CollaborationSave", schema);
