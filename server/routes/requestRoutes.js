import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { executeRequest } from "../controllers/requestController.js";
import {
  createSavedRequest,
  deleteSavedRequest,
  deleteResponseSchemaBaseline,
  duplicateSavedRequest,
  executeSavedRequest,
  getSavedRequest,
  listSavedRequests,
  saveResponseSchemaBaseline,
  updateSavedRequest,
} from "../controllers/savedRequestController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const requestRouter = Router();

const executionRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: () => {
    const configuredLimit = Number(process.env.REQUEST_EXECUTION_RATE_LIMIT_MAX);
    return Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 30;
  },
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler(_request, response) {
    response.status(429).json({ success: false, error: { code: "RATE_LIMITED", message: "Too many API executions. Please try again shortly." } });
  },
});

requestRouter.use(authMiddleware);
requestRouter.post("/execute", executionRateLimit, executeRequest);
requestRouter.post("/:id/execute", executionRateLimit, executeSavedRequest);
requestRouter.post("/:id/schema-baseline", saveResponseSchemaBaseline);
requestRouter.delete("/:id/schema-baseline", deleteResponseSchemaBaseline);
requestRouter.post("/:id/duplicate", duplicateSavedRequest);
requestRouter.post("/", createSavedRequest);
requestRouter.get("/", listSavedRequests);
requestRouter.get("/:id", getSavedRequest);
requestRouter.put("/:id", updateSavedRequest);
requestRouter.delete("/:id", deleteSavedRequest);

export default requestRouter;
