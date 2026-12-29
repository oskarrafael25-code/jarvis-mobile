import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  Plus,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { ChatMessage, OrbState } from "../utils/assistant";
import { OWNER_NAME } from "../utils/assistant";
import type {
  MemoryCategory,
  MemoryItem,
  PendingMemorySuggestion,
} from "../utils/memory";
import { filterMemories, memoryCategoryLabel } from "../utils/memory";

interface GreetingAndTranscriptProps {
  greeting: string;
  orbState: OrbState;
  messages: ChatMessage[];
  liveDraftUser: string;
  liveDraftAssistant: string;
  showSubtitles: boolean;
  pendingMemory?: PendingMemorySuggestion | null;
  onApproveMemory?: (suggestion: PendingMemorySuggestion) => void;
  onDismissMemory?: () => void;
  onReplaySpeech: (text: string) => void;
  onPreviewImage?: (url: string) => void;
}

export function GreetingAndTranscript({
  greeting,
  orbState,
  messages,
  liveDraftUser,
  liveDraftAssistant,
  showSubtitles,
  pendingMemory = null,
  onApproveMemory,
  onDismissMemory,
  onReplaySpeech,
  onPreviewImage,
}: GreetingAndTranscriptProps) {
  const latestAssistant = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" || m.role === "error");
  const latestUser = [...messages].reverse().find((m) => m.role === "user");

  const hasConversation =
    messages.length > 0 ||
    liveDraftUser.trim().length > 0 ||
    liveDraftAssistant.trim().length > 0 ||
    pendingMemory !== null;

  // Show classic chamfered greeting plate before conversation or when subtitles are hidden (unless showing an error or pending memory approval)
  if (
    !hasConversation ||
    (!showSubtitles && latestAssistant?.role !== "error" && !pendingMemory)
  ) {
    return (
      <div className="relative z-20 w-full max-w-lg mx-auto px-4 sm:px-6">
        <div className="relative hud-glass hud-chamfer border border-cyan-400/38 px-6 sm:px-8 py-4 sm:py-5 text-center animate-hud-fade-up">
          <div
            className="pointer-events-none absolute top-0 left-10 right-10 h-px bg-gradient-to-r from-transparent via-cyan-200/75 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute bottom-0 left-10 right-10 h-px bg-gradient-to-r from-transparent via-cyan-400/45 to-transparent"
            aria-hidden="true"
          />
          <h2 className="font-display text-lg sm:text-2xl font-medium tracking-[0.04em] text-white text-balance">
            {greeting}, <span className="text-cyan-300 font-semibold">{OWNER_NAME}.</span>
          </h2>
          <p className="mt-1 text-sm sm:text-[15px] text-cyan-100/78">
            How may I assist you today?
          </p>
        </div>
      </div>
    );
  }

  const displayUserText = liveDraftUser.trim() || latestUser?.text || "";
  const displayAssistant = liveDraftAssistant.trim()
    ? { role: "assistant" as const, text: liveDraftAssistant.trim() }
    : latestAssistant;

  return (
    <div
      className="relative z-20 w-full max-w-xl mx-auto px-4 sm:px-6"
      aria-live="polite"
    >
      <div
        className={`relative hud-glass hud-chamfer border px-5 sm:px-6 py-3.5 sm:py-4 transition-colors duration-300 ${
          displayAssistant?.role === "error"
            ? "border-rose-400/55"
            : "border-cyan-400/38"
        }`}
      >
        {/* User prompt line (quiet & compact) */}
        {displayUserText && (
          <div className="mb-2 flex items-start gap-2.5 text-xs sm:text-[13px] text-cyan-200/75">
            {latestUser?.imagePreviewUrl && !liveDraftUser && (
              <button
                type="button"
                onClick={() => onPreviewImage?.(latestUser.imagePreviewUrl!)}
                aria-label="Preview uploaded image"
                className="shrink-0 rounded overflow-hidden border border-cyan-400/35 hover:border-cyan-200 transition-colors cursor-pointer"
              >
                <img
                  src={latestUser.imagePreviewUrl}
                  alt="Uploaded preview"
                  className="w-8 h-8 object-cover"
                  referrerPolicy="no-referrer"
                />
              </button>
            )}
            <p className="line-clamp-2 leading-snug">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-cyan-400/80 mr-1.5">
                {OWNER_NAME}:
              </span>
              {displayUserText}
            </p>
          </div>
        )}

        {/* Thinking indicator inside glass plate */}
        {orbState === "thinking" && !liveDraftAssistant ? (
          <p className="text-sm text-cyan-200/85 font-mono tracking-[0.12em] uppercase animate-pulse">
            Analyzing request...
          </p>
        ) : displayAssistant ? (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {displayAssistant.role === "error" ? (
                <div className="flex items-start gap-2 text-rose-200 text-sm leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <p>{displayAssistant.text}</p>
                </div>
              ) : (
                <p
                  className={`text-sm sm:text-[15px] text-white/95 leading-relaxed overflow-y-auto hud-scrollbar pr-1 ${
                    pendingMemory ? "max-h-[84px]" : "max-h-[120px]"
                  }`}
                >
                  {displayAssistant.text}
                </p>
              )}
            </div>

            {displayAssistant.role === "assistant" && !liveDraftAssistant && (
              <button
                type="button"
                onClick={() => onReplaySpeech(displayAssistant.text)}
                aria-label="Speak response aloud"
                title="Speak response"
                className="w-8 h-8 shrink-0 rounded-full border border-cyan-400/30 bg-slate-950/50 hover:bg-cyan-500/20 text-cyan-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : null}

        {/* Inline user-approved long-term memory confirmation strip */}
        {pendingMemory && onApproveMemory && onDismissMemory && (
          <div className="mt-3 pt-2.5 border-t border-cyan-400/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <Brain className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-cyan-300/90">
                  Save {memoryCategoryLabel(pendingMemory.category)}?
                </p>
                <p className="text-xs text-cyan-50/90 leading-snug break-words">
                  {pendingMemory.content}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={onDismissMemory}
                className="px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider text-cyan-200/75 hover:text-white border border-cyan-400/25 hover:border-cyan-300/50 rounded-md transition-colors cursor-pointer"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={() => onApproveMemory(pendingMemory)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider text-slate-950 bg-cyan-300 hover:bg-cyan-200 font-semibold rounded-md transition-colors cursor-pointer"
              >
                <Check className="w-3 h-3" />
                Approve
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface HistoryDrawerProps {
  open: boolean;
  messages: ChatMessage[];
  memories: MemoryItem[];
  onClose: () => void;
  onClear: () => void;
  onAddMemory: (category: MemoryCategory, content: string) => void;
  onDeleteMemory: (id: string) => void;
  onClearMemories: () => void;
  onReplaySpeech: (text: string) => void;
  onPreviewImage?: (url: string) => void;
}

const MEMORY_FILTERS: Array<{ id: MemoryCategory | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "preference", label: "Prefs" },
  { id: "project", label: "Projects" },
  { id: "context", label: "Context" },
];

export function HistoryDrawer({
  open,
  messages,
  memories,
  onClose,
  onClear,
  onAddMemory,
  onDeleteMemory,
  onClearMemories,
  onReplaySpeech,
  onPreviewImage,
}: HistoryDrawerProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<"log" | "memory">("log");
  const [memoryFilter, setMemoryFilter] = useState<MemoryCategory | "all">("all");
  const [newCategory, setNewCategory] = useState<MemoryCategory>("preference");
  const [newContent, setNewContent] = useState("");

  useEffect(() => {
    if (open && activeTab === "log") {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, activeTab, messages.length]);

  if (!open) return null;

  const visibleMemories = filterMemories(memories, memoryFilter);

  const handleSaveNewMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newContent.trim();
    if (!trimmed) return;
    onAddMemory(newCategory, trimmed);
    setNewContent("");
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-end bg-black/55 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Conversation History and Long-Term Memory"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-[84vh] max-h-[720px] hud-glass hud-chamfer border border-cyan-400/40 flex flex-col overflow-hidden animate-hud-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-cyan-400/20 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold tracking-[0.14em] uppercase text-white">
                {activeTab === "log" ? "Conversation Log" : "Long-Term Memory"}
              </h2>
              <p className="text-xs text-cyan-200/60 mt-0.5 tabular-nums">
                {activeTab === "log"
                  ? `${messages.length} ${messages.length === 1 ? "entry" : "entries"} retained`
                  : `${memories.length} user-approved ${memories.length === 1 ? "memory" : "memories"} saved`}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {activeTab === "log" && messages.length > 0 && (
                <button
                  type="button"
                  onClick={onClear}
                  aria-label="Clear conversation log"
                  title="Clear conversation"
                  className="w-9 h-9 rounded-lg border border-cyan-400/25 text-cyan-300/80 hover:text-rose-200 hover:border-rose-400/50 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              {activeTab === "memory" && memories.length > 0 && (
                <button
                  type="button"
                  onClick={onClearMemories}
                  aria-label="Clear all saved memories"
                  title="Clear all memories"
                  className="w-9 h-9 rounded-lg border border-cyan-400/25 text-cyan-300/80 hover:text-rose-200 hover:border-rose-400/50 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="w-9 h-9 rounded-lg border border-cyan-400/25 text-cyan-300/85 hover:text-white hover:border-cyan-300/60 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Compact 2-tab switcher inside existing drawer */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950/70 border border-cyan-400/20 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab("log")}
              className={`py-1.5 text-xs font-mono tracking-[0.1em] uppercase rounded-md transition-colors cursor-pointer ${
                activeTab === "log"
                  ? "bg-cyan-500/25 text-white border border-cyan-300/50"
                  : "text-cyan-200/65 hover:text-white border border-transparent"
              }`}
            >
              Log
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("memory")}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-mono tracking-[0.1em] uppercase rounded-md transition-colors cursor-pointer ${
                activeTab === "memory"
                  ? "bg-cyan-500/25 text-white border border-cyan-300/50"
                  : "text-cyan-200/65 hover:text-white border border-transparent"
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              Memory ({memories.length})
            </button>
          </div>
        </div>

        {activeTab === "log" ? (
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 hud-scrollbar">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6">
                <p className="text-sm text-cyan-100/70">
                  No conversation entries yet, {OWNER_NAME}.
                </p>
                <p className="text-xs text-cyan-200/45 mt-1.5">
                  Speak, paste a screenshot, or type a command below to begin.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1 px-1 text-[10px] font-mono tracking-[0.14em] uppercase text-cyan-300/60">
                    <span>
                      {msg.role === "user"
                        ? OWNER_NAME
                        : msg.role === "error"
                        ? "System Notice"
                        : "J.A.R.V.I.S."}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{msg.timestamp}</span>
                  </div>
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border ${
                      msg.role === "user"
                        ? "bg-cyan-500/15 border-cyan-400/35 text-cyan-50"
                        : msg.role === "error"
                        ? "bg-rose-950/45 border-rose-400/45 text-rose-100"
                        : "bg-slate-950/65 border-cyan-400/20 text-white/90"
                    }`}
                  >
                    {msg.imagePreviewUrl && (
                      <button
                        type="button"
                        onClick={() => onPreviewImage?.(msg.imagePreviewUrl!)}
                        aria-label="Inspect uploaded image"
                        className="w-full block mb-2 rounded-lg overflow-hidden border border-cyan-400/25 hover:border-cyan-200 transition-colors cursor-pointer"
                      >
                        <img
                          src={msg.imagePreviewUrl}
                          alt="Attachment"
                          className="w-full max-h-40 object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </button>
                    )}
                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                    {msg.role === "assistant" && (
                      <button
                        type="button"
                        onClick={() => onReplaySpeech(msg.text)}
                        aria-label="Replay voice response"
                        className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-mono text-cyan-300/80 hover:text-white transition-colors cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        Replay
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Manual add approved memory form */}
            <form
              onSubmit={handleSaveNewMemory}
              className="px-4 py-3 border-b border-cyan-400/15 bg-slate-950/45 space-y-2"
            >
              <div className="flex items-center gap-2">
                <select
                  aria-label="Memory category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                  className="h-8 bg-slate-900/90 border border-cyan-400/25 rounded-md px-2 text-[11px] font-mono text-cyan-100 focus:outline-none focus:border-cyan-300/60"
                >
                  <option value="preference">Preference</option>
                  <option value="project">Project</option>
                  <option value="context">Context</option>
                </select>
                <input
                  type="text"
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  maxLength={240}
                  placeholder="Add a memory to retain..."
                  aria-label="New memory content"
                  className="flex-1 min-w-0 h-8 bg-slate-900/80 border border-cyan-400/25 rounded-md px-2.5 text-xs text-white placeholder:text-cyan-200/40 focus:outline-none focus:border-cyan-300/60"
                />
                <button
                  type="submit"
                  disabled={!newContent.trim()}
                  aria-label="Save memory"
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-cyan-300/55 bg-cyan-500/20 hover:bg-cyan-400/30 text-cyan-100 text-[11px] font-mono uppercase cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {MEMORY_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMemoryFilter(f.id)}
                    className={`px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded border transition-colors cursor-pointer ${
                      memoryFilter === f.id
                        ? "border-cyan-300/70 bg-cyan-500/20 text-white"
                        : "border-cyan-400/20 text-cyan-200/60 hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </form>

            {/* Saved memories list */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 hud-scrollbar">
              {visibleMemories.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-5">
                  <Brain className="w-7 h-7 text-cyan-400/40 mb-2" />
                  <p className="text-sm text-cyan-100/70">
                    No saved memories in this view.
                  </p>
                  <p className="text-xs text-cyan-200/45 mt-1 leading-relaxed">
                    Tell J.A.R.V.I.S. your preferences or ongoing projects—he will ask before saving anything.
                  </p>
                </div>
              ) : (
                visibleMemories.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg bg-slate-950/70 border border-cyan-400/20 px-3 py-2.5 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-cyan-300/80">
                        {memoryCategoryLabel(item.category)}
                      </span>
                      <p className="text-xs sm:text-[13px] text-white/92 leading-snug mt-0.5 break-words">
                        {item.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMemory(item.id)}
                      aria-label={`Remove memory: ${item.content}`}
                      className="w-7 h-7 shrink-0 rounded-md text-cyan-300/60 hover:text-rose-200 hover:bg-rose-500/15 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
            <p className="px-4 py-2 text-[10px] leading-relaxed text-cyan-200/45 border-t border-cyan-400/15 bg-slate-950/50">
              Stored privately in this browser across sessions. J.A.R.V.I.S. only keeps items you approve or add.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
