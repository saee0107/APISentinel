import mongoose from "mongoose";

const qualityAnalysisSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  executionHistory: { type: mongoose.Schema.Types.ObjectId, ref: "ExecutionHistory", default: null },
  testResult: { type: mongoose.Schema.Types.ObjectId, ref: "TestResult", default: null },
  score: { type: Number, min: 0, max: 100, default: null },
  rating: { type: String, required: true },
  availableWeight: { type: Number, min: 0, max: 600, required: true },
  weights: { type: mongoose.Schema.Types.Mixed, required: true },
  dimensions: { type: mongoose.Schema.Types.Mixed, required: true },
  findings: { type: [mongoose.Schema.Types.Mixed], default: [] },
  recommendations: { type: [mongoose.Schema.Types.Mixed], default: [] },
  calculation: { type: String, required: true },
  analyzedAt: { type: Date, required: true },
}, { timestamps: true });

qualityAnalysisSchema.index({ owner: 1, analyzedAt: -1 });
const QualityAnalysis = mongoose.models.QualityAnalysis || mongoose.model("QualityAnalysis", qualityAnalysisSchema);
export default QualityAnalysis;
