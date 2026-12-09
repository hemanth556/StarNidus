const mongoose = require("mongoose")

const connectDb = async()=>{
   await mongoose.connect("mongodb+srv://NamastheDev:Hemanth1815@namasthenode.f3hkrd2.mongodb.net/",{ dbName: "starnidus" })
   console.log("DB Connected Successfully")
}


module.exports={
    connectDb
}