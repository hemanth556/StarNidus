const { renderEmail } = require("./renderEmail")

function welcomeEmail(recipient) {
    return renderEmail({
        recipient,
        subject: "Your StarNidus account is ready",
        intro: "Your StarNidus account was created successfully.",
        nextStep: "Complete your profile to start connecting with other developers."
    })
}

module.exports = { welcomeEmail }
