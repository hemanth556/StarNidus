const mongoose = require("mongoose");
const BlogReaction = require("./blogReaction");

const schema = new mongoose.Schema({
  ...BlogReaction.schema.obj,
  postId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
}, { timestamps: true });

for (const [fields, options] of BlogReaction.schema.indexes()) schema.index(fields, options);

module.exports = mongoose.model("ProjectReaction", schema);
