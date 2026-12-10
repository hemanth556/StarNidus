const mongoose = require("mongoose");

const blogReactionSchema = new mongoose.Schema({
  postId: { type: mongoose.Schema.Types.ObjectId, ref: "BlogPost", required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  kind: { type: String, enum: ["like", "save"], required: true },
}, { timestamps: true });

blogReactionSchema.index({ postId: 1, kind: 1, userId: 1 }, { unique: true });
blogReactionSchema.index({ userId: 1, kind: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model("BlogReaction", blogReactionSchema);
