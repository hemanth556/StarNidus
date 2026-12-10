function isPlatformAdmin(userId) {
  const adminIds = (process.env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  return userId != null && adminIds.includes(String(userId));
}

function adminAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: "Sign in required." });
  }

  if (!isPlatformAdmin(req.user._id)) {
    return res.status(403).json({ message: "Admin access required." });
  }

  return next();
}

module.exports = { adminAuth, isPlatformAdmin };
