import mongoose from "mongoose";

const executionHistorySchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  savedRequest: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "SavedRequest",
    default: null,
  },
  testSuite: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "TestSuite",
    default: null,
  },
  testResult: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "TestResult",
    default: null,
  },
  executionType: {
    type: String,
    required: true,
    enum: ["request", "test"],
  },
  method: {
    type: String,
    enum: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    default: null,
  },
  url: {
    type: String,
    maxlength: 2048,
    default: "",
  },
  responseStatus: {
    type: Number,
    min: 100,
    max: 599,
    default: null,
  },
  responseTime: {
    type: Number,
    min: 0,
    default: null,
  },
  responseSize: {
    type: Number,
    min: 0,
    default: null,
  },
  responseHeaderNames: {
    type: [{ type: String, enum: ["content-type", "content-encoding", "cache-control", "vary", "content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy"] }],
    default: [],
  },
  status: {
    type: String,
    required: true,
    enum: ["success", "failed", "error"],
  },
  errorCode: {
    type: String,
    trim: true,
    maxlength: 80,
    default: "",
  },
  errorMessage: {
    type: String,
    trim: true,
    maxlength: 300,
    default: "",
  },
  executedAt: {
    type: Date,
    default: Date.now,
  },
}, { timestamps: true });

executionHistorySchema.index({ owner: 1, executedAt: -1 });
executionHistorySchema.index({ owner: 1, executionType: 1, executedAt: -1 });
executionHistorySchema.index({ owner: 1, status: 1, executedAt: -1 });
executionHistorySchema.index({ owner: 1, savedRequest: 1, executedAt: -1 });
executionHistorySchema.index({ owner: 1, method: 1, executedAt: -1 });

const ExecutionHistory = mongoose.models.ExecutionHistory || mongoose.model("ExecutionHistory", executionHistorySchema);

export default ExecutionHistory;
