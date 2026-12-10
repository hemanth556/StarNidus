const mongoose = require("mongoose");

const member = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  role: { type: String, enum: ["owner", "member"], default: "member" },
  joinedSequence: { type: Number, default: 0 },
  readSequence: { type: Number, default: 0 },
}, { _id: false });

const conversation = new mongoose.Schema({
  kind: { type: String, enum: ["direct", "group"], required: true },
  name: { type: String, trim: true, maxlength: 80 },
  directKey: String,
  members: [member],
  messageCount: { type: Number, default: 0 },
  lastMessage: {
    sequence: Number,
    senderId: mongoose.Schema.Types.ObjectId,
    text: String,
    hasPhoto: Boolean,
    createdAt: Date,
  },
  activityAt: { type: Date, default: Date.now, required: true },
}, { timestamps: true });

conversation.index({ directKey: 1 }, { unique: true, sparse: true });
conversation.index({ "members.userId": 1, activityAt: -1, _id: -1 });

module.exports = mongoose.model("ChatConversation", conversation);
