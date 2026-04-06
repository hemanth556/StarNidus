const express = require("express")
const {userAuth} = require('../Midleware/userAuth')
const User = require("../models/user")
const validator = require("validator")
const bcrypt = require("bcrypt")
const profileRouter = express.Router()





profileRouter.get("/view",async(req,res)=>{
    try {
       const user = req.user //user alredy comming from a middle ware
       
       console.log(user)

       res.status(200).send(user)



    } catch (error) {
        res.status(500).send("ERROR : " + error.message)
    }
})

profileRouter.patch("/edit",async(req,res)=>{
    try {
        const userId = req.user._id
        const body  = req.body
        const allowedFields = ["firstName","lastName","photoUrl","skills","about","age","gender"]

        const isAllowed = Object.keys(body).every((k)=>allowedFields.includes(k))

        if(!isAllowed){
           return res.status(400).send("failed to update profile")
        }

        const updatedprofile = await User.findByIdAndUpdate(userId,body,{runValidators:true})

        console.log(updatedprofile)

        res.status(200).send("profile updated successfully")
    } catch (error) {
        res.status(500).send("ERROR : " + error.message)
    }
})

profileRouter.patch("/updatePassword",async(req,res)=>{
    try {
        const userId = req.user._id
        const {oldPassword,newPassword}=req.body

        const userData = await User.findById(userId)

        if(!userData){
            return res.status(400).send("user not found")
        }
        const oldHashedPassword = userData.password

        const isMatching = await bcrypt.compare(oldPassword,oldHashedPassword)
        if(!isMatching){
            return res.status(400).send("invalid old password")
        }

        const isStrongPassword = validator.isStrongPassword(newPassword)
        if(!isStrongPassword){
            return res.status(400).send("password is not strong enough")
        }

        const hashedPassword = await bcrypt.hash(newPassword,10)

        await User.findByIdAndUpdate(userId,{
            password:hashedPassword
        })

        res.status(200).send("password updated successfully")



    } catch (error) {
        res.status(500).send("ERROR : "+ error.message)
    }
})


profileRouter.patch("/forgotpassword",async(req,res)=>{
    try {
        const userId = req.user._id
        const {password}=req.body

        const isStrongPassword = validator.isStrongPassword(password)
        if(!isStrongPassword){
            throw new Error("password is not strong enough")
        }

        const hashedPassword = await bcrypt.hash(password,10)

       const userData =  await User.findOne(userId)
        if(!userData){
            return res.status(400).send("invalid user")
        }

        userData.password = hashedPassword

        const updateddata = await userData.save()



       

        res.status(200).json({
            message:"password updated successfuly",
            data:updateddata
        })



    } catch (error) {
        res.status(500).send("ERROR : "+ error.message)
    }
})

profileRouter.delete("/delete",async(req,res)=>{
    try {
        const userId = req.user._id
        await User.findByIdAndDelete(userId)
        res.status(200).send("user profile deleted ")
    } catch (error) {
        res.status(500).send("ERROR : "+error.message)
    }
})

module.exports = profileRouter