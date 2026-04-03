const express = require("express")
const bcrypt = require("bcrypt")
const {userAuth}=require("./Midleware/userAuth")
const {adminAuth}=require("./Midleware/adminAuth")
const {connectDb}=require("./Config/database")
const User=require("./models/user")

const app = express()

app.use(express.json())
app.post("/signup",async(req,res)=>{
    try {

        const {firstName,lastName,emailId,password}= req.body;

        //password Encryption
        const hashedPassword = await bcrypt.hash(password,10)

        const userData = new User({
            firstName,lastName,emailId,password:hashedPassword
        })
        await userData.save()
        res.status(200).send("ok")
    } catch (error) {
        console.log(error)
        res.status(400).send(error.message)
    }
})

app.post("/login",async(req,res)=>{
    try {

        const {emailId,password}= req.body;
         

        if(!emailId||!password){
            throw new Error("all fields are required")
        }

        const user = await User.findOne({emailId})
        if(!user){
            throw new Error("invalid email or password")
        }

        const userPassword = user.password


        //password comparision
        const isValidUser = await bcrypt.compare(password,userPassword)
         if(!isValidUser){
            throw new Error("inValid email or password")
         }
      
        res.status(200).send("login successfully")
    } catch (error) {
        console.log(error)
        res.status(400).send(error.message)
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
        res.status(400).send(error)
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
       

        //only these fields allowed emailId is not allowed and other xyz(field not in schema mongoose anyway ignore it but still)
           const body = req.body
           const allowedUpdate=[
            "firstName",
            "lastName",
            "skills",
            "photourl",
            "about",
            "password"
           ]

           //it will check whether that fields are included in allowed update

           const isAllowedToUpdate = Object.keys(body).every((k)=>allowedUpdate.includes(k))
          
           if(!isAllowedToUpdate){
            throw new Error("invalid field update")
            
           }


        const user = await User.updateOne({"lastName":"Hemanth"},req.body,{runValidators:true})
        if(!user){
          res.status(404).send("user not found")
        }else{
            console.log(user)
            res.status(200).send("user updated")
        }
    } catch (error) {
         res.status(400).send(error.message)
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
    