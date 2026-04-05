const jwt = require("jsonwebtoken")
const User = require("../models/user")
const userAuth=async(req,res,next)=>{
    try {
        const {token} = req.cookies
        if(!token){
           return res.status(400).send("unotherized")
        }
        const userPayload = await jwt.verify(token,process.env.JWT_SECRETE_KEY)
        if(!userPayload){
           return res.status(400).send("no user fom token")
        }
        const user = await User.findById(userPayload._id)
        const userobj = user.toObject()
        delete userobj.password
        req.user = userobj
       
        next()

    } catch (error) {
         throw new Error("token error "+error.message)
    }
}

module.exports={
    userAuth
}