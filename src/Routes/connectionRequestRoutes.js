const express = require("express")
const ConnectionRequest = require("../models/connectionRequest")
const User = require("../models/user")
const { sendEmail } = require("../Config/email")
const { renderEmail } = require("../Emails/renderEmail")
 

const connectionRoute = express.Router()



//show ignorance or interested connection request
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


        const allowedStatus = ["ignored","interested"]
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

        if (status === "interested") {
            try {
                await sendEmail(renderEmail({
                    recipient: isValidToUser,
                    subject: "New connection request on StarNidus",
                    intro: `${req.user.firstName} sent you a connection request on StarNidus.`,
                    nextStep: "Open Requests in StarNidus to review it."
                }))
            } catch (error) {
                console.error("New connection request email failed:", error.message)
            }
        }

    } catch (error) {
        res.status(500).send("ERROR : "+ error.message)
    }
})



//accept or reject the the connection

connectionRoute.post("/received/:status/:id", async (req, res) => {
  try {
    const userId = req.user._id
    const { status, id } = req.params

    if (!status || !id) {
      return res.status(400).send("invalid request")
    }

    const newStatus = status.toLowerCase()
    const allowedStatus = ["accepted", "rejected"]

    if (!allowedStatus.includes(newStatus)) {
      return res.status(400).send("status invalid")
    }

    // ✅ check connection belongs to logged-in user
    const connection = await ConnectionRequest.findOne({
      _id: id,
      toUserId: userId
    })

    if (!connection) {
      return res.status(400).send("invalid connection request")
    }

    // ✅ allow only if still pending/interested
    if (connection.status !== "interested") {
      return res.status(400).send("request already handled")
    }

    // ✅ safe update
    const updatedRes = await ConnectionRequest.findOneAndUpdate(
      { _id: id, toUserId: userId, status: "interested" },
      { status: newStatus },
      { new: true }
    )

    if (!updatedRes) {
      return res.status(400).send("request already handled")
    }

    res.status(200).json({
      message: "connection " + newStatus + " successfully",
      data: updatedRes
    })

    if (newStatus === "accepted") {
      try {
        const requester = await User.findById(updatedRes.fromUserId).select("emailId firstName")
        if (requester) {
          await sendEmail(renderEmail({
            recipient: requester,
            subject: "Your StarNidus connection request was accepted",
            intro: `${req.user.firstName} accepted your connection request on StarNidus.`,
            nextStep: "Open Connections in StarNidus to see your new connection."
          }))
        }
      } catch (error) {
        console.error("Connection accepted email failed:", error.message)
      }
    }

  } catch (error) {
    res.status(500).send("ERROR : " + error.message)
  }
})






module.exports=connectionRoute
