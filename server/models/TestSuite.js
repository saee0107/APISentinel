import mongoose from "mongoose";

const testConfigurationSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  target: {
    type: String,
    required: true,
    enum: ["status", "body", "header", "responseTime"],
  },
  operator: {
    type: String,
    required: true,
    enum: ["equals", "notEquals", "contains", "lessThan", "greaterThan", "exists"],
  },
  path: {
    type: String,
    trim: true,
    default: "",
  },
  expected: {
    type: mongoose.Schema.Types.Mixed,
    default: undefined,
  },
}, { _id: true });

const assertionDefinitionSchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
    enum: ["STATUS_CODE", "RESPONSE_TIME", "RESPONSE_BODY_EQUALS", "RESPONSE_BODY_CONTAINS", "RESPONSE_BODY_EXISTS", "RESPONSE_HEADER_EXISTS", "RESPONSE_HEADER_EQUALS", "RESPONSE_SIZE"],
  },
  path: { type: String, trim: true, default: undefined },
  header: { type: String, trim: true, default: undefined },
  expected: { type: mongoose.Schema.Types.Mixed, default: undefined },
}, { _id: true });

const requestConfigurationSchema = new mongoose.Schema({
  method: { type: String, enum: ["GET", "POST", "PUT", "PATCH", "DELETE"], required: true },
  url: { type: String, required: true, trim: true },
  headers: { type: mongoose.Schema.Types.Mixed, default: {} },
  queryParams: { type: mongoose.Schema.Types.Mixed, default: {} },
  body: { type: mongoose.Schema.Types.Mixed, default: undefined },
  timeout: { type: Number, min: 1, max: 30_000, default: 10_000 },
}, { _id: false });

const testSuiteSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    trim: true,
    default: "",
  },
  collection: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Collection",
    default: null,
  },
  savedRequest: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "SavedRequest",
    default: null,
  },
  request: {
    type: requestConfigurationSchema,
    default: undefined,
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  tests: {
    type: [testConfigurationSchema],
    default: [],
  },
  assertions: {
    type: [assertionDefinitionSchema],
    default: [],
  },
}, { timestamps: true, suppressReservedKeysWarning: true });

testSuiteSchema.index({ owner: 1, collection: 1, updatedAt: -1 });

const TestSuite = mongoose.models.TestSuite || mongoose.model("TestSuite", testSuiteSchema);

export default TestSuite;
