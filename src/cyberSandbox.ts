export type CyberCommandAction =
  | "scan"
  | "breach"
  | "defend"
  | "status"
  | "help";

export interface CyberSandboxRequest {
  action: CyberCommandAction;
  target: string;
  requestId: number;
  autoRun?: boolean;
}

export type CyberLogKind =
  | "command"
  | "info"
  | "step"
  | "finding"
  | "defense"
  | "result"
  | "warn"
  | "error";

export interface CyberLogLine {
  id: string;
  kind: CyberLogKind;
  text: string;
  timestamp: string;
}

export interface SimulatedPortFinding {
  port: number;
  service: string;
  state: "open" | "filtered" | "closed";
  risk: "low" | "medium" | "high";
  recommendation: string;
}

export interface PasswordAnalysis {
  score: number; // 0-100
  label: "Very Weak" | "Weak" | "Moderate" | "Strong" | "Very Strong";
  entropyBits: number;
  length: number;
  checks: {
    hasLower: boolean;
    hasUpper: boolean;
    hasDigit: boolean;
    hasSymbol: boolean;
    avoidsCommonPattern: boolean;
  };
  tips: string[];
}

export type CyberExecutionResult =
  | { type: "clear" }
  | { type: "exit" }
  | {
      type: "immediate";
      lines: Array<{ kind: CyberLogKind; text: string }>;
      voiceSummary?: string;
    }
  | {
      type: "animated";
      action: "scan" | "breach" | "defend";
      targetLabel: string;
      lines: Array<{ kind: CyberLogKind; text: string; delayMs: number }>;
      voiceSummary: string;
    };

export const SANDBOX_LAB_PRESETS = [
  "stark-lab.sim",
  "alpha-node.sandbox",
  "gateway-01.local",
  "vault-demo.lab",
] as const;

const COMMON_WEAK_PATTERNS = [
  "1234",
  "password",
  "qwerty",
  "admin",
  "letmein",
  "welcome",
  "jarvis",
  "iloveyou",
  "0000",
  "1111",
  "abc123",
];

const SIMULATED_PORT_CATALOG: SimulatedPortFinding[] = [
  {
    port: 22,
    service: "ssh (lab-key-only)",
    state: "filtered",
    risk: "low",
    recommendation: "Enforce Ed25519 keys, disable password auth, and rate-limit logins.",
  },
  {
    port: 80,
    service: "http (sandbox-redirect)",
    state: "open",
    risk: "medium",
    recommendation: "Redirect plain HTTP permanently to HTTPS with HSTS enabled.",
  },
  {
    port: 443,
    service: "https (tls-1.3)",
    state: "open",
    risk: "low",
    recommendation: "Keep TLS 1.3 active and rotate certificates automatically.",
  },
  {
    port: 3306,
    service: "db-mock (internal)",
    state: "closed",
    risk: "low",
    recommendation: "Keep database ports bound to private VPC subnets only.",
  },
  {
    port: 6379,
    service: "cache-sim (auth-missing)",
    state: "filtered",
    risk: "high",
    recommendation: "Require ACL authentication and isolate cache services from public ingress.",
  },
  {
    port: 8080,
    service: "api-gateway (demo)",
    state: "open",
    risk: "medium",
    recommendation: "Add JWT verification, CORS allowlists, and per-client throttling.",
  },
];

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Ensures any target typed by a user stays strictly labeled as a fictional
 * simulation sandbox target so no real host or IP is ever contacted or implied.
 */
export function normalizeSandboxTarget(raw?: string): {
  label: string;
  wasRealLike: boolean;
} {
  const cleaned = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 48);

  if (!cleaned) {
    return { label: "stark-lab.sim", wasRealLike: false };
  }

  const alreadySandbox =
    cleaned.endsWith(".sim") ||
    cleaned.endsWith(".sandbox") ||
    cleaned.endsWith(".lab") ||
    cleaned.endsWith(".local");

  if (alreadySandbox) {
    return { label: cleaned, wasRealLike: false };
  }

  const looksLikeIpv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(cleaned);
  const looksLikePublicDomain =
    cleaned.includes(".") && !cleaned.endsWith(".local");

  if (looksLikeIpv4 || looksLikePublicDomain) {
    const slug = cleaned.replace(/\./g, "-").slice(0, 32);
    return { label: `sandbox:${slug}.sim`, wasRealLike: true };
  }

  return { label: `${cleaned}.sim`, wasRealLike: false };
}

export function buildSimulatedPorts(targetLabel: string): SimulatedPortFinding[] {
  const seed = fnv1a32(targetLabel);
  const selected: SimulatedPortFinding[] = [];
  for (let i = 0; i < SIMULATED_PORT_CATALOG.length; i += 1) {
    const item = SIMULATED_PORT_CATALOG[i];
    const bit = (seed >>> (i * 3)) & 0x7;
    let state = item.state;
    if (bit === 0) state = "open";
    else if (bit === 1) state = "filtered";
    else if (bit === 2 && item.port !== 443) state = "closed";
    selected.push({ ...item, state });
  }
  return selected;
}

export function utf8EncodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString("base64");
}

export function utf8DecodeBase64(encoded: string): { ok: true; text: string } | { ok: false; error: string } {
  const cleaned = encoded.trim().replace(/\s+/g, "");
  if (!cleaned) {
    return { ok: false, error: "Provide a Base64 string to decode." };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned) || cleaned.length % 4 === 1) {
    return { ok: false, error: "That input does not look like valid Base64." };
  }
  try {
    let bytes: Uint8Array;
    if (typeof atob === "function") {
      const binary = atob(cleaned);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
    } else {
      bytes = new Uint8Array(Buffer.from(cleaned, "base64"));
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, text };
  } catch {
    return { ok: false, error: "Base64 payload could not be decoded as valid UTF-8 text." };
  }
}

export function encodeHex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
}

export function decodeHex(raw: string): { ok: true; text: string } | { ok: false; error: string } {
  const cleaned = raw.replace(/0x/gi, "").replace(/[^a-fA-F0-9]/g, "");
  if (!cleaned) {
    return { ok: false, error: "Provide hexadecimal bytes to decode." };
  }
  if (cleaned.length % 2 !== 0) {
    return { ok: false, error: "Hex input must have an even number of characters." };
  }
  try {
    const bytes = new Uint8Array(cleaned.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, text };
  } catch {
    return { ok: false, error: "Hex bytes do not form valid UTF-8 text." };
  }
}

export function rot13(text: string): string {
  return text.replace(/[A-Za-z]/g, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

// Pure TypeScript SHA-256 so hashing works identically in browser & Node tests with zero dependencies.
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, shift: number): number {
  return (value >>> shift) | (value << (32 - shift));
}

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, "0"))
    .join("");
}

export function analyzePasswordStrength(password: string): PasswordAnalysis {
  const length = password.length;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const lower = password.toLowerCase();
  const avoidsCommonPattern =
    length > 0 && !COMMON_WEAK_PATTERNS.some((p) => lower.includes(p));

  let charsetSize = 0;
  if (hasLower) charsetSize += 26;
  if (hasUpper) charsetSize += 26;
  if (hasDigit) charsetSize += 10;
  if (hasSymbol) charsetSize += 32;

  const uniqueChars = new Set(password).size;
  const diversityFactor = length > 0 ? Math.min(1, uniqueChars / Math.min(length, 10)) : 0;
  const rawEntropy =
    length > 0 && charsetSize > 0
      ? length * Math.log2(charsetSize) * (0.65 + 0.35 * diversityFactor)
      : 0;
  const entropyBits = Math.max(
    0,
    Math.round(avoidsCommonPattern ? rawEntropy : rawEntropy * 0.55)
  );

  const score = Math.max(0, Math.min(100, Math.round((entropyBits / 92) * 100)));

  let label: PasswordAnalysis["label"] = "Very Weak";
  if (score >= 82) label = "Very Strong";
  else if (score >= 64) label = "Strong";
  else if (score >= 44) label = "Moderate";
  else if (score >= 24) label = "Weak";

  const tips: string[] = [];
  if (length < 12) tips.push("Use at least 12–16 characters (a passphrase works well).");
  if (!hasUpper || !hasLower) tips.push("Mix uppercase and lowercase letters.");
  if (!hasDigit) tips.push("Include at least one digit.");
  if (!hasSymbol) tips.push("Add a symbol or punctuation mark.");
  if (!avoidsCommonPattern) tips.push("Avoid common words, sequences, or names.");
  if (tips.length === 0) tips.push("Strong locally measured entropy; pair with MFA.");

  return {
    score,
    label,
    entropyBits,
    length,
    checks: {
      hasLower,
      hasUpper,
      hasDigit,
      hasSymbol,
      avoidsCommonPattern,
    },
    tips,
  };
}

export function maskPasswordForLog(password: string): string {
  if (!password) return "(empty)";
  return `${"•".repeat(Math.min(12, Math.max(4, password.length)))} (${password.length} chars)`;
}

export function runCyberSandboxCommand(rawInput: string): CyberExecutionResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      type: "immediate",
      lines: [
        { kind: "info", text: "Enter a sandbox command. Type `help` for available drills." },
      ],
    };
  }

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const rest = trimmed.slice(parts[0].length).trim();

  if (cmd === "clear" || cmd === "cls") {
    return { type: "clear" };
  }

  if (cmd === "exit" || cmd === "quit" || cmd === "close") {
    return { type: "exit" };
  }

  if (cmd === "help" || cmd === "?") {
    return {
      type: "immediate",
      lines: [
        { kind: "info", text: "Authorized Simulation Sandbox — all network drills run offline in memory." },
        { kind: "result", text: "scan [node]           Run a simulated port & posture audit" },
        { kind: "result", text: "breach [node]         Run a fictional firewall breach-response drill" },
        { kind: "result", text: "defend [node]         Generate defensive hardening checklist" },
        { kind: "result", text: "base64 encode <text>  Encode UTF-8 text to Base64 locally" },
        { kind: "result", text: "base64 decode <b64>   Decode Base64 text locally" },
        { kind: "result", text: "hex encode <text>     Encode UTF-8 text to hexadecimal" },
        { kind: "result", text: "hex decode <hex>      Decode hexadecimal bytes to text" },
        { kind: "result", text: "rot13 <text>          Apply ROT13 substitution cipher" },
        { kind: "result", text: "hash <text>           Compute SHA-256 digest offline" },
        { kind: "result", text: "password <value>      Audit password entropy locally (never sent online)" },
        { kind: "result", text: "status | clear | exit Manage this sandbox console" },
      ],
    };
  }

  if (cmd === "status") {
    return {
      type: "immediate",
      lines: [
        { kind: "info", text: "Mode: Isolated Simulation Sandbox (no outbound packets permitted)" },
        { kind: "info", text: "Available Lab Nodes: stark-lab.sim, alpha-node.sandbox, gateway-01.local, vault-demo.lab" },
        { kind: "info", text: "Crypto Utilities: Base64, Hex, ROT13, SHA-256, Local Password Entropy" },
      ],
    };
  }

  if (cmd === "scan") {
    const { label, wasRealLike } = normalizeSandboxTarget(rest);
    const ports = buildSimulatedPorts(label);
    const openCount = ports.filter((p) => p.state === "open").length;
    const highRiskCount = ports.filter((p) => p.risk === "high").length;

    const lines: Array<{ kind: CyberLogKind; text: string; delayMs: number }> = [];
    if (wasRealLike) {
      lines.push({
        kind: "warn",
        text: `External host redirected to isolated twin "${label}". No real traffic sent.`,
        delayMs: 220,
      });
    }
    lines.push(
      { kind: "step", text: `Allocating virtual interface for ${label}...`, delayMs: 320 },
      { kind: "step", text: "Simulating SYN probe sweep across 6 service profiles...", delayMs: 420 }
    );
    for (const p of ports) {
      lines.push({
        kind: p.risk === "high" ? "warn" : "finding",
        text: `TCP/${String(p.port).padEnd(4)}  ${p.state.toUpperCase().padEnd(8)}  ${p.service}`,
        delayMs: 260,
      });
    }
    lines.push({
      kind: "result",
      text: `Simulation complete: ${openCount} open · ${highRiskCount} elevated risk profile${highRiskCount === 1 ? "" : "s"}.`,
      delayMs: 280,
    });
    const flagged = ports.find((p) => p.risk === "high") ?? ports.find((p) => p.risk === "medium");
    if (flagged) {
      lines.push({
        kind: "defense",
        text: `Recommended fix (TCP/${flagged.port}): ${flagged.recommendation}`,
        delayMs: 240,
      });
    }
    return {
      type: "animated",
      action: "scan",
      targetLabel: label,
      lines,
      voiceSummary: `Simulated scan complete on ${label}, Sir. ${openCount} virtual ports appear open, and I have noted a defensive hardening suggestion.`,
    };
  }

  if (cmd === "breach" || cmd === "hack" || cmd === "simulate") {
    const { label, wasRealLike } = normalizeSandboxTarget(rest);
    const lines: Array<{ kind: CyberLogKind; text: string; delayMs: number }> = [];
    if (wasRealLike) {
      lines.push({
        kind: "warn",
        text: `Live target unauthorized. Re-routing scenario to sandbox twin "${label}".`,
        delayMs: 220,
      });
    }
    lines.push(
      { kind: "step", text: `[1/4] Initializing red-team simulation against ${label}...`, delayMs: 360 },
      { kind: "step", text: "[2/4] Testing fictional perimeter ruleset for rate-limit gaps...", delayMs: 480 },
      { kind: "warn", text: "[3/4] Simulated finding: mock cache endpoint lacked ACL enforcement.", delayMs: 500 },
      { kind: "defense", text: "[4/4] Applying virtual containment rule & verifying TLS 1.3 handshake...", delayMs: 480 },
      { kind: "result", text: `Drill finished on ${label}. Virtual perimeter restored and audit logged.`, delayMs: 260 },
      { kind: "defense", text: "Mitigation: enforce MFA, isolate internal stores, and rotate API credentials.", delayMs: 220 }
    );
    return {
      type: "animated",
      action: "breach",
      targetLabel: label,
      lines,
      voiceSummary: `The breach simulation on ${label} is concluded, Sir. One fictional access-control weakness was flagged and patched inside the sandbox.`,
    };
  }

  if (cmd === "defend" || cmd === "audit" || cmd === "harden") {
    const { label } = normalizeSandboxTarget(rest);
    return {
      type: "animated",
      action: "defend",
      targetLabel: label,
      lines: [
        { kind: "step", text: `Running defensive posture review on ${label}...`, delayMs: 320 },
        { kind: "defense", text: "Check 1 · Identity: Enforce phishing-resistant MFA and short-lived tokens.", delayMs: 300 },
        { kind: "defense", text: "Check 2 · Transport: Require TLS 1.3, HSTS, and strict certificate renewal.", delayMs: 300 },
        { kind: "defense", text: "Check 3 · Network: Deny inbound database/cache traffic from public subnets.", delayMs: 300 },
        { kind: "defense", text: "Check 4 · Telemetry: Alert on repeated auth failures and privilege changes.", delayMs: 300 },
        { kind: "result", text: `Hardening checklist ready for ${label}. All checks remain simulated.`, delayMs: 240 },
      ],
      voiceSummary: `Defensive audit complete for ${label}, Sir. Four hardening priorities are displayed in the console.`,
    };
  }

  if (cmd === "base64" || cmd === "b64") {
    const subParts = rest.split(/\s+/);
    const sub = (subParts[0] || "").toLowerCase();
    const payload = rest.slice(subParts[0]?.length || 0).trim();
    if (sub === "decode" || sub === "dec") {
      const decoded = utf8DecodeBase64(payload);
      return {
        type: "immediate",
        lines: [
          decoded.ok
            ? { kind: "result", text: `Decoded: ${decoded.text}` }
            : { kind: "error", text: decoded.error },
        ],
      };
    }
    const textToEncode = sub === "encode" || sub === "enc" ? payload : rest;
    if (!textToEncode) {
      return {
        type: "immediate",
        lines: [{ kind: "error", text: "Usage: base64 encode <text> | base64 decode <base64>" }],
      };
    }
    return {
      type: "immediate",
      lines: [{ kind: "result", text: `Base64: ${utf8EncodeBase64(textToEncode)}` }],
    };
  }

  if (cmd === "hex") {
    const subParts = rest.split(/\s+/);
    const sub = (subParts[0] || "").toLowerCase();
    const payload = rest.slice(subParts[0]?.length || 0).trim();
    if (sub === "decode" || sub === "dec") {
      const decoded = decodeHex(payload);
      return {
        type: "immediate",
        lines: [
          decoded.ok
            ? { kind: "result", text: `Decoded: ${decoded.text}` }
            : { kind: "error", text: decoded.error },
        ],
      };
    }
    const textToEncode = sub === "encode" || sub === "enc" ? payload : rest;
    if (!textToEncode) {
      return {
        type: "immediate",
        lines: [{ kind: "error", text: "Usage: hex encode <text> | hex decode <hex>" }],
      };
    }
    return {
      type: "immediate",
      lines: [{ kind: "result", text: `Hex: ${encodeHex(textToEncode)}` }],
    };
  }

  if (cmd === "rot13") {
    if (!rest) {
      return {
        type: "immediate",
        lines: [{ kind: "error", text: "Usage: rot13 <text>" }],
      };
    }
    return {
      type: "immediate",
      lines: [{ kind: "result", text: `ROT13: ${rot13(rest)}` }],
    };
  }

  if (cmd === "hash" || cmd === "sha256") {
    if (!rest) {
      return {
        type: "immediate",
        lines: [{ kind: "error", text: "Usage: hash <text>" }],
      };
    }
    return {
      type: "immediate",
      lines: [{ kind: "result", text: `SHA-256: ${sha256Hex(rest)}` }],
    };
  }

  if (cmd === "password" || cmd === "pw") {
    if (!rest) {
      return {
        type: "immediate",
        lines: [{ kind: "error", text: "Usage: password <candidate> (checked locally, never uploaded)" }],
      };
    }
    const analysis = analyzePasswordStrength(rest);
    return {
      type: "immediate",
      lines: [
        {
          kind: analysis.score >= 64 ? "result" : "warn",
          text: `Strength: ${analysis.label} (${analysis.score}/100 · ~${analysis.entropyBits} bits entropy)`,
        },
        {
          kind: "info",
          text: `Checks: length=${analysis.length}, upper=${analysis.checks.hasUpper ? "yes" : "no"}, lower=${analysis.checks.hasLower ? "yes" : "no"}, digit=${analysis.checks.hasDigit ? "yes" : "no"}, symbol=${analysis.checks.hasSymbol ? "yes" : "no"}`,
        },
        { kind: "defense", text: `Tip: ${analysis.tips[0]}` },
      ],
    };
  }

  return {
    type: "immediate",
    lines: [
      {
        kind: "error",
        text: `Unknown sandbox command "${cmd}". Type "help" for available simulations and tools.`,
      },
    ],
  };
}

export function formatCommandEcho(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/^(password|pw)\s+(.+)$/i);
  if (match) {
    return `${match[1]} ${maskPasswordForLog(match[2])}`;
  }
  return trimmed;
}

export function isLocalPasswordCommand(rawInput: string): boolean {
  return /^(?:password|pw)\s+.+/i.test(rawInput.trim());
}

/**
 * Detects explicit user commands to open the simulated cyber sandbox console.
 * Deliberately strict so it never activates during ordinary conversation.
 */
export function detectSandboxCommandIntent(text: string): {
  action: CyberCommandAction;
  target: string;
} | null {
  const cleaned = text.trim();
  if (!cleaned) return null;

  const closePattern = /\b(?:close|exit|stop|disable)\s+(?:the\s+)?(?:hack(?:ing)?|cyber|sandbox|security\s+console)\b/i;
  if (closePattern.test(cleaned)) {
    return null;
  }

  const breachMatch = cleaned.match(
    /\b(?:hack(?:ing)?|breach|penetrat(?:e|ion)|red[\s-]?team)\s+(?:simulation\s+(?:on|of)\s+|mode\s+(?:on|for)\s+|into\s+)?([a-z0-9._-]{2,40})?\b/i
  );
  if (
    /\b(?:start|activate|enable|open|enter|launch|run|do)\b.{0,22}\b(?:hack(?:ing)?|cyber\s*(?:sandbox|console|mode)|security\s+sandbox|breach\s+(?:drill|simulation))\b/i.test(
      cleaned
    ) ||
    /^(?:hack|breach)\s+/i.test(cleaned)
  ) {
    const rawTarget = breachMatch?.[1] || "";
    const skipWords = new Set(["mode", "now", "please", "jarvis", "simulation", "sim", "console", "sandbox", "me", "it", "the", "a", "my", "drill"]);
    const targetCandidate = skipWords.has(rawTarget.toLowerCase()) ? "" : rawTarget;
    if (/\b(?:scan|port)\b/i.test(cleaned)) {
      return { action: "scan", target: normalizeSandboxTarget(targetCandidate).label };
    }
    if (/\b(?:defend|audit|harden)\b/i.test(cleaned)) {
      return { action: "defend", target: normalizeSandboxTarget(targetCandidate).label };
    }
    return { action: "breach", target: normalizeSandboxTarget(targetCandidate).label };
  }

  const scanMatch = cleaned.match(
    /\b(?:run|start|perform)\s+(?:a\s+)?(?:simulated\s+)?(?:port|network|security)\s+scan(?:\s+(?:on|of)\s+([a-z0-9._-]{2,40}))?\b/i
  );
  if (scanMatch) {
    return { action: "scan", target: normalizeSandboxTarget(scanMatch[1]).label };
  }

  const defendMatch = cleaned.match(
    /\b(?:run|start|perform)\s+(?:a\s+)?(?:security|defense|hardening)\s+audit(?:\s+(?:on|of)\s+([a-z0-9._-]{2,40}))?\b/i
  );
  if (defendMatch) {
    return { action: "defend", target: normalizeSandboxTarget(defendMatch[1]).label };
  }

  return null;
}

export function isSandboxCloseIntent(text: string): boolean {
  return /\b(?:close|exit|stop|disable|shut\s+down)\s+(?:the\s+)?(?:hack(?:ing)?(?:\s+mode)?|cyber(?:\s+sandbox|\s+console|\s+mode)?|sandbox|security\s+console)\b/i.test(
    text.trim()
  );
}
