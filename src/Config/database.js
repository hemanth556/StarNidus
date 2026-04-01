const mongoose = require("mongoose")

const connectDb = async()=>{
   try {
     await mongoose.connect("mongodb+srv://NamastheDev:JxbfaPNWPNBZfSEQ@namasthenode.f3hkrd2.mongodb.net/DevTinder")
     console.log("DB Connected Successfully")
   } catch (error) {
      console.log("Failed to connect db")
   }
}


module.exports={
    connectDb
}