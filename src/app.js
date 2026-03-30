const express = require("express")

const app = express()

app.use("/user",(req,res,next)=>{
    const token = "xyz"
    const isAuthorized = token==="xyzk"
    if(!isAuthorized){
        res.status(401).send("unAuthorized sale")
    }
    else{
        next()
    }
})

app.get("/user/getData",(req,res)=>{
    res.status(200).send("user Data")
})
app.get("/user/delteData",(req,res)=>{
    res.status(200).send("data deleted")
})
app.get("/admin/getData",(req,res)=>{
    res.status(200).send("admin data")
})


app.listen(1815,()=>console.log("Server Started Succsefully"))