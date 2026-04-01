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
    