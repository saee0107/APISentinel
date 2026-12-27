import api from "./api";
import { notifyDashboardDataChanged } from "./dashboard";

export async function executeApiRequest(configuration) {
  const backendTimeout = Number(configuration.timeout);
  const clientTimeout = Number.isFinite(backendTimeout) && backendTimeout > 0
    ? Math.min(backendTimeout + 5_000, 35_000)
    : 15_000;
  try {
    const { data } = await api.post("/requests/execute", configuration, { timeout: clientTimeout });
    if (data.data?.historyId) notifyDashboardDataChanged();
    return data.data;
  } catch (error) {
    if (error.response?.data?.historyId) notifyDashboardDataChanged();
    throw error;
  }
}
