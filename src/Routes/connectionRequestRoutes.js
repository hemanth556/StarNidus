const express = require("express")
const {userAuth}  = require("./../Midleware/userAuth")
const ConnectionRequest = require("../models/connectionRequest")
const User = require("../models/user")
 

const connectionRoute = express.Router()

connectionRoute.use(userAuth)


connectionRoute.post("/send/:status/:id",async(req,res)=>{
    try {
        const userId = req.user._id
        const {status,id}=req.params
        if(!status||!id){
            return res.status(400).send("missing status or id")
        }
        //cannot send request to ourself
        if(userId.toString()===id.toString()){
            return res.status(400).json({
                message:"doesnt support self request"
            })
        }

        //whether the user for whom i am sending request is he exist
        const isValidToUser =await User.findById(id)

        if(!isValidToUser){
            return res.status(400).json({
                message:"Requesting to invalid user"
            })
        }

        //we should be aable to send request only once A->B or B->A if a alredy sent b shound not send him again  so checking condition
         
        const isConnected = await ConnectionRequest.findOne({
           $or:[
             {fromUserId:userId,toUserId:id},
             {fromUserId:id,toUserId:userId}
           ]
        })

        if(isConnected){
            return res.status(400).json({
                message:"Connection request is alredy exist"
            })
        }


        const allowedStatus = ["ignored","intrested"]
        const isValidStatus = allowedStatus.includes(status)
        if(!isValidStatus){
            return res.status(400).send("invalid status")
        }

        const newConnection = new ConnectionRequest({
            fromUserId:userId,
            toUserId:id,
            status:status
        })

      const connectionData= await newConnection.save();

        res.status(200).json({
            message:req.user.firstName + " marked " + isValidToUser.firstName + " has " + status,
            data:connectionData
        })

    } catch (error) {
        res.status(500).send("ERROR : "+ error.message)
    }
})






module.exports=connectionRoute