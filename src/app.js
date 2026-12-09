const express = require("express")
const {connectDb}=require("./Config/database")
const cookieParser = require("cookie-parser")
const authRouter = require("./Routes/authRoutes")
require("dotenv").config()
const profileRouter = require("./Routes/profileRouter")
const connectionRoute = require("./Routes/connectionRequestRoutes")
const feedRoute = require("./Routes/connectionFeedRoutes")
const { userAuth } = require("./Midleware/userAuth")
const cors = require("cors")
const app = express()

app.use(cors({
  origin:"http://localhost:5173",
  credentials:true,
  methods:["GET","POST","PUT","PATCH","DELETE"]
}))
app.use(express.json())
app.use(cookieParser())


app.use("/auth",authRouter)
app.use(userAuth) //for all the routes which are comming after this middleware we need to be authenticated
app.use("/profile",profileRouter)
app.use("/request",connectionRoute)
app.use("/connection",feedRoute)



console.log("connecting DB")
connectDb()
  .then(() => {
    console.log("connected to db")

    app.listen(1815, () => {
      console.log("Server Started Successfully")
    })
  })
  .catch((err) => {
    console.log("failed to connect db")
    console.error(err)
    process.exitCode = 1
  })
    