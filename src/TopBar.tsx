import { MapPin, MessageSquareText, Settings, Terminal } from "lucide-react";
import { JarvisEmblem } from "./HudIcons";

interface TopBarProps {
  online: boolean;
  configured: boolean;
  clockTime: string;
  dateLabel: string;
  messageCount: number;
  historyOpen: boolean;
  mapOpen?: boolean;
  cyberOpen?: boolean;
  wakeWordActive?: boolean;
  onToggleHistory: () => void;
  onToggleMap?: () => void;
  onToggleCyber?: () => void;
  onOpenSettings: () => void;
  onDisableWakeWord?: () => void;
}

export function TopBar({
  online,
  configured,
  clockTime,
  dateLabel,
  messageCount,
  historyOpen,
  mapOpen = false,
  cyberOpen = false,
  wakeWordActive = false,
  onToggleHistory,
  onToggleMap,
  onToggleCyber,
  onOpenSettings,
  onDisableWakeWord,
}: TopBarProps) {
  const isHealthy = online && configured;
  const statusText = !online
    ? "Offline"
    : configured
    ? "Online"
    : "Key Missing";

  return (
    <header className="relative z-20 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-3 sm:pt-4 shrink-0">
      {/* Main chamfered glass header bar matching reference */}
      <div className="relative hud-glass hud-chamfer border border-cyan-400/30 px-2.5 sm:px-5 py-2 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
        {/* Hairline decorative top edge glint */}
        <div
          className="pointer-events-none absolute top-0 left-12 right-12 h-px bg-gradient-to-r from-transparent via-cyan-300/60 to-transparent"
          aria-hidden="true"
        />

        {/* Brand zone */}
        <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
          <div className="w-9 h-9 sm:w-11 sm:h-11 shrink-0 hud-chamfer-hex bg-cyan-950/70 border border-cyan-400/45 flex items-center justify-center shadow-[inset_0_0_16px_rgba(0,229,255,0.22)]">
            <JarvisEmblem className="w-6 h-6 sm:w-8 sm:h-8 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-xl font-semibold tracking-[0.12em] sm:tracking-[0.2em] text-white leading-tight whitespace-nowrap hud-glow-text">
              J.A.R.V.I.S.
            </h1>
            <p className="hidden sm:block text-xs text-cyan-200/70 tracking-[0.06em] truncate">
              Just A Rather Very Intelligent System
            </p>
          </div>
        </div>

        {/* Right utility controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onToggleMap && (
            <button
              type="button"
              onClick={onToggleMap}
              aria-label={mapOpen ? "Hide route map" : "Open route map"}
              aria-expanded={mapOpen}
              className={`w-9 h-9 sm:w-10 sm:h-10 hud-chamfer-sm border flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                mapOpen
                  ? "border-cyan-300/80 bg-cyan-500/20 text-cyan-100"
                  : "border-cyan-400/30 bg-slate-950/50 text-cyan-300/85 hover:text-white hover:border-cyan-300/60 hover:bg-cyan-500/10"
              }`}
            >
              <MapPin className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </button>
          )}

          {onToggleCyber && (
            <button
              type="button"
              onClick={onToggleCyber}
              aria-label={cyberOpen ? "Hide cyber sandbox" : "Open cyber sandbox"}
              aria-expanded={cyberOpen}
              className={`w-9 h-9 sm:w-10 sm:h-10 hud-chamfer-sm border flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                cyberOpen
                  ? "border-cyan-300/80 bg-cyan-500/20 text-cyan-100"
                  : "border-cyan-400/30 bg-slate-950/50 text-cyan-300/85 hover:text-white hover:border-cyan-300/60 hover:bg-cyan-500/10"
              }`}
            >
              <Terminal className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleHistory}
            aria-label={historyOpen ? "Hide conversation history" : "Show conversation history"}
            aria-expanded={historyOpen}
            className={`relative w-9 h-9 sm:w-10 sm:h-10 hud-chamfer-sm border flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
              historyOpen
                ? "border-cyan-300/80 bg-cyan-500/20 text-cyan-100"
                : "border-cyan-400/30 bg-slate-950/50 text-cyan-300/85 hover:text-white hover:border-cyan-300/60 hover:bg-cyan-500/10"
            }`}
          >
            <MessageSquareText className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            {messageCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-cyan-300 shadow-[0_0_6px_rgba(0,229,255,0.9)]" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="w-9 h-9 sm:w-10 sm:h-10 hud-chamfer-sm border border-cyan-400/30 bg-slate-950/50 text-cyan-300/90 hover:text-white hover:border-cyan-300/65 hover:bg-cyan-500/10 flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <Settings className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>
        </div>
      </div>

      {/* Sub-ribbon: live connection indicator + tabular clock & date */}
      <div className="flex items-center justify-between gap-3 px-2 pt-2 text-[11px] sm:text-xs font-mono tracking-wide">
        <div className="flex items-center gap-2.5 min-w-0 whitespace-nowrap">
          <span className="inline-flex items-center gap-2">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                isHealthy
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                  : online
                  ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                  : "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]"
              }`}
              aria-hidden="true"
            />
            <span
              className={
                isHealthy
                  ? "text-emerald-300/95"
                  : online
                  ? "text-amber-300"
                  : "text-rose-300"
              }
            >
              {statusText}
            </span>
          </span>

          {wakeWordActive && (
            <>
              <span className="text-cyan-500/40" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onDisableWakeWord}
                title="Wake word listening is active — click to pause"
                className="text-cyan-300/90 hover:text-white transition-colors cursor-pointer truncate"
              >
                Say &ldquo;Hello Jarvis&rdquo;
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 text-cyan-200/80 tabular-nums whitespace-nowrap shrink-0">
          <span>{clockTime}</span>
          <span className="text-cyan-500/50" aria-hidden="true">·</span>
          <span>{dateLabel}</span>
        </div>
      </div>
    </header>
  );
}
