import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { getCurrentUser, loginUser, registerUser, updateCurrentUser } from "../controllers/authController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const authRouter = Router();

const authenticationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => {
    const configuredLimit = Number(process.env.AUTH_RATE_LIMIT_MAX);
    return Number.isInteger(configuredLimit) && configuredLimit > 0
      ? configuredLimit
      : process.env.NODE_ENV === "production" ? 10 : 30;
  },
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler(_request, response) {
    response.status(429).json({ success: false, message: "Too many authentication attempts. Please try again later." });
  },
});

authRouter.post("/register", authenticationRateLimit, registerUser);
authRouter.post("/login", authenticationRateLimit, loginUser);
authRouter.get("/me", authMiddleware, getCurrentUser);
authRouter.put("/me", authMiddleware, updateCurrentUser);

export default authRouter;
