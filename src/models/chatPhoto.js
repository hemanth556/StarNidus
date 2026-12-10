const mongoose = require("mongoose");

const photo = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, required: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, required: true },
  sequence: { type: Number, required: true },
  contentType: { type: String, required: true },
  bytes: { type: Buffer, required: true },
});

module.exports = mongoose.model("ChatPhoto", photo);
