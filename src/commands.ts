import type { TravelModeOption } from "./maps";

export type AppUiAction =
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

export type DirectAppCommand =
  | {
      kind: "ui";
      action: AppUiAction;
      reply: string;
    }
  | {
      kind: "map_route";
      destination: string;
      travelMode: TravelModeOption;
      reply: string;
    };

const VALID_UI_ACTIONS = new Set<AppUiAction>([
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

export function normalizeAppUiAction(raw: unknown): AppUiAction | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase() as AppUiAction;
  return VALID_UI_ACTIONS.has(cleaned) ? cleaned : null;
}

function isIndonesianOrMalay(text: string): boolean {
  return /\b(?:buka|tutup|tunjukkan|tampilkan|lihat|liat|hapus|bersihkan|kembali|peta|pengaturan|tetapan|riwayat|sejarah|memori|rute|arah|jalan|ke|saya|aku|dong|nih|ya|mana|di mana|lokasi)\b/i.test(
    text
  );
}

function detectTravelModeFromText(text: string): TravelModeOption {
  if (/\b(?:walk|walking|on foot|jalan kaki|berjalan)\b/i.test(text)) {
    return "WALKING";
  }
  if (/\b(?:transit|bus|train|mrt|lrt|kereta|stasiun|commuter|public transport)\b/i.test(text)) {
    return "TRANSIT";
  }
  if (/\b(?:bike|bicycle|cycling|sepeda|basikal)\b/i.test(text)) {
    return "BICYCLING";
  }
  return "DRIVING";
}

function cleanDestination(raw: string): string {
  return raw
    .replace(/\b(?:please|now|right now|dong|ya|yuk|sekarang|for me|untuk saya|untuk aku)\b/gi, "")
    .replace(/\b(?:by car|by driving|by foot|on foot|walking|by transit|by bus|by train|by bike|cycling|jalan kaki|naik motor|naik mobil|naik kereta|naik bus|naik sepeda)\b/gi, "")
    .replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripLeadingAddress(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:(?:hey|hi|hello|yo|ok|okay|please|tolong|coba)[,\s]+)*(?:j[\s.]*a[\s.]*r[\s.]*v[\s.]*i[\s.]*s[,\s.:!?-]+)*/i, "")
    .replace(/^(?:(?:please|tolong|coba|can you|could you|would you|bisa|boleh|bro|sir)[,\s]+)+/i, "")
    .replace(/[.!?]+$/g, "")
    .trim();
}

const QUESTION_ABOUT_CONCEPT_REGEX =
  /^(?:what is|what's|what are|how does|how do|explain|define|write|code|create|build|make a|apa itu|jelaskan|bagaimana cara|cara kerja)\b/i;

export function parseDirectAppCommand(rawInput: string, ownerName = "Sir"): DirectAppCommand | null {
  const original = rawInput.trim();
  if (!original || original.length > 140) return null;

  const cleaned = stripLeadingAddress(original);
  if (!cleaned) return null;

  // Never hijack coding/definition questions (e.g. "what is a map in JavaScript?")
  if (QUESTION_ABOUT_CONCEPT_REGEX.test(cleaned)) {
    return null;
  }

  const lower = cleaned.toLowerCase();
  const idStyle = isIndonesianOrMalay(original);

  // 1. Go home / close all overlays
  if (
    /^(?:go home|home screen|return home|close all|close everything|back to orb|dismiss all|tutup semua|kembali ke awal|balik ke awal)$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "go_home",
      reply: idStyle
        ? `Semua panel ditutup, ${ownerName}. Kembali ke tampilan utama.`
        : `Closing all panels, ${ownerName}. Returning to the main display.`,
    };
  }

  // 2. Clear chat / messages
  if (
    /^(?:clear|reset|wipe|delete|hapus|bersihkan)\s+(?:the\s+|my\s+|all\s+)?(?:chat|chats|conversation|messages|log|pesan|obrolan|riwayat chat)$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "clear_chat",
      reply: idStyle
        ? `Riwayat percakapan sudah dibersihkan, ${ownerName}.`
        : `Conversation log cleared, ${ownerName}.`,
    };
  }

  // 3. Close specific panels
  if (
    /^(?:close|hide|exit|dismiss|shut|tutup|sembunyikan|keluar dari)\s+(?:the\s+|my\s+)?(?:map|maps|route map|peta|mapnya|petanya)$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "close_map",
      reply: idStyle
        ? `Peta ditutup, ${ownerName}.`
        : `Closing the map, ${ownerName}.`,
    };
  }

  if (
    /^(?:close|hide|exit|dismiss|tutup|sembunyikan)\s+(?:the\s+|my\s+)?(?:settings|setting|preferences|config|pengaturan|tetapan|setelan)$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "close_settings",
      reply: idStyle
        ? `Pengaturan ditutup, ${ownerName}.`
        : `Closing settings, ${ownerName}.`,
    };
  }

  if (
    /^(?:close|hide|exit|dismiss|tutup|sembunyikan)\s+(?:the\s+|my\s+)?(?:history|log|logs|memory|memories|chat log|riwayat|sejarah|memori)$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "close_history",
      reply: idStyle
        ? `Riwayat ditutup, ${ownerName}.`
        : `Closing history, ${ownerName}.`,
    };
  }

  // 4. Open settings
  if (
    /^(?:settings|setting|preferences|pengaturan|tetapan|setelan)$/i.test(lower) ||
    /^(?:open|show|display|view|launch|go to|bring up|pull up|buka|tunjukkan|tampilkan|lihat|liat)(?:\s+(?:me|us|the|my|saya|aku))*?\s+(?:settings|setting|preferences|options|pengaturan|tetapan|setelan)$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "open_settings",
      reply: idStyle
        ? `Membuka pengaturan, ${ownerName}.`
        : `Opening settings, ${ownerName}.`,
    };
  }

  // 5. Open history / memory drawer
  if (
    /^(?:history|memory|memories|chat history|riwayat|sejarah|memori)$/i.test(lower) ||
    /^(?:open|show|display|view|launch|go to|bring up|pull up|buka|tunjukkan|tampilkan|lihat|liat)(?:\s+(?:me|us|the|my|saya|aku))*?\s+(?:history|chat history|conversation log|log|memory|memories|riwayat|sejarah|memori)$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "open_history",
      reply: idStyle
        ? `Membuka riwayat dan memori, ${ownerName}.`
        : `Opening your conversation log and memory, ${ownerName}.`,
    };
  }

  // 6. Open cyber sandbox / terminal directly
  if (
    /^(?:open|show|launch|start|display|bring up|pull up|buka|tunjukkan|tampilkan|nyalakan)(?:\s+(?:me|the|my))*?\s+(?:cyber sandbox|sandbox|terminal|console|shell|mode terminal)$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "open_sandbox",
      reply: idStyle
        ? `Membuka cyber sandbox offline, ${ownerName}. Semua simulasi aman dan terisolasi.`
        : `Opening the isolated cyber sandbox, ${ownerName}. All drills remain strictly simulated.`,
    };
  }

  // 7. Map WITH destination (e.g. "open map to KLCC", "show me the map of Monas", "buka peta ke Bandara", "route to Jakarta")
  const routeMatch = cleaned.match(
    /^(?:(?:open|show|display|view|pull up|bring up|launch|give|buka|tunjukkan|tampilkan|lihat|liat|kasih|cari)(?:\s+(?:me|us|the|my|a|saya|aku))*?\s+)?(?:map|maps|google maps|route|directions|navigation|navigate|peta|rute|arah|navigasi|mapnya|petanya)\s+(?:to|of|for|ke|menuju|di|untuk|dari\s+sini\s+ke)\s+(.+)$/i
  );
  if (routeMatch?.[1]) {
    const dest = cleanDestination(routeMatch[1]);
    if (dest.length >= 2) {
      const travelMode = detectTravelModeFromText(cleaned);
      return {
        kind: "map_route",
        destination: dest,
        travelMode,
        reply: idStyle
          ? `Membuka peta dan menampilkan rute ke ${dest}, ${ownerName}.`
          : `Opening the map and plotting ${dest} now, ${ownerName}.`,
      };
    }
  }

  // Also handle concise "take me to X" / "directions X" / "go to X" (avoid generic UI nouns)
  const takeMeMatch = cleaned.match(
    /^(?:take me to|navigate me to|get directions to|how to get to|antar ke|arah ke|rute ke)\s+(.+)$/i
  );
  if (takeMeMatch?.[1]) {
    const dest = cleanDestination(takeMeMatch[1]);
    if (dest.length >= 2 && !/^(?:home|settings|history|sandbox|terminal|back)$/i.test(dest)) {
      const travelMode = detectTravelModeFromText(cleaned);
      return {
        kind: "map_route",
        destination: dest,
        travelMode,
        reply: idStyle
          ? `Membuka peta menuju ${dest}, ${ownerName}.`
          : `Plotting your route to ${dest}, ${ownerName}.`,
      };
    }
  }

  // 8. Standalone / blank map request (e.g. "map", "show me the map", "open map", "peta", "buka peta", "where am i")
  if (
    /^(?:map|maps|google map|google maps|the map|peta|mapnya|petanya|where am i|my location|show my location|lokasi saya|di mana saya|posisi saya)$/i.test(
      lower
    ) ||
    /^(?:open|show|display|view|launch|pull up|bring up|give|load|buka|tunjukkan|tampilkan|lihat|liat|kasih|nyalakan)(?:\s+(?:me|us|the|my|a|saya|aku))*?\s+(?:map|maps|google map|google maps|route map|navigation|location|my location|peta|mapnya|petanya|lokasi|lokasi saya|navigasi)(?:\s+(?:now|please|dong|ya|sekarang|please))?$/i.test(
      lower
    )
  ) {
    return {
      kind: "ui",
      action: "open_map",
      reply: idStyle
        ? `Membuka peta sekarang, ${ownerName}.`
        : `Bringing up the map now, ${ownerName}.`,
    };
  }

  return null;
}
