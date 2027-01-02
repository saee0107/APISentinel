import mongoose from "mongoose";

const keyValueSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 120,
  },
  value: {
    type: String,
    default: "",
  },
}, { _id: false });

const savedRequestSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  method: {
    type: String,
    required: true,
    enum: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  },
  url: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2048,
  },
  headers: {
    type: [keyValueSchema],
    default: [],
  },
  queryParams: {
    type: [keyValueSchema],
    default: [],
  },
  body: {
    type: mongoose.Schema.Types.Mixed,
    default: undefined,
  },
  timeout: {
    type: Number,
    min: 1,
    max: 30_000,
    default: 10_000,
  },
  schemaBaseline: {
    type: mongoose.Schema.Types.Mixed,
    default: undefined,
  },
  collection: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Collection",
    default: null,
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
}, { timestamps: true, suppressReservedKeysWarning: true });

savedRequestSchema.index({ owner: 1, collection: 1, updatedAt: -1 });
savedRequestSchema.index({ owner: 1, method: 1 });
savedRequestSchema.index({ owner: 1, createdAt: -1 });

const SavedRequest = mongoose.models.SavedRequest || mongoose.model("SavedRequest", savedRequestSchema);

export default SavedRequest;
