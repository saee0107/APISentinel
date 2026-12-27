import axios from "axios";
import { clearAuthToken, readAuthToken } from "../utils/authToken";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api",
  timeout: 10000,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = readAuthToken();
  const isPublicAuthRequest = /\/auth\/(login|register)(\?|$)/.test(config.url || "");
  if (token && !isPublicAuthRequest) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use((response) => response, (error) => {
  const status = error.response?.status;
  const url = error.config?.url || "";
  if (status === 401 && readAuthToken() && !/\/auth\/(login|register)(\?|$)/.test(url)) {
    clearAuthToken();
    window.dispatchEvent(new CustomEvent("apisentinel:session-expired"));
  }
  error.userMessage = error.response?.data?.message
    || (error.code === "ECONNABORTED" ? "The server took too long to respond. Please try again." : "Unable to reach the APISentinel server. Check your connection and try again.");
  return Promise.reject(error);
});

export default api;
