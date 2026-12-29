import { useEffect, useRef, useState } from "react";
import { Play, RotateCcw, Square, Trash2, Volume2, X } from "lucide-react";
import type { AssistantSettings } from "../utils/assistant";
import { LANGUAGE_OPTIONS, VOICE_PRESETS } from "../utils/assistant";
import {
  formatDetectedVoiceLabel,
  selectBestBrowserVoice,
  waitForBrowserVoices,
} from "../utils/voiceFx";

const REFERENCE_VOICE_URL =
  "/assets/aistudio/Jarvis-2026-12-28-16-33-Initiating-primary-protocols.-All-systems-are-fu_c6505e95.mp3";
const REFERENCE_SAMPLE_LINE =
  "All systems are functioning at optimal capacity. How may I assist you, Sir?";

interface SettingsModalProps {
  open: boolean;
  settings: AssistantSettings;
  messageCount: number;
  onClose: () => void;
  onChange: (next: AssistantSettings) => void;
  onClearMemory: () => void;
  onReplayStartup: () => void;
  onPreviewVoice?: (sampleText: string) => void;
}

export function SettingsModal({
  open,
  settings,
  messageCount,
  onClose,
  onChange,
  onClearMemory,
  onReplayStartup,
  onPreviewVoice,
}: SettingsModalProps) {
  const refAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingRef, setPlayingRef] = useState(false);
  const [detectedVoiceLabel, setDetectedVoiceLabel] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    void waitForBrowserVoices(1200).then((voices) => {
      if (!active) return;
      const best = selectBestBrowserVoice(voices, "en-GB");
      setDetectedVoiceLabel(formatDetectedVoiceLabel(best));
    });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open && refAudioRef.current) {
      refAudioRef.current.pause();
      refAudioRef.current.currentTime = 0;
      setPlayingRef(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (refAudioRef.current) {
        refAudioRef.current.pause();
        refAudioRef.current = null;
      }
    };
  }, []);

  const handleToggleReference = () => {
    if (!refAudioRef.current) {
      const audio = new Audio(REFERENCE_VOICE_URL);
      audio.onended = () => setPlayingRef(false);
      audio.onerror = () => setPlayingRef(false);
      refAudioRef.current = audio;
    }
    const audio = refAudioRef.current;
    if (playingRef) {
      audio.pause();
      audio.currentTime = 0;
      setPlayingRef(false);
    } else {
      audio.currentTime = 0;
      void audio.play().then(() => setPlayingRef(true)).catch(() => setPlayingRef(false));
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="System Settings"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto hud-scrollbar hud-glass hud-chamfer border border-cyan-400/40 p-4 sm:p-5 animate-hud-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="pointer-events-none absolute top-0 left-10 right-10 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent"
          aria-hidden="true"
        />

        <div className="flex items-center justify-between pb-3 border-b border-cyan-400/20">
          <h2 className="font-display text-lg font-semibold tracking-[0.16em] uppercase text-white">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-8 h-8 rounded-lg border border-cyan-400/25 text-cyan-300 hover:text-white hover:border-cyan-300/60 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          {/* Voice & Language Selection */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="jarvis-voice-select"
                className="block text-xs font-mono uppercase tracking-[0.14em] text-cyan-200/80 mb-2"
              >
                Voice Profile
              </label>
              <select
                id="jarvis-voice-select"
                value={settings.voice}
                onChange={(e) => onChange({ ...settings, voice: e.target.value })}
                className="w-full bg-slate-950/80 border border-cyan-400/35 focus:border-cyan-300 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none cursor-pointer"
              >
                {VOICE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id} className="bg-slate-950 text-white">
                    {preset.label} — {preset.tone}
                  </option>
                ))}
              </select>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {onPreviewVoice && (
                  <button
                    type="button"
                    onClick={() => {
                      if (refAudioRef.current) {
                        refAudioRef.current.pause();
                        refAudioRef.current.currentTime = 0;
                        setPlayingRef(false);
                      }
                      onPreviewVoice(REFERENCE_SAMPLE_LINE);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono tracking-[0.06em] uppercase text-cyan-100 border border-cyan-400/35 bg-cyan-500/12 hover:bg-cyan-500/22 hover:border-cyan-300/70 rounded-md transition-colors cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
                    Test Voice
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleReference}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono tracking-[0.06em] uppercase text-cyan-200/85 border border-cyan-400/25 bg-slate-900/70 hover:bg-slate-800/80 hover:text-white rounded-md transition-colors cursor-pointer"
                >
                  {playingRef ? (
                    <>
                      <Square className="w-3 h-3 fill-current text-cyan-300" />
                      Stop Sample
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 fill-current text-cyan-300" />
                      Your Sample
                    </>
                  )}
                </button>
              </div>
              {settings.voice === "browser-en-gb" && detectedVoiceLabel && (
                <p className="mt-1.5 text-[11px] font-mono text-cyan-200/70">
                  Detected: {detectedVoiceLabel}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="jarvis-language-select"
                className="block text-xs font-mono uppercase tracking-[0.14em] text-cyan-200/80 mb-2"
              >
                Language
              </label>
              <select
                id="jarvis-language-select"
                value={settings.preferredLanguage || "auto"}
                onChange={(e) =>
                  onChange({ ...settings, preferredLanguage: e.target.value })
                }
                className="w-full bg-slate-950/80 border border-cyan-400/35 focus:border-cyan-300 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none cursor-pointer"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-slate-950 text-white">
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Toggle switches */}
          <div className="space-y-2">
            <ToggleRow
              label="Voice Responses"
              description="Automatically speak replies aloud"
              checked={settings.autoSpeak}
              onToggle={() =>
                onChange({ ...settings, autoSpeak: !settings.autoSpeak })
              }
            />
            <ToggleRow
              label="Studio Voice Tuning"
              description="Dry RP mid-baritone warmth & crisp articulation"
              checked={settings.voiceFxEnabled}
              onToggle={() =>
                onChange({ ...settings, voiceFxEnabled: !settings.voiceFxEnabled })
              }
            />
            <ToggleRow
              label="Real-Time Live Voice"
              description="Stream bidirectional audio over live connection"
              checked={settings.liveMode}
              onToggle={() =>
                onChange({ ...settings, liveMode: !settings.liveMode })
              }
            />
            <ToggleRow
              label='Wake Word ("Hello Jarvis")'
              description="Listen hands-free while this tab stays open"
              checked={settings.wakeWordEnabled}
              onToggle={() =>
                onChange({ ...settings, wakeWordEnabled: !settings.wakeWordEnabled })
              }
            />
            <ToggleRow
              label="Location Access"
              description="Share your live GPS for nearby answers & routes"
              checked={settings.locationEnabled}
              onToggle={() =>
                onChange({ ...settings, locationEnabled: !settings.locationEnabled })
              }
            />
            <ToggleRow
              label="Response Display"
              description="Show latest message card beneath the orb"
              checked={settings.showSubtitles}
              onToggle={() =>
                onChange({ ...settings, showSubtitles: !settings.showSubtitles })
              }
            />
            <p className="pt-0.5 text-[11px] leading-snug text-cyan-200/50">
              Web browsers pause microphones when an app is closed or the screen is locked, so hands-free wake-word mode operates while J.A.R.V.I.S. remains open.
            </p>
          </div>

          {/* Utility Actions */}
          <div className="pt-3 border-t border-cyan-400/20 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onReplayStartup();
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-mono tracking-[0.1em] uppercase text-cyan-200 border border-cyan-400/30 hover:border-cyan-300/65 hover:bg-cyan-500/10 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Replay Intro
            </button>

            <button
              type="button"
              onClick={onClearMemory}
              disabled={messageCount === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-mono tracking-[0.1em] uppercase text-rose-200 border border-rose-400/35 hover:border-rose-300 hover:bg-rose-500/15 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Memory
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

function ToggleRow({ label, description, checked, onToggle }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">{label}</p>
        <p className="text-xs text-cyan-200/60">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
          checked
            ? "bg-cyan-500/35 border-cyan-300/80"
            : "bg-slate-900/80 border-cyan-400/25"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full transition-transform ${
            checked
              ? "translate-x-5 bg-cyan-200 shadow-[0_0_8px_rgba(0,229,255,0.9)]"
              : "translate-x-1 bg-slate-500"
          }`}
        />
      </button>
    </div>
  );
}
