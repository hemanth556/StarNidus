function httpsUrl(value, limit) {
  if (typeof value !== "string" || value.length > limit || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password && url.href.length <= limit ? url : null;
}

function validText(value, limit) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= limit;
}

function validList(values, limit) {
  return Array.isArray(values) && values.length >= 1 && values.length <= 20 && values.every((value) => validText(value, limit));
}

function validateProjectDetails(input) {
  const { title, problem, solution, techStack, features, body, screenshots, testAccounts = [] } = input ?? {};
  if (!validText(title, 120) || !validText(problem, 2000) || !validText(solution, 2000) || !validText(body, 30000)) {
    return { error: "Enter a title, problem, solution, and project flow and description." };
  }
  if (!validList(techStack, 60) || !validList(features, 300)) {
    return { error: "Add at least one technology and one feature. Use up to 20 entries per list." };
  }
  const github = httpsUrl(input.githubUrl, 500);
  if (!github || github.hostname !== "github.com" || github.port || !/^\/[\w.-]+\/[\w.-]+\/?$/.test(github.pathname)) {
    return { error: "Enter a GitHub repository URL such as https://github.com/owner/repository." };
  }
  const liveUrl = input.liveUrl ? httpsUrl(input.liveUrl, 500) : null;
  if (input.liveUrl && !liveUrl) return { error: "Enter an HTTPS live demo URL." };

  if (!Array.isArray(screenshots) || screenshots.length < 1 || screenshots.length > 12 ||
    !screenshots.every((photo) => httpsUrl(photo?.url, 1000) && validText(photo.alt, 160))) {
    return { error: "Add between 1 and 12 screenshots, each with a description." };
  }

  if (!Array.isArray(testAccounts) || testAccounts.length > 10 || !testAccounts.every((account) =>
    validText(account?.username, 150) && validText(account.password, 200) && account.password.length <= 200 &&
    (account.role === undefined || typeof account.role === "string" && account.role.trim().length <= 60))) {
    return { error: "Enter a username and password for each demo account, or remove the empty account." };
  }
  const roles = testAccounts.map(({ role = "" }) => role.trim().toLowerCase());
  if (roles.length > 1 && (roles.includes("") || new Set(roles).size !== roles.length)) {
    return { error: "Give each demo account a distinct role when adding multiple accounts." };
  }

  return { details: {
    title: title.trim(), problem: problem.trim(), solution: solution.trim(), body,
    techStack: [...new Set(techStack.map((value) => value.trim()))],
    features: [...new Set(features.map((value) => value.trim()))],
    githubUrl: github.href, liveUrl: liveUrl?.href ?? "",
    screenshots: screenshots.map(({ url, alt }) => ({ url, alt: alt.trim() })),
    testAccounts: testAccounts.map(({ role = "", username, password }) => ({ role: role.trim(), username: username.trim(), password })),
  } };
}

module.exports = { validateProjectDetails };
