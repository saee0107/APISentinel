import { Router } from "express";
import { analyzeQuality, getQualityAnalysis, getQualityStats, listQualityAnalyses } from "../controllers/qualityController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const router = Router();
router.use(authMiddleware);
router.post("/analyze", analyzeQuality);
router.get("/stats", getQualityStats);
router.get("/", listQualityAnalyses);
router.get("/:id", getQualityAnalysis);
export default router;
