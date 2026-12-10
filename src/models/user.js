const mongoose = require("mongoose")
const validator = require("validator")
const bcrypt = require("bcrypt")

const userSchema = new mongoose.Schema({
  firstName: {
    type: String,
    required: true
  },

  lastName: {
    type: String,
    required: true,
  },

  emailId: {
    type: String,
    required: true,
    lowercase: true,
    unique: true,
    trim: true,
    validate(value) {
      if (!validator.isEmail(value)) {
        throw new Error("Invalid email Address")
      }
    }
  },

  password: {
    type: String,
    required: true
  },

  dob: {
    type: Date,
   
  },
birthdayEmailSentYear: {
  type: Number,
  default: null
},
anniversaryEmailSentYear: {
  type: Number,
  default: null
},
birthdayPopupDismissedYear: {
  type: Number,
  default: null
},
anniversaryPopupDismissedYear: {
  type: Number,
  default: null
},

  gender: {
    type: String,
    lowercase: true,
    enum: ["male", "female", "others",""]
  },

  photoUrl: {
    type: String,
    default:"https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=800",
    validate(value) {
      if (value && !validator.isURL(value)) {
        throw new Error("Invalid photo URL")
      }
    }
  },

  experience: [
    {
      company:String,
      role:String,
      startDate:Date,
      endDate:Date,
      description:String,
      isCurrent:Boolean
    }
  ],

  role: {
    type: String,
    
  },

  skills: {
    type: [String]
  },

  about: {
    type: String,
    maxLength: 300,
  },

  github: {
    type: String,
    validate(value) {
      if (value && !validator.isURL(value)) {
        throw new Error("Invalid GitHub URL")
      }
    }
  },

  linkedin: {
    type: String,
    validate(value) {
      if (value && !validator.isURL(value)) {
        throw new Error("Invalid LinkedIn URL")
      }
    }
  },

  portfolio: {
    type: String,
    validate(value) {
      if (value && !validator.isURL(value)) {
        throw new Error("Invalid portfolio URL")
      }
    }
  },

  location: {
    type: String,
    trim: true
  }

}, {
  timestamps: true
})

userSchema.virtual("age").get(function () {
  if (!this.dob) return null;

  const today = new Date();
  const birthDate = new Date(this.dob);

  let age = today.getFullYear() - birthDate.getFullYear();

  const monthDiff = today.getMonth() - birthDate.getMonth();
  const dayDiff = today.getDate() - birthDate.getDate();

  if (monthDiff < 0 || (monthDiff === 0 && dayDiff < 0)) {
    age--;
  }

  return age;
});

userSchema.set("toJSON", { virtuals: true });
userSchema.set("toObject", { virtuals: true });


userSchema.methods.printName = function () {
  console.log("from schema method:", this.firstName + " " + this.lastName)
}

userSchema.methods.validatePassword = async function (userSentPassword) {
  return await bcrypt.compare(userSentPassword, this.password)
}

const User = mongoose.model("user", userSchema)

module.exports = User
