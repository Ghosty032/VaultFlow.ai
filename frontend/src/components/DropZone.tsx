"use client";

import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { Upload, FileText } from "lucide-react";
import { useUploadStore } from "@/lib/store";

const ACCEPTED_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
  "text/vtt": [".vtt"],
  "application/x-subrip": [".srt"],
  "text/markdown": [".md"],
};

export default function DropZone() {
  const { addFiles, getRemainingSlots } = useUploadStore();
  const remaining = getRemainingSlots();

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      if (acceptedFiles.length > 0) {
        addFiles(acceptedFiles);
      }
    },
    [addFiles]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED_TYPES,
    maxSize: 200 * 1024 * 1024, // 200 MB
    disabled: remaining <= 0,
  });

  return (
    <div
      {...getRootProps()}
      className={`
        relative rounded-2xl border-2 border-dashed p-10 text-center cursor-pointer
        transition-all duration-300 ease-in-out
        ${
          isDragActive
            ? "border-indigo-400 bg-indigo-500/10 scale-[1.02]"
            : "border-white/20 bg-white/5 hover:border-indigo-400/50 hover:bg-white/[0.07]"
        }
        ${remaining <= 0 ? "opacity-40 cursor-not-allowed" : ""}
      `}
    >
      <input {...getInputProps()} />
      <div className="flex flex-col items-center gap-4">
        <div
          className={`
            w-16 h-16 rounded-2xl flex items-center justify-center
            transition-all duration-300
            ${isDragActive ? "bg-indigo-500/30 rotate-6" : "bg-white/10"}
          `}
        >
          {isDragActive ? (
            <FileText className="w-8 h-8 text-indigo-400" />
          ) : (
            <Upload className="w-8 h-8 text-gray-400" />
          )}
        </div>

        <div>
          <p className="text-lg font-semibold text-white">
            {isDragActive ? "Drop your files here" : "Drag & drop files here"}
          </p>
          <p className="text-sm text-gray-400 mt-1">
            PDF, DOCX, PPTX, VTT, SRT, MD — up to 200 MB each
          </p>
        </div>

        <button
          type="button"
          className="px-5 py-2.5 text-sm font-medium rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
        >
          Browse Files
        </button>
      </div>
    </div>
  );
}
