const express = require("express")
const {userAuth}=require("./Midleware/userAuth")
const {adminAuth}=require("./Midleware/adminAuth")
const app = express()

app.get("/user",(req,res)=>{
    try {
        res.status(200).send("welcome user")
    } catch (error) {
        res.status(500).send("Internal Server Error")
    }
})

app.get("/admin",(req,res)=>{
    throw new Error("something went wrong")
})
app.use("/",(err,req,res,next)=>{
    if(err){
        res.status(500).send("Internal Server Error")
    }
})


app.listen(1815,()=>console.log("Server Started Succsefully"))