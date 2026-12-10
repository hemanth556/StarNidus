const mongoose = require("mongoose");

const message = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, required: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, required: true },
  sequence: { type: Number, required: true },
  clientId: { type: String, required: true },
  text: { type: String, default: "", maxlength: 4000 },
  hasPhoto: { type: Boolean, default: false },
}, { timestamps: true });

message.index({ conversationId: 1, sequence: 1 }, { unique: true });
message.index({ conversationId: 1, senderId: 1, clientId: 1 }, { unique: true });

module.exports = mongoose.model("ChatMessage", message);
