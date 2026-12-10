const express = require("express")
const mongoose = require("mongoose")
const { userAuth } = require('../Midleware/userAuth')
const User = require("../models/user")
const validator = require("validator")
const bcrypt = require("bcrypt")
const upload = require("../Midleware/multer")
const { getPendingCelebration, profileWithCelebration } = require("../Utils/celebrationDates")
const { publicProfileFields, getProfileStats, formatPublicProfile } = require("../Utils/profileOverview")
const { getConnectionState } = require("../Utils/connectionState")
const { getCollaborationPage } = require("../Utils/collaborationView")
const { getProfileCollaborations } = require("../Utils/profileCollaborations")
const profileRouter = express.Router()





profileRouter.get("/view", async (req, res) => {
    try {
        res.status(200).send(profileWithCelebration(req.user))



    } catch (error) {
        res.status(500).send("ERROR : " + error.message)
    }
})

profileRouter.get("/people/:userId", async (req, res) => {
    const { userId } = req.params
    if (!mongoose.isObjectIdOrHexString(userId)) {
        return res.status(404).json({ message: "Profile not found." })
    }

    try {
        const id = new mongoose.Types.ObjectId(userId)
        const own = id.equals(req.user._id)
        const user = own
            ? req.user
            : await User.findById(id).select(publicProfileFields.join(" ")).lean()
        if (!user) return res.status(404).json({ message: "Profile not found." })

        res.set("Cache-Control", "private, no-store")
        const [stats, connectionStatus] = await Promise.all([
            getProfileStats(id),
            own ? null : getConnectionState(req.user._id, id),
        ])
        return res.json({ profile: formatPublicProfile(user), stats, connectionStatus })
    } catch (error) {
        console.error("Loading developer profile failed", error)
        return res.status(500).json({ message: "Could not load this profile." })
    }
})

profileRouter.get("/people/:userId/collaborated", async (req, res) => {
    const { userId } = req.params;
    if (!mongoose.isObjectIdOrHexString(userId)) return res.status(404).json({ message: "Profile not found." });
    const pagination = getCollaborationPage(req.query);
    if (!pagination) return res.status(400).json({ message: "Choose a valid page." });

    const id = new mongoose.Types.ObjectId(userId);
    if (!id.equals(req.user._id) && !await User.exists({ _id: id })) {
        return res.status(404).json({ message: "Profile not found." });
    }

    res.set("Cache-Control", "private, no-store");
    return res.json(await getProfileCollaborations(id, pagination));
})

profileRouter.patch("/celebration/dismiss", async (req, res) => {
    try {
        const celebration = getPendingCelebration(req.user)
        if (!celebration || celebration.id !== req.body?.id) {
            return res.sendStatus(204)
        }

        const dismissed = {}
        if (celebration.birthday) dismissed.birthdayPopupDismissedYear = celebration.year
        if (celebration.anniversaryYears) dismissed.anniversaryPopupDismissedYear = celebration.year

        await User.updateOne({ _id: req.user._id }, { $max: dismissed })
        return res.sendStatus(204)
    } catch (error) {
        return res.status(500).json({ message: "Could not save the celebration dismissal" })
    }
})

profileRouter.patch("/edit", upload.single("photoUrl"), async (req, res) => {
    try {
        const userId = req.user._id
        const body = req.body

        if (body.dob) {
            body.dob = new Date(body.dob);
        }

        // multipart/form-data may send arrays/objects as strings
        if (body.skills && typeof body.skills === "string") {
            body.skills = JSON.parse(body.skills);
        }

        if (body.experience && typeof body.experience === "string") {
            body.experience = JSON.parse(body.experience);
        }

        if (req.file) {
            body.photoUrl = req.file.path
            console.log(req.file)
            console.log(req.file.path)
        }

        const allowedFields = ["firstName", "lastName", "photoUrl", "skills", "about", "role", "location", "portfolio", "linkedin", "github", "experience", "dob", "gender"]

        const isAllowed = Object.keys(body).every((k) => allowedFields.includes(k))

        if (!isAllowed) {
            return res.status(400).send("failed to update profile")
        }

        const updatedprofile = await User.findByIdAndUpdate(userId, body, { runValidators: true, new: true })

        console.log(updatedprofile)

        const profile = updatedprofile && profileWithCelebration(updatedprofile.toObject())
        res.status(200).json({ message: "profile updated successfully", data: profile })
    } catch (error) {
        res.status(500).json({
            message: "Internel server error",
            error: error.message
        })
    }
})

profileRouter.patch("/updatePassword", async (req, res) => {
  try {
    const userId = req.user._id;
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({
        message: "Please enter both current and new password",
      });
    }

    const userData = await User.findById(userId);

    if (!userData) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const isMatching = await bcrypt.compare(oldPassword, userData.password);

    if (!isMatching) {
      return res.status(400).json({
        message: "Invalid current password",
      });
    }

    const isStrongPassword = validator.isStrongPassword(newPassword);

    if (!isStrongPassword) {
      return res.status(400).json({
        message:
          "Password is not strong enough. Use uppercase, lowercase, number and symbol",
      });
    }

    const isSamePassword = await bcrypt.compare(newPassword, userData.password);

    if (isSamePassword) {
      return res.status(400).json({
        message: "New password must be different from current password",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await User.findByIdAndUpdate(userId, {
      password: hashedPassword,
    });

    return res.status(200).json({
      message: "Password updated successfully",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
});




profileRouter.delete("/delete", async (req, res) => {
  try {
    console.log(req.body)
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({
        message: "Please enter password",
      });
    }

    const userId = req.user._id;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const hashedPassword = user.password

    const isCorrectPassword = await bcrypt.compare(password, hashedPassword);

    if (!isCorrectPassword) {
      return res.status(400).json({
        message: "Invalid password",
      });
    }

    await User.findByIdAndDelete(userId);

    res.clearCookie("token");

    return res.status(200).json({
      message: "User profile deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
});

module.exports = profileRouter
