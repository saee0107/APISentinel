import { Router } from "express";
import {
  createCollection,
  deleteCollection,
  getCollection,
  listCollections,
  updateCollection,
} from "../controllers/collectionController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const collectionRouter = Router();
collectionRouter.use(authMiddleware);
collectionRouter.post("/", createCollection);
collectionRouter.get("/", listCollections);
collectionRouter.get("/:id", getCollection);
collectionRouter.put("/:id", updateCollection);
collectionRouter.delete("/:id", deleteCollection);

export default collectionRouter;
