const express = require("express")
const bcrypt = require("bcrypt")
const {userAuth}=require("./Midleware/userAuth")
const {adminAuth}=require("./Midleware/adminAuth")
const {connectDb}=require("./Config/database")
const cookieParser = require("cookie-parser")
const User=require("./models/user")
const authRouter = require("./Routes/authRoutes")
require("dotenv").config()
const jwt = require("jsonwebtoken")
const profileRouter = require("./Routes/profileRouter")
const app = express()

app.use(express.json())
app.use(cookieParser())


app.use("/auth",authRouter)
app.use("/profile",profileRouter)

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
    