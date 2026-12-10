const JobApplication = require("../models/jobApplication");
const { sendEmail } = require("../Config/email");
const { renderApplicationDecisionEmail } = require("../Emails/applicationDecisionEmail");

const MAX_ATTEMPTS = 5;
const LEASE_MS = 15 * 60 * 1000;

async function deliverApplicationDecisionEmail(applicationId, emailId) {
  const key = { _id: applicationId, "reviewEmail._id": emailId };
  const application = await JobApplication.findOneAndUpdate(
    {
      ...key,
      "reviewEmail.deliveryStatus": "queued",
      "reviewEmail.nextAttemptAt": { $lte: new Date() },
    },
    {
      $set: { "reviewEmail.nextAttemptAt": new Date(Date.now() + LEASE_MS) },
      $inc: { "reviewEmail.attempts": 1 },
    },
    { returnDocument: "after", timestamps: false }
  )
    .select("applicantId jobId interview reviewEmail")
    .populate({ path: "applicantId", select: "emailId firstName" })
    .populate({ path: "jobId", select: "title companyId", populate: { path: "companyId", select: "legalName" } })
    .lean();

  if (!application) return;

  const claim = { ...key, "reviewEmail.attempts": application.reviewEmail.attempts };
  let delivered = false;
  let retry = false;

  if (application.applicantId?.emailId && application.jobId?.companyId?.legalName) {
    try {
      const delivery = await sendEmail(renderApplicationDecisionEmail({
        recipient: application.applicantId,
        jobTitle: application.jobId.title,
        companyName: application.jobId.companyId.legalName,
        type: application.reviewEmail.type,
        interview: application.interview,
      }));
      delivered = delivery.accepted?.length > 0;
    } catch (error) {
      console.error("Application decision email failed", error.code || error.name);
    }
    retry = !delivered && application.reviewEmail.attempts < MAX_ATTEMPTS;
  }

  if (retry) {
    const delay = 60_000 * 2 ** (application.reviewEmail.attempts - 1);
    await JobApplication.updateOne(claim, {
      $set: { "reviewEmail.nextAttemptAt": new Date(Date.now() + delay) },
    }, { timestamps: false });
    return;
  }

  const deliveryStatus = delivered ? "sent" : "failed";
  const deliveryFields = { "reviewEmail.deliveryStatus": deliveryStatus };
  if (delivered) deliveryFields["reviewEmail.sentAt"] = new Date();
  await JobApplication.updateOne(claim, {
    $set: deliveryFields,
    $unset: { "reviewEmail.nextAttemptAt": 1 },
  }, { timestamps: false });
}

async function sendPendingApplicationDecisionEmails() {
  const pending = await JobApplication.find({
    "reviewEmail.deliveryStatus": "queued",
    "reviewEmail.nextAttemptAt": { $lte: new Date() },
  }).sort({ "reviewEmail.nextAttemptAt": 1 }).limit(10).select("reviewEmail._id").lean();

  for (const application of pending) {
    try {
      await deliverApplicationDecisionEmail(application._id, application.reviewEmail._id);
    } catch (error) {
      console.error("Could not process application email", error.code || error.name);
    }
  }
}

module.exports = { deliverApplicationDecisionEmail, sendPendingApplicationDecisionEmails };
