const jwt = require("jsonwebtoken")
const User = require("../models/user")
const userAuth=async(req,res,next)=>{
    try {
        const {token} = req.cookies
        if(!token){
            throw new Error("unotherized")
        }
        const userPayload = await jwt.verify(token,process.env.JWT_SECRETE_KEY)
        if(!userPayload){
            throw new Error("no user fom token")
        }
        const user = await User.findById(userPayload._id)
        req.user = user
        next()

    } catch (error) {
         throw new Error("token error "+error.message)
    }
}

module.exports={
    userAuth
}