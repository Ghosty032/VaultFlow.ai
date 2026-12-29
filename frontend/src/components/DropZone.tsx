"use client";

import { useCallback, useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { Upload } from "lucide-react";
import { useUploadStore } from "@/lib/store";

const ACCEPTED_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
  "text/vtt": [".vtt"],
  "application/x-subrip": [".srt"],
  "text/markdown": [".md"],
};
const MAX_SIZE_MB = 200;

function explain({ file, errors }: FileRejection): string {
  return errors[0]?.code === "file-too-large"
    ? `${file.name} is over ${MAX_SIZE_MB} MB.`
    : `${file.name} isn't a supported type.`;
}

export default function DropZone() {
  const { addFiles, getRemainingSlots } = useUploadStore();
  const remaining = getRemainingSlots();
  const [problems, setProblems] = useState<string[]>([]);

  const onDrop = useCallback(
    (accepted: File[], rejected: FileRejection[]) => {
      const room = getRemainingSlots();
      addFiles(accepted);
      setProblems([
        ...rejected.map(explain),
        ...(accepted.length > room ? [`Only ${room} more would fit, so the rest weren't added.`] : []),
      ]);
    },
    [addFiles, getRemainingSlots]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED_TYPES,
    maxSize: MAX_SIZE_MB * 1024 * 1024,
    disabled: remaining <= 0,
  });

  return (
    <div>
      <div
        {...getRootProps({ role: "button", "aria-label": "Choose files to add" })}
        className={`flex items-center gap-4 rounded-xl border-2 border-dashed p-6 transition-colors sm:p-8 ${
          isDragActive ? "border-mark bg-board-raised" : "border-rule bg-board-deep"
        } ${remaining <= 0 ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-dust"}`}
      >
        <input {...getInputProps()} />
        <Upload className="h-7 w-7 flex-shrink-0 text-mark" aria-hidden="true" />
        <div>
          <p className="text-lg font-bold">
            {isDragActive ? "Drop to add them" : "Choose files, or drop them here"}
          </p>
          <p className="mt-0.5 text-sm text-dust">
            PDF, Word, PowerPoint, Markdown or captions (VTT, SRT), up to {MAX_SIZE_MB} MB each
          </p>
        </div>
      </div>

      {problems.length > 0 && (
        <ul role="alert" className="mt-2 space-y-1 text-sm text-fault">
          {problems.map((problem) => (
            <li key={problem} className="break-words">{problem}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
