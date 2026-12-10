const User = require("../models/user")
const { sendEmail } = require("../Config/email")
const { renderEmail } = require("../Emails/renderEmail")
const { getIndiaDate, getAnniversaryYears } = require("../Utils/celebrationDates")

async function sendAnniversaryWishes() {
    const now = new Date()
    const { year } = getIndiaDate(now)

    const members = User.find({
        createdAt: { $type: "date" },
        anniversaryEmailSentYear: { $ne: year }
    }).select("firstName emailId createdAt").lean().cursor()

    for await (const recipient of members) {
        try {
            const years = getAnniversaryYears(recipient.createdAt, now)
            if (years === 0) continue

            const label = years === 1 ? "year" : "years"

            await sendEmail(renderEmail({
                recipient,
                subject: `You've completed ${years} ${label} on StarNidus`,
                intro: `Happy StarNidus anniversary! You've been with us for ${years} ${label}.`,
                nextStep: "Thank you for being part of the StarNidus community."
            }))

            await User.updateOne(
                { _id: recipient._id },
                { $set: { anniversaryEmailSentYear: year } }
            )
        } catch (error) {
            console.error("Anniversary wish failed:", error.message)
        }
    }
}

module.exports = { getAnniversaryYears, sendAnniversaryWishes }
