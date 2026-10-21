const userModel = require("../models/user.model")
const jwt = require("jsonwebtoken")
const tokenBlackListModel = require("../models/blackList.model")

async function getAuthenticatedUser(req, res) {
    const token = req.cookies.token || req.headers.authorization?.split(" ")[1]
    if (!token) {
        res.status(401).json({ message: "Unauthorized access, token is missing" })
        return null
    }

    let decoded
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET)
    } catch (error) {
        res.status(401).json({ message: "Unauthorized access, token is invalid" })
        return null
    }

    if (await tokenBlackListModel.exists({ token })) {
        res.status(401).json({ message: "Unauthorized access, token is invalid" })
        return null
    }

    const user = await userModel.findById(decoded.userId)
    if (!user) {
        res.status(401).json({ message: "Unauthorized access, user no longer exists" })
        return null
    }
    return user
}

async function authMiddleware(req, res, next) {
    req.user = await getAuthenticatedUser(req, res)
    if (req.user) {
        return next()
    }
}

async function authSystemUserMiddleware(req, res, next) {
    const authenticatedUser = await getAuthenticatedUser(req, res)
    if (!authenticatedUser) {
        return
    }
    const user = await userModel.findById(authenticatedUser._id).select("+systemUser")
    if (!user?.systemUser) {
        return res.status(403).json({
            message: "Forbidden access, not a system user"
        })
    }
    req.user = user
    return next()
}

module.exports = {
    authMiddleware,
    authSystemUserMiddleware
}
