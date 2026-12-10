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
    pairKey: { type: String },
    status:{
        type:String,
        enum:{
            values:["ignored","interested","accepted","rejected"],
            message:`{VALUE} is incorrect status type`
        }
    },
    reminderSentAt: {
    type: Date,
    default: null
}

},{timestamps:true})

//implementing index to avoid duplicate connection request between two users
ConnectionRequestSchema.index({fromUserId:1,toUserId:1},{unique:true}) //this is compound ind
ConnectionRequestSchema.index({ pairKey: 1 }, { unique: true, sparse: true })
ConnectionRequestSchema.index({ toUserId: 1, status: 1 })
ConnectionRequestSchema.index({ fromUserId: 1, updatedAt: -1, _id: -1 })


//shema middleware to not allow duplicate connection request between two users

ConnectionRequestSchema.pre("save",async function(){
    
        if(this.fromUserId.equals(this.toUserId)){
            throw new Error("cannot send request to yourself")
        }

       
    
})


const ConnectionRequest = mongoose.model("ConnectionRequests",ConnectionRequestSchema)

module.exports = ConnectionRequest;
