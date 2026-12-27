import { Router } from "express";
import { getDatabaseHealth, getHealth } from "../controllers/healthController.js";

const healthRouter = Router();

healthRouter.get("/", getHealth);
healthRouter.get("/database", getDatabaseHealth);

export default healthRouter;
