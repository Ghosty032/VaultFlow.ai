"use client";

import { X } from "lucide-react";
import ItemStatus from "@/components/ItemStatus";
import { useUploadStore } from "@/lib/store";

export default function ItemQueue() {
  const { items, sessionId, maxItems, removeItem, clearAll } = useUploadStore();

  if (items.length === 0) return null;

  return (
    <section aria-labelledby="queue-heading">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="queue-heading" className="font-bold">
          Your materials
        </h2>
        <span className="text-sm text-dust">
          {items.length} of {maxItems}
        </span>
      </div>

      <ul className="mt-2 divide-y divide-rule border-y border-rule">
        {items.map((item) => (
          <li key={item.id} className="flex min-h-[3rem] items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate" title={item.name}>{item.name}</p>
              {item.errorMessage && <p className="break-words text-sm text-fault">{item.errorMessage}</p>}
            </div>
            {item.status === "pending" ? (
              <button
                type="button"
                onClick={() => removeItem(item.id)}
                aria-label={`Remove ${item.name}`}
                className="rounded-lg p-2 text-dust transition-colors hover:bg-board-raised hover:text-chalk"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <ItemStatus status={item.status} />
            )}
          </li>
        ))}
      </ul>

      {/* Once uploaded, anything added joins the same roadmap */}
      {sessionId && (
        <p className="mt-2 text-sm text-dust">
          Anything you add now joins this roadmap.{" "}
          <button type="button" onClick={clearAll} className="link">
            Start a new roadmap instead
          </button>
        </p>
      )}
    </section>
  );
}
