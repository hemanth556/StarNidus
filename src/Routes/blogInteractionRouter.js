const express = require("express");
const mongoose = require("mongoose");
const BlogPost = require("../models/blogPost");
const BlogReaction = require("../models/blogReaction");
const BlogComment = require("../models/blogComment");
const { getBlogEngagement } = require("../Utils/blogEngagement");
const { addBlogPostPreviews, formatBlogPost } = require("../Utils/blogPostPreview");
const { getAuthorConnectionStates } = require("../Utils/connectionState");

const PAGE_SIZE = 20;
const authorFields = "firstName lastName";

function getPage(query) {
  const page = Number(query.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;
  return Number.isSafeInteger(page) && page >= 1 && Number.isSafeInteger(offset) ? { page, offset } : null;
}

function authorName(user) {
  return user && [user.firstName, user.lastName].filter(Boolean).join(" ");
}

function formatComment(comment, postAuthorId) {
  return {
    commentId: comment._id,
    authorName: authorName(comment.authorId),
    isPostAuthor: comment.authorId != null && String(comment.authorId._id) === String(postAuthorId),
    body: comment.body,
    createdAt: comment.createdAt,
    parentId: comment.parentId?._id ?? null,
    replyTo: authorName(comment.parentId?.authorId) ?? null,
  };
}

function createContentInteractions({ Post, Reaction, Comment, summaryFields = { title: 1, body: 1, tags: 1, slug: 1, publishedAt: 1, authorId: 1 }, makePreviews = addBlogPostPreviews, formatPost = formatBlogPost }) {
  const publicComments = express.Router();
  const interactions = express.Router();

  async function requirePublishedPost(req, res, next) {
    const { postId } = req.params;
    if (!mongoose.isObjectIdOrHexString(postId)) return res.status(404).json({ message: "Post not found." });
    const post = await Post.findOne({ _id: postId, status: "published" }).select("authorId").lean();
    if (!post) return res.status(404).json({ message: "Post not found." });

    req.interactionPost = post;
    return next();
  }

  publicComments.get("/:postId/comments", requirePublishedPost, async (req, res) => {
    const pagination = getPage(req.query);
    if (!pagination) return res.status(400).json({ message: "Enter a valid page number." });

    const comments = await Comment.find({ postId: req.interactionPost._id })
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.offset)
      .limit(PAGE_SIZE + 1)
      .populate("authorId", authorFields)
      .populate({ path: "parentId", select: "authorId", populate: { path: "authorId", select: authorFields } })
      .lean();

    return res.json({
      data: comments.slice(0, PAGE_SIZE).map((comment) => formatComment(comment, req.interactionPost.authorId)),
      page: pagination.page,
      hasMore: comments.length > PAGE_SIZE,
    });
  });

  interactions.post("/:postId/comments", requirePublishedPost, async (req, res) => {
    const { body, parentId } = req.body ?? {};
    if (typeof body !== "string" || !body.trim() || body.trim().length > 2000) {
      return res.status(400).json({ message: "Write a comment between 1 and 2,000 characters." });
    }

    const postId = req.interactionPost._id;
    if (parentId != null) {
      if (!mongoose.isObjectIdOrHexString(parentId) || !await Comment.exists({ _id: parentId, postId, parentId: null })) {
        return res.status(400).json({ message: "Choose a comment from this post to reply to." });
      }
    }

    const comment = await Comment.create({ postId, authorId: req.user._id, body, parentId: parentId ?? null });
    return res.status(201).json({ commentId: comment._id });
  });

  async function changeReaction(req, res) {
    const kind = req.params.kind;
    if (kind !== "like" && kind !== "save") return res.status(404).json({ message: "Action not found." });

    const postId = req.interactionPost._id;
    const filter = { postId, userId: req.user._id, kind };
    if (req.method === "PUT") {
      try {
        await Reaction.updateOne(filter, { $setOnInsert: filter }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    } else {
      await Reaction.deleteOne(filter);
    }

    const engagement = await getBlogEngagement([postId], req.user._id, Reaction);
    return res.json(engagement.get(String(postId)));
  }

  interactions.route("/:postId/reactions/:kind")
    .put(requirePublishedPost, changeReaction)
    .delete(requirePublishedPost, changeReaction);

  interactions.get("/me/saved", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const pagination = getPage(req.query);
    if (!pagination) return res.status(400).json({ message: "Enter a valid page number." });

    const posts = await Reaction.aggregate([
      { $match: { userId: req.user._id, kind: "save" } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $lookup: { from: Post.collection.name, localField: "postId", foreignField: "_id", as: "post" } },
      { $unwind: "$post" },
      { $match: { "post.status": "published" } },
      { $skip: pagination.offset },
      { $limit: PAGE_SIZE + 1 },
      { $replaceWith: "$post" },
      { $project: summaryFields },
    ]);

    const visiblePosts = await Post.populate(posts.slice(0, PAGE_SIZE), { path: "authorId", select: "firstName lastName photoUrl" });
    const [previews, engagement, connectionStates] = await Promise.all([
      makePreviews(visiblePosts),
      getBlogEngagement(visiblePosts.map((post) => post._id), req.user._id, Reaction),
      getAuthorConnectionStates(req.user._id, visiblePosts),
    ]);

    return res.json({
      data: previews.map((post) => ({
        ...formatPost(post),
        engagement: engagement.get(String(post._id)),
        connectionStatus: connectionStates.get(String(post.authorId?._id)),
      })),
      page: pagination.page,
      hasMore: posts.length > PAGE_SIZE,
    });
  });

  return { interactions, publicComments };
}

const { interactions: blogInteractions, publicComments: publicBlogComments } = createContentInteractions({ Post: BlogPost, Reaction: BlogReaction, Comment: BlogComment });

module.exports = { blogInteractions, publicBlogComments, createContentInteractions };
