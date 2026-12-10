const express = require("express")
const cron = require("node-cron")
const mongoose = require("mongoose")
const companyRouter = require("./Routes/companyRouter");
const { sendAnniversaryWishes } = require("./Jobs/anniversaryReminder")
const { sendPendingRequestReminders } = require("./Jobs/pendingRequestReminder")
const { sendBirthdayWishes } = require("./Jobs/birthdayReminder")
const { sendPendingApplicationDecisionEmails } = require("./Jobs/applicationDecisionEmails");
const {connectDb}=require("./Config/database")
const cookieParser = require("cookie-parser")
const authRouter = require("./Routes/authRoutes")
const adminCompanyRouter = require("./Routes/adminCompanyRouter");
require("dotenv").config()
const profileRouter = require("./Routes/profileRouter")
const publicJobRouter = require("./Routes/publicJobRouter");
const publicBlogRouter = require("./Routes/publicBlogRouter");
const blogRouter = require("./Routes/blogRouter");
const { blogInteractions, publicBlogComments } = require("./Routes/blogInteractionRouter");
const { publicProjects, projects } = require("./Routes/projectRouter");
const { publicCollaborations, collaborations } = require("./Routes/collaborationRouter");
const collaborationRequests = require("./Routes/collaborationRequestRouter");
const jobApplicationRouter = require("./Routes/jobApplicationRouter");
const connectionRoute = require("./Routes/connectionRequestRoutes")
const feedRoute = require("./Routes/connectionFeedRoutes")
const connectionPeopleRouter = require("./Routes/connectionPeopleRouter")
const employerJobRouter = require("./Routes/employerJobRouter");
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
app.use("/jobs", publicJobRouter);
app.use("/blogs", publicBlogRouter);
app.use("/blogs", publicBlogComments);
app.use("/projects", publicProjects);
app.use("/collaborations", publicCollaborations);
app.use(userAuth) //for all the routes which are comming after this middleware we need to be authenticated
app.use("/blogs", blogRouter);
app.use("/blogs", blogInteractions);
app.use("/projects", projects);
app.use("/collaborations", collaborations);
app.use("/collaborations", collaborationRequests);
app.use("/admin/companies", adminCompanyRouter);
app.use("/jobs", jobApplicationRouter);
app.use("/companies/:companyId/jobs", employerJobRouter);
app.use("/profile",profileRouter)
app.use("/companies", companyRouter);
app.use("/request",connectionRoute)
app.use("/connection",feedRoute)
app.use("/connection",connectionPeopleRouter)



console.log("connecting DB")
connectDb()
  .then(() => {
    console.log("connected to db")

    cron.schedule("* * * * *", async () => {
      if (mongoose.connection.readyState !== mongoose.STATES.connected) return;

      try {
        await sendPendingApplicationDecisionEmails();
      } catch (error) {
        console.error("Application decision email job failed", error.code || error.name);
      }
    }, { noOverlap: true, suppressMissedWarning: true });

    cron.schedule("5 9 * * *", async () => {
    try {
        console.log("Running birthday wishes")
        await sendBirthdayWishes()
    } catch (error) {
        console.error("Birthday job failed:", error.message)
    }
}, {
    timezone: "Asia/Kolkata",
    noOverlap: true
})

    cron.schedule("0 9 * * *", async () => {
    try {
        console.log("Running pending request reminders")
        await sendPendingRequestReminders()
    } catch (error) {
        console.error("Pending request job failed:", error.message)
    }
}, {
    timezone: "Asia/Kolkata",
    noOverlap: true
})

cron.schedule("10 9 * * *", async () => {
    try {
        console.log("Running membership anniversary wishes")
        await sendAnniversaryWishes()
    } catch (error) {
        console.error("Anniversary job failed:", error.message)
    }
}, {
    timezone: "Asia/Kolkata",
    noOverlap: true
})

    app.listen(1815, () => {
      console.log("Server Started Successfully")
    })
  })
  .catch((err) => {
    console.log("failed to connect db")
    console.error(err)
    process.exitCode = 1
  })
