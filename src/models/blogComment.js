const mongoose = require("mongoose");

const blogCommentSchema = new mongoose.Schema({
  postId: { type: mongoose.Schema.Types.ObjectId, ref: "BlogPost", required: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  parentId: { type: mongoose.Schema.Types.ObjectId, ref: "BlogComment", default: null },
  body: { type: String, required: true, trim: true, maxlength: 2000 },
}, { timestamps: true });

blogCommentSchema.index({ postId: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model("BlogComment", blogCommentSchema);
