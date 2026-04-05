const express = require("express")
const {connectDb}=require("./Config/database")
const cookieParser = require("cookie-parser")
const authRouter = require("./Routes/authRoutes")
require("dotenv").config()
const profileRouter = require("./Routes/profileRouter")
const connectionRoute = require("./Routes/connectionRequestRoutes")
const app = express()

app.use(express.json())
app.use(cookieParser())


app.use("/auth",authRouter)
app.use("/profile",profileRouter)
app.use("/request",connectionRoute)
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
    