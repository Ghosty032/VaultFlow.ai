"use client";

import {
  FileText,
  FileSpreadsheet,
  Presentation,
  Captions,
  FileCode,
  Youtube,
  Globe,
  X,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Clock,
} from "lucide-react";
import { useUploadStore, type QueueItem, type ItemStatus } from "@/lib/store";

const TYPE_ICONS: Record<string, React.ReactNode> = {
  pdf: <FileText className="w-4 h-4 text-red-400" />,
  docx: <FileSpreadsheet className="w-4 h-4 text-blue-400" />,
  pptx: <Presentation className="w-4 h-4 text-orange-400" />,
  vtt: <Captions className="w-4 h-4 text-green-400" />,
  srt: <Captions className="w-4 h-4 text-green-400" />,
  md: <FileCode className="w-4 h-4 text-purple-400" />,
  youtube: <Youtube className="w-4 h-4 text-red-400" />,
  webpage: <Globe className="w-4 h-4 text-blue-400" />,
};

const STATUS_DISPLAY: Record<ItemStatus, { icon: React.ReactNode; color: string; label: string }> = {
  pending: {
    icon: <Clock className="w-3.5 h-3.5" />,
    color: "text-gray-400",
    label: "Pending",
  },
  uploading: {
    icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    color: "text-yellow-400",
    label: "Uploading",
  },
  processing: {
    icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    color: "text-indigo-400",
    label: "Processing",
  },
  done: {
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    color: "text-emerald-400",
    label: "Done",
  },
  error: {
    icon: <AlertCircle className="w-3.5 h-3.5" />,
    color: "text-red-400",
    label: "Error",
  },
};

function getFileExtension(name: string): string {
  const parts = name.split(".");
  return parts.length > 1 ? parts.pop()!.toLowerCase() : "";
}

function QueueItemRow({ item }: { item: QueueItem }) {
  const removeItem = useUploadStore((s) => s.removeItem);
  const status = STATUS_DISPLAY[item.status];

  const ext = item.type === "file" ? getFileExtension(item.name) : item.type;
  const icon = TYPE_ICONS[ext] || <FileText className="w-4 h-4 text-gray-400" />;

  // Truncate long names
  const displayName =
    item.name.length > 50 ? item.name.slice(0, 47) + "..." : item.name;

  const canRemove = item.status === "pending";

  return (
    <div
      className={`
        flex items-center gap-3 px-4 py-3 rounded-xl
        bg-white/5 border border-white/10
        transition-all duration-300
        ${item.status === "done" ? "border-emerald-500/20 bg-emerald-500/5" : ""}
        ${item.status === "error" ? "border-red-500/20 bg-red-500/5" : ""}
      `}
    >
      {/* File type icon */}
      <div className="flex-shrink-0">{icon}</div>

      {/* Name */}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white truncate">{displayName}</p>
        {item.errorMessage && (
          <p className="text-xs text-red-400 mt-0.5 truncate">{item.errorMessage}</p>
        )}
      </div>

      {/* Status badge */}
      <div className={`flex items-center gap-1.5 text-xs font-medium ${status.color}`}>
        {status.icon}
        <span>{status.label}</span>
      </div>

      {/* Remove button */}
      {canRemove && (
        <button
          onClick={() => removeItem(item.id)}
          className="flex-shrink-0 p-1 rounded-lg hover:bg-white/10 text-gray-500 hover:text-red-400 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export default function ItemQueue() {
  const { items, sessionId, clearAll, getRemainingSlots } = useUploadStore();
  const remaining = getRemainingSlots();

  if (items.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-300">Upload Queue</h3>
        {/* Once uploaded, anything added joins the same roadmap */}
        {sessionId && (
          <button
            type="button"
            onClick={clearAll}
            className="ml-auto mr-3 text-xs text-gray-400 hover:text-white transition-colors"
          >
            Start a new roadmap
          </button>
        )}
        <span
          className={`
            text-xs font-mono px-2.5 py-1 rounded-lg
            ${remaining <= 3 ? "bg-red-500/20 text-red-300" : "bg-white/10 text-gray-400"}
          `}
        >
          {items.length}/20 items
        </span>
      </div>

      <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1 custom-scrollbar">
        {items.map((item) => (
          <QueueItemRow key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}
