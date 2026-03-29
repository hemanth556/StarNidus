const express = require("express")

const app = express()

app.use(express.json());
app.get("/user",(req,res)=>{
    res.send({firstName:"Hemanth",lastName:"Kumar"})
}
)
app.post("/user",(req,res)=>{
    console.log("user request",req.body)
    res.send("ok")
})

app.delete("/user",(req,res)=>{
    res.send("deleted succsefully")
})

// app.get(/a/,(req,res)=>{
//     res.send("hello")
// })
app.get(/.*fly$/,(req,res)=>{
    res.send("hello 1")
})

app.get("/abc",(req,res)=>{
    console.log(req.query)
    res.send("ok")
})
app.get("/xyz/:id",(req,res)=>{
    console.log(req.params)
    res.send("ok")
})

app.listen(1815,()=>console.log("Server Started Succsefully"))