import api from "./api";
import { notifyDashboardDataChanged } from "./dashboard";

export async function analyzeQuality(historyId, options = {}) {
  const { data } = await api.post("/quality/analyze", { historyId, ...options });
  notifyDashboardDataChanged();
  return data.data;
}

export async function getQualityAnalyses(page = 1, limit = 20) {
  const { data } = await api.get("/quality", { params: { page, limit } });
  return data;
}

export async function getQualityAnalysis(id) {
  const { data } = await api.get(`/quality/${encodeURIComponent(id)}`);
  return data.data;
}
