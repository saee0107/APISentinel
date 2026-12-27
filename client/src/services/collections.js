import api from "./api";

export async function listCollections() {
  const { data } = await api.get("/collections", { params: { page: 1, limit: 100 } });
  return data.data;
}

export async function createCollection(input) {
  const { data } = await api.post("/collections", input);
  return data.data;
}

export async function getCollection(id) {
  const { data } = await api.get(`/collections/${encodeURIComponent(id)}`);
  return data.data;
}

export async function renameCollection(id, name) {
  const { data } = await api.put(`/collections/${encodeURIComponent(id)}`, { name });
  return data.data;
}

export async function deleteCollection(id) {
  const { data } = await api.delete(`/collections/${encodeURIComponent(id)}`);
  return data;
}
