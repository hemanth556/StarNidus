const express = require('express')
const ConnectionRequest = require('../models/connectionRequest')
const { userAuth } = require('../Midleware/userAuth')

const feedRoute = express.Router()



//get all the connection who sent interested in you

feedRoute.get("/getRequests",async(req,res)=>{
    try {
        const userId = req.user._id
        //status must be interested because we want to show only the interested request not the ignored request
        const recivedRequest = await ConnectionRequest.find({toUserId:userId,status:"interested"})

        if(recivedRequest.length===0){
            return res.status(200).json({
                message:"No recived requests"
            })
        }
        res.status(200).json({
            message:"Recived requests fetched successfully",
            data:recivedRequest
        })
    } catch (error) {
        res.status(500).send('ERROR : '+ error.message)
    }
})

//accepted connections
feedRoute.get("/getConnections",async(req,res)=>{
    try {
        const userId = req.user._id
        //status must be interested because we want to show only the interested request not the ignored request
        const connections = await ConnectionRequest.find({
            $or:[
                {fromUserId:userId},
                {toUserId:userId}
            ],
            status:"accepted"
        })

         if(connections.length===0){
            return res.status(200).json({
                message:"No connections found"
            })
        }

        res.status(200).json({
            message:"connections fetched successfully",
            data:connections
        })
    } catch (error) {
        res.status(500).send('ERROR : '+ error.message)
    }
})
module.exports=feedRoute