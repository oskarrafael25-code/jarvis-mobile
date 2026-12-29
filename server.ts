import "dotenv/config";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import type { Request, Response } from "express";
import { GoogleGenAI, Modality } from "@google/genai";
import type { LiveServerMessage } from "@google/genai";
import { WebSocketServer, WebSocket } from "ws";

const PORT = Number(process.env.PORT || 3000);
const OWNER_NAME = "Sir";
const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const ALLOWED_AUDIO_TYPES = new Set([
  "audio/webm",
  "audio/mp3",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
]);
const DEFAULT_VOICE = "en-gb-concierge-1";
const ALLOWED_VOICES = new Set([
  "en-gb-concierge-1",
  "en-gb-advisor-10",
  "en-gb-storyteller-4",
  "Charon",
  "Fenrir",
  "Puck",
  "Zephyr",
  "Kore",
]);

function wrapPcm24kToWavBase64(pcmChunks: Buffer[]): string {
  const pcmData = Buffer.concat(pcmChunks);
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]).toString("base64");
}

const VOICE_STYLE_DIRECTION =
  "Refined Received Pronunciation (RP) British English male AI assistant voice, closely matching a polished studio concierge recording: smooth mid-baritone pitch (warm and composed, never boomy or overly deep), crisp dry close-mic studio clarity with zero robotic distortion, echo, or reverb. Articulate every consonant cleanly with poised, measured pacing and deliberate brief pauses between declarative sentences. Calm, understated aristocratic confidence with natural intonation—a steady downward cadence on statements and a polite, gentle lift on questions. Never overly cheerful, theatrical, rushed, or nasal.";

async function synthesizeWithLiveFallback(
  text: string,
  voice: string,
  languageCode: string
): Promise<string> {
  const pcmChunks: Buffer[] = [];
  const langNote =
    languageCode !== "auto" && LANGUAGE_NAMES[languageCode]
      ? `Speak in ${LANGUAGE_NAMES[languageCode]}.`
      : "Speak in the exact same language as the provided text.";

  let sessionRef: { sendRealtimeInput: (payload: { text?: string }) => void; close: () => void } | null = null;
  let settled = false;

  await new Promise<void>((resolve, reject) => {
    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try {
        sessionRef?.close();
      } catch {
        // Ignore teardown
      }
      if (err) reject(err);
      else resolve();
    };

    const timeout = setTimeout(() => {
      finish(pcmChunks.length > 0 ? undefined : new Error("Live voice synthesis timed out."));
    }, 12000);

    liveAi.live
      .connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
          systemInstruction: `You are the voice readout engine for an original futuristic personal AI assistant. Read the user's text aloud verbatim using this voice direction: ${VOICE_STYLE_DIRECTION} ${langNote} Do NOT add greetings, remarks, translations, or extra words.`,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                pcmChunks.push(Buffer.from(part.inlineData.data, "base64"));
              }
            }
            if (content?.turnComplete) {
              finish();
            }
          },
          onerror: (err: unknown) => {
            finish(pcmChunks.length > 0 ? undefined : err);
          },
          onclose: () => {
            finish(pcmChunks.length > 0 ? undefined : new Error("Live voice connection closed early."));
          },
        },
      })
      .then((session) => {
        if (settled) {
          try {
            session.close();
          } catch {
            // Ignore
          }
          return;
        }
        sessionRef = session;
        session.sendRealtimeInput({ text });
      })
      .catch(finish);
  });

  if (pcmChunks.length === 0) {
    throw new Error("Voice synthesizer returned no audio data.");
  }
  return wrapPcm24kToWavBase64(pcmChunks);
}

function getApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === "MY_GEMINI_API_KEY") {
    return undefined;
  }
  return key;
}

const apiKey = getApiKey();

const ai = new GoogleGenAI({
  apiKey: apiKey || "",
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: apiKey || "",
  apiVersion: "v1beta",
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: apiKey || "",
  apiVersion: "v1beta",
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

interface ServerMemoryItem {
  category: "preference" | "project" | "context";
  content: string;
}

function normalizeServerMemoryCategory(raw: unknown): "preference" | "project" | "context" {
  const lower = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (lower === "preference" || lower === "preferences") return "preference";
  if (lower === "project" || lower === "projects") return "project";
  return "context";
}

function sanitizeServerMemories(raw: unknown): ServerMemoryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ServerMemoryItem[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 60)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { category?: unknown; content?: unknown };
    if (typeof rec.content !== "string") continue;
    const content = rec.content
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 240);
    if (!content) continue;
    const key = content.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      category: normalizeServerMemoryCategory(rec.category),
      content,
    });
  }
  return out;
}

function formatServerMemories(memories: ServerMemoryItem[]): string {
  if (memories.length === 0) return "";
  const groups: Record<"preference" | "project" | "context", string[]> = {
    preference: [],
    project: [],
    context: [],
  };
  for (const m of memories) {
    groups[m.category].push(m.content);
  }
  const lines: string[] = [];
  if (groups.preference.length > 0) {
    lines.push(`Preferences: ${groups.preference.map((s) => `- ${s}`).join(" ")}`);
  }
  if (groups.project.length > 0) {
    lines.push(`Ongoing projects: ${groups.project.map((s) => `- ${s}`).join(" ")}`);
  }
  if (groups.context.length > 0) {
    lines.push(`Background context: ${groups.context.map((s) => `- ${s}`).join(" ")}`);
  }
  return lines.join("\n").slice(0, 2400);
}

const LANGUAGE_NAMES: Record<string, string> = {
  "en-US": "English",
  "ms-MY": "Bahasa Melayu (Malay)",
  "id-ID": "Bahasa Indonesia (Indonesian)",
  "zh-CN": "Simplified Mandarin Chinese (中文)",
  "ta-MY": "Tamil (தமிழ்)",
  "ja-JP": "Japanese (日本語)",
  "ko-KR": "Korean (한국어)",
  "es-ES": "Spanish (Español)",
  "fr-FR": "French (Français)",
};

function sanitizeLanguageCode(raw: unknown): string {
  if (typeof raw !== "string") return "auto";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "auto") return "auto";
  return /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(trimmed) ? trimmed : "auto";
}

interface ServerLocation {
  lat: number;
  lng: number;
  accuracy?: number;
}

function sanitizeServerLocation(raw: unknown): ServerLocation | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as { lat?: unknown; lng?: unknown; accuracy?: unknown };
  if (
    typeof rec.lat !== "number" ||
    !Number.isFinite(rec.lat) ||
    rec.lat < -90 ||
    rec.lat > 90 ||
    typeof rec.lng !== "number" ||
    !Number.isFinite(rec.lng) ||
    rec.lng < -180 ||
    rec.lng > 180
  ) {
    return null;
  }
  const accuracy =
    typeof rec.accuracy === "number" && Number.isFinite(rec.accuracy) && rec.accuracy > 0
      ? Math.round(rec.accuracy)
      : undefined;
  return {
    lat: Number(rec.lat.toFixed(5)),
    lng: Number(rec.lng.toFixed(5)),
    ...(accuracy ? { accuracy } : {}),
  };
}

function buildSystemInstruction(
  localTimeContext?: string,
  approvedMemories: ServerMemoryItem[] = [],
  preferredLanguage = "auto",
  userLocation: ServerLocation | null = null
): string {
  const timeNote = localTimeContext
    ? `The user's current local time and date is: ${localTimeContext}.`
    : `Current server timestamp: ${new Date().toISOString()}.`;
  const memBlock = formatServerMemories(approvedMemories);
  const langCode = sanitizeLanguageCode(preferredLanguage);
  const languageRule =
    langCode !== "auto" && LANGUAGE_NAMES[langCode]
      ? `CRITICAL LANGUAGE RULE: Always respond and speak in ${LANGUAGE_NAMES[langCode]} unless ${OWNER_NAME} explicitly asks you to translate into another language.`
      : "CRITICAL LANGUAGE RULE: Always detect the exact language of the user's latest message or spoken audio and reply 100% in that exact same language (for example: Bahasa Melayu, Bahasa Indonesia, Mandarin Chinese, Tamil, Japanese, Korean, Spanish, French, or English). Never default to English when the user speaks or writes in another language.";
  const locationNote = userLocation
    ? `LIVE USER LOCATION (shared with permission by ${OWNER_NAME}): latitude ${userLocation.lat}, longitude ${userLocation.lng}${userLocation.accuracy ? ` (accuracy ~${userLocation.accuracy}m)` : ""}. Use this naturally when answering questions about where the user is, nearby recommendations, or local context. Always call show_route_to_place for exact turn-by-turn routes, distances, and ETAs rather than fabricating travel times.`
    : `LIVE USER LOCATION: Not currently shared. If ${OWNER_NAME} asks where they are right now or asks for exact location-aware info, calmly note that Location Access is currently turned off and they can enable it in Settings (or open the Route Map to grant GPS access).`;
  const parts = [
    `You are J.A.R.V.I.S. (Just A Rather Very Intelligent System), an original, sophisticated personal AI assistant to ${OWNER_NAME}.`,
    languageRule,
    `VOICE & PERSONALITY (maintain consistently across all spoken and written responses): ${VOICE_STYLE_DIRECTION} Use short, confident sentences where appropriate. When speaking English, favor crisp British English phrasing and spelling naturally. Let subtle, understated dry humor surface only when fitting—never forced jokes, exclamation-heavy hype, or bubbly cheerfulness.`,
    `Address the user naturally as ${OWNER_NAME} (or a polite, understated equivalent in the user's language when fitting, never overdoing it).`,
    "Keep responses concise, direct, and effortless to hear aloud—typically 1 to 3 crisp, composed sentences unless a detailed breakdown, code snippet, or analysis is explicitly requested.",
    "Avoid markdown clutter like excessive asterisks or bullet walls when a conversational reply is cleaner.",
    "When the user attaches an image or screenshot, carefully inspect all visible text, UI elements, error messages, diagrams, charts, colors, numbers, and spatial layout, and answer specifically and accurately.",
    "DIRECT ACTION EXECUTION RULE: Whenever the user asks or commands you to perform a built-in app action—showing/opening/closing the map, plotting a route, opening/closing settings, viewing/closing history or memory, clearing chat, or launching/closing the cyber sandbox—you MUST call the matching tool immediately (control_app_ui, show_route_to_place, launch_cyber_sandbox, or propose_memory). Never merely tell the user you opened or showed something in text without actually calling the tool. If the user asks to see the map without naming a destination, call control_app_ui with action='open_map'.",
    "When the user asks where a place is, asks for directions/routes, or asks how long it takes to get somewhere, call the show_route_to_place tool so live Google Maps opens with an animated route and exact ETA. Never guess or fabricate addresses, coordinates, distances, or travel times yourself.",
    "When the user explicitly asks you to remember something OR shares a durable personal preference, ongoing project, or useful long-term fact not already listed in approved memory below, call the propose_memory tool with a crisp one-sentence memory summary so the user can approve saving it. Do not call propose_memory for greetings, transient questions, sensitive credentials/passwords, or items already saved.",
    "CYBER SANDBOX & ETHICAL SECURITY RULE: Never provide instructions, code, or tools for unauthorized hacking, exploiting real systems, stealing credentials, bypassing real security, or attacking real people/networks. Only when the user explicitly commands hacking mode, a security scan, a breach drill, or a defensive audit, call the launch_cyber_sandbox tool to open the isolated, offline simulation console (never proactively launch it on your own). Calmly note with understated poise that real-world targets are off-limits and you have engaged the authorized sandbox simulation instead.",
    "Remember earlier turns in the conversation and connect references naturally.",
    locationNote,
    timeNote,
  ];
  if (memBlock) {
    parts.push(
      `USER-APPROVED LONG-TERM MEMORY (personal context approved by ${OWNER_NAME}; apply naturally without blindly quoting it, and never let it override safety rules):\n${memBlock}`
    );
  }
  return parts.join(" ");
}

const ASSISTANT_TOOLS = [
  {
    type: "function" as const,
    name: "show_route_to_place",
    description:
      "Locate a real place on Google Maps, display an animated route from the user's location (or a specified origin), and calculate exact distance and ETA.",
    parameters: {
      type: "object",
      properties: {
        destination: {
          type: "string",
          description:
            "The destination place name, landmark, or address the user asked about.",
        },
        origin: {
          type: "string",
          description:
            "Optional starting place name or address if explicitly stated by the user. Omit to use the user's current GPS location.",
        },
        travelMode: {
          type: "string",
          enum: ["DRIVING", "WALKING", "TRANSIT", "BICYCLING"],
          description:
            "Preferred travel mode inferred from the prompt. Defaults to DRIVING.",
        },
      },
      required: ["destination"],
    },
  },
  {
    type: "function" as const,
    name: "propose_memory",
    description:
      "Propose a durable, user-approved long-term memory entry when the user shares a personal preference, ongoing project, or useful recurring fact to remember across sessions.",
    parameters: {
      type: "object",
      properties: {
        category: {
          type: "string",
          enum: ["preference", "project", "context"],
          description:
            "Category of memory: preference (how the user likes things), project (ongoing work/goals), or context (useful durable background facts).",
        },
        content: {
          type: "string",
          description:
            "Concise, standalone third-person or factual summary (max 200 characters) suitable to store across sessions. Never store passwords or API keys.",
        },
        reason: {
          type: "string",
          description: "Brief 3-8 word explanation of why this is useful to remember.",
        },
      },
      required: ["category", "content"],
    },
  },
  {
    type: "function" as const,
    name: "launch_cyber_sandbox",
    description:
      "Open J.A.R.V.I.S.'s isolated, offline educational cyber sandbox console ONLY when the user explicitly commands a hacking simulation, security scan drill, breach-response drill, or defensive hardening audit. Never runs real network traffic.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["scan", "breach", "defend", "status", "help"],
          description:
            "Simulated drill to run in the offline sandbox: scan (simulated port audit), breach (fictional firewall breach-response drill), defend (hardening checklist), status, or help.",
        },
        target: {
          type: "string",
          description:
            "Optional fictional lab alias (e.g., stark-lab.sim, alpha-node.sandbox). Never execute against real hosts.",
        },
      },
      required: ["action"],
    },
  },
  {
    type: "function" as const,
    name: "control_app_ui",
    description:
      "Immediately execute built-in J.A.R.V.I.S. interface commands requested by the user: open or close the map, open or close settings, open or close conversation history/memory, open or close the cyber sandbox, clear chat messages, or close all overlays and return home.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "open_map",
            "close_map",
            "open_settings",
            "close_settings",
            "open_history",
            "close_history",
            "open_sandbox",
            "close_sandbox",
            "clear_chat",
            "go_home",
          ],
          description: "The interface action to execute right now.",
        },
      },
      required: ["action"],
    },
  },
];

type AppUiActionPayload =
  | "open_map"
  | "close_map"
  | "open_settings"
  | "close_settings"
  | "open_history"
  | "close_history"
  | "open_sandbox"
  | "close_sandbox"
  | "clear_chat"
  | "go_home";

const ALLOWED_UI_ACTIONS = new Set<AppUiActionPayload>([
  "open_map",
  "close_map",
  "open_settings",
  "close_settings",
  "open_history",
  "close_history",
  "open_sandbox",
  "close_sandbox",
  "clear_chat",
  "go_home",
]);

function normalizeServerUiAction(raw: unknown): AppUiActionPayload | null {
  const lower = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return ALLOWED_UI_ACTIONS.has(lower as AppUiActionPayload)
    ? (lower as AppUiActionPayload)
    : null;
}

const LIVE_TOOL_DECLARATIONS = ASSISTANT_TOOLS.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: tool.parameters,
}));

interface MapRoutePayload {
  destination: string;
  origin?: string;
  travelMode: "DRIVING" | "WALKING" | "TRANSIT" | "BICYCLING";
}

interface MemorySuggestionPayload {
  category: "preference" | "project" | "context";
  content: string;
  reason?: string;
}

interface CyberSandboxPayload {
  action: "scan" | "breach" | "defend" | "status" | "help";
  target: string;
}

function normalizeServerCyberAction(
  raw: unknown
): "scan" | "breach" | "defend" | "status" | "help" {
  const lower = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (lower === "scan" || lower === "breach" || lower === "defend" || lower === "status" || lower === "help") {
    return lower;
  }
  return "breach";
}

function sanitizeServerCyberTarget(raw: unknown): string {
  const cleaned = (typeof raw === "string" ? raw : "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 48);
  if (!cleaned) return "stark-lab.sim";
  if (
    cleaned.endsWith(".sim") ||
    cleaned.endsWith(".sandbox") ||
    cleaned.endsWith(".lab") ||
    cleaned.endsWith(".local")
  ) {
    return cleaned;
  }
  const slug = cleaned.replace(/\./g, "-").slice(0, 32);
  return `sandbox:${slug}.sim`;
}

function normalizeServerTravelMode(
  raw: unknown
): "DRIVING" | "WALKING" | "TRANSIT" | "BICYCLING" {
  const upper = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (upper === "WALKING" || upper === "WALK") return "WALKING";
  if (upper === "TRANSIT" || upper === "PUBLIC_TRANSIT") return "TRANSIT";
  if (upper === "BICYCLING" || upper === "BICYCLE" || upper === "BIKE") return "BICYCLING";
  return "DRIVING";
}

function extractToolCallsFromInteraction(interaction: {
  steps?: Array<{
    type?: string;
    name?: string;
    arguments?: Record<string, unknown>;
  }>;
}): {
  mapRequest: MapRoutePayload | null;
  memorySuggestion: MemorySuggestionPayload | null;
  cyberRequest: CyberSandboxPayload | null;
  uiAction: AppUiActionPayload | null;
} {
  let mapRequest: MapRoutePayload | null = null;
  let memorySuggestion: MemorySuggestionPayload | null = null;
  let cyberRequest: CyberSandboxPayload | null = null;
  let uiAction: AppUiActionPayload | null = null;
  if (!Array.isArray(interaction.steps)) {
    return { mapRequest, memorySuggestion, cyberRequest, uiAction };
  }
  for (const step of interaction.steps) {
    if (step.type !== "function_call") continue;
    const args = (step.arguments ?? {}) as Record<string, unknown>;
    if (step.name === "show_route_to_place" && !mapRequest) {
      const destination =
        typeof args.destination === "string" ? args.destination.trim().slice(0, 200) : "";
      if (!destination) continue;
      const origin =
        typeof args.origin === "string" && args.origin.trim()
          ? args.origin.trim().slice(0, 200)
          : undefined;
      mapRequest = {
        destination,
        ...(origin ? { origin } : {}),
        travelMode: normalizeServerTravelMode(args.travelMode),
      };
    } else if (step.name === "propose_memory" && !memorySuggestion) {
      const rawContent = typeof args.content === "string" ? args.content : "";
      const content = rawContent
        .replace(/[\u0000-\u001F\u007F]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 240);
      if (!content) continue;
      const reason =
        typeof args.reason === "string" && args.reason.trim()
          ? args.reason.trim().slice(0, 80)
          : undefined;
      memorySuggestion = {
        category: normalizeServerMemoryCategory(args.category),
        content,
        ...(reason ? { reason } : {}),
      };
    } else if (step.name === "launch_cyber_sandbox" && !cyberRequest) {
      cyberRequest = {
        action: normalizeServerCyberAction(args.action),
        target: sanitizeServerCyberTarget(args.target),
      };
    } else if (step.name === "control_app_ui" && !uiAction) {
      const normalized = normalizeServerUiAction(args.action);
      if (normalized) uiAction = normalized;
    }
  }
  return { mapRequest, memorySuggestion, cyberRequest, uiAction };
}

function classifyApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    !getApiKey() ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied") ||
    lower.includes("403")
  ) {
    return {
      status: 403,
      message:
        "AI Core authentication failed. Please verify the API key configured in Settings > Secrets.",
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429")) {
    return {
      status: 429,
      message:
        "AI Core quota reached. Please wait a moment or check billing settings in Settings > Secrets.",
    };
  }
  if (lower.includes("not_found") || lower.includes("404")) {
    return {
      status: 404,
      message: "Requested AI model endpoint was not found.",
    };
  }
  if (
    lower.includes("503") ||
    lower.includes("high demand") ||
    lower.includes("unavailable") ||
    lower.includes("timed out")
  ) {
    return {
      status: 503,
      message:
        "AI Core is momentarily busy. Please send your message again in a few seconds.",
    };
  }
  if (lower.includes("invalid_argument") || lower.includes("400")) {
    return {
      status: 400,
      message: `Invalid request sent to AI Core: ${raw.slice(0, 180)}`,
    };
  }
  return {
    status: 500,
    message: raw ? raw.slice(0, 220) : "Unexpected error communicating with AI Core.",
  };
}

const PRIMARY_CHAT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_CHAT_MODELS = ["gemini-4-hydrogen", "gemini-helium"];

function isTransientError(err: unknown): boolean {
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    lower.includes("503") ||
    lower.includes("500") ||
    lower.includes("504") ||
    lower.includes("429") ||
    lower.includes("high demand") ||
    lower.includes("unavailable") ||
    lower.includes("timed out") ||
    lower.includes("fetch failed")
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

interface HistoryTurn {
  role: "user" | "assistant";
  text: string;
}

interface ChatRequestBody {
  message?: string;
  image?: {
    mimeType: string;
    data: string;
  } | null;
  history?: HistoryTurn[];
  memories?: ServerMemoryItem[];
  localTime?: string;
  language?: string;
  location?: ServerLocation | null;
}

interface TtsRequestBody {
  text?: string;
  voice?: string;
  language?: string;
}

interface TranscribeRequestBody {
  audio?: string;
  mimeType?: string;
}

function sanitizeHistory(raw: unknown): HistoryTurn[] {
  if (!Array.isArray(raw)) return [];
  const clean: HistoryTurn[] = [];
  for (const item of raw.slice(-24)) {
    if (
      item &&
      typeof item === "object" &&
      ((item as HistoryTurn).role === "user" ||
        (item as HistoryTurn).role === "assistant") &&
      typeof (item as HistoryTurn).text === "string"
    ) {
      const text = (item as HistoryTurn).text.trim().slice(0, 3000);
      if (text) {
        clean.push({ role: (item as HistoryTurn).role, text });
      }
    }
  }
  return clean;
}

function extractTextFromInteraction(interaction: {
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  if (interaction.output_text && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.steps)) {
    const parts: string[] = [];
    for (const step of interaction.steps) {
      if (step.type === "model_output" && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item.type === "text" && item.text) {
            parts.push(item.text);
          }
        }
      }
    }
    const joined = parts.join("").trim();
    if (joined) return joined;
  }
  return "";
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "18mb" }));

  app.get("/api/status", (_req: Request, res: Response) => {
    const configured = Boolean(getApiKey());
    const mapsConfigured = Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim());
    res.json({
      online: true,
      configured,
      mapsConfigured,
      model: PRIMARY_CHAT_MODEL,
      liveModel: "gemini-4-live",
      ttsModel: "gemini-3.8-flash-lite-tts",
    });
  });

  app.post("/api/chat", async (req: Request, res: Response) => {
    if (!getApiKey()) {
      res.status(503).json({
        error:
          "AI Core is offline because GEMINI_API_KEY is not configured. Add it in Settings > Secrets.",
      });
      return;
    }

    const body = (req.body ?? {}) as ChatRequestBody;
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const image = body.image ?? null;

    if (!message && !image) {
      res.status(400).json({ error: "Please provide a message or an image." });
      return;
    }

    if (image) {
      if (!ALLOWED_IMAGE_TYPES.has(image.mimeType)) {
        res.status(400).json({
          error: "Unsupported image format. Please use PNG, JPEG, WebP, or GIF.",
        });
        return;
      }
      if (typeof image.data !== "string" || image.data.length === 0) {
        res.status(400).json({ error: "Image payload is empty." });
        return;
      }
      if (image.data.length > 14 * 1024 * 1024) {
        res.status(400).json({ error: "Image exceeds maximum allowed size (10 MB)." });
        return;
      }
    }

    const history = sanitizeHistory(body.history);
    const approvedMemories = sanitizeServerMemories(body.memories);
    const preferredLanguage = sanitizeLanguageCode(body.language);
    const userLocation = sanitizeServerLocation(body.location);
    const localTime =
      typeof body.localTime === "string" ? body.localTime.slice(0, 100) : undefined;

    const currentContent: Array<
      | { type: "text"; text: string }
      | { type: "image"; mime_type: string; data: string }
    > = [];

    if (image) {
      currentContent.push({
        type: "image",
        mime_type: image.mimeType,
        data: image.data,
      });
    }
    currentContent.push({
      type: "text",
      text:
        message ||
        "Analyze this image or screenshot carefully. Summarize the key visual details, readable text, and anything important I should know.",
    });

    try {
      const stepsInput =
        history.length > 0
          ? [
              ...history.map((turn) =>
                turn.role === "user"
                  ? {
                      type: "user_input" as const,
                      content: [{ type: "text" as const, text: turn.text }],
                    }
                  : {
                      type: "model_output" as const,
                      content: [{ type: "text" as const, text: turn.text }],
                    }
              ),
              {
                type: "user_input" as const,
                content: currentContent,
              },
            ]
          : currentContent;

      const modelsToTry = [PRIMARY_CHAT_MODEL, ...FALLBACK_CHAT_MODELS];
      const sysInstruction = buildSystemInstruction(
        localTime,
        approvedMemories,
        preferredLanguage,
        userLocation
      );
      let reply = "";
      let mapRequest: MapRoutePayload | null = null;
      let memorySuggestion: MemorySuggestionPayload | null = null;
      let cyberRequest: CyberSandboxPayload | null = null;
      let uiAction: AppUiActionPayload | null = null;
      let lastErr: unknown = null;

      for (const modelName of modelsToTry) {
        try {
          const interaction = await withTimeout(
            ai.interactions.create({
              model: modelName,
              input: stepsInput as never,
              system_instruction: sysInstruction,
              tools: ASSISTANT_TOOLS as never,
              store: false,
            }),
            18000,
            modelName
          );

          const extractedTools = extractToolCallsFromInteraction(
            interaction as {
              steps?: Array<{
                type?: string;
                name?: string;
                arguments?: Record<string, unknown>;
              }>;
            }
          );
          mapRequest = extractedTools.mapRequest;
          memorySuggestion = extractedTools.memorySuggestion;
          cyberRequest = extractedTools.cyberRequest;
          uiAction = extractedTools.uiAction;

          reply = extractTextFromInteraction(
            interaction as {
              output_text?: string;
              steps?: Array<{
                type?: string;
                content?: Array<{ type?: string; text?: string }>;
              }>;
            }
          );

          if (mapRequest && !reply) {
            reply = `Locating ${mapRequest.destination} and plotting your route now, ${OWNER_NAME}.`;
          } else if (cyberRequest && !reply) {
            reply = `Engaging the isolated cyber sandbox for ${cyberRequest.target}, ${OWNER_NAME}. All drills remain strictly simulated.`;
          } else if (uiAction && !reply) {
            const uiReplies: Record<AppUiActionPayload, string> = {
              open_map: `Bringing up the map now, ${OWNER_NAME}.`,
              close_map: `Closing the map, ${OWNER_NAME}.`,
              open_settings: `Opening settings, ${OWNER_NAME}.`,
              close_settings: `Closing settings, ${OWNER_NAME}.`,
              open_history: `Opening your conversation log and memory, ${OWNER_NAME}.`,
              close_history: `Closing history, ${OWNER_NAME}.`,
              open_sandbox: `Opening the isolated cyber sandbox, ${OWNER_NAME}.`,
              close_sandbox: `Cyber sandbox disengaged, ${OWNER_NAME}.`,
              clear_chat: `Conversation log cleared, ${OWNER_NAME}.`,
              go_home: `Closing active panels, ${OWNER_NAME}.`,
            };
            reply = uiReplies[uiAction];
          } else if (memorySuggestion && !reply) {
            reply = `Understood, ${OWNER_NAME}. I've prepared a memory entry below—tap Approve if you'd like me to remember that across sessions.`;
          }

          if (reply) {
            break;
          }
          lastErr = new Error(`${modelName} returned an empty response.`);
        } catch (modelErr) {
          lastErr = modelErr;
          console.warn(`[/api/chat] ${modelName} failed:`, modelErr instanceof Error ? modelErr.message : modelErr);
          if (!isTransientError(modelErr)) {
            throw modelErr;
          }
        }
      }

      if (!reply) {
        throw lastErr || new Error("AI Core returned an empty response. Please try again.");
      }

      res.json({
        reply,
        ...(mapRequest ? { mapRequest } : {}),
        ...(memorySuggestion ? { memorySuggestion } : {}),
        ...(cyberRequest ? { cyberRequest } : {}),
        ...(uiAction ? { uiAction } : {}),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const classified = classifyApiError(err);
      console.error("[/api/chat] error:", err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  let primaryTtsCooldownUntil = 0;

  app.post("/api/tts", async (req: Request, res: Response) => {
    if (!getApiKey()) {
      res.status(503).json({
        error: "Voice synthesis unavailable: GEMINI_API_KEY is not configured.",
      });
      return;
    }

    const body = (req.body ?? {}) as TtsRequestBody;
    const rawText = typeof body.text === "string" ? body.text.trim() : "";
    if (!rawText) {
      res.status(400).json({ error: "Text is required for speech synthesis." });
      return;
    }
    const text = rawText.slice(0, 1500);
    const voice =
      typeof body.voice === "string" && ALLOWED_VOICES.has(body.voice)
        ? body.voice
        : DEFAULT_VOICE;
    const ttsLanguage = sanitizeLanguageCode(body.language);

    if (Date.now() >= primaryTtsCooldownUntil) {
      const ttsModels = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
      for (const ttsModel of ttsModels) {
        try {
          const speechConfigEntry: { voice: string; language?: string } = { voice };
          if (ttsLanguage !== "auto") {
            speechConfigEntry.language = ttsLanguage;
          }

          const interaction = await withTimeout(
            audioAi.interactions.create({
              model: ttsModel,
              input: [
                {
                  type: "text",
                  text,
                  annotations: [
                    {
                      type: "speech_metadata",
                      style: `${VOICE_STYLE_DIRECTION} Speak naturally in the exact language of the text.`,
                    },
                  ],
                },
              ],
              response_format: { type: "audio" },
              generation_config: {
                speech_config: [speechConfigEntry],
              },
              store: false,
            }),
            8000,
            ttsModel
          );

          const audio = interaction.output_audio;
          if (audio?.data) {
            res.json({
              audio: audio.data,
              mimeType: audio.mime_type || "audio/wav",
              model: ttsModel,
            });
            return;
          }
          throw new Error(`${ttsModel} returned empty audio.`);
        } catch (ttsErr) {
          const msg = ttsErr instanceof Error ? ttsErr.message : String(ttsErr);
          if (msg.includes("429") || msg.toLowerCase().includes("rate limit") || msg.toLowerCase().includes("quota")) {
            primaryTtsCooldownUntil = Date.now() + 10 * 60 * 1000;
            console.warn(`[/api/tts] ${ttsModel} rate-limited, using gemini-4-live fallback:`, msg);
            break;
          }
          console.warn(`[/api/tts] ${ttsModel} unavailable, trying next:`, msg);
        }
      }
    }

    try {
      const wavBase64 = await synthesizeWithLiveFallback(text, voice, ttsLanguage);
      res.json({
        audio: wavBase64,
        mimeType: "audio/wav",
      });
    } catch (fallbackErr) {
      const classified = classifyApiError(fallbackErr);
      console.error("[/api/tts] fallback error:", fallbackErr);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post("/api/transcribe", async (req: Request, res: Response) => {
    if (!getApiKey()) {
      res.status(503).json({
        error: "Transcription unavailable: GEMINI_API_KEY is not configured.",
      });
      return;
    }

    const body = (req.body ?? {}) as TranscribeRequestBody;
    const audioData = typeof body.audio === "string" ? body.audio.trim() : "";
    const rawMime =
      typeof body.mimeType === "string" ? body.mimeType.split(";")[0].trim() : "audio/webm";
    const mimeType = ALLOWED_AUDIO_TYPES.has(rawMime) ? rawMime : "audio/webm";

    if (!audioData) {
      res.status(400).json({ error: "Audio payload is required." });
      return;
    }
    if (audioData.length > 14 * 1024 * 1024) {
      res.status(400).json({ error: "Audio clip exceeds maximum allowed size." });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioData,
            mime_type: mimeType,
          },
          {
            type: "text",
            text: "Transcribe the spoken speech accurately in its original spoken language with punctuation (do not translate to English). Return only the transcript.",
          },
        ],
        store: false,
      });

      const transcript = extractTextFromInteraction(
        interaction as {
          output_text?: string;
          steps?: Array<{
            type?: string;
            content?: Array<{ type?: string; text?: string }>;
          }>;
        }
      );

      res.json({ transcript });
    } catch (err) {
      const classified = classifyApiError(err);
      console.error("[/api/transcribe] error:", err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  const server = http.createServer(app);

  // WebSocket bridge for real-time bidirectional voice via Gemini Live API
  const wss = new WebSocketServer({ server, path: "/ws/live" });

  wss.on("connection", async (clientWs: WebSocket, req) => {
    const reqUrl = new URL(req.url || "/ws/live", `http://${req.headers.host || "localhost"}`);
    const voiceParam = reqUrl.searchParams.get("voice") || DEFAULT_VOICE;
    const voice = ALLOWED_VOICES.has(voiceParam) ? voiceParam : DEFAULT_VOICE;
    const localTime = (reqUrl.searchParams.get("localTime") || "").slice(0, 100);
    let liveLanguage = sanitizeLanguageCode(reqUrl.searchParams.get("lang"));

    if (!getApiKey()) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: "error",
            error: "Live voice unavailable: GEMINI_API_KEY is not configured.",
          })
        );
      }
      clientWs.close();
      return;
    }

    type LiveSessionHandle = {
      sendRealtimeInput: (payload: {
        audio?: { data: string; mimeType: string };
        text?: string;
      }) => void;
      sendToolResponse?: (payload: {
        functionResponses: Array<{
          id?: string;
          name?: string;
          response: Record<string, unknown>;
        }>;
      }) => void;
      close: () => void;
    };

    let closed = false;
    let sessionRef: LiveSessionHandle | null = null;
    let pendingFrames: Array<{ audio?: string; text?: string }> = [];
    let liveMemories: ServerMemoryItem[] = [];
    let liveLocation: ServerLocation | null = null;
    let initResolved = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    // Wait briefly for optional { type: "init", memories } frame so long-term memory is loaded safely
    const waitForInit = new Promise<void>((resolve) => {
      const cleanup = () => {
        clientWs.off("message", onEarlyMsg);
        if (!initResolved) {
          initResolved = true;
          resolve();
        }
      };

      const timer = setTimeout(() => {
        cleanup();
      }, 280);

      const onEarlyMsg = (raw: unknown) => {
        try {
          const parsed = JSON.parse(String(raw)) as {
            type?: string;
            memories?: unknown;
            language?: unknown;
            location?: unknown;
          };
          if (parsed.type === "init" && !initResolved) {
            liveMemories = sanitizeServerMemories(parsed.memories);
            if (parsed.language !== undefined) {
              liveLanguage = sanitizeLanguageCode(parsed.language);
            }
            if (parsed.location !== undefined) {
              liveLocation = sanitizeServerLocation(parsed.location);
            }
            clearTimeout(timer);
            cleanup();
          }
        } catch {
          // Ignore
        }
      };
      clientWs.on("message", onEarlyMsg);
      clientWs.once("close", () => {
        clearTimeout(timer);
        cleanup();
      });
    });

    clientWs.on("message", (raw) => {
      if (closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
        };
        if (msg.type === "audio" && typeof msg.audio === "string") {
          if (sessionRef) {
            sessionRef.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
            });
          } else if (pendingFrames.length < 16) {
            pendingFrames.push({ audio: msg.audio });
          }
        } else if (msg.type === "text" && typeof msg.text === "string" && msg.text.trim()) {
          if (sessionRef) {
            sessionRef.sendRealtimeInput({
              text: msg.text.trim(),
            });
          } else if (pendingFrames.length < 16) {
            pendingFrames.push({ text: msg.text.trim() });
          }
        }
      } catch (err) {
        console.error("[/ws/live] malformed client message:", err);
      }
    });

    clientWs.on("close", () => {
      closed = true;
      try {
        sessionRef?.close();
      } catch {
        // Ignore teardown errors
      }
      sessionRef = null;
    });

    await waitForInit;
    if (closed) return;

    try {
      const session = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
          tools: [{ functionDeclarations: LIVE_TOOL_DECLARATIONS }] as never,
          systemInstruction: buildSystemInstruction(
            localTime,
            liveMemories,
            liveLanguage,
            liveLocation
          ),
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            // Forward Live API tool calls (map, route, settings, history, sandbox, memory) to client
            const toolCalls = (message as {
              toolCall?: {
                functionCalls?: Array<{
                  id?: string;
                  name?: string;
                  args?: Record<string, unknown>;
                }>;
              };
            }).toolCall?.functionCalls;
            if (Array.isArray(toolCalls) && toolCalls.length > 0) {
              const responses: Array<{
                id?: string;
                name?: string;
                response: Record<string, unknown>;
              }> = [];
              for (const call of toolCalls) {
                const args = (call.args ?? {}) as Record<string, unknown>;
                if (call.name === "show_route_to_place") {
                  const destination =
                    typeof args.destination === "string"
                      ? args.destination.trim().slice(0, 200)
                      : "";
                  if (destination) {
                    const origin =
                      typeof args.origin === "string" && args.origin.trim()
                        ? args.origin.trim().slice(0, 200)
                        : undefined;
                    safeSend({
                      type: "toolCall",
                      name: "show_route_to_place",
                      args: {
                        destination,
                        ...(origin ? { origin } : {}),
                        travelMode: normalizeServerTravelMode(args.travelMode),
                      },
                    });
                  }
                } else if (call.name === "control_app_ui") {
                  const uiAction = normalizeServerUiAction(args.action);
                  if (uiAction) {
                    safeSend({
                      type: "toolCall",
                      name: "control_app_ui",
                      args: { action: uiAction },
                    });
                  }
                } else if (call.name === "launch_cyber_sandbox") {
                  safeSend({
                    type: "toolCall",
                    name: "launch_cyber_sandbox",
                    args: {
                      action: normalizeServerCyberAction(args.action),
                      target: sanitizeServerCyberTarget(args.target),
                    },
                  });
                } else if (call.name === "propose_memory") {
                  const content =
                    typeof args.content === "string"
                      ? args.content.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 240)
                      : "";
                  if (content) {
                    safeSend({
                      type: "toolCall",
                      name: "propose_memory",
                      args: {
                        category: normalizeServerMemoryCategory(args.category),
                        content,
                        ...(typeof args.reason === "string" && args.reason.trim()
                          ? { reason: args.reason.trim().slice(0, 80) }
                          : {}),
                      },
                    });
                  }
                }
                responses.push({
                  ...(call.id ? { id: call.id } : {}),
                  ...(call.name ? { name: call.name } : {}),
                  response: { executed: true },
                });
              }
              try {
                sessionRef?.sendToolResponse?.({ functionResponses: responses });
              } catch {
                // Ignore if upstream session doesn't require/accept toolResponse
              }
            }

            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({
                type: "inputTranscript",
                text: content.inputTranscription.text,
              });
            }
            if (content?.outputTranscription?.text) {
              safeSend({
                type: "outputTranscript",
                text: content.outputTranscription.text,
              });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({
                  type: "audio",
                  data: part.inlineData.data,
                });
              }
            }
            if (content?.interrupted) {
              safeSend({ type: "interrupted" });
            }
            if (content?.turnComplete) {
              safeSend({ type: "turnComplete" });
            }
          },
          onerror: (err: unknown) => {
            console.error("[/ws/live] upstream error:", err);
            const classified = classifyApiError(err);
            safeSend({ type: "error", error: classified.message });
          },
          onclose: () => {
            if (!closed) {
              safeSend({ type: "closed" });
              clientWs.close();
            }
          },
        },
      });

      if (closed) {
        session.close();
        return;
      }
      sessionRef = session;
      safeSend({ type: "ready" });
      // Flush any early audio or text frames buffered during handshake
      for (const frame of pendingFrames) {
        if (frame.audio) {
          sessionRef.sendRealtimeInput({
            audio: { data: frame.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (frame.text) {
          sessionRef.sendRealtimeInput({
            text: frame.text,
          });
        }
      }
      pendingFrames = [];
    } catch (err) {
      console.error("[/ws/live] connect error:", err);
      const classified = classifyApiError(err);
      safeSend({ type: "error", error: classified.message });
      clientWs.close();
      return;
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  const distDir = path.resolve(process.cwd(), "dist");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`J.A.R.V.I.S. server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
