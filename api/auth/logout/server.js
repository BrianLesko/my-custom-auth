const express = require("express");
const rateLimiter = require("../middleware"); // Import the rate limiter
const app = express();
const port = process.env.PORT || 3011;

app.use(rateLimiter); // Apply the rate limiter to all requests

app.post("/", (req, res) => {
  // Clear cookie with all attributes that match the original Set-Cookie
  res.clearCookie("bjl_jwt", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: req.headers["x-forwarded-proto"] === "https" || req.secure,
  });
  res.status(200).send({ message: "Logged out successfully" });
});

app.listen(port, () => {
  console.log(`Logout server listening on port ${port}`);
});
