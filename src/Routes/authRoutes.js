const { sendEmail } = require("../Config/email")
const { welcomeEmail } = require("../Emails/welcomeEmail")
const { profileWithCelebration } = require("../Utils/celebrationDates")
const express = require("express")
const bcrypt = require("bcrypt")
const User = require("./../models/user")
const validator = require("validator")
const jwt = require('jsonwebtoken')

const { Router } = express

const authRouter = Router()

authRouter.post("/signup", async (req, res) => {
    try {
        const { firstName, lastName, emailId, password } = req.body


        if (!firstName || !lastName || !emailId || !password) {
            return res.status(400).send("please enter all the details")
        }

        const isEmailId = validator.isEmail(emailId)

        if (!isEmailId) {
            return res.status(400).send("please enter valid email")
        }
        const isStrongPassword = validator.isStrongPassword(password)
        if (!isStrongPassword) {
            return res.status(400).send("password is not strong enough")
        }

        //hash the password 
        const hashedPassword = await bcrypt.hash(password, 10)
        const user = new User({
            firstName,
            lastName,
            emailId,
            password: hashedPassword
        })

        await user.save()
        try {
            await sendEmail(welcomeEmail(user))
        } catch (error) {
            console.error("Welcome email failed:", error.message)
        }

        res.status(200).send("account created successfully")
    } catch (error) {
        res.status(500).send("Error: " + error.message)
    }
})

authRouter.post("/login", async (req, res) => {
    try {
        const { emailId, password } = req.body


        if (!emailId || !password) {
            return res.status(400).json({ message: "please enter all the details" })
        }

        const isEmailId = validator.isEmail(emailId)

        if (!isEmailId) {
            return res.status(400).json({ message: "Invalid Credentials" })
        }

        const user = await User.findOne({ emailId })

        if (!user) {
            return res.status(400).json({ message: "user not found" })
        }

        //validate the  the password 
        const isValidpassword = await bcrypt.compare(password, user.password)

        if (!isValidpassword) {
            return res.status(400).json({ message: "Invalid Credentials" })

        }

        //create a token
        const token = jwt.sign({ _id: user._id }, process.env.JWT_SECRETE_KEY)




        //sending a token in cookie

        res.cookie("token", token)

        res.status(200).json(profileWithCelebration(user.toObject()))

    } catch (error) {
        res.status(500).json({ message: error.message })
    }
})

authRouter.post("/logout", (req, res) => {
    try {
        res.clearCookie("token")
        res.status(200).send("logout successfully")
    } catch (error) {
        res.status(500).send("Error: " + error.message)
    }
})

authRouter.patch("/forgotpassword", async (req, res) => {
    try {

        const { emailId, password } = req.body

        const isStrongPassword = validator.isStrongPassword(password)
        if (!isStrongPassword) {
            res.status(400).json({ message: "password is not strong enough" })
        }

        const hashedPassword = await bcrypt.hash(password, 10)

        const userData = await User.findOne({ emailId })
        if (!userData) {
            return res.status(400).send("invalid user")
        }

        userData.password = hashedPassword

        const updateddata = await userData.save()





        res.status(200).json(userData)



    } catch (error) {
        res.status(500).send("ERROR : " + error.message)
    }
})


module.exports = authRouter
