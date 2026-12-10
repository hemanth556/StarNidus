const jwt = require("jsonwebtoken")
const mongoose = require("mongoose")
const User = require("../models/user")

async function authenticate(req, res, next, required) {
    const token = req.cookies?.token
    if (!token) return required ? res.status(401).json({ message: "Sign in required." }) : next()

    function invalidSession() {
        res.clearCookie("token")
        return required ? res.status(401).json({ message: "Session invalid or expired. Sign in again." }) : next()
    }

    const secret = process.env.JWT_SECRETE_KEY
    if (!secret) return next(new Error("JWT_SECRETE_KEY is not configured"))

    let payload
    try {
        payload = jwt.verify(token, secret)
    } catch (error) {
        if (error instanceof jwt.JsonWebTokenError) {
            return invalidSession()
        }
        return next(error)
    }

    if (!mongoose.isObjectIdOrHexString(payload?._id)) {
        return invalidSession()
    }

    try {
        const user = await User.findById(payload._id)
        if (!user) {
            return invalidSession()
        }

        req.user = user.toObject()
        delete req.user.password
        return next()
    } catch (error) {
        return next(error)
    }
}

const userAuth = (req, res, next) => authenticate(req, res, next, true)
const optionalUserAuth = (req, res, next) => authenticate(req, res, next, false)

module.exports = { userAuth, optionalUserAuth }
