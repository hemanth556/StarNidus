const express = require('express')
const ConnectionRequest = require('../models/connectionRequest')
const { userAuth } = require('../Midleware/userAuth')
const User = require('../models/user')

const feedRoute = express.Router()



//get all the connection who sent interested in you

feedRoute.get("/getRequests",async(req,res)=>{
    try {
        const userId = req.user._id
        //status must be interested because we want to show only the interested request not the ignored request
        const recivedRequest = await ConnectionRequest.find({toUserId:userId,status:"interested"}).select("_id fromUserId").populate("fromUserId", ["firstName","lastName","photoUrl","skills","about","age","gender","emailId"])

        if(recivedRequest.length===0){
            return res.status(200).json({
                message:"No recived requests"
            })
        }

        //here inside fromUserId:gives populated data we need to send it no need of toUserId staus and all
        //when you populate on fromuserId just see the structure in postman how data will come

        const data = recivedRequest.map((row)=>row.fromUserId)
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
        }).populate("fromUserId",["firstName","lastName","photoUrl","skills","about","age","gender","emailId"])
           .populate("toUserId",["firstName","lastName","photoUrl","skills","about","age","gender","emailId"])
          

         if(connections.length===0){
            return res.status(200).json({
                message:"No connections found"
            })
        }

        //we need to send only the populated data of other user no need to send status and all
        const data = connections.map((row)=>{
            if(row.fromUserId._id.equals(userId)){
                return row.toUserId
            }else{
              return row.fromUserId
            }
        })

        res.status(200).json({
            message:"connections fetched successfully",
            data:data
        })
    } catch (error) {
        res.status(500).send('ERROR : '+ error.message)
    }
})

//feed api where you will get all the profile except the profile you already sent request or received request or already connected

feedRoute.get("/getFeed",async(req,res)=>{
    try{

        const userId = req.user._id
        //read query params
        const page = parseInt(req.query.page)||1
        const limit = parseInt(req.query.limit)||10
        //we cannot trust the ui data what if they send 1L limit and there are 1L user exist then our server will crash so we need to put some validation on limit for page its ok
        const finalLimit = Math.min(limit,10)
        //calculating the page for skip
        const calculatedSkip = (page-1)*finalLimit  //(page-1) if you start pagination from one if you start from 0 then page*limit
        //first gett all his connection no matter accepted rejected ignored or intrested

        const myConnections = await ConnectionRequest.find({
            $or:[
                {fromUserId:userId},
                {toUserId:userId}
            ]
        }).select(["fromUserId","toUserId"])

        //use set to prevent duplicate id's (i think logged in user id only duplicated) these are the id's we should not show in feed api

        const ignoreIds =  new Set()

        //add to set

        myConnections.forEach((connection)=>{
            ignoreIds.add(connection.fromUserId.toString())
             ignoreIds.add(connection.toUserId.toString())
        })


        //if myConnection is empty logged in user Id will not be there becuse he has no connection previously if he is new to th app so we must add
        //logged in user id to ignoreIds set
        // or else we need to use $and query as i written in a note book

        ignoreIds.add(userId.toString())

        //now match with user collection  and get data

        const myFeed = await User.find({_id:    
            {
            $nin:Array.from(ignoreIds)
            }
        }).select(["firstName","lastName","photoUrl","skills","about","age","gender","emailId"])
          .skip(calculatedSkip).limit(finalLimit)
       
           //total users for pagination if pagination component exist they need to show the total number of pages so we need to send total number of users in response and in frontend they will do totalUsers/limit to get total number of pages
         const totalUsers = await User.countDocuments({_id:    
            {
            $nin:Array.from(ignoreIds)
            }
        })
         
        //calculating totalPages
        const totalPages=Math.ceil(totalUsers/finalLimit)

        


        if(myFeed.length<=0){
            return res.status(404).json({
                success:true,
                message:"Empty feed"
            })
        }

        res.status(200).json({
                success:true,
                message:"Feed fetched successfully",
                data:myFeed,
                 totalUsers:totalUsers,
                 totalPages:totalPages

            })

        

    }catch(error){
        res.status(400).json({
            success:false,
            message:"Error : " + error.message,
           
        })
    }
})
module.exports=feedRoute