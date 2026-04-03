const mongoose = require("mongoose")
const validator = require("validator")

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
        trim:true,
        validate(value){
            const isEmail = validator.isEmail(value)

            if(!isEmail){
                throw new Error("Invalid email Adress")

            }

        }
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
       
        validate(value){
            const isURL = validator.isURL(value)

            if(!isURL){
                throw new Error("invalid photo URL")
            }

        }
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