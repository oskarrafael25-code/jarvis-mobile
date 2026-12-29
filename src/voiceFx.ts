export interface JarvisVoiceChain {
  input: AudioNode;
  dispose: () => void;
}

/**
 * Generates a subtle, ultra-short metallic-glass plate impulse response
 * reminiscent of a refined holographic workshop/helmet assistant without echoey wash.
 */
function buildHolographicImpulse(ctx: AudioContext): AudioBuffer {
  const durationSec = 0.11;
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  // Deterministic pseudo-noise so acoustics are consistent across devices
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < length; i += 1) {
    const t = i / length;
    const envelope = Math.pow(1 - t, 4.2);
    // Crisp early reflection tap near ~15ms for subtle futuristic room poise
    const earlyTap = i === Math.floor(ctx.sampleRate * 0.015) ? 0.5 : 0;
    data[i] = ((nextRand() * 2 - 1) * 0.4 * envelope) + earlyTap;
  }

  return buffer;
}

/**
 * Connects a refined Web Audio vocal processing chain onto `ctx.destination`
 * giving speech mature baritone depth, crisp articulation, and an ultra-subtle
 * futuristic holographic sheen while remaining natural and human-like.
 */
export function createJarvisVoiceChain(ctx: AudioContext): JarvisVoiceChain {
  const highpass = ctx.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 80;
  highpass.Q.value = 0.7;

  // Warm mid-baritone polish matching the smooth reference timbre without boominess
  const chestWarmth = ctx.createBiquadFilter();
  chestWarmth.type = "peaking";
  chestWarmth.frequency.value = 165;
  chestWarmth.gain.value = 1.2;
  chestWarmth.Q.value = 0.9;

  // Subtle low-mid cleanup for dry, clear studio intelligibility
  const clarityScoop = ctx.createBiquadFilter();
  clarityScoop.type = "peaking";
  clarityScoop.frequency.value = 380;
  clarityScoop.gain.value = -1.2;
  clarityScoop.Q.value = 1.3;

  // Crisp RP British consonant articulation
  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3600;
  presence.gain.value = 2.4;
  presence.Q.value = 1.2;

  // Silky top-end studio air without harshness
  const airShelf = ctx.createBiquadFilter();
  airShelf.type = "highshelf";
  airShelf.frequency.value = 9200;
  airShelf.gain.value = 1.6;

  // Gentle broadcast leveling so pauses stay clean and controlled
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -19;
  compressor.knee.value = 12;
  compressor.ratio.value = 2.8;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.15;

  const dryGain = ctx.createGain();
  dryGain.gain.value = 0.985;

  // Barely-perceptible studio booth air (no metallic comb delay or echo wash)
  const wetGain = ctx.createGain();
  wetGain.gain.value = 0.025;

  const convolver = ctx.createConvolver();
  convolver.buffer = buildHolographicImpulse(ctx);

  const outputGain = ctx.createGain();
  outputGain.gain.value = 1.04;

  highpass.connect(chestWarmth);
  chestWarmth.connect(clarityScoop);
  clarityScoop.connect(presence);
  presence.connect(airShelf);
  airShelf.connect(compressor);

  compressor.connect(dryGain);
  dryGain.connect(outputGain);

  compressor.connect(convolver);
  convolver.connect(wetGain);
  wetGain.connect(outputGain);

  outputGain.connect(ctx.destination);

  return {
    input: highpass,
    dispose: () => {
      try {
        highpass.disconnect();
        chestWarmth.disconnect();
        clarityScoop.disconnect();
        presence.disconnect();
        airShelf.disconnect();
        compressor.disconnect();
        convolver.disconnect();
        dryGain.disconnect();
        wetGain.disconnect();
        outputGain.disconnect();
      } catch {
        // Ignore already-disconnected audio nodes
      }
    },
  };
}

export interface BrowserVoiceCandidate {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export interface BrowserSpeechTuning {
  rate: number;
  pitch: number;
  volume: number;
}

const KNOWN_BRITISH_MALE_TIER_1 = [
  "google uk english male",
  "ryan",
  "oliver",
  "daniel",
  "arthur",
  "george",
  "alfie",
  "edward",
  "thomas",
  "elliot",
  "malcolm",
];

const KNOWN_MALE_TIER_2 = [
  "jamie",
  "harry",
  "charles",
  "william",
  "henry",
  "andrew",
  "brian",
  "david",
  "christopher",
  "guy",
  "roger",
  "steffan",
  "eric",
  "mark",
  "james",
  "alex",
  "lee",
  "nathan",
  "rishi",
];

const KNOWN_FEMALE_HINTS = [
  "female",
  "libby",
  "sonia",
  "hazel",
  "susan",
  "serena",
  "kate",
  "martha",
  "maisie",
  "abbi",
  "bella",
  "hollie",
  "olivia",
  "mia",
  "samantha",
  "victoria",
  "karen",
  "moira",
  "tessa",
  "aria",
  "jenny",
  "zira",
  "ava",
  "allison",
  "fiona",
  "emily",
  "emma",
  "charlotte",
  "claire",
  "amy",
  "sara",
];

const ROBOTIC_OR_NOVELTY_HINTS = [
  "espeak",
  "festival",
  "mbrola",
  "pico",
  "flite",
  "compact",
  "eloquence",
  "robot",
  "albert",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "deranged",
  "good news",
  "hysterical",
  "pipe organ",
  "trinoids",
  "whisper",
  "zarvox",
  "superstar",
  "wobble",
  "eddy",
  "flo",
  "grandma",
  "grandpa",
  "jester",
  "junior",
  "organ",
  "reed",
  "rocko",
  "sandy",
  "shelley",
];

const NATURAL_QUALITY_HINTS = [
  "natural",
  "neural",
  "online",
  "enhanced",
  "premium",
  "studio",
  "wavenet",
  "high quality",
  "siri",
];

function isNaturalVoice(voice: BrowserVoiceCandidate): boolean {
  const lower = voice.name.toLowerCase();
  return (
    NATURAL_QUALITY_HINTS.some((h) => lower.includes(h)) ||
    lower.includes("google uk english male")
  );
}

/**
 * Scores an English SpeechSynthesis voice for a calm, natural, deep British male AI assistant.
 * Higher score = better match. Avoids robotic, novelty, and default compact voices.
 */
export function scoreBritishAssistantVoice(voice: BrowserVoiceCandidate): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  if (!lang.startsWith("en")) return -1000;

  let score = 0;

  // Strongly prefer British English (en-GB) accent
  if (lang === "en-gb" || lang.startsWith("en-gb-") || lang.startsWith("en_gb")) {
    score += 48;
  } else if (
    lang.startsWith("en-ie") ||
    lang.startsWith("en-au") ||
    lang.startsWith("en-nz")
  ) {
    score += 14;
  } else if (lang.startsWith("en-us")) {
    score += 8;
  } else {
    score += 5;
  }

  // Reward natural/neural/enhanced/premium engines
  if (name.includes("google uk english male")) score += 42;
  if (name.includes("natural") || name.includes("neural")) score += 34;
  if (name.includes("online")) score += 20;
  if (name.includes("enhanced") || name.includes("premium") || name.includes("studio")) {
    score += 28;
  }
  if (name.includes("wavenet")) score += 26;

  // Reward calm, authoritative British male voice names
  if (KNOWN_BRITISH_MALE_TIER_1.some((m) => name.includes(m))) {
    score += 36;
  } else if (KNOWN_MALE_TIER_2.some((m) => name.includes(m))) {
    score += 18;
  } else if (/\bmale\b/.test(name)) {
    score += 22;
  }

  // Penalize female voices when choosing a deep British male assistant voice
  if (KNOWN_FEMALE_HINTS.some((f) => name.includes(f))) {
    score -= 40;
  }

  // Heavily penalize robotic, compact, or novelty voices
  if (ROBOTIC_OR_NOVELTY_HINTS.some((r) => name.includes(r))) {
    score -= 80;
  }

  // Slightly nudge away from generic OS default if a stronger named natural voice exists
  if (voice.default) {
    score -= 3;
  }

  return score;
}

/**
 * Picks the most refined matching browser voice:
 * for English, selects the highest-scoring natural British male (en-GB) voice
 * while skipping robotic/novelty defaults; for other languages, matches exact locale.
 */
export function selectBestBrowserVoice<T extends BrowserVoiceCandidate>(
  voices: T[],
  langCode?: string
): T | undefined {
  if (!voices || voices.length === 0) return undefined;
  const target = (langCode || "").toLowerCase();

  // For non-English text, strictly prefer the matching language family first
  if (target && !target.startsWith("en")) {
    const base = target.split("-")[0];
    const matching = voices.filter(
      (v) =>
        v.lang.toLowerCase() === target ||
        v.lang.toLowerCase().startsWith(base)
    );
    if (matching.length === 0) return undefined;
    // Prefer exact locale match and natural/neural voice quality
    return matching
      .slice()
      .sort((a, b) => {
        const aExact = a.lang.toLowerCase() === target ? 10 : 0;
        const bExact = b.lang.toLowerCase() === target ? 10 : 0;
        const aNat = isNaturalVoice(a) ? 20 : 0;
        const bNat = isNaturalVoice(b) ? 20 : 0;
        const aBot = ROBOTIC_OR_NOVELTY_HINTS.some((r) =>
          a.name.toLowerCase().includes(r)
        )
          ? -50
          : 0;
        const bBot = ROBOTIC_OR_NOVELTY_HINTS.some((r) =>
          b.name.toLowerCase().includes(r)
        )
          ? -50
          : 0;
        return bExact + bNat + bBot - (aExact + aNat + aBot);
      })[0];
  }

  // For English, rank every en-* voice and return the strongest natural en-GB male match
  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (englishVoices.length === 0) return undefined;

  return englishVoices
    .slice()
    .sort((a, b) => scoreBritishAssistantVoice(b) - scoreBritishAssistantVoice(a))[0];
}

/**
 * Returns calm, smooth, moderate speech tuning calibrated for the chosen browser voice.
 * Neural/natural voices keep a near-unity pitch so articulation stays silk-smooth and natural.
 */
export function getBrowserSpeechTuning(
  voice: BrowserVoiceCandidate | undefined,
  langCode?: string
): BrowserSpeechTuning {
  const target = (langCode || "").toLowerCase();
  if (target && !target.startsWith("en")) {
    return { rate: 0.96, pitch: 0.94, volume: 1 };
  }
  if (voice && isNaturalVoice(voice)) {
    return { rate: 0.94, pitch: 0.91, volume: 1 };
  }
  return { rate: 0.92, pitch: 0.86, volume: 1 };
}

export function formatDetectedVoiceLabel(
  voice: BrowserVoiceCandidate | undefined
): string {
  if (!voice) return "No British English voice detected yet";
  const cleanName = voice.name.replace(/\s+/g, " ").trim();
  return `${cleanName} (${voice.lang})`;
}

/**
 * Resolves available SpeechSynthesis voices reliably, waiting briefly for the
 * async `voiceschanged` event on browsers (Chrome/Edge/Android) that populate lazily.
 */
export function waitForBrowserVoices(timeoutMs = 1200): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return Promise.resolve([]);
  }
  const synth = window.speechSynthesis;
  const initial = synth.getVoices?.() || [];
  if (initial.length > 0) {
    return Promise.resolve(initial);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.("voiceschanged", onChange);
      window.clearTimeout(timer);
      resolve(synth.getVoices?.() || []);
    };
    const onChange = () => {
      if ((synth.getVoices?.() || []).length > 0) {
        finish();
      }
    };
    const timer = window.setTimeout(finish, timeoutMs);
    synth.addEventListener?.("voiceschanged", onChange);
  });
}
