const mongoose = require("mongoose");

const blogPostSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    body: {
      type: String,
      default: "",
      maxlength: 30_000,
    },
    tags: {
      type: [{ type: String, trim: true, maxlength: 40 }],
      validate: {
        validator: (tags) => tags.length <= 5,
        message: "Add up to five tags.",
      },
    },
    status: {
      type: String,
      enum: ["draft", "published", "deleted"],
      default: "draft",
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 180,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    publishedAt: Date,
    deletedAt: Date,
  },
  { timestamps: true }
);

blogPostSchema.index({ slug: 1 }, { unique: true, sparse: true });
blogPostSchema.index({ authorId: 1, updatedAt: -1, _id: -1 });
blogPostSchema.index({ authorId: 1, status: 1, updatedAt: -1, _id: -1 });
blogPostSchema.index({ status: 1, publishedAt: -1, _id: -1 });

module.exports = mongoose.model("BlogPost", blogPostSchema);
