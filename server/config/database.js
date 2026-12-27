import mongoose from "mongoose";

let connectionAttempt;

mongoose.connection.on("connected", () => {
  console.info("MongoDB connection established");
});

mongoose.connection.on("disconnected", () => {
  console.warn("MongoDB connection closed");
});

mongoose.connection.on("error", (error) => {
  console.error("MongoDB connection error:", error.name);
});

export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

export async function connectDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) {
    console.info("MONGODB_URI is not configured; database connection skipped");
    return false;
  }

  if (mongoose.connection.readyState === 1) return true;
  if (connectionAttempt) return connectionAttempt;

  connectionAttempt = mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })
    .then(() => true)
    .catch((error) => {
      // The API can still serve non-database routes while MongoDB is unavailable.
      console.error("MongoDB connection could not be established:", error.name);
      return false;
    })
    .finally(() => {
      connectionAttempt = undefined;
    });

  return connectionAttempt;
}

export async function closeDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export { mongoose };
