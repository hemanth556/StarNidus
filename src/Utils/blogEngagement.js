const BlogReaction = require("../models/blogReaction");

async function getBlogEngagement(postIds, userId, Reaction = BlogReaction) {
  const result = new Map(postIds.map((id) => [String(id), { likeCount: 0, liked: false, saved: false }]));
  if (!postIds.length) return result;

  const [counts, viewerReactions] = await Promise.all([
    Reaction.aggregate([
      { $match: { postId: { $in: postIds }, kind: "like" } },
      { $group: { _id: "$postId", count: { $sum: 1 } } },
    ]),
    userId ? Reaction.find({ postId: { $in: postIds }, userId }).select("postId kind").lean() : [],
  ]);

  for (const { _id, count } of counts) result.get(String(_id)).likeCount = count;
  for (const { postId, kind } of viewerReactions) {
    const engagement = result.get(String(postId));
    if (kind === "like") engagement.liked = true;
    if (kind === "save") engagement.saved = true;
  }
  return result;
}

module.exports = { getBlogEngagement };
