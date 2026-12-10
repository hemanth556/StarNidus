const express = require("express")
const mongoose = require("mongoose")
const ConnectionRequest = require("../models/connectionRequest")
const User = require("../models/user")
const { sendEmail } = require("../Config/email")
const { renderEmail } = require("../Emails/renderEmail")
const { connectionState, getConnectionState, relationshipFilter } = require("../Utils/connectionState")
 

const connectionRoute = express.Router()



// A developer can send a request after previously passing on the same profile.
connectionRoute.post("/send/:status/:id", async (req, res) => {
  const sender = req.user._id;
  const { status, id } = req.params;
  if (!["ignored", "interested"].includes(status) || !mongoose.isObjectIdOrHexString(id)) {
    return res.status(400).json({ message: "Choose a valid developer and request action." });
  }

  const recipientId = new mongoose.Types.ObjectId(id);
  if (recipientId.equals(sender)) return res.status(400).json({ message: "Choose another developer to connect with." });

  async function reportExisting(state) {
    const current = state ?? await getConnectionState(sender, recipientId);
    if (current === "request_sent" && status === "interested") {
      return res.json({ message: "Connection request already sent.", connectionStatus: current });
    }
    return res.status(409).json({ message: "This connection has already been handled.", connectionStatus: current });
  }

  try {
    const [recipient, existing] = await Promise.all([
      User.findById(recipientId).select("firstName emailId").lean(),
      ConnectionRequest.find(relationshipFilter(sender, recipientId)).lean(),
    ]);
    if (!recipient) return res.status(404).json({ message: "Developer not found." });

    const state = connectionState(existing, sender);
    if (state !== "none" || (status === "ignored" && existing.length)) return await reportExisting(state);

    const pairKey = [String(sender), String(recipientId)].sort().join(":");
    const fields = { fromUserId: sender, toUserId: recipientId, status, pairKey };
    const previousPass = existing.find((row) => row.pairKey === pairKey)
      ?? existing.find(({ fromUserId }) => String(fromUserId) === String(sender))
      ?? existing[0];
    const sentAt = new Date();
    const request = previousPass
      ? await ConnectionRequest.findOneAndUpdate(
        { _id: previousPass._id, status: "ignored" },
        { $set: { ...fields, createdAt: sentAt, updatedAt: sentAt, reminderSentAt: null } },
        { returnDocument: "after", timestamps: false, overwriteImmutable: true }
      )
      : await ConnectionRequest.create(fields);
    if (!request) return await reportExisting();

    res.json({
      message: status === "interested" ? "Connection request sent." : "Developer passed.",
      connectionStatus: status === "interested" ? "request_sent" : "none",
      data: request,
    });

    if (status === "interested") {
      try {
        await sendEmail(renderEmail({
          recipient,
          subject: "New connection request on StarNidus",
          intro: `${req.user.firstName} sent you a connection request on StarNidus.`,
          nextStep: "Open Requests in StarNidus to review it.",
        }));
      } catch (error) {
        console.error("New connection request email failed:", error.message);
      }
    }
  } catch (error) {
    if (error.code === 11000) return reportExisting();
    console.error("Sending connection request failed", error);
    return res.status(500).json({ message: "Could not send the connection request." });
  }
});



//accept or reject the the connection

connectionRoute.post("/received/:status/:id", async (req, res) => {
  try {
    const userId = req.user._id
    const { status, id } = req.params

    if (!status || !id) {
      return res.status(400).send("invalid request")
    }

    const newStatus = status.toLowerCase()
    const allowedStatus = ["accepted", "rejected"]

    if (!allowedStatus.includes(newStatus)) {
      return res.status(400).send("status invalid")
    }

    // ✅ check connection belongs to logged-in user
    const connection = await ConnectionRequest.findOne({
      _id: id,
      toUserId: userId
    })

    if (!connection) {
      return res.status(400).send("invalid connection request")
    }

    // ✅ allow only if still pending/interested
    if (connection.status !== "interested") {
      return res.status(400).send("request already handled")
    }

    // ✅ safe update
    const updatedRes = await ConnectionRequest.findOneAndUpdate(
      { _id: id, toUserId: userId, status: "interested" },
      { status: newStatus },
      { returnDocument: "after" }
    )

    if (!updatedRes) {
      return res.status(400).send("request already handled")
    }

    res.status(200).json({
      message: "connection " + newStatus + " successfully",
      data: updatedRes
    })

    if (newStatus === "accepted") {
      try {
        const requester = await User.findById(updatedRes.fromUserId).select("emailId firstName")
        if (requester) {
          await sendEmail(renderEmail({
            recipient: requester,
            subject: "Your StarNidus connection request was accepted",
            intro: `${req.user.firstName} accepted your connection request on StarNidus.`,
            nextStep: "Open Connections in StarNidus to see your new connection."
          }))
        }
      } catch (error) {
        console.error("Connection accepted email failed:", error.message)
      }
    }

  } catch (error) {
    res.status(500).send("ERROR : " + error.message)
  }
})






module.exports=connectionRoute
