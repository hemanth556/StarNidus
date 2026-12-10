const express = require("express");
const BlogPost = require("../models/blogPost");
const mongoose = require("mongoose");
const { createImageUpload } = require("../Midleware/contentImageUpload");
const { addBlogPostPreviews } = require("../Utils/blogPostPreview");

const blogRouter = express.Router();

blogRouter.post("/images", createImageUpload("blog-images"));

blogRouter.post("/", async (req, res) => {
  const { title, body = "", tags = [] } = req.body ?? {};

  if (
    typeof title !== "string" ||
    typeof body !== "string" ||
    !Array.isArray(tags) ||
    !tags.every((tag) => typeof tag === "string")
  ) {
    return res.status(400).json({ message: "Check the post title, body, and tags." });
  }

  try {
    const post = await BlogPost.create({
      authorId: req.user._id,
      title,
      body,
      tags,
    });

    return res.status(201).json({
      postId: post.id,
      title: post.title,
      status: post.status,
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const errors = Object.fromEntries(
        Object.entries(error.errors).map(([field, issue]) => [field, issue.message])
      );

      return res.status(400).json({ message: "Check the post details.", errors });
    }

    console.error("Creating blog draft failed", error);
    return res.status(500).json({ message: "Could not save your draft." });
  }
});

blogRouter.get("/me/posts", async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const { status } = req.query;
  const limit = 20;
  const offset = (page - 1) * limit;

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }
  if (status !== undefined && !["draft", "published"].includes(status)) {
    return res.status(400).json({ message: "Choose draft or published posts." });
  }

  const filter = { authorId: req.user._id, status: status ?? { $in: ["draft", "published"] } };

  try {
    const posts = await BlogPost.find(filter)
      .select("title body status slug tags updatedAt publishedAt")
      .sort({ updatedAt: -1, _id: -1 })
      .skip(offset)
      .limit(limit + 1)
      .lean();

    return res.json({
      data: await addBlogPostPreviews(posts.slice(0, limit)),
      page,
      hasMore: posts.length > limit,
    });
  } catch (error) {
    console.error("Loading my posts failed", error);
    return res.status(500).json({ message: "Could not load your posts." });
  }
});

blogRouter.get("/me/posts/:postId", async (req, res) => {
  const { postId } = req.params;

  if (!mongoose.isObjectIdOrHexString(postId)) {
    return res.status(404).json({ message: "Post not found." });
  }

  try {
    const post = await BlogPost.findOne({
      _id: postId,
      authorId: req.user._id,
      status: { $in: ["draft", "published"] },
    })
      .select("title body tags status slug updatedAt")
      .lean();

    if (!post) {
      return res.status(404).json({ message: "Post not found." });
    }

    return res.json(post);
  } catch (error) {
    console.error("Loading blog post failed", error);
    return res.status(500).json({ message: "Could not load your post." });
  }
});

blogRouter.patch("/me/posts/:postId", async (req, res) => {
  const { postId } = req.params;
  const { title, body, tags, expectedUpdatedAt } = req.body ?? {};

  if (!mongoose.isObjectIdOrHexString(postId)) {
    return res.status(404).json({ message: "Post not found." });
  }

  if (
    typeof title !== "string" ||
    typeof body !== "string" ||
    !Array.isArray(tags) ||
    !tags.every((tag) => typeof tag === "string")
  ) {
    return res.status(400).json({ message: "Check the post title, body, and tags." });
  }

  const revision = new Date(
    typeof expectedUpdatedAt === "string" ? expectedUpdatedAt : NaN
  );

  if (Number.isNaN(revision.getTime())) {
    return res.status(400).json({ message: "Reopen the draft to get its latest version." });
  }

  const ownerFilter = { _id: postId, authorId: req.user._id };

  try {
    const post = await BlogPost.findOneAndUpdate(
      { ...ownerFilter, status: "draft", updatedAt: revision },
      { $set: { title, body, tags } },
      { returnDocument: "after", runValidators: true }
    )
      .select("title body tags status updatedAt")
      .lean();

    if (post) return res.json(post);

    const existing = await BlogPost.findOne({ ...ownerFilter, status: { $in: ["draft", "published"] } }).select("status").lean();

    if (!existing) {
      return res.status(404).json({ message: "Post not found." });
    }

    return res.status(409).json({
      message: existing.status === "draft"
        ? "This draft changed. Reopen it before saving your edits."
        : "Only drafts can be edited in this flow.",
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const errors = Object.fromEntries(
        Object.entries(error.errors).map(([field, issue]) => [field, issue.message])
      );

      return res.status(400).json({ message: "Check the post details.", errors });
    }

    console.error("Saving blog draft failed", error);
    return res.status(500).json({ message: "Could not save your draft." });
  }
});

function makeBlogSlug(title) {
  return title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 120)
    .replace(/^-+|-+$/g, "") || "post";
}

blogRouter.patch("/me/posts/:postId/publish", async (req, res) => {
  const { postId } = req.params;
  const { draft, expectedUpdatedAt } = req.body ?? {};

  if (!mongoose.isObjectIdOrHexString(postId)) {
    return res.status(404).json({ message: "Post not found." });
  }

  let revision;
  if (draft !== undefined || expectedUpdatedAt !== undefined) {
    if (
      typeof draft?.title !== "string" ||
      typeof draft.body !== "string" ||
      !Array.isArray(draft.tags) ||
      !draft.tags.every((tag) => typeof tag === "string")
    ) {
      return res.status(400).json({ message: "Check the post title, body, and tags." });
    }

    revision = new Date(typeof expectedUpdatedAt === "string" ? expectedUpdatedAt : NaN);
    if (Number.isNaN(revision.getTime())) {
      return res.status(400).json({ message: "Reopen the draft to get its latest version." });
    }
  }

  const ownerFilter = { _id: postId, authorId: req.user._id };

  try {
    const post = await BlogPost.findOne({ ...ownerFilter, status: { $in: ["draft", "published"] } })
      .select("title body tags status slug publishedAt updatedAt")
      .lean();

    if (!post) {
      return res.status(404).json({ message: "Post not found." });
    }

    if (post.status === "published") {
      const sameContent = !draft || (
        post.title === draft.title.trim() &&
        post.body === draft.body &&
        JSON.stringify(post.tags ?? []) === JSON.stringify(draft.tags.map((tag) => tag.trim()))
      );
      if (!sameContent) {
        return res.status(409).json({ message: "This post was already published with different content. Open it from Published." });
      }

      return res.json({
        postId: post._id,
        slug: post.slug,
        status: post.status,
        publishedAt: post.publishedAt,
      });
    }

    if (revision && post.updatedAt?.getTime() !== revision.getTime()) {
      return res.status(409).json({ message: "This post changed. Reopen it before publishing." });
    }

    const { title, body } = draft ?? post;
    if (!body?.trim()) {
      return res.status(400).json({ message: "Write something before publishing." });
    }

    const baseSlug = makeBlogSlug(title);
    const publishedAt = new Date();
    const edits = draft ? { title, body, tags: draft.tags } : {};
    const publishWithSlug = (slug) =>
      BlogPost.findOneAndUpdate(
        { ...ownerFilter, status: "draft", updatedAt: post.updatedAt },
        { $set: { ...edits, status: "published", slug, publishedAt } },
        { returnDocument: "after", runValidators: true }
      )
        .select("slug status publishedAt")
        .lean();

    let published;
    try {
      published = await publishWithSlug(baseSlug);
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.slug) throw error;
      published = await publishWithSlug(`${baseSlug}-${post._id}`);
    }

    if (!published) {
      return res.status(409).json({
        message: "This post changed. Reopen it before publishing.",
      });
    }

    return res.json({
      postId: published._id,
      slug: published.slug,
      status: published.status,
      publishedAt: published.publishedAt,
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: "Check the post details before publishing." });
    }
    console.error("Publishing blog post failed", error);
    return res.status(500).json({ message: "Could not publish your post." });
  }
});

blogRouter.delete("/me/posts/:postId", async (req, res) => {
  const { postId } = req.params;
  if (!mongoose.isObjectIdOrHexString(postId)) return res.status(404).json({ message: "Post not found." });

  const ownerFilter = { _id: postId, authorId: req.user._id };
  const result = await BlogPost.updateOne(
    { ...ownerFilter, status: { $in: ["draft", "published"] } },
    { $set: { status: "deleted", deletedAt: new Date() } }
  );

  if (!result.matchedCount && !await BlogPost.exists({ ...ownerFilter, status: "deleted" })) {
    return res.status(404).json({ message: "Post not found." });
  }
  return res.status(204).end();
});


module.exports = blogRouter;
