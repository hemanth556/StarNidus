const nodemailer = require("nodemailer")

async function sendEmail({ to, subject, text, html }) {
    const gmailUser = process.env.GMAIL_USER

    const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
            user: gmailUser,
            pass: process.env.GMAIL_APP_PASSWORD
        }
    })

    return transporter.sendMail({
        from: { name: "StarNidus", address: gmailUser },
        to,
        subject,
        text,
        html
    })
}

module.exports = { sendEmail }
