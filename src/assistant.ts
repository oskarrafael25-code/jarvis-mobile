export type OrbState = "idle" | "listening" | "thinking" | "speaking" | "error";

export interface VoicePreset {
  id: string;
  label: string;
  tone: string;
}

export interface LanguageOption {
  code: string;
  label: string;
}

export interface ChatAttachment {
  name: string;
  mimeType: string;
  data: string;
  previewUrl: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "error";
  text: string;
  timestamp: string;
  imagePreviewUrl?: string;
}

export interface UserLocationPayload {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface AssistantSettings {
  voice: string;
  preferredLanguage: string;
  voiceFxEnabled: boolean;
  locationEnabled: boolean;
  autoSpeak: boolean;
  liveMode: boolean;
  showSubtitles: boolean;
  wakeWordEnabled: boolean;
}

export const OWNER_NAME = "Sir";

export const DEFAULT_SETTINGS: AssistantSettings = {
  voice: "en-gb-concierge-1",
  preferredLanguage: "auto",
  voiceFxEnabled: true,
  locationEnabled: false,
  autoSpeak: true,
  liveMode: false,
  showSubtitles: true,
  wakeWordEnabled: false,
};

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: "auto", label: "Auto — Match my language" },
  { code: "en-US", label: "English" },
  { code: "ms-MY", label: "Bahasa Melayu" },
  { code: "id-ID", label: "Bahasa Indonesia" },
  { code: "zh-CN", label: "中文 (Mandarin)" },
  { code: "ta-MY", label: "தமிழ் (Tamil)" },
  { code: "ja-JP", label: "日本語 (Japanese)" },
  { code: "ko-KR", label: "한국어 (Korean)" },
  { code: "es-ES", label: "Español (Spanish)" },
  { code: "fr-FR", label: "Français (French)" },
];

export const VOICE_PRESETS: VoicePreset[] = [
  {
    id: "en-gb-concierge-1",
    label: "J.A.R.V.I.S.",
    tone: "RP British, smooth mid-baritone, dry studio clarity",
  },
  {
    id: "en-gb-advisor-10",
    label: "Advisor",
    tone: "British, calm with subtle dry wit",
  },
  {
    id: "en-gb-storyteller-4",
    label: "Narrator",
    tone: "Mature British, deep & measured",
  },
  { id: "Charon", label: "Charon", tone: "Calm, resonant, measured" },
  { id: "Fenrir", label: "Fenrir", tone: "Deep, analytical, composed" },
  { id: "Puck", label: "Puck", tone: "Crisp, quick, articulate" },
  { id: "Zephyr", label: "Zephyr", tone: "Warm, balanced, clear" },
  { id: "Kore", label: "Kore", tone: "Poised, bright, refined" },
  {
    id: "browser-en-gb",
    label: "Browser British",
    tone: "Auto-detected natural en-GB male",
  },
];

export const STARTUP_LINES = [
  "INITIALIZING J.A.R.V.I.S...",
  "CONNECTING TO AI CORE...",
  "ESTABLISHING CONNECTION...",
  "ALL SYSTEMS ONLINE.",
];

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function getGreetingForHour(hour: number): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized >= 5 && normalized < 12) {
    return "Good morning";
  }
  if (normalized >= 12 && normalized < 17) {
    return "Good afternoon";
  }
  if (normalized >= 17 && normalized < 22) {
    return "Good evening";
  }
  return "Good evening";
}

export function formatHudClock(date: Date): {
  time: string;
  dateLabel: string;
  isoContext: string;
} {
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);

  const isoContext = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return { time, dateLabel, isoContext };
}

export function validateImageFile(file: {
  type: string;
  size: number;
  name: string;
}): { ok: true } | { ok: false; reason: string } {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      reason: "Unsupported format. Please select a PNG, JPEG, WebP, or GIF image.",
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: "The selected image appears to be empty." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, reason: "Image must be 10 MB or smaller." };
  }
  return { ok: true };
}

export function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

export function buildConversationHistoryPayload(
  messages: ChatMessage[],
  maxTurns = 16
): Array<{ role: "user" | "assistant"; text: string }> {
  return messages
    .filter((m): m is ChatMessage & { role: "user" | "assistant" } => m.role !== "error")
    .slice(-maxTurns)
    .map((m) => ({
      role: m.role,
      text: m.text.slice(0, 2000),
    }));
}

export function getOrbStatusLabel(state: OrbState): string {
  switch (state) {
    case "listening":
      return "Listening";
    case "thinking":
      return "Processing";
    case "speaking":
      return "Speaking";
    case "error":
      return "Attention Required";
    default:
      return "Standby";
  }
}

export function shouldSkipStartup(search: string): boolean {
  try {
    const params = new URLSearchParams(search);
    return params.get("autostart") === "1";
  } catch {
    return false;
  }
}

export function shouldAutoListen(search: string): boolean {
  try {
    const params = new URLSearchParams(search);
    return params.get("listen") === "1";
  } catch {
    return false;
  }
}

const WAKE_WORD_REGEX =
  /\b(?:(?:hello|hey|hi|ok|okay|yo)[,\s]+)?j[\s.]*a[\s.]*r[\s.]*v[\s.]*i[\s.]*s\b[.,!?\s:]*/i;

export function extractWakeCommand(transcript: string): {
  triggered: boolean;
  command: string;
} {
  const cleaned = transcript.trim();
  if (!cleaned) {
    return { triggered: false, command: "" };
  }
  const match = cleaned.match(WAKE_WORD_REGEX);
  if (!match || match.index === undefined) {
    return { triggered: false, command: "" };
  }
  const after = cleaned
    .slice(match.index + match[0].length)
    .replace(/^[\s,.:;!?-]+/, "")
    .trim();
  return {
    triggered: true,
    command: after,
  };
}

export function detectSpeechLanguageCode(text: string): string | undefined {
  const sample = text.trim();
  if (!sample) return undefined;
  if (/[\u3040-\u30ff]/.test(sample)) return "ja-JP";
  if (/[\uac00-\ud7af]/.test(sample)) return "ko-KR";
  if (/[\u4e00-\u9fff]/.test(sample)) return "zh-CN";
  if (/[\u0b80-\u0bff]/.test(sample)) return "ta-MY";
  if (/[\u0600-\u06ff]/.test(sample)) return "ar-SA";
  if (/\b(?:saya|awak|boleh|terima kasih|apa khabar|bagaimana|hari ini|selamat|tuan|encik|tiada|dengan)\b/i.test(sample)) {
    return "ms-MY";
  }
  if (/\b(?:kamu|bisa|tidak|terima kasih|bagaimana|dengan|selamat|anda|makan|sekarang)\b/i.test(sample)) {
    return "id-ID";
  }
  return undefined;
}

export function isValidUserLocation(
  value: unknown
): value is UserLocationPayload {
  if (!value || typeof value !== "object") return false;
  const loc = value as { lat?: unknown; lng?: unknown; accuracy?: unknown };
  return (
    typeof loc.lat === "number" &&
    Number.isFinite(loc.lat) &&
    loc.lat >= -90 &&
    loc.lat <= 90 &&
    typeof loc.lng === "number" &&
    Number.isFinite(loc.lng) &&
    loc.lng >= -180 &&
    loc.lng <= 180
  );
}


