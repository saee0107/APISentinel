import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { closeDatabase, connectDatabase } from "./config/database.js";
import { createApp } from "./app.js";

dotenv.config({ path: fileURLToPath(new URL("./.env", import.meta.url)) });

const port = Number(process.env.PORT) || 5000;
const app = createApp();
const server = createServer(app);
let shutdownStarted = false;

server.on("error", (error) => {
  console.error("HTTP server error:", error.message);
  process.exitCode = 1;
});

try {
  server.listen(port, () => {
    console.info(`APISentinel API listening on http://localhost:${port} (${process.env.NODE_ENV || "development"})`);
    // Database connection is intentionally non-blocking for API availability.
    void connectDatabase();
  });
} catch (error) {
  console.error("HTTP server could not start:", error.message);
  process.exitCode = 1;
}

async function shutdown(signal) {
  if (shutdownStarted) return;
  shutdownStarted = true;
  console.info(`${signal} received; shutting down APISentinel API`);

  const forceExitTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out; forcing process exit");
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    await closeDatabase();
    clearTimeout(forceExitTimer);
    console.info("APISentinel API shut down cleanly");
  } catch (error) {
    clearTimeout(forceExitTimer);
    console.error("Error during graceful shutdown:", error.message);
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
