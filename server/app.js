import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import morgan from "morgan";
import { corsOptions } from "./config/corsOptions.js";
import { errorMiddleware } from "./middleware/errorMiddleware.js";
import { notFoundMiddleware } from "./middleware/notFoundMiddleware.js";
import apiRouter from "./routes/index.js";

export function createApp() {
  const app = express();
  const isProduction = process.env.NODE_ENV === "production";
  morgan.token("safe-path", (request) => request.path);

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors(corsOptions));
  app.use(morgan(isProduction
    ? ":method :safe-path :status :response-time ms"
    : ":method :safe-path :status :response-time ms :date[iso]", {
    skip: () => process.env.NODE_ENV === "test",
  }));

  const apiRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.API_RATE_LIMIT_MAX) || (isProduction ? 100 : 500),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler(_request, response) {
      response.status(429).json({
        success: false,
        message: "Too many requests. Please try again later.",
      });
    },
  });

  app.use("/api", apiRateLimiter);

  // Keep request bodies small and parse URL-encoded form data without nested object keys.
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.use("/api", apiRouter);
  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
