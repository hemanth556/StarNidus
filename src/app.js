const express = require("express")

const app = express()

app.use("/user",(req,res,next)=>{
    console.log("firsthandler")
    // res.send("hello world")
    // next()

    
    //  next()
    //  res.send("hello world")

    next()
},
(req,res,next)=>{
    console.log("2nd handler")
    next()
},
(req,res,next)=>{
    console.log("third thandler")
    // res.send("hello baccho")
    next()
})


app.use("/user",(req,res)=>{
    res.send("hello")
})


app.listen(1815,()=>console.log("Server Started Succsefully"))