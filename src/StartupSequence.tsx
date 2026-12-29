import { useEffect, useRef, useState } from "react";
import { OWNER_NAME, STARTUP_LINES } from "../utils/assistant";
import { JarvisEmblem } from "./HudIcons";

interface StartupSequenceProps {
  onComplete: () => void;
}

export function StartupSequence({ onComplete }: StartupSequenceProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [showWelcome, setShowWelcome] = useState(false);
  const [exiting, setExiting] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const timers: number[] = [];

    timers.push(window.setTimeout(() => setStepIndex(1), 140));
    timers.push(window.setTimeout(() => setStepIndex(2), 280));
    timers.push(window.setTimeout(() => setStepIndex(3), 420));
    timers.push(
      window.setTimeout(() => {
        setShowWelcome(true);
      }, 540)
    );
    timers.push(
      window.setTimeout(() => {
        setExiting(true);
      }, 820)
    );
    timers.push(
      window.setTimeout(() => {
        onCompleteRef.current();
      }, 1020)
    );

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => onCompleteRef.current(), 100);
  };

  const progressPct = showWelcome
    ? 100
    : Math.min(95, ((stepIndex + 1) / STARTUP_LINES.length) * 100);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center hud-backdrop px-6 transition-opacity duration-200 ${
        exiting ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="J.A.R.V.I.S. Startup Sequence"
    >
      <div className="pointer-events-none absolute inset-0 hud-grid opacity-60" />

      {/* Central booting holographic ring */}
      <div className="relative flex flex-col items-center w-full max-w-md">
        <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center mb-10">
          <svg
            viewBox="0 0 200 200"
            className="absolute inset-0 w-full h-full animate-hud-spin-fast-cw text-cyan-400/75"
            aria-hidden="true"
          >
            <circle
              cx="100"
              cy="100"
              r="90"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="72 24 18 14 40 24"
            />
          </svg>
          <svg
            viewBox="0 0 200 200"
            className="absolute inset-3 w-[calc(100%-1.5rem)] h-[calc(100%-1.5rem)] animate-hud-spin-fast-ccw text-sky-400/60"
            aria-hidden="true"
          >
            <circle
              cx="100"
              cy="100"
              r="76"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeDasharray="16 8 44 12 8 10"
            />
          </svg>
          <div className="absolute inset-9 rounded-full bg-radial from-cyan-400/35 via-blue-600/20 to-transparent blur-md animate-hud-pulse-ring" />
          <div className="relative flex items-center justify-center w-24 h-24 rounded-full border border-cyan-400/45 bg-slate-950/60 shadow-[0_0_40px_rgba(0,210,255,0.35)]">
            <JarvisEmblem className="w-12 h-12 text-cyan-300" />
          </div>
        </div>

        {/* Boot status sequence */}
        <div className="w-full min-h-[124px] flex flex-col items-center justify-start text-center">
          {!showWelcome ? (
            <div className="w-full space-y-2.5 font-mono text-xs sm:text-sm tracking-[0.16em]">
              {STARTUP_LINES.map((line, idx) => {
                const visible = idx <= stepIndex;
                const active = idx === stepIndex;
                return (
                  <p
                    key={line}
                    className={`transition-all duration-150 ${
                      visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"
                    } ${
                      active
                        ? "text-cyan-200 hud-glow-text"
                        : "text-cyan-400/55"
                    }`}
                  >
                    {line}
                  </p>
                );
              })}
            </div>
          ) : (
            <div className="animate-hud-fade-up space-y-2 py-4">
              <p className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.06em] text-white hud-glow-text">
                Welcome back, <span className="text-cyan-300">{OWNER_NAME}.</span>
              </p>
              <p className="text-xs sm:text-sm text-cyan-200/70 tracking-wide">
                All neural interfaces ready.
              </p>
            </div>
          )}
        </div>

        {/* Slim cyan progress bar */}
        <div className="mt-6 w-full max-w-xs h-0.5 bg-cyan-950/90 overflow-hidden rounded-full">
          <div
            className="h-full bg-gradient-to-r from-blue-500 via-cyan-300 to-sky-200 shadow-[0_0_12px_rgba(0,229,255,0.85)] transition-all duration-200 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <button
          type="button"
          onClick={handleSkip}
          className="mt-8 px-5 py-2 text-xs font-mono tracking-[0.18em] uppercase text-cyan-300/80 hover:text-white border border-cyan-400/25 hover:border-cyan-300/60 bg-slate-950/40 hover:bg-cyan-500/10 rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 whitespace-nowrap"
        >
          Skip Intro
        </button>
      </div>
    </div>
  );
}
