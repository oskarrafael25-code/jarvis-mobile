import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type { OrbState } from "../utils/assistant";

interface WaveformProps {
  state: OrbState;
  audioLevelRef: MutableRefObject<number>;
  side: "left" | "right";
}

const BAR_COUNT = 14;

export function Waveform({ state, audioLevelRef, side }: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 96;
    const height = 44;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let phase = 0;

    const draw = () => {
      const s = stateRef.current;
      const lvl = audioLevelRef.current || 0;
      const active = s === "listening" || s === "speaking";
      const thinking = s === "thinking";
      const error = s === "error";

      phase += active ? 0.14 : thinking ? 0.08 : 0.032;
      ctx.clearRect(0, 0, width, height);

      const gap = width / BAR_COUNT;
      const barW = 2.6;
      const midY = height / 2;

      for (let i = 0; i < BAR_COUNT; i += 1) {
        const distFromMic = side === "left" ? BAR_COUNT - 1 - i : i;
        const envelope = Math.pow(1 - distFromMic / BAR_COUNT, 0.85);
        const wave = Math.sin(phase * 1.6 + i * 0.55) * 0.5 + 0.5;
        const wave2 = Math.cos(phase * 2.1 - i * 0.8) * 0.5 + 0.5;

        let barH = 4;
        if (active) {
          barH = Math.max(4, (6 + (lvl * 30 + wave * 12 + wave2 * 8)) * (0.4 + 0.6 * envelope));
        } else if (thinking) {
          barH = Math.max(3, (6 + wave * 14) * (0.35 + 0.65 * envelope));
        } else if (error) {
          barH = Math.max(3, 5 + wave * 7 * envelope);
        } else {
          barH = Math.max(3, (4 + wave * 11) * (0.32 + 0.68 * envelope));
        }

        const x = i * gap + (gap - barW) / 2;
        const y = midY - barH / 2;

        ctx.fillStyle = error
          ? `rgba(255, 77, 109, ${0.35 + 0.55 * envelope})`
          : active
          ? `rgba(115, 240, 255, ${0.48 + 0.5 * envelope})`
          : `rgba(34, 211, 238, ${0.28 + 0.52 * envelope})`;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [audioLevelRef, side]);

  return (
    <canvas
      ref={canvasRef}
      className="w-[54px] sm:w-[96px] h-[34px] sm:h-[44px] pointer-events-none shrink-0"
      aria-hidden="true"
    />
  );
}
