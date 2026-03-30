const express = require("express")
const {userAuth}=require("./Midleware/userAuth")
const {adminAuth}=require("./Midleware/adminAuth")
const app = express()

app.use("/user",userAuth)
// app.use("/admin",adminAuth) or use it in app.get 

app.get("/user/getData",(req,res)=>{
    res.status(200).send("user Data")
})
app.get("/user/delteData",(req,res)=>{
    res.status(200).send("data deleted")
})
app.get("/admin/getData", adminAuth,(req,res)=>{
    res.status(200).send("admin data")
})


app.listen(1815,()=>console.log("Server Started Succsefully"))