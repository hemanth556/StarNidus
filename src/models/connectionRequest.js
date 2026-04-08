const mongoose = require("mongoose")

const ConnectionRequestSchema = new mongoose.Schema({
    fromUserId:{
        type:mongoose.Schema.Types.ObjectId,
        ref:"user",
        required:true

    },
    toUserId:{
        type:mongoose.Schema.Types.ObjectId,
        ref:"user",
        required:true
    },
    status:{
        type:String,
        enum:{
            values:["ignored","interested","accepted","rejected"],
            message:`{VALUE} is incorrect status type`
        }
    }

},{timestamps:true})

//implementing index to avoid duplicate connection request between two users
ConnectionRequestSchema.index({fromUserId:1,toUserId:1},{unique:true}) //this is compound ind


//shema middleware to not allow duplicate connection request between two users

ConnectionRequestSchema.pre("save",async function(){
    
        if(this.fromUserId.equals(this.toUserId)){
            throw new Error("cannot send request to yourself")
        }

       
    
})


const ConnectionRequest = mongoose.model("ConnectionRequests",ConnectionRequestSchema)

module.exports=ConnectionRequest   