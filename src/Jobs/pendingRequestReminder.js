const ConnectionRequest = require("../models/connectionRequest")
const User = require("../models/user")
const { sendEmail } = require("../Config/email")
const { renderEmail } = require("../Emails/renderEmail")


async function findPendingReminderGroups() {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000)

    return ConnectionRequest.aggregate([
        {
            $match: {
                status: "interested",
                createdAt: { $lte: cutoff },
                reminderSentAt: null
            }
        },
        {
            $group: {
                _id: "$toUserId",
                requestIds: { $push: "$_id" }
            }
        }
    ])
}


async function sendPendingRequestReminders() {
    const groups = await findPendingReminderGroups()

    for (const { _id: recipientId, requestIds } of groups) {
        try {
            const recipient = await User.findById(recipientId)
                .select("emailId firstName")

            if (!recipient?.emailId) continue

            const pendingIds = await ConnectionRequest.distinct("_id", {
                _id: { $in: requestIds },
                status: "interested",
                reminderSentAt: null
            })

            if (pendingIds.length === 0) continue

            const count = pendingIds.length
            const label = count === 1 ? "request" : "requests"

            await sendEmail(renderEmail({
                recipient,
                subject: "Pending connection requests on StarNidus",
                intro: `You have ${count} pending connection ${label}.`,
                nextStep: "Open Requests in StarNidus to review them."
            }))

            await ConnectionRequest.updateMany(
                { _id: { $in: pendingIds }, reminderSentAt: null },
                { $set: { reminderSentAt: new Date() } }
            )
        } catch (error) {
            console.error("Pending request reminder failed:", error.message)
        }
    }
}

module.exports = { sendPendingRequestReminders }

