import api from "./api";
import { notifyDashboardDataChanged } from "./dashboard";

export async function createSavedRequest(input) {
  const { data } = await api.post("/requests", input);
  return data.data;
}

export async function getSavedRequest(id) {
  const { data } = await api.get(`/requests/${encodeURIComponent(id)}`);
  return data.data;
}

export async function deleteSavedRequest(id) {
  const { data } = await api.delete(`/requests/${encodeURIComponent(id)}`);
  return data;
}

export async function executeSavedRequest(id) {
  try {
    const { data } = await api.post(`/requests/${encodeURIComponent(id)}/execute`, {}, { timeout: 35_000 });
    if (data.data?.historyId) notifyDashboardDataChanged();
    return data.data;
  } catch (error) {
    if (error.response?.data?.historyId) notifyDashboardDataChanged();
    throw error;
  }
}
