const mongoose=require("mongoose")


function connectToDB(){
    return mongoose.connect(process.env.MONGO_URI)
    .then(()=>{
        console.log("Server connect to DB");
    })
    .catch(err=>{
        console.log("Error connecting DB");
        process.exit(1)
    })
}

module.exports=connectToDB