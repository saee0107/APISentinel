import { Router } from "express";
import authRouter from "./authRoutes.js";
import collectionRouter from "./collectionRoutes.js";
import healthRouter from "./healthRoutes.js";
import historyRouter from "./historyRoutes.js";
import requestRouter from "./requestRoutes.js";
import qualityRouter from "./qualityRoutes.js";
import testRouter from "./testRoutes.js";
import { notImplementedMiddleware } from "../middleware/notImplementedMiddleware.js";

const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/collections", collectionRouter);
apiRouter.use("/requests", requestRouter);
apiRouter.use("/tests", testRouter);
apiRouter.use("/history", historyRouter);
apiRouter.use("/quality", qualityRouter);
apiRouter.use("/analytics", notImplementedMiddleware);
apiRouter.use("/reports", notImplementedMiddleware);

export default apiRouter;
