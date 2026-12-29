"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import { MessageCircle, Send, X } from "lucide-react";
import { getAuthToken } from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

interface Message {
  role: "user" | "assistant";
  content: string;
  failed?: boolean;
}

interface ChatPanelProps {
  sessionId: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** A question to put in the box, ready to edit or send */
  draft: { text: string } | null;
  suggestions: string[];
}

export default function ChatPanel({ sessionId, isOpen, onOpenChange, draft, suggestions }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (draft) setInput(draft.text);
  }, [draft]);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen, draft]);

  useEffect(() => {
    messagesRef.current?.scrollTo({ top: messagesRef.current.scrollHeight });
  }, [messages, isOpen]);

  /** Change the answer being written */
  const updateAnswer = (change: (answer: Message) => Message) =>
    setMessages((prev) => [...prev.slice(0, -1), change(prev[prev.length - 1])]);

  async function send(question: string) {
    if (!question || isStreaming) return;

    setInput("");
    setIsStreaming(true);
    setMessages((prev) => [...prev, { role: "user", content: question }, { role: "assistant", content: "" }]);

    try {
      const token = getAuthToken();
      const response = await fetch(`${API_BASE}/qa/${sessionId}?q=${encodeURIComponent(question)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const reader = response.ok ? response.body?.getReader() : undefined;
      if (!reader) throw new Error("No answer");

      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: {")) continue;
          const { token } = JSON.parse(line.slice(6));
          if (token) updateAnswer((a) => ({ ...a, content: a.content + token }));
        }
      }
    } catch {
      updateAnswer((a) => ({ ...a, failed: true }));
    } finally {
      setIsStreaming(false);
      inputRef.current?.focus();
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(input.trim());
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        aria-label="Ask your notes"
        className="btn-primary fixed bottom-4 right-4 z-40 rounded-full p-4 shadow-lg shadow-board-deep sm:bottom-6 sm:right-6 sm:px-5 sm:py-3"
      >
        <MessageCircle className="h-5 w-5" aria-hidden="true" />
        <span className="hidden sm:inline">Ask your notes</span>
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-label="Ask your notes"
      onKeyDown={(e) => e.key === "Escape" && onOpenChange(false)}
      className="fixed inset-0 z-50 flex flex-col bg-board-deep sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(620px,calc(100dvh-7rem))] sm:w-[400px] sm:rounded-xl sm:border sm:border-rule sm:shadow-2xl sm:shadow-black/40"
    >
      <div className="flex items-center justify-between border-b border-rule py-2 pl-4 pr-2">
        <h2 className="font-display text-lg font-semibold">Ask your notes</h2>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Close"
          className="rounded-lg p-2.5 text-dust transition-colors hover:bg-board-raised hover:text-chalk"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div ref={messagesRef} aria-live="polite" className="flex-1 space-y-5 overflow-y-auto px-4 py-5">
        {messages.length === 0 && (
          <>
            <p className="text-dust">Answers come only from the materials you added, with the page they came from.</p>
            <ul className="space-y-2">
              {suggestions.map((question) => (
                <li key={question}>
                  <button type="button" onClick={() => send(question)} className="btn-quiet w-full justify-start text-left">
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {messages.map((message, i) =>
          message.role === "user" ? (
            <p key={i} className="ml-auto w-fit max-w-[85%] break-words rounded-xl bg-board-raised px-4 py-2.5">
              {message.content}
            </p>
          ) : (
            <div key={i} className="markdown break-words leading-relaxed">
              <ReactMarkdown>{message.content}</ReactMarkdown>
              {message.failed ? (
                <p className="text-fault">
                  {message.content ? "The answer was cut off." : "No answer came back."} Ask again to retry.
                </p>
              ) : (
                !message.content && <p className="text-dust">Looking through your notes…</p>
              )}
            </div>
          )
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-rule p-3">
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Your question"
          placeholder="Ask a question"
          className="min-w-0 flex-1 rounded-lg border border-rule bg-board px-4 py-2.5 placeholder:text-dust focus:border-dust"
        />
        <button type="submit" disabled={isStreaming || !input.trim()} aria-label="Send" className="btn-primary px-3.5 py-2.5">
          <Send className="h-5 w-5" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
