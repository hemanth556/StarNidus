const mongoose = require("mongoose")
const { setTimeout: delay } = require("node:timers/promises")

const retryableDnsErrors = new Set(["EREFUSED", "ETIMEOUT", "EAI_AGAIN"])
const maxConnectionAttempts = 3

async function connectDb() {
    for (let attempt = 1; attempt <= maxConnectionAttempts; attempt += 1) {
        try {
            await mongoose.connect(process.env.MONGODB_URI, { dbName: "starnidus" })
            console.log("DB Connected Successfully")
            return
        } catch (error) {
            const retryable = retryableDnsErrors.has(error.code) ||
                error.name === "MongooseServerSelectionError" ||
                error.name === "MongoServerSelectionError"

            if (!retryable || attempt === maxConnectionAttempts) throw error

            const waitMs = attempt * 2000
            console.warn(`MongoDB connection interrupted (${error.code || error.name}). Retrying in ${waitMs / 1000}s.`)
            await delay(waitMs)
        }
    }
}

module.exports = { connectDb }
