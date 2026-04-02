const mongoose = require("mongoose")

const userSchema = new mongoose.Schema({
    firstName:{
        type:String,
        required:true
    },
    lastName:{
        type:String,
        required:true,
    },
    emailId:{
        type:String,
        required:true,
        lowercase:true,
        unique:true,
        trim:true
    },
    password:{
        type:String,
        required:true
    },
    age:{
        type:Number,
        min:18,
        
    },
    gender:{
        type:String,
        lowercase:true,
        enum:["male","female","others"]
    },
    photoUrl:{
        type:String,
        default:"abcdefgh"
    },
    skills:{
        type:[String]
    },
    about:{
        type:String,
        maxLength:50,

    }
},{
    timestamps:true
})


const User = mongoose.model("user",userSchema)

module.exports=User