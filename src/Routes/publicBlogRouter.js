const express = require("express");
const mongoose = require("mongoose");
const BlogPost = require("../models/blogPost");
const { optionalUserAuth } = require("../Midleware/userAuth");
const { getBlogEngagement } = require("../Utils/blogEngagement");
const { addBlogPostPreviews, formatBlogPost } = require("../Utils/blogPostPreview");
const { getAuthorConnectionStates } = require("../Utils/connectionState");

const publicBlogRouter = express.Router();
const PAGE_SIZE = 20;
const summaryFields = "title slug tags publishedAt authorId";

publicBlogRouter.get("/", optionalUserAuth, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const page = Number(req.query.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;
  const { authorId } = req.query;

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }
  if (authorId !== undefined && !mongoose.isObjectIdOrHexString(authorId)) {
    return res.status(400).json({ message: "Choose a valid author." });
  }

  try {
    const posts = await BlogPost.find({ status: "published", ...(authorId && { authorId }) })
      .select(`${summaryFields} body`)
      .sort({ publishedAt: -1, _id: -1 })
      .skip(offset)
      .limit(PAGE_SIZE + 1)
      .populate("authorId", "firstName lastName photoUrl")
      .lean();

    const pagePosts = posts.slice(0, PAGE_SIZE);
    const [previews, engagement, connectionStates] = await Promise.all([
      addBlogPostPreviews(pagePosts),
      getBlogEngagement(pagePosts.map((post) => post._id), req.user?._id),
      getAuthorConnectionStates(req.user?._id, pagePosts),
    ]);
    return res.json({
      data: previews.map((post) => ({
        ...formatBlogPost(post),
        engagement: engagement.get(String(post._id)),
        connectionStatus: connectionStates.get(String(post.authorId?._id)),
      })),
      page,
      hasMore: posts.length > PAGE_SIZE,
    });
  } catch (error) {
    console.error("Loading public blogs failed", error);
    return res.status(500).json({ message: "Could not load blogs." });
  }
});

publicBlogRouter.get("/:slug", optionalUserAuth, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const post = await BlogPost.findOne({
      slug: req.params.slug,
      status: "published",
    })
      .select(`${summaryFields} body`)
      .populate("authorId", "firstName lastName")
      .lean();

    if (!post) {
      return res.status(404).json({ message: "Blog post not found." });
    }

    const engagement = await getBlogEngagement([post._id], req.user?._id);
    return res.json({ ...formatBlogPost(post), engagement: engagement.get(String(post._id)) });
  } catch (error) {
    console.error("Loading public blog failed", error);
    return res.status(500).json({ message: "Could not load the blog post." });
  }
});

module.exports = publicBlogRouter;
