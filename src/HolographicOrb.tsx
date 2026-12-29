import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type { OrbState } from "../utils/assistant";
import { getOrbStatusLabel } from "../utils/assistant";

interface HolographicOrbProps {
  state: OrbState;
  audioLevelRef: MutableRefObject<number>;
  compact?: boolean;
  onOrbClick?: () => void;
}

interface GlobeNode {
  theta: number;
  phi: number;
  radiusMult: number;
  size: number;
  alpha: number;
  isMesh: boolean;
  twinklePhase: number;
}

const SURFACE_DOT_COUNT = 440;
const MESH_NODE_COUNT = 82;

function createGlobeNodes(): GlobeNode[] {
  const nodes: GlobeNode[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  // Dense Fibonacci-distributed 3D dot cloud matching the reference particle globe
  for (let i = 0; i < SURFACE_DOT_COUNT; i += 1) {
    const t = i / SURFACE_DOT_COUNT;
    const y = 1 - t * 2;
    const phi = Math.acos(Math.max(-1, Math.min(1, y)));
    const theta = goldenAngle * i + (Math.random() - 0.5) * 0.24;
    const radiusMult = 0.88 + Math.random() * 0.14;
    nodes.push({
      theta,
      phi,
      radiusMult,
      size: 0.75 + Math.random() * 1.45,
      alpha: 0.28 + Math.random() * 0.65,
      isMesh: false,
      twinklePhase: Math.random() * Math.PI * 2,
    });
  }

  // Constellation mesh vertices inside the sphere for interconnected neural lines
  for (let i = 0; i < MESH_NODE_COUNT; i += 1) {
    const u = Math.random();
    const v = Math.random();
    nodes.push({
      theta: u * Math.PI * 2,
      phi: Math.acos(2 * v - 1),
      radiusMult: 0.52 + Math.random() * 0.48,
      size: 1.0 + Math.random() * 1.2,
      alpha: 0.45 + Math.random() * 0.45,
      isMesh: true,
      twinklePhase: Math.random() * Math.PI * 2,
    });
  }

  return nodes;
}

const STATE_PALETTES: Record<
  OrbState,
  {
    dotPrimary: string;
    dotBright: string;
    meshLine: string;
    glowCore: string;
    glowOuter: string;
    ringStroke: string;
    ringSecondary: string;
    textGlow: string;
  }
> = {
  idle: {
    dotPrimary: "32, 112, 255",
    dotBright: "110, 232, 255",
    meshLine: "56, 189, 248",
    glowCore: "rgba(18, 128, 224, 0.3)",
    glowOuter: "rgba(4, 38, 92, 0.09)",
    ringStroke: "#67e8f9",
    ringSecondary: "#22d3ee",
    textGlow: "0 0 18px rgba(103, 232, 249, 0.9), 0 0 38px rgba(14, 165, 233, 0.6)",
  },
  listening: {
    dotPrimary: "34, 211, 238",
    dotBright: "207, 250, 254",
    meshLine: "103, 232, 249",
    glowCore: "rgba(6, 182, 212, 0.36)",
    glowOuter: "rgba(14, 116, 144, 0.12)",
    ringStroke: "#a5f3fc",
    ringSecondary: "#22d3ee",
    textGlow: "0 0 22px rgba(165, 243, 252, 0.95), 0 0 42px rgba(34, 211, 238, 0.65)",
  },
  thinking: {
    dotPrimary: "59, 130, 246",
    dotBright: "147, 197, 253",
    meshLine: "96, 165, 250",
    glowCore: "rgba(37, 99, 235, 0.34)",
    glowOuter: "rgba(15, 23, 82, 0.14)",
    ringStroke: "#7dd3fc",
    ringSecondary: "#38bdf8",
    textGlow: "0 0 20px rgba(125, 211, 252, 0.9), 0 0 38px rgba(59, 130, 246, 0.6)",
  },
  speaking: {
    dotPrimary: "14, 165, 233",
    dotBright: "186, 230, 253",
    meshLine: "103, 232, 249",
    glowCore: "rgba(14, 165, 233, 0.38)",
    glowOuter: "rgba(2, 132, 199, 0.14)",
    ringStroke: "#67e8f9",
    ringSecondary: "#38bdf8",
    textGlow: "0 0 22px rgba(165, 243, 252, 0.92), 0 0 42px rgba(14, 165, 233, 0.65)",
  },
  error: {
    dotPrimary: "244, 63, 94",
    dotBright: "254, 205, 211",
    meshLine: "251, 113, 133",
    glowCore: "rgba(225, 29, 72, 0.3)",
    glowOuter: "rgba(136, 19, 55, 0.12)",
    ringStroke: "#fda4af",
    ringSecondary: "#fb7185",
    textGlow: "0 0 18px rgba(251, 113, 133, 0.9), 0 0 32px rgba(225, 29, 72, 0.55)",
  },
};

export function HolographicOrb({
  state,
  audioLevelRef,
  compact = false,
  onOrbClick,
}: HolographicOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbState>(state);
  const smoothedLevelRef = useRef(0);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const nodes = createGlobeNodes();
    let rafId = 0;
    let width = 380;
    let height = 380;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(240, rect.width);
      height = Math.max(240, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let rotY = 0;
    let time = 0;

    const renderFrame = () => {
      const currentState = stateRef.current;
      const palette = STATE_PALETTES[currentState];
      const targetLevel = audioLevelRef.current || 0;
      smoothedLevelRef.current += (targetLevel - smoothedLevelRef.current) * 0.22;
      const level = smoothedLevelRef.current;

      const speedMult = prefersReduced
        ? 0.1
        : currentState === "thinking"
        ? 2.7
        : currentState === "speaking"
        ? 1.85 + level * 1.3
        : currentState === "listening"
        ? 1.45 + level * 1.2
        : currentState === "error"
        ? 0.65
        : 0.72;

      time += 0.016 * speedMult;
      rotY += 0.0042 * speedMult;

      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const breath =
        currentState === "idle"
          ? Math.sin(time * 1.5) * 0.016
          : Math.sin(time * 3.0) * 0.018;
      const reactiveBoost =
        currentState === "listening" || currentState === "speaking"
          ? level * 0.085
          : 0;
      const globeR = Math.min(width, height) * 0.365 * (1 + breath + reactiveBoost);

      // Soft deep atmospheric halo behind the neural globe
      const halo = ctx.createRadialGradient(cx, cy, globeR * 0.15, cx, cy, globeR * 1.48);
      halo.addColorStop(0, palette.glowCore);
      halo.addColorStop(0.55, palette.glowOuter);
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, globeR * 1.48, 0, Math.PI * 2);
      ctx.fill();

      // Crisp subtle glowing planetary rim crescent (sleek Stark HUD silhouette, no spikes)
      const rim = ctx.createRadialGradient(
        cx - globeR * 0.12,
        cy - globeR * 0.12,
        globeR * 0.72,
        cx,
        cy,
        globeR * 1.06
      );
      rim.addColorStop(0, "rgba(0, 0, 0, 0)");
      rim.addColorStop(0.68, `rgba(${palette.meshLine}, 0.08)`);
      rim.addColorStop(0.88, `rgba(${palette.dotBright}, 0.24)`);
      rim.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(cx, cy, globeR * 1.06, 0, Math.PI * 2);
      ctx.fill();

      // Subtle hairline angled orbital ellipse rings passing behind the globe
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.34 + Math.sin(time * 0.22) * 0.03);
      ctx.strokeStyle = `rgba(${palette.meshLine}, 0.22)`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.ellipse(0, 0, globeR * 1.38, globeR * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(0.56);
      ctx.strokeStyle = `rgba(${palette.dotPrimary}, 0.18)`;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.ellipse(0, 0, globeR * 1.28, globeR * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Project 3D particle cloud & neural mesh
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const tiltX = 0.24;
      const cosX = Math.cos(tiltX);
      const sinX = Math.sin(tiltX);

      const meshProjected: Array<{ x: number; y: number; depth: number }> = [];

      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        const r = globeR * n.radiusMult;
        const sinPhi = Math.sin(n.phi);
        const x0 = r * sinPhi * Math.cos(n.theta);
        const y0 = r * Math.cos(n.phi);
        const z0 = r * sinPhi * Math.sin(n.theta);

        // Rotate Y then gentle X tilt for authentic 3D planetary volume
        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;
        const y2 = y0 * cosX - z1 * sinX;
        const z2 = y0 * sinX + z1 * cosX;

        const depth = (z2 / globeR + 1) / 2; // 0 = far, 1 = near
        const px = cx + x1;
        const py = cy + y2;

        if (n.isMesh) {
          meshProjected.push({ x: px, y: py, depth });
        }

        const twinkle = 0.72 + 0.28 * Math.sin(time * 2.2 + n.twinklePhase);
        const alpha = n.alpha * (0.16 + depth * 0.84) * twinkle;
        const useBright = depth > 0.68 || y2 < -globeR * 0.2;
        ctx.fillStyle = `rgba(${useBright ? palette.dotBright : palette.dotPrimary}, ${alpha})`;
        const dotSize = n.size * (0.55 + depth * 0.62);
        ctx.beginPath();
        ctx.arc(px, py, dotSize, 0, Math.PI * 2);
        ctx.fill();
      }

      // Neural constellation filament web across nearby mesh nodes
      const maxDist = globeR * 0.42;
      ctx.lineWidth = 0.65;
      for (let i = 0; i < meshProjected.length; i += 1) {
        const a = meshProjected[i];
        for (let j = i + 1; j < meshProjected.length; j += 1) {
          const b = meshProjected[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = dx * dx + dy * dy;
          if (dist < maxDist * maxDist) {
            const strength =
              (1 - Math.sqrt(dist) / maxDist) * 0.34 * ((a.depth + b.depth) / 2);
            ctx.strokeStyle = `rgba(${palette.meshLine}, ${strength})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Audio-reactive perimeter waveform halo when actively listening or speaking
      if (currentState === "listening" || currentState === "speaking") {
        const bars = 68;
        const ringR = globeR * 1.08;
        ctx.strokeStyle = `rgba(${palette.dotBright}, ${0.42 + level * 0.5})`;
        ctx.lineWidth = 1.4;
        for (let b = 0; b < bars; b += 1) {
          const angle = (b / bars) * Math.PI * 2 + time * 0.25;
          const wave =
            Math.sin(b * 0.7 + time * 7.2) * 0.5 +
            Math.cos(b * 1.1 - time * 5.0) * 0.5;
          const barLen = 2 + Math.abs(wave) * (6 + level * globeR * 0.24);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * ringR, cy + Math.sin(angle) * ringR);
          ctx.lineTo(
            cx + Math.cos(angle) * (ringR + barLen),
            cy + Math.sin(angle) * (ringR + barLen)
          );
          ctx.stroke();
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [audioLevelRef]);

  const palette = STATE_PALETTES[state];
  const outerSpinClass =
    state === "thinking" ? "animate-hud-spin-fast-cw" : "animate-hud-spin-cw";
  const innerSpinClass =
    state === "thinking" ? "animate-hud-spin-fast-ccw" : "animate-hud-spin-ccw";

  return (
    <div
      className="relative flex flex-col items-center justify-center select-none w-full"
      data-testid="jarvis-orb-stage"
      data-orb-state={state}
    >
      {/* Clickable 3D Neural Globe & Precision Reticle */}
      <button
        type="button"
        onClick={onOrbClick}
        aria-label={`J.A.R.V.I.S. core (${getOrbStatusLabel(state)}). Click to talk or stop.`}
        className={`relative flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 group transition-transform duration-300 ${
          compact
            ? "w-[232px] h-[232px] sm:w-[290px] sm:h-[290px] md:w-[min(320px,38dvh)] md:h-[min(320px,38dvh)]"
            : "w-[288px] h-[288px] sm:w-[366px] sm:h-[366px] md:w-[min(410px,47dvh)] md:h-[min(410px,47dvh)]"
        }`}
      >
        {/* High-DPI 3D particle neural sphere canvas */}
        <canvas
          ref={canvasRef}
          data-testid="jarvis-orb-canvas"
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Static precision crosshair reticle overlay matching reference */}
        <svg
          viewBox="0 0 400 400"
          className="pointer-events-none absolute inset-0 w-full h-full"
          aria-hidden="true"
        >
          {/* Thin outer cardinal ticks */}
          <line x1="200" y1="30" x2="200" y2="70" stroke={palette.ringStroke} strokeOpacity="0.6" strokeWidth="1" />
          <line x1="200" y1="330" x2="200" y2="370" stroke={palette.ringStroke} strokeOpacity="0.6" strokeWidth="1" />
          <line x1="30" y1="200" x2="74" y2="200" stroke={palette.ringStroke} strokeOpacity="0.45" strokeWidth="1" />
          <line x1="326" y1="200" x2="370" y2="200" stroke={palette.ringStroke} strokeOpacity="0.45" strokeWidth="1" />
          {/* Subtle diagonal tick markers */}
          <line x1="78" y1="78" x2="96" y2="96" stroke={palette.ringSecondary} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="322" y1="78" x2="304" y2="96" stroke={palette.ringSecondary} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="78" y1="322" x2="96" y2="304" stroke={palette.ringSecondary} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="322" y1="322" x2="304" y2="304" stroke={palette.ringSecondary} strokeOpacity="0.45" strokeWidth="1.2" />
        </svg>

        {/* Outer rotating precision reticle & micro-tick dial rings */}
        <svg
          viewBox="0 0 400 400"
          className={`pointer-events-none absolute inset-0 w-full h-full ${outerSpinClass} opacity-95`}
          aria-hidden="true"
        >
          {/* Sleek partial outer bracket halo */}
          <circle
            cx="200"
            cy="200"
            r="160"
            fill="none"
            stroke={palette.ringSecondary}
            strokeWidth="0.9"
            strokeOpacity="0.34"
            strokeDasharray="110 140 80 120"
          />
          {/* Main bright cyan segmented arc ring */}
          <circle
            cx="200"
            cy="200"
            r="146"
            fill="none"
            stroke={palette.ringStroke}
            strokeWidth="1.9"
            strokeOpacity="0.9"
            strokeDasharray="150 20 82 18 118 24"
          />
          {/* Fine calibrated micro-tick dial ring */}
          <circle
            cx="200"
            cy="200"
            r="134"
            fill="none"
            stroke={palette.ringStroke}
            strokeWidth="3.2"
            strokeOpacity="0.48"
            strokeDasharray="1.8 6.4"
          />
          {/* Secondary crisp arc ring */}
          <circle
            cx="200"
            cy="200"
            r="120"
            fill="none"
            stroke={palette.ringSecondary}
            strokeWidth="1.25"
            strokeOpacity="0.78"
            strokeDasharray="98 32 48 24 84 26"
          />
        </svg>

        {/* Inner counter-rotating fine reticle ring */}
        <svg
          viewBox="0 0 400 400"
          className={`pointer-events-none absolute inset-0 w-full h-full ${innerSpinClass} opacity-90`}
          aria-hidden="true"
        >
          <circle
            cx="200"
            cy="200"
            r="105"
            fill="none"
            stroke={palette.ringStroke}
            strokeWidth="1.45"
            strokeOpacity="0.82"
            strokeDasharray="62 24 40 16 88 22"
          />
          <circle
            cx="200"
            cy="200"
            r="90"
            fill="none"
            stroke={palette.ringSecondary}
            strokeWidth="0.95"
            strokeOpacity="0.54"
            strokeDasharray="20 12 42 14"
          />
        </svg>

        {/* Sleek equatorial wordmark matching reference screenshot */}
        <div
          className="relative z-10 flex flex-col items-center justify-center pointer-events-none px-5 py-1.5 rounded-full transition-transform duration-300 group-hover:scale-[1.03]"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(2, 12, 24, 0.58) 0%, rgba(2, 12, 24, 0.24) 55%, rgba(2, 12, 24, 0) 80%)",
          }}
        >
          <span
            className={`font-display font-semibold uppercase leading-none whitespace-nowrap transition-all duration-300 ${
              compact
                ? "text-[0.98rem] sm:text-[1.2rem] tracking-[0.22em] pl-[0.22em]"
                : "text-[1.18rem] sm:text-[1.52rem] md:text-[1.72rem] tracking-[0.25em] pl-[0.25em]"
            } ${state === "error" ? "text-rose-100" : "text-white"}`}
            style={{ textShadow: palette.textGlow }}
          >
            J.A.R.V.I.S
          </span>
        </div>
      </button>

      {/* Quiet status readout placed cleanly beneath the outer reticle rings */}
      <span
        className={`pointer-events-none -mt-1 sm:-mt-2 text-[10px] sm:text-[11px] font-mono tracking-[0.24em] uppercase transition-colors duration-300 ${
          state === "error"
            ? "text-rose-200/95"
            : state === "listening" || state === "speaking"
            ? "text-cyan-100"
            : state === "thinking"
            ? "text-sky-200"
            : "text-cyan-200/70"
        }`}
      >
        {getOrbStatusLabel(state)}
      </span>
    </div>
  );
}
