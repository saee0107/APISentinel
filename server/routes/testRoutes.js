import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { executeTestRun, getTestResult, getTestResultStats, listTestResults } from "../controllers/testController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const testRouter = Router();

const testExecutionRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: () => {
    const configuredLimit = Number(process.env.TEST_EXECUTION_RATE_LIMIT_MAX);
    return Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 10;
  },
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler(_request, response) {
    response.status(429).json({ success: false, error: { code: "RATE_LIMITED", message: "Too many automated test runs. Please try again shortly." } });
  },
});

testRouter.use(authMiddleware);
testRouter.post("/execute", testExecutionRateLimit, executeTestRun);
testRouter.get("/results/stats", getTestResultStats);
testRouter.get("/results", listTestResults);
testRouter.get("/results/:id", getTestResult);

export default testRouter;
