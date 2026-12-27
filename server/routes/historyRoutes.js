import { Router } from "express";
import {
  clearExecutionHistory,
  deleteExecutionHistory,
  getExecutionHistory,
  getExecutionHistoryStats,
  listExecutionHistory,
} from "../controllers/historyController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const historyRouter = Router();
historyRouter.use(authMiddleware);
historyRouter.get("/stats", getExecutionHistoryStats);
historyRouter.get("/", listExecutionHistory);
historyRouter.get("/:id", getExecutionHistory);
historyRouter.delete("/", clearExecutionHistory);
historyRouter.delete("/:id", deleteExecutionHistory);

export default historyRouter;
