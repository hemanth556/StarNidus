const express = require("express")
const app = express()
// app.use("/",(req,res)=>{
//     res.send("hello gandu")
// })

//the above code always run for any /endpoint becuse it match with /test /hello so you will see hello gandu only not below res.send it tells order matters 

app.use("/test",(req,res)=>{
    res.send("hello what kind of test is this fool")
})

app.use("/hello",(req,res)=>{
    res.send("helappa ")
})

app.listen(1815,()=>console.log("Server Started Succsefully"))