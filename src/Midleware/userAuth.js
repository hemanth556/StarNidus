const jwt = require("jsonwebtoken")
const mongoose = require("mongoose")
const User = require("../models/user")

async function readSessionUser(token) {
    if (!token) return null
    const secret = process.env.JWT_SECRETE_KEY
    if (!secret) throw new Error("JWT_SECRETE_KEY is not configured")

    let payload
    try {
        payload = jwt.verify(token, secret)
    } catch (error) {
        if (error instanceof jwt.JsonWebTokenError) return null
        throw error
    }

    if (!mongoose.isObjectIdOrHexString(payload?._id)) return null
    const user = await User.findById(payload._id).select("-password")
    return user?.toObject() ?? null
}

async function authenticate(req, res, next, required) {
    const token = req.cookies?.token
    if (!token) return required ? res.status(401).json({ message: "Sign in required." }) : next()

    try {
        const user = await readSessionUser(token)
        if (!user) {
            res.clearCookie("token")
            return required ? res.status(401).json({ message: "Session invalid or expired. Sign in again." }) : next()
        }

        req.user = user
        return next()
    } catch (error) {
        return next(error)
    }
}

const userAuth = (req, res, next) => authenticate(req, res, next, true)
const optionalUserAuth = (req, res, next) => authenticate(req, res, next, false)

module.exports = { userAuth, optionalUserAuth, readSessionUser }
