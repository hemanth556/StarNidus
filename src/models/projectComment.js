const mongoose = require("mongoose");
const BlogComment = require("./blogComment");

const schema = new mongoose.Schema({
  ...BlogComment.schema.obj,
  postId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  parentId: { type: mongoose.Schema.Types.ObjectId, ref: "ProjectComment", default: null },
}, { timestamps: true });

for (const [fields, options] of BlogComment.schema.indexes()) schema.index(fields, options);

module.exports = mongoose.model("ProjectComment", schema);
