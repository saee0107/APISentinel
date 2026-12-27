import mongoose from "mongoose";

const assertionResultSchema = new mongoose.Schema({
  name: {
    type: String,
    trim: true,
    default: "",
  },
  type: {
    type: String,
    required: true,
    enum: ["STATUS_CODE", "RESPONSE_TIME", "RESPONSE_BODY_EQUALS", "RESPONSE_BODY_CONTAINS", "RESPONSE_BODY_EXISTS", "RESPONSE_HEADER_EXISTS", "RESPONSE_HEADER_EQUALS", "RESPONSE_SIZE"],
  },
  path: {
    type: String,
    trim: true,
    default: undefined,
  },
  header: {
    type: String,
    trim: true,
    default: undefined,
  },
  passed: {
    type: Boolean,
    required: true,
  },
  expected: {
    type: mongoose.Schema.Types.Mixed,
    default: undefined,
  },
  actual: {
    type: mongoose.Schema.Types.Mixed,
    default: undefined,
  },
  message: {
    type: String,
    trim: true,
    default: "",
  },
}, { _id: false });

const summarySchema = new mongoose.Schema({
  total: { type: Number, required: true, min: 0, default: 0 },
  passed: { type: Number, required: true, min: 0, default: 0 },
  failed: { type: Number, required: true, min: 0, default: 0 },
}, { _id: false });

const testResultSchema = new mongoose.Schema({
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
  status: {
    type: String,
    required: true,
    enum: ["passed", "failed", "error"],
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
  summary: {
    type: summarySchema,
    default: () => ({ total: 0, passed: 0, failed: 0 }),
  },
  executionError: {
    code: { type: String, trim: true, default: undefined },
    message: { type: String, trim: true, default: undefined },
  },
  assertions: {
    type: [assertionResultSchema],
    default: [],
  },
  executedAt: {
    type: Date,
    default: Date.now,
  },
}, { timestamps: true });

testResultSchema.index({ owner: 1, executedAt: -1 });
testResultSchema.index({ savedRequest: 1, executedAt: -1 });
testResultSchema.index({ testSuite: 1, executedAt: -1 });

const TestResult = mongoose.models.TestResult || mongoose.model("TestResult", testResultSchema);

export default TestResult;
