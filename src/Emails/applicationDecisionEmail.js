const { renderEmail } = require("./renderEmail");

function parseInterviewDetails(value) {
  const { startsAt, timeZone, location } = value ?? {};
  if (
    typeof startsAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(startsAt) ||
    typeof timeZone !== "string" || !timeZone || timeZone.length > 100 ||
    typeof location !== "string" || !location.trim() || location.trim().length > 500
  ) return null;

  const date = new Date(startsAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== startsAt || date <= new Date()) {
    return null;
  }

  try {
    new Intl.DateTimeFormat("en", { timeZone }).format(date);
    return { startsAt: date, timeZone, location: location.trim() };
  } catch {
    return null;
  }
}

function renderApplicationDecisionEmail({ recipient, jobTitle, companyName, type, interview }) {
  if (type === "interview_invited") {
    const { startsAt, timeZone, location } = interview;
    const when = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "full", timeStyle: "short", timeZone,
    }).format(startsAt);

    return renderEmail({
      recipient,
      subject: `Interview invitation for ${jobTitle} at ${companyName}`,
      intro: `${companyName} would like to interview you for the ${jobTitle} role.`,
      nextStep: `Date and time: ${when} (${timeZone})\nLocation or meeting link: ${location}\nYou can also find these details in My Applications.`,
    });
  }

  return renderEmail({
    recipient,
    subject: `Application update for ${jobTitle} at ${companyName}`,
    intro: `Thank you for applying for the ${jobTitle} role at ${companyName} and sharing your work.`,
    nextStep: `${companyName} has decided not to move forward with your application for this role. We appreciate your time and wish you well in your search.`,
  });
}

module.exports = { parseInterviewDetails, renderApplicationDecisionEmail };
