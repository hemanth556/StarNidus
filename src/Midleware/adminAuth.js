const adminAuth=(req,res,next)=>{
    const token = "xyz"
    const isAuthorized = token==="xyzk"
    if(!isAuthorized){
        res.status(401).send("unAuthorized sale")
    }
    else{
        next()
    }
}

module.exports={
    adminAuth
}