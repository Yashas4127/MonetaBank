const userModel =require("../models/user.model")
const jwt =require("jsonwebtoken")
const tokenBlackListModel=require("../models/blackList.model")

const emailServices=require("../services/email.services")
/** 
* - ser register controller
* - POST /api/auth/register
*/

async function userRegisterController(req,res){
    const {email,name,password}=req.body;

    const isExists=await userModel.findOne({
        email:email
    })

    if(isExists){
        return res.status(422).json({
            message:"User already exists",
            status:"failed"
        })
    }

    const user =await userModel.create({
        email,password,name
    })

    const token =jwt.sign({userId:user._id},process.env.JWT_SECRET,{expiresIn:"3d"})
    res.cookie("token",token)
    res.status(201).json({
        message:"User created succesfully",
        user:{
            email:user.email,
            name:user.name
        },
        token
    })

    await emailServices.sendRegistrationEmail(user.email,user.name)

}


/** 
* - ser register controller
* - POST /api/auth/login
*/
async function userLoginController(req,res){
    const {email,password}=req.body
    const user=await userModel.findOne({email}).select("+password")
    if(!user){
        return res.status(401).json({
            message:"Invalid Creditals"
        })
    }

    const isValid=await user.compareMethod(password);
    if(!isValid){
         return res.status(401).json({
            message:"Invalid Creditals"
        })
    }
        const token =jwt.sign({userId:user._id},process.env.JWT_SECRET,{expiresIn:"3d"})
    res.cookie("token",token)
    res.status(201).json({
        message:"User login succesfully",
        user:{
            email:user.email,
            name:user.name
        }
    })
}
async function userLogoutController(req, res) {
    const token = req.cookies.token || req.headers.authorization?.split(" ")[ 1 ]

    if (!token) {
        return res.status(200).json({
            message: "User logged out successfully"
        })
    }



    await tokenBlackListModel.create({
        token: token
    })

    res.clearCookie("token")

    res.status(200).json({
        message: "User logged out successfully"
    })

}

async function getCurrentUserController(req, res) {
    const user = await userModel.findById(req.user._id).select("+systemUser")
    res.status(200).json({
        user: {
            id: user._id,
            email: user.email,
            name: user.name,
            systemUser: user.systemUser,
            createdAt: user.createdAt
        }
    })
}

async function updateProfileController(req, res) {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : ""
    if (!name || name.length > 100) {
        return res.status(400).json({ message: "Name must be between 1 and 100 characters" })
    }
    const user = await userModel.findByIdAndUpdate(
        req.user._id,
        { name },
        { new: true, runValidators: true }
    ).select("+systemUser")
    res.status(200).json({
        user: {
            id: user._id,
            email: user.email,
            name: user.name,
            systemUser: user.systemUser,
            createdAt: user.createdAt
        }
    })
}

module.exports={userRegisterController,userLoginController,userLogoutController,getCurrentUserController,updateProfileController}