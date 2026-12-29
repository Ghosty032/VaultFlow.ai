/**
 * VaultFlow.ai — API Client
 * Handles communication with the FastAPI backend.
 */
import axios from "axios";
import type { RoadmapStep } from "./roadmap";
import { addUnclaimed } from "./unclaimed";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

const api = axios.create({
  baseURL: API_BASE,
});

const TOKEN_KEY = "vaultflow_token";

export const getAuthToken = () => localStorage.getItem(TOKEN_KEY);

export function setAuthToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

// Attach the login token if signed in
api.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Whether a request was refused because the roadmap is someone else's, or doesn't exist */
export const isNoAccess = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 403;

/** Call back when the server turns down the current login. Returns a function that stops it. */
export function onLoginRejected(callback: () => void) {
  const id = api.interceptors.response.use(undefined, (error) => {
    const sent = error.config?.headers?.Authorization;
    if (error.response?.status === 401 && sent && sent === `Bearer ${getAuthToken()}`) callback();
    return Promise.reject(error);
  });
  return () => api.interceptors.response.eject(id);
}

export interface User {
  id: string;
  email: string | null;
  name: string | null;
  picture: string | null;
}

/** Exchange a Google credential for a VaultFlow login */
export async function exchangeGoogleCredential(
  credential: string
): Promise<{ token: string; user: User }> {
  const { data } = await api.post("/auth/google", { credential });
  return data;
}

/** Get the signed-in user */
export async function getCurrentUser(): Promise<User> {
  const { data } = await api.get("/auth/me");
  return data;
}

/** Invalidate the current login token on the server */
export async function revokeLogin(): Promise<void> {
  await api.post("/auth/logout");
}

interface UploadResponse {
  session_id: string;
  /** Only for a new roadmap made without signing in */
  claim_token: string | null;
}

/** Keep the key of a roadmap made without signing in, so it can be added to an account later */
function keepClaimToken(data: UploadResponse): UploadResponse {
  if (data.claim_token) addUnclaimed(data.session_id, data.claim_token);
  return data;
}

/** Add a roadmap made without signing in to the signed-in user's account */
export async function claimRoadmap(sessionId: string, token: string): Promise<void> {
  await api.post(`/claim/${sessionId}`, { claim_token: token });
}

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
  return keepClaimToken(data);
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
  return keepClaimToken(data);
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
  return keepClaimToken(data);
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

export interface QuizQuestion {
  question: string;
  options: string[];
  /** Position of the correct option */
  answer: number;
  /** The sentence in the notes that proves it */
  quote: string;
  pointer: string;
}

/** Get a few questions about one step. Slow the first time, while they are written. */
export async function getQuiz(sessionId: string, concept: string): Promise<QuizQuestion[]> {
  const { data } = await api.post(`/quiz/${sessionId}`, { concept });
  return data.questions;
}

export interface Score {
  right: number;
  total: number;
}

export interface SavedStep {
  concept: string;
  /** Null if it isn't learned */
  learned_at: string | null;
  /** Best quick check result */
  score: Score | null;
}

/** Get the signed-in user's progress through a roadmap */
export async function getProgress(sessionId: string): Promise<SavedStep[]> {
  const { data } = await api.get(`/progress/${sessionId}`);
  return data.steps;
}

/** Save some steps to the signed-in user's account. Returns their full progress. */
export async function saveProgress(sessionId: string, steps: SavedStep[]): Promise<SavedStep[]> {
  const { data } = await api.put(`/progress/${sessionId}`, { steps }, { timeout: 15000 });
  return data.steps;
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
  steps: RoadmapStep[];
  /** Names of the learned concepts */
  learned: string[];
}

/** Get user roadmap history */
export async function getHistory(): Promise<RoadmapHistoryItem[]> {
  const { data } = await api.get("/history");
  return data;
}

export default api;
