import { useRef } from "react";
import type { ChangeEvent, ClipboardEvent, FormEvent, MutableRefObject } from "react";
import { ImagePlus, Mic, Send, Square, X } from "lucide-react";
import type { ChatAttachment, OrbState } from "../utils/assistant";
import { Waveform } from "./Waveform";

interface CommandCenterProps {
  orbState: OrbState;
  inputValue: string;
  attachment: ChatAttachment | null;
  liveMode: boolean;
  isLiveConnected: boolean;
  audioLevelRef: MutableRefObject<number>;
  recordingSeconds: number;
  onInputChange: (val: string) => void;
  onSubmit: () => void;
  onSelectImage: (file: File) => void;
  onClearAttachment: () => void;
  onToggleVoice: () => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function CommandCenter({
  orbState,
  inputValue,
  attachment,
  liveMode,
  isLiveConnected,
  audioLevelRef,
  recordingSeconds,
  onInputChange,
  onSubmit,
  onSelectImage,
  onClearAttachment,
  onToggleVoice,
}: CommandCenterProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isListening = orbState === "listening";
  const isThinking = orbState === "thinking";
  const isSpeaking = orbState === "speaking";
  const canSend = (inputValue.trim().length > 0 || attachment !== null) && !isThinking;

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    onSubmit();
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectImage(file);
    }
    e.target.value = "";
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          onSelectImage(file);
          return;
        }
      }
    }
  };

  return (
    <section
      className="relative z-20 w-full max-w-2xl mx-auto px-4 sm:px-6 pb-4 sm:pb-6 pt-2 shrink-0"
      aria-label="Voice and command center"
    >
      {/* Hidden native file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Upload image file"
      />

      {/* Image attachment preview pill above input */}
      {attachment && (
        <div className="mb-2.5 flex items-center justify-center animate-hud-fade-up">
          <div className="hud-glass hud-chamfer-sm border border-cyan-400/35 px-2.5 py-1.5 flex items-center gap-2.5 max-w-xs">
            <img
              src={attachment.previewUrl}
              alt={attachment.name}
              className="w-9 h-9 rounded object-cover border border-cyan-400/30"
              referrerPolicy="no-referrer"
            />
            <span className="text-xs text-cyan-100 truncate flex-1">
              {attachment.name}
            </span>
            <button
              type="button"
              onClick={onClearAttachment}
              aria-label="Remove attached image"
              className="w-6 h-6 rounded flex items-center justify-center text-cyan-300/80 hover:text-white hover:bg-cyan-500/20 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Sleek chamfered command text input */}
      <form
        onSubmit={handleFormSubmit}
        className="mb-3 sm:mb-4 flex items-center gap-2 hud-glass hud-chamfer-sm border border-cyan-400/28 focus-within:border-cyan-300/70 px-3.5 py-2 transition-colors"
      >
        <input
          type="text"
          enterKeyHint="send"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onPaste={handlePaste}
          placeholder={
            isListening
              ? liveMode
                ? "Live voice active — speak freely or interrupt anytime..."
                : "Listening — speak now or tap stop to send..."
              : isSpeaking
              ? "Speaking — tap stop or speak to interrupt..."
              : "Type a command, paste a screenshot, or ask J.A.R.V.I.S..."
          }
          aria-label="Command input"
          disabled={isThinking}
          className="flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] text-white placeholder:text-cyan-200/40 focus:outline-none disabled:opacity-60"
        />
        {inputValue.trim().length > 0 && (
          <button
            type="button"
            onClick={() => onInputChange("")}
            aria-label="Clear command input"
            className="w-7 h-7 flex items-center justify-center text-cyan-300/60 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>

      {/* Primary bottom orbital control strip matching reference */}
      <div className="flex items-center justify-between sm:justify-center gap-2 sm:gap-5">
        {/* Image Upload button */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isThinking}
          aria-label="Upload image"
          title="Attach an image for analysis"
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full hud-glass border border-cyan-400/45 hover:border-cyan-200 text-cyan-300 hover:text-white flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-[0_0_20px_rgba(0,175,255,0.18)] hover:shadow-[0_0_26px_rgba(0,229,255,0.38)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        >
          <ImagePlus className="w-5 h-5 sm:w-[22px] sm:h-[22px]" />
        </button>

        {/* Left dynamic waveform */}
        <div className="flex items-center">
          <Waveform state={orbState} audioLevelRef={audioLevelRef} side="left" />
        </div>

        {/* Central glowing microphone button */}
        <div className="relative flex items-center justify-center shrink-0">
          {isListening && (
            <span
              className="pointer-events-none absolute -inset-2.5 rounded-full border border-cyan-300/75 animate-hud-pulse-ring"
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={
              isListening || isLiveConnected
                ? "Stop voice interaction"
                : isSpeaking
                ? "Stop speaking"
                : liveMode
                ? "Start live voice session"
                : "Start voice command"
            }
            aria-pressed={isListening || isLiveConnected}
            className={`relative w-[64px] h-[64px] sm:w-[78px] sm:h-[78px] rounded-full border-2 flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 ${
              isListening || isLiveConnected
                ? "border-cyan-200 bg-cyan-500/25 text-white shadow-[0_0_40px_rgba(0,235,255,0.72),inset_0_0_24px_rgba(0,229,255,0.45)] scale-105"
                : isSpeaking
                ? "border-sky-300 bg-blue-500/25 text-cyan-100 shadow-[0_0_32px_rgba(56,189,248,0.55),inset_0_0_18px_rgba(0,229,255,0.3)]"
                : orbState === "error"
                ? "border-rose-400/80 bg-rose-950/50 text-rose-100 shadow-[0_0_28px_rgba(255,65,102,0.45)]"
                : "border-cyan-300/90 bg-gradient-to-b from-cyan-500/20 to-blue-900/45 text-white shadow-[0_0_30px_rgba(0,200,255,0.48),inset_0_0_20px_rgba(0,229,255,0.28)] hover:scale-105 hover:shadow-[0_0_42px_rgba(0,229,255,0.68)]"
            }`}
          >
            {isListening || isLiveConnected || isSpeaking ? (
              <Square className="w-6 h-6 sm:w-7 sm:h-7 fill-current" />
            ) : (
              <Mic className="w-7 h-7 sm:w-8 sm:h-8" />
            )}
          </button>
        </div>

        {/* Right dynamic waveform */}
        <div className="flex items-center">
          <Waveform state={orbState} audioLevelRef={audioLevelRef} side="right" />
        </div>

        {/* Send button */}
        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSend}
          aria-label="Send message"
          title="Send command"
          className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full hud-glass border flex items-center justify-center transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
            canSend
              ? "border-cyan-300/80 text-cyan-100 hover:text-white hover:bg-cyan-500/20 shadow-[0_0_24px_rgba(0,210,255,0.34)] cursor-pointer"
              : "border-cyan-400/25 text-cyan-400/40 cursor-not-allowed"
          }`}
        >
          <Send className="w-5 h-5 sm:w-[22px] sm:h-[22px] -ml-0.5" />
        </button>
      </div>

      {/* Voice recording / live session indicator line */}
      <div className="mt-2.5 min-h-[18px] flex items-center justify-center text-[11px] font-mono tracking-[0.14em] uppercase">
        {isListening || isLiveConnected ? (
          <span className="inline-flex items-center gap-2 text-cyan-200">
            <span className="w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.95)]" />
            {isLiveConnected ? "Live Voice Active" : "Recording"} ·{" "}
            <span className="tabular-nums">{formatDuration(recordingSeconds)}</span>
          </span>
        ) : liveMode ? (
          <span className="text-cyan-300/60">Tap mic for real-time live voice</span>
        ) : null}
      </div>
    </section>
  );
}
