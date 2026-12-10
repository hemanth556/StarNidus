require("dotenv").config()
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
const { createServer } = require("node:http")
const { resolve } = require("node:path")
const { attachChat } = require("./Services/chat/realtime")
const chatRouter = require("./Routes/chatRouter")
const app = express()
const api = express.Router()
const server = createServer(app)
const frontendDist = process.env.FRONTEND_DIST_DIR && resolve(process.env.FRONTEND_DIST_DIR)
const frontendOrigin = process.env.FRONTEND_ORIGIN || (frontendDist && process.env.RENDER_EXTERNAL_URL) || "http://localhost:5173"
const realtimeChat = attachChat(server, frontendOrigin, frontendDist ? "/api/chat/socket" : "/chat/socket")

app.get("/healthz", (req, res) => {
  const ready = mongoose.connection.readyState === mongoose.STATES.connected
  res.status(ready ? 200 : 503).json({ status: ready ? "ok" : "database unavailable" })
})

api.use(cors({
  origin:frontendOrigin,
  credentials:true,
  methods:["GET","POST","PUT","PATCH","DELETE"]
}))
api.use(express.json())
api.use(cookieParser())


api.use("/auth",authRouter)
api.use("/jobs", publicJobRouter);
api.use("/blogs", publicBlogRouter);
api.use("/blogs", publicBlogComments);
api.use("/projects", publicProjects);
api.use("/collaborations", publicCollaborations);
api.use(userAuth) //for all the routes which are comming after this middleware we need to be authenticated
api.use("/blogs", blogRouter);
api.use("/blogs", blogInteractions);
api.use("/projects", projects);
api.use("/collaborations", collaborations);
api.use("/collaborations", collaborationRequests);
api.use("/admin/companies", adminCompanyRouter);
api.use("/jobs", jobApplicationRouter);
api.use("/companies/:companyId/jobs", employerJobRouter);
api.use("/profile",profileRouter)
api.use("/companies", companyRouter);
api.use("/request",connectionRoute)
api.use("/connection",feedRoute)
api.use("/connection",connectionPeopleRouter)
api.use("/chat",chatRouter(realtimeChat))

if (frontendDist) {
  api.use((req, res) => res.status(404).json({ message: "API route not found." }))
  app.use("/api", api)
  app.use(express.static(frontendDist))
  app.get(/.*/, (req, res, next) => {
    if (!req.accepts("html") || /\.[^/]+$/.test(req.path)) return next()
    return res.sendFile(resolve(frontendDist, "index.html"))
  })
} else {
  app.use(api)
}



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

    server.listen(Number(process.env.PORT || 1815), "0.0.0.0", () => {
      console.log("Server Started Successfully")
    })
  })
  .catch((err) => {
    console.log("failed to connect db")
    console.error(err)
    process.exitCode = 1
  })
