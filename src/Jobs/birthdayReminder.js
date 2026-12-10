const User = require("../models/user")
const { sendEmail } = require("../Config/email")
const { renderEmail } = require("../Emails/renderEmail")
const { getIndiaDate, isBirthdayOn } = require("../Utils/celebrationDates")

async function findBirthdayRecipients() {
    const today = getIndiaDate(new Date())

    const members = await User.find({
    dob: { $type: "date" },
    birthdayEmailSentYear: { $ne: today.year }
}).select("firstName emailId dob").lean()

    return {
        year: today.year,
        recipients: members.filter(member => isBirthdayOn(member.dob, today))
    }
}

async function sendBirthdayWishes() {
    const { year, recipients } = await findBirthdayRecipients()

    for (const recipient of recipients) {
        try {
            await sendEmail(renderEmail({
                recipient,
                subject: "Happy birthday from StarNidus!",
                intro: "The StarNidus team wishes you a wonderful birthday.",
                nextStep: "We hope the year ahead brings exciting projects and great people to build them with."
            }))

            await User.updateOne(
                { _id: recipient._id },
                { $set: { birthdayEmailSentYear: year } }
            )
        } catch (error) {
            console.error("Birthday wish failed:", error.message)
        }
    }
}

module.exports = { isBirthdayOn, sendBirthdayWishes }
