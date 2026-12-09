const express = require("express");

const cookieParser = require("cookie-parser");
const authRouter = require("./routes/auth.routes");
const accountRouter = require("./routes/account.routes");
const  transactionRouter  =
    require("./routes/transaction.routes");
const adminRouter = require("./routes/admin.routes")
const loanRouter = require("./routes/loan.routes")
const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const app = express();

app.use((req, res, next) => {
    const origin = process.env.FRONTEND_ORIGIN || "http://localhost:5173"
    if (req.headers.origin === origin) {
        res.setHeader("Access-Control-Allow-Origin", origin)
        res.setHeader("Access-Control-Allow-Credentials", "true")
        res.setHeader("Vary", "Origin")
    }
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization")
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
    if (req.method === "OPTIONS") {
        return res.sendStatus(204)
    }
    next()
})
app.use(express.json());
app.use(cookieParser()); // Fixed

app.get("/", (req, res) => {
    console.log("working");
    res.send("Server is working!");
});

/**
* -Routes required
*/
app.use("/api/auth", authRouter);
app.use("/api/accounts", accountRouter);
app.use("/api/transactions", transactionRouter);
app.use("/api/admin", adminRouter)
app.use("/api/loans", loanRouter)

module.exports = app;