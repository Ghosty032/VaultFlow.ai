/**
 * VaultFlow.ai — API Client
 * Handles communication with the FastAPI backend.
 */
import axios from "axios";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

const api = axios.create({
  baseURL: API_BASE,
});

// Attach Supabase token if available
api.interceptors.request.use(async (config) => {
  const { supabase } = await import("./supabaseClient");
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session?.access_token) {
    config.headers.Authorization = `Bearer ${session.access_token}`;
  }
  return config;
});

/** Upload files to the backend */
export async function uploadFiles(
  files: File[],
  sessionId?: string
): Promise<{ session_id: string }> {
  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));
  if (sessionId) formData.append("session_id", sessionId);

  const { data } = await api.post("/upload/files", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

/** Upload links (YouTube / web page URLs) */
export async function uploadLinks(
  urls: string[],
  sessionId?: string
): Promise<{ session_id: string }> {
  const { data } = await api.post("/upload/links", {
    urls,
    session_id: sessionId,
  });
  return data;
}

/** Upload files via Google Drive ID */
export async function uploadDriveFile(
  fileId: string,
  accessToken: string,
  fileName: string,
  sessionId?: string
): Promise<{ session_id: string }> {
  const { data } = await api.post("/upload/drive", {
    file_id: fileId,
    access_token: accessToken,
    file_name: fileName,
    session_id: sessionId,
  });
  return data;
}

/** Poll session status */
export async function getSessionStatus(sessionId: string) {
  const { data } = await api.get(`/session/${sessionId}`);
  return data;
}

/** Poll single item status */
export async function getItemStatus(itemId: string) {
  const { data } = await api.get(`/status/${itemId}`);
  return data;
}

/** Get NIR chunks for a session */
export async function getNirChunks(sessionId: string) {
  const { data } = await api.get(`/nir/${sessionId}`);
  return data;
}

/** Fetch topic-specific facts */
export async function getSessionFacts(sessionId: string): Promise<string[]> {
  try {
    const { data } = await api.get(`/facts/${sessionId}`);
    return data.facts || [];
  } catch {
    return []; // Tier 1 fallback — zero degradation
  }
}

/** Generate roadmap (triggers concept extraction + graph + roadmap) */
export async function generateRoadmap(sessionId: string) {
  const { data } = await api.post(`/roadmap/${sessionId}`, null, {
    timeout: 300000, // 5 minutes for NIM LLM calls
  });
  return data;
}

/** Get a previously generated roadmap */
export async function getRoadmap(sessionId: string) {
  const { data } = await api.get(`/roadmap/${sessionId}`);
  return data;
}

/** Get the concept graph for a session */
export async function getConceptGraph(sessionId: string) {
  const { data } = await api.get(`/graph/${sessionId}`);
  return data;
}

/** Semantic search across chunks */
export async function searchChunks(sessionId: string, query: string) {
  const { data } = await api.get(`/search/${sessionId}`, {
    params: { q: query },
  });
  return data;
}

export interface RoadmapHistoryItem {
  id: string;
  session_id: string;
  created_at: string;
  steps: unknown[];
}

/** Get user roadmap history */
export async function getHistory(): Promise<RoadmapHistoryItem[]> {
  const { data } = await api.get("/history");
  return data;
}

export default api;
