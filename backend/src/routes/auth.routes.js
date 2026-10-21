const express=require("express")
const  authController=require("../controllers/auth.controller")
const authMiddleware=require("../middleware/auth.middleware")

const router=express.Router()

/* POST /api/auth/register */
router.post("/register",authController.userRegisterController)

/* POST /api/auth/login */
router.post("/login",authController.userLoginController)

/* POST /api/auth/logout */
router.post("/logout",authController.userLogoutController)
router.get("/me",authMiddleware.authMiddleware,authController.getCurrentUserController)
router.patch("/profile",authMiddleware.authMiddleware,authController.updateProfileController)
module.exports=router