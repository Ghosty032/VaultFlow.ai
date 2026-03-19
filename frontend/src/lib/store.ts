/**
 * VaultFlow.ai — Upload Store (Zustand)
 * Global state for the upload queue: files, links, per-item status.
 */
import { create } from "zustand";

export type ItemStatus = "pending" | "uploading" | "processing" | "done" | "error";

export interface QueueItem {
  id: string; // local ID before backend assigns one
  backendId?: string; // backend item ID (set after upload)
  name: string;
  type: "file" | "youtube" | "webpage" | "google_drive";
  status: ItemStatus;
  errorMessage?: string;
  file?: File; // only for file items
  url?: string; // only for link items
  fileId?: string; // only for google_drive
  accessToken?: string; // only for google_drive
}

interface BackendItem {
  id: string;
  original_name: string;
  status: string;
  error_message?: string;
}

interface SessionData {
  items: BackendItem[];
}

interface UploadStore {
  items: QueueItem[];
  sessionId: string | null;
  maxItems: number;

  // Actions
  addFiles: (files: File[]) => void;
  addLink: (url: string) => void;
  addDriveFile: (fileId: string, accessToken: string, fileName: string) => void;
  removeItem: (id: string) => void;
  setSessionId: (id: string) => void;
  updateItemStatus: (id: string, status: ItemStatus, errorMessage?: string) => void;
  setBackendId: (localId: string, backendId: string) => void;
  updateFromSession: (sessionData: SessionData) => void;
  clearAll: () => void;
  getRemainingSlots: () => number;
}

let counter = 0;
const genId = () => `local-${++counter}-${Date.now()}`;

function classifyUrl(url: string): "youtube" | "webpage" {
  if (url.includes("youtube.com") || url.includes("youtu.be")) return "youtube";
  return "webpage";
}

export const useUploadStore = create<UploadStore>((set, get) => ({
  items: [],
  sessionId: null,
  maxItems: 20,

  addFiles: (files: File[]) => {
    const remaining = get().getRemainingSlots();
    const toAdd = files.slice(0, remaining);
    const newItems: QueueItem[] = toAdd.map((file) => ({
      id: genId(),
      name: file.name,
      type: "file" as const,
      status: "pending" as const,
      file,
    }));
    set((state) => ({ items: [...state.items, ...newItems] }));
  },

  addLink: (url: string) => {
    if (get().getRemainingSlots() <= 0) return;
    const linkType = classifyUrl(url);
    const newItem: QueueItem = {
      id: genId(),
      name: url,
      type: linkType,
      status: "pending",
      url,
    };
    set((state) => ({ items: [...state.items, newItem] }));
  },

  addDriveFile: (fileId: string, accessToken: string, fileName: string) => {
    if (get().getRemainingSlots() <= 0) return;
    const newItem: QueueItem = {
      id: genId(),
      name: fileName,
      type: "google_drive",
      status: "pending",
      fileId,
      accessToken,
    };
    set((state) => ({ items: [...state.items, newItem] }));
  },

  removeItem: (id: string) => {
    set((state) => ({ items: state.items.filter((i) => i.id !== id) }));
  },

  setSessionId: (id: string) => set({ sessionId: id }),

  updateItemStatus: (id, status, errorMessage) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id || item.backendId === id
          ? { ...item, status, errorMessage }
          : item
      ),
    }));
  },

  setBackendId: (localId, backendId) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.id === localId ? { ...item, backendId } : item
      ),
    }));
  },

  updateFromSession: (sessionData: SessionData) => {
    if (!sessionData?.items) return;
    set((state) => ({
      items: state.items.map((item) => {
        const backendItem = sessionData.items.find(
          (bi) => bi.id === item.backendId || bi.original_name === item.name
        );
        if (backendItem) {
          return {
            ...item,
            backendId: backendItem.id,
            status: backendItem.status as ItemStatus,
            errorMessage: backendItem.error_message,
          };
        }
        return item;
      }),
    }));
  },

  clearAll: () => set({ items: [], sessionId: null }),

  getRemainingSlots: () => get().maxItems - get().items.length,
}));
