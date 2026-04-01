const express = require("express")
const {userAuth}=require("./Midleware/userAuth")
const {adminAuth}=require("./Midleware/adminAuth")
const {connectDb}=require("./Config/database")
const User=require("./models/user")
const app = express()

app.use(express.json())
app.post("/signup",async(req,res)=>{
    try {

        const userData = new User(req.body)
        await userData.save()
        res.status(200).send("ok")
    } catch (error) {
        console.log(error)
        res.status(400).send("error kano")
    }
})

app.get("/byMail",async(req,res)=>{
    try {
        const user = await User.findOne(req.body)
        if(user.length<=0){
            res.status(404).send("user not found")
        }else{
        console.log(user)
        res.status(200).send(user)
        }
    } catch (error) {
        console.log(error)
        res.status(400).send("server error")
    }
})


app.get("/getUsers",async(req,res)=>{
    try {
      const userData = await User.find({})
      console.log("deleted user",userData)
      res.status(200).send(userData)
    } catch (error) {
        res.status(400).send("server error")
    }
})

app.delete("/deleteUser",async(req,res)=>{
    try {
        const user = await User.findOneAndDelete(req.body)
        if(!user){
            res.status(404).send("user not found")
        }else{
        console.log(user)
        res.status(200).send(user)
        }
    } catch (error) {
        res.status(400).send("internal error")
    }
})

app.patch("/updateUser",async(req,res)=>{
    try {
        const user = await User.updateOne({"lastName":"Hemanth"},req.body)
        if(!user){
          res.status(404).send("user not found")
        }else{
            console.log(user)
            res.status(200).send("user updated")
        }
    } catch (error) {
         res.status(400).send("internal error")
    }
})




connectDb()
  .then(() => {
    console.log("connected to db")

    app.listen(1815, () => {
      console.log("Server Started Successfully")
    })
  })
  .catch((err) => {
    console.log("failed to connect db")
    console.log(err)
  })
    