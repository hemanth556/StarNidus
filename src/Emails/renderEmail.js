function escapeHtml(value) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function renderEmail({ recipient, subject, intro, nextStep }) {
    const name = recipient.firstName?.trim()
    const greeting = name ? `Hello ${name},` : "Hello,"
    const htmlSubject = escapeHtml(subject)

    return {
        to: recipient.emailId,
        subject,
        text: `${subject}\n\n${greeting}\n\n${intro}\n\n${nextStep}\n\nThe StarNidus team`,
        html: `<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${htmlSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#080c16;color:#f4f7ff;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#080c16">
        <tr>
            <td align="center" style="padding:36px 16px;">
                <!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#111827" style="max-width:560px;border:1px solid #2b3954;border-top:3px solid #56c8ff;border-radius:16px;">
                    <tr>
                        <td align="center" style="padding:32px 28px 22px;">
                            <p style="margin:0;color:#e4efff;font-size:17px;font-weight:bold;letter-spacing:1px;">StarNidus</p>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:12px 30px 30px;">
                            <h1 style="margin:0 0 24px;color:#f4f7ff;font-size:34px;line-height:1.15;font-weight:bold;">${htmlSubject}</h1>
                            <p style="margin:0 0 12px;color:#e4efff;font-size:16px;line-height:1.6;">${escapeHtml(greeting)}</p>
                            <p style="margin:0 0 24px;color:#c4d0e5;font-size:16px;line-height:1.65;">${escapeHtml(intro)}</p>
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#18243a" style="border-left:3px solid #56c8ff;border-radius:4px;">
                                <tr>
                                    <td style="padding:16px 18px;color:#e4efff;font-size:15px;line-height:1.6;">${escapeHtml(nextStep).replace(/\r?\n/g, "<br />")}</td>
                                </tr>
                            </table>
                            <p style="margin:26px 0 0;color:#c4d0e5;font-size:14px;line-height:1.5;">The StarNidus team</p>
                        </td>
                    </tr>
                </table>
                <!--[if mso]></td></tr></table><![endif]-->
            </td>
        </tr>
    </table>
</body>
</html>`
    }
}

module.exports = { renderEmail }
