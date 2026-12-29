import { AlertCircle, Check, Loader2 } from "lucide-react";
import type { ItemStatus as Status } from "@/lib/store";

const LABELS: Record<Status, string> = {
  pending: "Waiting",
  uploading: "Uploading",
  processing: "Reading",
  done: "Ready",
  error: "Couldn't read",
};

export default function ItemStatus({ status }: { status: Status }) {
  const tone = status === "error" ? "text-fault" : status === "done" ? "text-mark" : "text-dust";
  return (
    <span className={`flex flex-shrink-0 items-center gap-1.5 text-sm ${tone}`}>
      {status === "done" && <Check className="h-4 w-4" aria-hidden="true" />}
      {status === "error" && <AlertCircle className="h-4 w-4" aria-hidden="true" />}
      {(status === "uploading" || status === "processing") && (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      )}
      {LABELS[status]}
    </span>
  );
}
