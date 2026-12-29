import { useCallback, useEffect, useRef, useState } from "react";
import { CommandCenter } from "./components/CommandCenter";
import {
  GreetingAndTranscript,
  HistoryDrawer,
} from "./components/ConversationDisplay";
import { CircuitBackdrop } from "./components/CircuitBackdrop";
import { HolographicOrb } from "./components/HolographicOrb";
import { CyberSandboxOverlay } from "./components/CyberSandboxOverlay";
import { RouteMapOverlay } from "./components/RouteMapOverlay";
import { SettingsModal } from "./components/SettingsModal";
import { StartupSequence } from "./components/StartupSequence";
import { TopBar } from "./components/TopBar";
import type { CyberCommandAction, CyberSandboxRequest } from "./utils/cyberSandbox";
import {
  isLocalPasswordCommand,
  isSandboxCloseIntent,
  normalizeSandboxTarget,
} from "./utils/cyberSandbox";
import type { MapRouteRequest, TravelModeOption } from "./utils/maps";
import { normalizeTravelMode } from "./utils/maps";
import type { AppUiAction } from "./utils/commands";
import { normalizeAppUiAction, parseDirectAppCommand } from "./utils/commands";
import type {
  AssistantSettings,
  ChatAttachment,
  ChatMessage,
  OrbState,
  UserLocationPayload,
} from "./utils/assistant";
import {
  DEFAULT_SETTINGS,
  buildConversationHistoryPayload,
  detectSpeechLanguageCode,
  extractWakeCommand,
  formatHudClock,
  getGreetingForHour,
  parseDataUrl,
  shouldAutoListen,
  shouldSkipStartup,
} from "./utils/assistant";
import {
  base64PcmToFloat32,
  computeRmsLevel,
  downsampleFloat32,
  pcmFloat32ToBase64,
} from "./utils/audio";
import {
  createJarvisVoiceChain,
  getBrowserSpeechTuning,
  selectBestBrowserVoice,
  waitForBrowserVoices,
} from "./utils/voiceFx";
import type {
  MemoryCategory,
  MemoryItem,
  PendingMemorySuggestion,
} from "./utils/memory";
import {
  MEMORY_STORAGE_KEY,
  approveMemorySuggestion,
  isDuplicateMemory,
  removeMemoryById,
  sanitizeMemoryList,
} from "./utils/memory";
import { looksLikeImageFollowUp, prepareVisionAttachment } from "./utils/vision";

const STORAGE_MESSAGES_KEY = "jarvis_messages_v1";
const STORAGE_SETTINGS_KEY = "jarvis_settings_v1";

function loadSavedMemories(): MemoryItem[] {
  try {
    const raw = window.localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeMemoryList(JSON.parse(raw));
  } catch {
    return [];
  }
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechRecognitionResultEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_MESSAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is ChatMessage =>
          m &&
          typeof m.id === "string" &&
          (m.role === "user" || m.role === "assistant" || m.role === "error") &&
          typeof m.text === "string" &&
          typeof m.timestamp === "string"
      )
      .slice(-40);
  } catch {
    return [];
  }
}

function loadSavedSettings(): AssistantSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
    return {
      voice: typeof parsed.voice === "string" ? parsed.voice : DEFAULT_SETTINGS.voice,
      preferredLanguage:
        typeof parsed.preferredLanguage === "string"
          ? parsed.preferredLanguage
          : DEFAULT_SETTINGS.preferredLanguage,
      voiceFxEnabled:
        typeof parsed.voiceFxEnabled === "boolean"
          ? parsed.voiceFxEnabled
          : DEFAULT_SETTINGS.voiceFxEnabled,
      locationEnabled:
        typeof parsed.locationEnabled === "boolean"
          ? parsed.locationEnabled
          : DEFAULT_SETTINGS.locationEnabled,
      autoSpeak:
        typeof parsed.autoSpeak === "boolean"
          ? parsed.autoSpeak
          : DEFAULT_SETTINGS.autoSpeak,
      liveMode:
        typeof parsed.liveMode === "boolean"
          ? parsed.liveMode
          : DEFAULT_SETTINGS.liveMode,
      showSubtitles:
        typeof parsed.showSubtitles === "boolean"
          ? parsed.showSubtitles
          : DEFAULT_SETTINGS.showSubtitles,
      wakeWordEnabled:
        typeof parsed.wakeWordEnabled === "boolean"
          ? parsed.wakeWordEnabled
          : DEFAULT_SETTINGS.wakeWordEnabled,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [showStartup, setShowStartup] = useState(() =>
    typeof window !== "undefined" ? !shouldSkipStartup(window.location.search) : true
  );
  const [now, setNow] = useState(() => new Date());
  const [online, setOnline] = useState(true);
  const [configured, setConfigured] = useState(true);

  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [settings, setSettings] = useState<AssistantSettings>(() => loadSavedSettings());
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadSavedMessages());
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadSavedMemories());
  const [pendingMemory, setPendingMemory] = useState<PendingMemorySuggestion | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeRouteRequest, setActiveRouteRequest] = useState<MapRouteRequest | null>(null);
  const [activeCyberRequest, setActiveCyberRequest] = useState<CyberSandboxRequest | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const routeRequestSeqRef = useRef(1);
  const cyberRequestSeqRef = useRef(1);

  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveDraftUser, setLiveDraftUser] = useState("");
  const [liveDraftAssistant, setLiveDraftAssistant] = useState("");

  // High-frequency audio energy ref (never triggers React re-renders)
  const audioLevelRef = useRef(0);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const memoriesRef = useRef<MemoryItem[]>(memories);
  const settingsRef = useRef<AssistantSettings>(settings);
  const userLocationRef = useRef<UserLocationPayload | null>(null);
  const lastSessionImageRef = useRef<ChatAttachment | null>(null);
  const liveDraftUserRef = useRef("");
  const liveDraftAssistantRef = useRef("");

  // Audio playback / recording refs
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const activeAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRafRef = useRef<number | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const liveWsRef = useRef<WebSocket | null>(null);
  const livePlayNextTimeRef = useRef(0);
  const livePlayCtxRef = useRef<AudioContext | null>(null);
  const liveOutAnalyserRef = useRef<AnalyserNode | null>(null);
  const liveOutAnalyserRafRef = useRef<number | null>(null);
  const liveScriptNodeRef = useRef<ScriptProcessorNode | null>(null);
  const liveActiveSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const liveSpeakingResetTimerRef = useRef<number | null>(null);
  const liveBargeInFramesRef = useRef(0);
  const orbStateRef = useRef<OrbState>(orbState);
  const errorResetTimerRef = useRef<number | null>(null);
  const autoListenHandledRef = useRef(false);
  const welcomeSpokenRef = useRef(false);
  const pendingWelcomeRef = useRef(false);

  useEffect(() => {
    orbStateRef.current = orbState;
  }, [orbState]);

  // Sync live GPS coordinates only when user enabled Location Access (or already granted permission)
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      userLocationRef.current = null;
      return;
    }
    let cancelled = false;
    const captureLocation = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          userLocationRef.current = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          };
        },
        () => {
          if (!cancelled) userLocationRef.current = null;
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
      );
    };

    if (settings.locationEnabled) {
      captureLocation();
    } else {
      userLocationRef.current = null;
    }

    return () => {
      cancelled = true;
    };
  }, [settings.locationEnabled]);

  useEffect(() => {
    memoriesRef.current = memories;
    try {
      window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(memories));
    } catch {
      // Ignore storage quota errors
    }
  }, [memories]);

  useEffect(() => {
    messagesRef.current = messages;
    try {
      const toPersist = messages
        .filter((m) => m.role !== "error")
        .slice(-30)
        .map(({ id, role, text, timestamp }) => ({ id, role, text, timestamp }));
      window.localStorage.setItem(STORAGE_MESSAGES_KEY, JSON.stringify(toPersist));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    settingsRef.current = settings;
    try {
      window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }, [settings]);

  // Escape closes image preview lightbox cleanly
  useEffect(() => {
    if (!previewImageUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewImageUrl(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewImageUrl]);

  // Live clock tick
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Listen for Google Maps Platform demo-key quota exhaustion events
  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", handleQuota);
    return () => window.removeEventListener("gmp-quota-exceeded", handleQuota);
  }, []);

  // Backend status probe
  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      try {
        const res = await fetch("/api/status");
        if (!res.ok) throw new Error("Offline");
        const data = (await res.json()) as { online?: boolean; configured?: boolean };
        if (!active) return;
        setOnline(Boolean(data.online));
        setConfigured(Boolean(data.configured));
      } catch {
        if (!active) return;
        setOnline(false);
      }
    };
    void checkStatus();
    const id = window.setInterval(checkStatus, 30000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  const flashError = useCallback((text: string) => {
    const stamp = formatHudClock(new Date()).time.slice(0, 5);
    setMessages((prev) => [
      ...prev,
      {
        id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "error",
        text,
        timestamp: stamp,
      },
    ]);
    setOrbState("error");
    if (errorResetTimerRef.current) {
      window.clearTimeout(errorResetTimerRef.current);
    }
    errorResetTimerRef.current = window.setTimeout(() => {
      setOrbState((prev) => (prev === "error" ? "idle" : prev));
    }, 4500);
  }, []);

  const stopRecordingTimer = useCallback(() => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    setRecordingSeconds(0);
  }, []);

  const startRecordingTimer = useCallback(() => {
    stopRecordingTimer();
    setRecordingSeconds(0);
    recordingTimerRef.current = window.setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
  }, [stopRecordingTimer]);

  const stopMicMonitor = useCallback(() => {
    if (micAnalyserRafRef.current) {
      window.cancelAnimationFrame(micAnalyserRafRef.current);
      micAnalyserRafRef.current = null;
    }
    if (liveScriptNodeRef.current) {
      try {
        liveScriptNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveScriptNodeRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => undefined);
      micCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    audioLevelRef.current = 0;
  }, []);

  const stopPlayback = useCallback(() => {
    if (analyserRafRef.current) {
      window.cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (activeAudioSourceRef.current) {
      try {
        activeAudioSourceRef.current.stop();
        activeAudioSourceRef.current.disconnect();
      } catch {
        // Ignore already stopped
      }
      activeAudioSourceRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    audioLevelRef.current = 0;
  }, []);

  const stopLiveSession = useCallback(() => {
    stopRecordingTimer();
    stopMicMonitor();

    for (const src of liveActiveSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    }
    liveActiveSourcesRef.current.clear();

    if (liveSpeakingResetTimerRef.current) {
      window.clearTimeout(liveSpeakingResetTimerRef.current);
      liveSpeakingResetTimerRef.current = null;
    }

    if (liveOutAnalyserRafRef.current) {
      window.cancelAnimationFrame(liveOutAnalyserRafRef.current);
      liveOutAnalyserRafRef.current = null;
    }
    liveOutAnalyserRef.current = null;
    liveBargeInFramesRef.current = 0;

    if (livePlayCtxRef.current) {
      void livePlayCtxRef.current.close().catch(() => undefined);
      livePlayCtxRef.current = null;
    }
    livePlayNextTimeRef.current = 0;

    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // Ignore
      }
      liveWsRef.current = null;
    }

    setIsLiveConnected(false);
    setLiveDraftUser("");
    setLiveDraftAssistant("");
    liveDraftUserRef.current = "";
    liveDraftAssistantRef.current = "";
    setOrbState((prev) => (prev === "error" ? prev : "idle"));
  }, [stopMicMonitor, stopRecordingTimer]);

  const stopAllAudio = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
      mediaRecorderRef.current = null;
    }
    stopLiveSession();
    stopPlayback();
    stopMicMonitor();
    stopRecordingTimer();
    setOrbState((prev) => (prev === "error" ? prev : "idle"));
  }, [stopLiveSession, stopMicMonitor, stopPlayback, stopRecordingTimer]);

  useEffect(() => {
    return () => {
      stopAllAudio();
      if (playbackCtxRef.current) {
        void playbackCtxRef.current.close().catch(() => undefined);
      }
      if (errorResetTimerRef.current) {
        window.clearTimeout(errorResetTimerRef.current);
      }
    };
  }, [stopAllAudio]);

  // Pre-warm browser SpeechSynthesis voices early so the best en-GB male voice is ready immediately
  useEffect(() => {
    void waitForBrowserVoices(1500);
  }, []);

  const speakWithBrowserFallback = useCallback(async (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setOrbState("idle");
      return;
    }
    window.speechSynthesis.cancel();

    const availableVoices = await waitForBrowserVoices(900);
    const chosenLang = settingsRef.current.preferredLanguage;
    const detectedLang =
      chosenLang && chosenLang !== "auto"
        ? chosenLang
        : detectSpeechLanguageCode(text);
    const chosenVoice = selectBestBrowserVoice(availableVoices, detectedLang);
    const tuning = getBrowserSpeechTuning(chosenVoice, detectedLang);

    const utter = new SpeechSynthesisUtterance(text);
    if (chosenVoice) {
      utter.voice = chosenVoice;
      utter.lang = chosenVoice.lang;
    } else if (detectedLang) {
      utter.lang = detectedLang;
    } else {
      utter.lang = "en-GB";
    }
    utter.rate = tuning.rate;
    utter.pitch = tuning.pitch;
    utter.volume = tuning.volume;
    setOrbState("speaking");

    let fakeWavePhase = 0;
    const animateFallback = () => {
      fakeWavePhase += 0.18;
      audioLevelRef.current = 0.3 + Math.abs(Math.sin(fakeWavePhase)) * 0.45;
      analyserRafRef.current = window.requestAnimationFrame(animateFallback);
    };
    analyserRafRef.current = window.requestAnimationFrame(animateFallback);

    const finish = () => {
      if (analyserRafRef.current) {
        window.cancelAnimationFrame(analyserRafRef.current);
        analyserRafRef.current = null;
      }
      audioLevelRef.current = 0;
      setOrbState((prev) => (prev === "speaking" ? "idle" : prev));
    };

    utter.onend = finish;
    utter.onerror = finish;
    window.speechSynthesis.speak(utter);
  }, []);

  const speakText = useCallback(
    async (text: string, options?: { isWelcome?: boolean }): Promise<boolean> => {
      const cleaned = text.trim();
      if (!cleaned) return false;
      stopPlayback();

      // Use upgraded browser SpeechSynthesis directly when selected
      if (settingsRef.current.voice === "browser-en-gb") {
        await speakWithBrowserFallback(cleaned);
        return true;
      }

      setOrbState("speaking");

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: cleaned,
            voice: settingsRef.current.voice,
            language: settingsRef.current.preferredLanguage,
          }),
        });

        if (!res.ok) {
          // Graceful fallback to browser speech synthesis only if server TTS fails
          speakWithBrowserFallback(cleaned);
          return false;
        }

        const data = (await res.json()) as { audio?: string };
        if (!data.audio) {
          speakWithBrowserFallback(cleaned);
          return false;
        }

        const binary = atob(data.audio);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }

        if (!playbackCtxRef.current || playbackCtxRef.current.state === "closed") {
          playbackCtxRef.current = new AudioContext();
        }
        const ctx = playbackCtxRef.current;
        if (ctx.state === "suspended") {
          await Promise.race([
            ctx.resume().catch(() => undefined),
            new Promise<void>((resolve) => window.setTimeout(resolve, 250)),
          ]);
        }
        if (ctx.state === "suspended") {
          // Browser blocked autoplay until first interaction; queue greeting cleanly
          if (options?.isWelcome) {
            pendingWelcomeRef.current = true;
          }
          setOrbState((prev) => (prev === "speaking" ? "idle" : prev));
          return false;
        }

        const buffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
        const source = ctx.createBufferSource();
        source.buffer = buffer;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        const fxChain = settingsRef.current.voiceFxEnabled
          ? createJarvisVoiceChain(ctx)
          : null;
        if (fxChain) {
          analyser.connect(fxChain.input);
        } else {
          analyser.connect(ctx.destination);
        }

        const freq = new Uint8Array(analyser.frequencyBinCount);
        const pump = () => {
          analyser.getByteFrequencyData(freq);
          let sum = 0;
          for (let i = 0; i < freq.length; i += 1) sum += freq[i];
          const avg = sum / (freq.length * 255);
          audioLevelRef.current = Math.min(1, avg * 2.1);
          analyserRafRef.current = window.requestAnimationFrame(pump);
        };
        analyserRafRef.current = window.requestAnimationFrame(pump);

        activeAudioSourceRef.current = source;
        source.onended = () => {
          if (analyserRafRef.current) {
            window.cancelAnimationFrame(analyserRafRef.current);
            analyserRafRef.current = null;
          }
          fxChain?.dispose();
          audioLevelRef.current = 0;
          activeAudioSourceRef.current = null;
          setOrbState((prev) => (prev === "speaking" ? "idle" : prev));
        };
        source.start(0);
        return true;
      } catch {
        speakWithBrowserFallback(cleaned);
        return false;
      }
    },
    [speakWithBrowserFallback, stopPlayback]
  );

  const unlockPlaybackAudio = useCallback(() => {
    try {
      if (!playbackCtxRef.current || playbackCtxRef.current.state === "closed") {
        playbackCtxRef.current = new AudioContext();
      }
      if (playbackCtxRef.current.state === "suspended") {
        void playbackCtxRef.current.resume().catch(() => undefined);
      }
    } catch {
      // Ignore if AudioContext is unavailable
    }
  }, []);

  const executeUiAction = useCallback((action: AppUiAction) => {
    switch (action) {
      case "open_map":
        setActiveCyberRequest(null);
        setHistoryOpen(false);
        setSettingsOpen(false);
        routeRequestSeqRef.current += 1;
        setActiveRouteRequest({
          destination: "",
          travelMode: "DRIVING",
          requestId: routeRequestSeqRef.current,
        });
        break;
      case "close_map":
        setActiveRouteRequest(null);
        break;
      case "open_settings":
        setSettingsOpen(true);
        break;
      case "close_settings":
        setSettingsOpen(false);
        break;
      case "open_history":
        setHistoryOpen(true);
        break;
      case "close_history":
        setHistoryOpen(false);
        break;
      case "open_sandbox":
        setActiveRouteRequest(null);
        setHistoryOpen(false);
        setSettingsOpen(false);
        cyberRequestSeqRef.current += 1;
        setActiveCyberRequest({
          action: "status",
          target: "stark-lab.sim",
          requestId: cyberRequestSeqRef.current,
          autoRun: false,
        });
        break;
      case "close_sandbox":
        setActiveCyberRequest(null);
        break;
      case "clear_chat":
        setMessages([]);
        lastSessionImageRef.current = null;
        try {
          window.localStorage.removeItem(STORAGE_MESSAGES_KEY);
        } catch {
          // Ignore storage errors
        }
        break;
      case "go_home":
        setActiveRouteRequest(null);
        setActiveCyberRequest(null);
        setHistoryOpen(false);
        setSettingsOpen(false);
        break;
    }
  }, []);

  const sendMessage = useCallback(
    async (explicitText?: string, explicitAttachment?: ChatAttachment | null) => {
      const textToSend = (explicitText ?? inputValue).trim();
      let imageToSend = explicitAttachment !== undefined ? explicitAttachment : attachment;

      if (!textToSend && !imageToSend) return;

      // Remember latest uploaded image for natural follow-up questions
      let reusedPreviousImage = false;
      if (imageToSend) {
        lastSessionImageRef.current = imageToSend;
      } else if (lastSessionImageRef.current && looksLikeImageFollowUp(textToSend)) {
        imageToSend = lastSessionImageRef.current;
        reusedPreviousImage = true;
      }

      unlockPlaybackAudio();
      stopPlayback();
      const stamp = formatHudClock(new Date()).time.slice(0, 5);

      // Keep password-audit commands strictly local so candidates are never sent to the server
      if (!imageToSend && isLocalPasswordCommand(textToSend)) {
        setInputValue("");
        cyberRequestSeqRef.current += 1;
        setActiveRouteRequest(null);
        setActiveCyberRequest({
          action: "help",
          target: "stark-lab.sim",
          requestId: cyberRequestSeqRef.current,
          autoRun: false,
        });
        const noticeText =
          "For your privacy, Sir, I have opened the offline cyber sandbox. Run the password check directly inside its local console so your value never leaves this browser.";
        setMessages((prev) => [
          ...prev,
          {
            id: `a-sec-${Date.now()}`,
            role: "assistant",
            text: noticeText,
            timestamp: stamp,
          },
        ]);
        if (settingsRef.current.autoSpeak) {
          void speakText(noticeText);
        } else {
          setOrbState("idle");
        }
        return;
      }

      if (!imageToSend && isSandboxCloseIntent(textToSend)) {
        setInputValue("");
        setActiveCyberRequest(null);
        const closeReply = "Cyber sandbox disengaged, Sir. Returning to standby.";
        setMessages((prev) => [
          ...prev,
          {
            id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role: "user",
            text: textToSend,
            timestamp: stamp,
          },
          {
            id: `a-sec-${Date.now()}`,
            role: "assistant",
            text: closeReply,
            timestamp: stamp,
          },
        ]);
        if (settingsRef.current.autoSpeak) {
          void speakText(closeReply);
        } else {
          setOrbState("idle");
        }
        return;
      }

      // Execute unmistakable built-in UI/app commands immediately so J.A.R.V.I.S. always obeys
      if (!imageToSend) {
        const directCmd = parseDirectAppCommand(textToSend);
        if (directCmd) {
          setInputValue("");
          setMessages((prev) => [
            ...prev,
            {
              id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              role: "user",
              text: textToSend,
              timestamp: stamp,
            },
            {
              id: `a-cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              role: "assistant",
              text: directCmd.reply,
              timestamp: stamp,
            },
          ]);
          if (directCmd.kind === "ui") {
            executeUiAction(directCmd.action);
          } else {
            setActiveCyberRequest(null);
            setHistoryOpen(false);
            setSettingsOpen(false);
            routeRequestSeqRef.current += 1;
            setActiveRouteRequest({
              destination: directCmd.destination,
              travelMode: directCmd.travelMode,
              requestId: routeRequestSeqRef.current,
            });
          }
          if (settingsRef.current.autoSpeak && directCmd.kind !== "map_route") {
            void speakText(directCmd.reply);
          } else {
            setOrbState("idle");
          }
          return;
        }
      }
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        text: textToSend || "Analyze this image.",
        timestamp: stamp,
        imagePreviewUrl: !reusedPreviousImage ? imageToSend?.previewUrl : undefined,
      };

      const historyPayload = buildConversationHistoryPayload(messagesRef.current, 16);
      const memoriesPayload = memoriesRef.current.map(({ category, content }) => ({
        category,
        content,
      }));
      setMessages((prev) => [...prev, userMsg]);
      setInputValue("");
      setAttachment(null);
      setOrbState("thinking");

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: textToSend,
            image: imageToSend
              ? { mimeType: imageToSend.mimeType, data: imageToSend.data }
              : null,
            history: historyPayload,
            memories: memoriesPayload,
            language: settingsRef.current.preferredLanguage,
            location: userLocationRef.current,
            localTime: formatHudClock(new Date()).isoContext,
          }),
        });

        const rawBody = await res.text();
        let payload: {
          reply?: string;
          error?: string;
          mapRequest?: {
            destination?: string;
            origin?: string;
            travelMode?: TravelModeOption | string;
          };
          memorySuggestion?: {
            category?: MemoryCategory | string;
            content?: string;
            reason?: string;
          };
          cyberRequest?: {
            action?: CyberCommandAction | string;
            target?: string;
          };
          uiAction?: AppUiAction | string;
        } = {};
        try {
          payload = JSON.parse(rawBody) as typeof payload;
        } catch {
          payload = { error: rawBody.slice(0, 180) || "Unexpected server response." };
        }

        if (!res.ok || !payload.reply) {
          throw new Error(
            payload.error || "Unable to reach AI Core. Please try again."
          );
        }

        const assistantMsg: ChatMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "assistant",
          text: payload.reply,
          timestamp: formatHudClock(new Date()).time.slice(0, 5),
        };
        setMessages((prev) => [...prev, assistantMsg]);

        if (
          payload.memorySuggestion?.content &&
          !isDuplicateMemory(memoriesRef.current, payload.memorySuggestion.content)
        ) {
          const catRaw = String(payload.memorySuggestion.category || "context").toLowerCase();
          const category: MemoryCategory =
            catRaw === "preference"
              ? "preference"
              : catRaw === "project"
              ? "project"
              : "context";
          setPendingMemory({
            id: `sug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            category,
            content: payload.memorySuggestion.content,
            reason: payload.memorySuggestion.reason,
          });
        }

        if (payload.mapRequest?.destination) {
          routeRequestSeqRef.current += 1;
          setActiveCyberRequest(null);
          setActiveRouteRequest({
            destination: payload.mapRequest.destination,
            ...(payload.mapRequest.origin ? { origin: payload.mapRequest.origin } : {}),
            travelMode: normalizeTravelMode(payload.mapRequest.travelMode),
            requestId: routeRequestSeqRef.current,
          });
          setOrbState("idle");
        } else if (payload.cyberRequest?.action) {
          const rawAction = String(payload.cyberRequest.action).toLowerCase();
          const safeAction: CyberCommandAction =
            rawAction === "scan" ||
            rawAction === "breach" ||
            rawAction === "defend" ||
            rawAction === "status" ||
            rawAction === "help"
              ? rawAction
              : "breach";
          cyberRequestSeqRef.current += 1;
          setActiveRouteRequest(null);
          setActiveCyberRequest({
            action: safeAction,
            target: normalizeSandboxTarget(payload.cyberRequest.target).label,
            requestId: cyberRequestSeqRef.current,
            autoRun: true,
          });
          if (settingsRef.current.autoSpeak) {
            void speakText(payload.reply);
          } else {
            setOrbState("idle");
          }
        } else if (payload.uiAction) {
          const safeUiAction = normalizeAppUiAction(payload.uiAction);
          if (safeUiAction) {
            executeUiAction(safeUiAction);
          }
          if (settingsRef.current.autoSpeak) {
            void speakText(payload.reply);
          } else {
            setOrbState("idle");
          }
        } else if (settingsRef.current.autoSpeak) {
          void speakText(payload.reply);
        } else {
          setOrbState("idle");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Connection to AI Core failed.";
        flashError(msg);
      }
    },
    [attachment, executeUiAction, flashError, inputValue, speakText, stopPlayback, unlockPlaybackAudio]
  );

  const handleSelectImage = useCallback(
    async (file: File) => {
      const prepared = await prepareVisionAttachment(file);
      if (!prepared.ok) {
        flashError(prepared.reason);
        return;
      }
      setAttachment(prepared.attachment);
    },
    [flashError]
  );

  const clearLiveBufferedAudio = useCallback(() => {
    for (const s of liveActiveSourcesRef.current) {
      try {
        s.stop();
      } catch {
        // Ignore
      }
    }
    liveActiveSourcesRef.current.clear();
    livePlayNextTimeRef.current = 0;
  }, []);

  const startLiveVoiceSession = useCallback(async () => {
    stopPlayback();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams({
        voice: settingsRef.current.voice,
        lang: settingsRef.current.preferredLanguage,
        localTime: formatHudClock(new Date()).isoContext,
      });
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?${params.toString()}`);
      liveWsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "init",
            language: settingsRef.current.preferredLanguage,
            location: userLocationRef.current,
            memories: memoriesRef.current.map(({ category, content }) => ({
              category,
              content,
            })),
          })
        );
      };

      const inputCtx = new AudioContext();
      if (inputCtx.state === "suspended") {
        await inputCtx.resume().catch(() => undefined);
      }
      micCtxRef.current = inputCtx;
      const playCtx = new AudioContext();
      if (playCtx.state === "suspended") {
        await playCtx.resume().catch(() => undefined);
      }
      livePlayCtxRef.current = playCtx;
      livePlayNextTimeRef.current = 0;

      // Shared output analyser (+ optional holographic vocal FX) so the orb dances to every live syllable
      const outAnalyser = playCtx.createAnalyser();
      outAnalyser.fftSize = 128;
      if (settingsRef.current.voiceFxEnabled) {
        const liveFx = createJarvisVoiceChain(playCtx);
        outAnalyser.connect(liveFx.input);
      } else {
        outAnalyser.connect(playCtx.destination);
      }
      liveOutAnalyserRef.current = outAnalyser;
      const outFreq = new Uint8Array(outAnalyser.frequencyBinCount);
      const pumpLiveOutput = () => {
        if (liveActiveSourcesRef.current.size > 0) {
          outAnalyser.getByteFrequencyData(outFreq);
          let sum = 0;
          for (let i = 0; i < outFreq.length; i += 1) sum += outFreq[i];
          audioLevelRef.current = Math.max(
            audioLevelRef.current * 0.72,
            Math.min(1, (sum / (outFreq.length * 255)) * 2.4)
          );
        }
        liveOutAnalyserRafRef.current = window.requestAnimationFrame(pumpLiveOutput);
      };
      liveOutAnalyserRafRef.current = window.requestAnimationFrame(pumpLiveOutput);

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      liveScriptNodeRef.current = processor;
      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (event) => {
        const samples = event.inputBuffer.getChannelData(0);
        const rms = computeRmsLevel(samples);
        if (liveActiveSourcesRef.current.size === 0) {
          audioLevelRef.current = Math.min(1, rms * 3.4);
          liveBargeInFramesRef.current = 0;
        } else if (orbStateRef.current === "speaking" && rms > 0.085) {
          // Natural barge-in interruption when user speaks over J.A.R.V.I.S.
          liveBargeInFramesRef.current += 1;
          if (liveBargeInFramesRef.current >= 3) {
            clearLiveBufferedAudio();
            liveBargeInFramesRef.current = 0;
            setOrbState("listening");
          }
        } else {
          liveBargeInFramesRef.current = 0;
        }

        if (ws.readyState === WebSocket.OPEN) {
          const resampled = downsampleFloat32(samples, inputCtx.sampleRate, 16000);
          ws.send(
            JSON.stringify({
              type: "audio",
              audio: pcmFloat32ToBase64(resampled),
            })
          );
        }
      };

      setOrbState("listening");
      setIsLiveConnected(true);
      startRecordingTimer();

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            text?: string;
            error?: string;
            name?: string;
            args?: Record<string, unknown>;
          };

          if (msg.type === "error") {
            stopLiveSession();
            flashError(msg.error || "Live voice session encountered an error.");
            return;
          }

          if (msg.type === "toolCall" && msg.name) {
            const args = msg.args ?? {};
            if (msg.name === "show_route_to_place") {
              const destination =
                typeof args.destination === "string" ? args.destination.trim() : "";
              if (destination) {
                setActiveCyberRequest(null);
                setHistoryOpen(false);
                setSettingsOpen(false);
                routeRequestSeqRef.current += 1;
                setActiveRouteRequest({
                  destination,
                  ...(typeof args.origin === "string" && args.origin.trim()
                    ? { origin: args.origin.trim() }
                    : {}),
                  travelMode: normalizeTravelMode(
                    typeof args.travelMode === "string" ? args.travelMode : undefined
                  ),
                  requestId: routeRequestSeqRef.current,
                });
              }
            } else if (msg.name === "control_app_ui") {
              const action = normalizeAppUiAction(args.action);
              if (action) executeUiAction(action);
            } else if (msg.name === "launch_cyber_sandbox") {
              const rawAction = String(args.action || "breach").toLowerCase();
              const safeAction: CyberCommandAction =
                rawAction === "scan" ||
                rawAction === "breach" ||
                rawAction === "defend" ||
                rawAction === "status" ||
                rawAction === "help"
                  ? rawAction
                  : "breach";
              cyberRequestSeqRef.current += 1;
              setActiveRouteRequest(null);
              setHistoryOpen(false);
              setSettingsOpen(false);
              setActiveCyberRequest({
                action: safeAction,
                target: normalizeSandboxTarget(
                  typeof args.target === "string" ? args.target : undefined
                ).label,
                requestId: cyberRequestSeqRef.current,
                autoRun: true,
              });
            } else if (msg.name === "propose_memory") {
              const content =
                typeof args.content === "string" ? args.content.trim() : "";
              if (content && !isDuplicateMemory(memoriesRef.current, content)) {
                const catRaw = String(args.category || "context").toLowerCase();
                const category: MemoryCategory =
                  catRaw === "preference"
                    ? "preference"
                    : catRaw === "project"
                    ? "project"
                    : "context";
                setPendingMemory({
                  id: `sug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  category,
                  content,
                  reason: typeof args.reason === "string" ? args.reason : undefined,
                });
              }
            }
            return;
          }

          if (msg.type === "inputTranscript" && msg.text) {
            liveDraftUserRef.current = `${liveDraftUserRef.current} ${msg.text}`.trim();
            setLiveDraftUser(liveDraftUserRef.current);
          }

          if (msg.type === "outputTranscript" && msg.text) {
            liveDraftAssistantRef.current = `${liveDraftAssistantRef.current}${msg.text}`;
            setLiveDraftAssistant(liveDraftAssistantRef.current);
          }

          if (msg.type === "audio" && msg.data && livePlayCtxRef.current) {
            const pCtx = livePlayCtxRef.current;
            if (pCtx.state === "suspended") {
              void pCtx.resume();
            }
            const floatSamples = base64PcmToFloat32(msg.data);
            const buf = pCtx.createBuffer(1, floatSamples.length, 24000);
            buf.getChannelData(0).set(floatSamples);

            const srcNode = pCtx.createBufferSource();
            srcNode.buffer = buf;
            if (liveOutAnalyserRef.current) {
              srcNode.connect(liveOutAnalyserRef.current);
            } else {
              srcNode.connect(pCtx.destination);
            }
            liveActiveSourcesRef.current.add(srcNode);

            const startAt = Math.max(pCtx.currentTime, livePlayNextTimeRef.current);
            srcNode.start(startAt);
            livePlayNextTimeRef.current = startAt + buf.duration;

            setOrbState("speaking");

            srcNode.onended = () => {
              liveActiveSourcesRef.current.delete(srcNode);
              if (liveActiveSourcesRef.current.size === 0) {
                if (liveSpeakingResetTimerRef.current) {
                  window.clearTimeout(liveSpeakingResetTimerRef.current);
                }
                liveSpeakingResetTimerRef.current = window.setTimeout(() => {
                  if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
                    setOrbState("listening");
                  }
                }, 220);
              }
            };
          }

          if (msg.type === "interrupted") {
            clearLiveBufferedAudio();
            setOrbState("listening");
          }

          if (msg.type === "turnComplete") {
            const uText = liveDraftUserRef.current.trim();
            const aText = liveDraftAssistantRef.current.trim();
            const stamp = formatHudClock(new Date()).time.slice(0, 5);
            if (uText || aText) {
              if (uText) {
                const directCmd = parseDirectAppCommand(uText);
                if (directCmd) {
                  if (directCmd.kind === "ui") {
                    executeUiAction(directCmd.action);
                  } else {
                    setActiveCyberRequest(null);
                    setHistoryOpen(false);
                    setSettingsOpen(false);
                    routeRequestSeqRef.current += 1;
                    setActiveRouteRequest({
                      destination: directCmd.destination,
                      travelMode: directCmd.travelMode,
                      requestId: routeRequestSeqRef.current,
                    });
                  }
                }
              }
              setMessages((prev) => {
                const next = [...prev];
                if (uText) {
                  next.push({
                    id: `u-${Date.now()}-l`,
                    role: "user",
                    text: uText,
                    timestamp: stamp,
                  });
                }
                if (aText) {
                  next.push({
                    id: `a-${Date.now()}-l`,
                    role: "assistant",
                    text: aText,
                    timestamp: stamp,
                  });
                }
                return next;
              });
            }
            liveDraftUserRef.current = "";
            liveDraftAssistantRef.current = "";
            setLiveDraftUser("");
            setLiveDraftAssistant("");
          }

          if (msg.type === "closed") {
            stopLiveSession();
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onerror = () => {
        stopLiveSession();
        flashError("Unable to establish real-time voice link.");
      };
    } catch {
      stopLiveSession();
      flashError("Microphone access denied. Please allow microphone permissions to use voice.");
    }
  }, [clearLiveBufferedAudio, executeUiAction, flashError, startRecordingTimer, stopLiveSession, stopPlayback]);

  const startStandardVoiceTurn = useCallback(async () => {
    unlockPlaybackAudio();
    stopPlayback();

    if (!navigator.mediaDevices?.getUserMedia) {
      flashError("Microphone access is not available in this browser.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;
    } catch {
      flashError("Microphone access denied. Please allow microphone permissions and try again.");
      return;
    }

    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
      "audio/ogg",
    ];
    let selectedMime = "";
    if (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function") {
      selectedMime = candidates.find((c) => MediaRecorder.isTypeSupported(c)) || "";
    }

    let recorder: MediaRecorder;
    try {
      recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime })
        : new MediaRecorder(stream);
    } catch {
      stopMicMonitor();
      flashError("Audio recording is not supported in this browser.");
      return;
    }

    const effectiveMime = (recorder.mimeType || selectedMime || "audio/webm").split(";")[0];
    const chunks: BlobPart[] = [];
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onstop = async () => {
      stopMicMonitor();
      stopRecordingTimer();
      mediaRecorderRef.current = null;
      if (chunks.length === 0) {
        flashError("No audio was captured. Please try speaking closer to the microphone.");
        return;
      }
      setOrbState("thinking");
      try {
        const blob = new Blob(chunks, { type: effectiveMime });
        if (blob.size < 256) {
          setOrbState("idle");
          return;
        }
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = typeof reader.result === "string" ? reader.result : "";
            const parsed = parseDataUrl(res);
            if (!parsed) reject(new Error("Audio encoding failed."));
            else resolve(parsed.data);
          };
          reader.onerror = () => reject(new Error("Could not read recorded audio."));
          reader.readAsDataURL(blob);
        });

        const res = await fetch("/api/transcribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audio: base64, mimeType: effectiveMime }),
        });

        const rawText = await res.text();
        let data: { transcript?: string; error?: string } = {};
        try {
          data = JSON.parse(rawText) as { transcript?: string; error?: string };
        } catch {
          data = { error: rawText.slice(0, 160) || "Transcription failed." };
        }

        if (!res.ok) {
          throw new Error(data.error || "Transcription failed.");
        }
        const spoken = (data.transcript || "").trim();
        if (spoken) {
          void sendMessage(spoken);
        } else {
          flashError("I didn't catch that, Sir. Please try again.");
        }
      } catch (err) {
        flashError(
          err instanceof Error ? err.message : "Could not transcribe audio."
        );
      }
    };

    // Monitor live microphone amplitude for orb + waveform AND auto-stop after silence
    try {
      const mCtx = new AudioContext();
      if (mCtx.state === "suspended") {
        await mCtx.resume().catch(() => undefined);
      }
      micCtxRef.current = mCtx;
      const src = mCtx.createMediaStreamSource(stream);
      const analyser = mCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const timeData = new Float32Array(analyser.fftSize);
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      let heardSpeech = false;
      let silenceStartedAt: number | null = null;
      const startedAt = performance.now();

      const loop = () => {
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i += 1) sum += freqData[i];
        audioLevelRef.current = Math.min(1, (sum / (freqData.length * 255)) * 2.6);

        analyser.getFloatTimeDomainData(timeData);
        const rms = computeRmsLevel(timeData);
        const nowTs = performance.now();

        if (rms > 0.025) {
          heardSpeech = true;
          silenceStartedAt = null;
        } else if (heardSpeech) {
          if (silenceStartedAt === null) {
            silenceStartedAt = nowTs;
          } else if (nowTs - silenceStartedAt > 1600) {
            if (recorder.state === "recording") {
              recorder.stop();
              return;
            }
          }
        } else if (nowTs - startedAt > 12000) {
          if (recorder.state === "recording") {
            recorder.stop();
            return;
          }
        }

        micAnalyserRafRef.current = window.requestAnimationFrame(loop);
      };
      micAnalyserRafRef.current = window.requestAnimationFrame(loop);
    } catch {
      // Visual monitor & auto-silence optional; manual tap-stop still works
    }

    setOrbState("listening");
    startRecordingTimer();
    recorder.start(250);
  }, [flashError, sendMessage, startRecordingTimer, stopMicMonitor, stopPlayback, stopRecordingTimer, unlockPlaybackAudio]);

  const handleToggleVoice = useCallback(() => {
    unlockPlaybackAudio();
    if (isLiveConnected) {
      stopLiveSession();
      return;
    }
    if (orbState === "speaking") {
      stopPlayback();
      setOrbState("idle");
      return;
    }
    if (orbState === "listening") {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          stopAllAudio();
        }
      } else if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      } else {
        stopAllAudio();
      }
      return;
    }
    if (settingsRef.current.liveMode) {
      void startLiveVoiceSession();
    } else {
      void startStandardVoiceTurn();
    }
  }, [
    isLiveConnected,
    orbState,
    startLiveVoiceSession,
    startStandardVoiceTurn,
    stopAllAudio,
    unlockPlaybackAudio,
    stopLiveSession,
    stopPlayback,
  ]);

  const playWakeChime = useCallback(() => {
    try {
      const ctx = new AudioContext();
      const nowTime = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, nowTime);
      osc.frequency.exponentialRampToValueAtTime(980, nowTime + 0.14);
      gain.gain.setValueAtTime(0.001, nowTime);
      gain.gain.exponentialRampToValueAtTime(0.14, nowTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, nowTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(nowTime);
      osc.stop(nowTime + 0.3);
      window.setTimeout(() => {
        void ctx.close().catch(() => undefined);
      }, 450);
    } catch {
      // Optional chime
    }
  }, []);

  // Hands-free wake-word listener ("Hello Jarvis" / "Hey Jarvis") while app is open and idle
  useEffect(() => {
    if (!settings.wakeWordEnabled || orbState !== "idle" || isLiveConnected || showStartup) {
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      flashError("Hands-free wake word isn't supported in this browser. Tap the microphone button instead.");
      setSettings((prev) => ({ ...prev, wakeWordEnabled: false }));
      return;
    }

    let cancelled = false;
    let triggered = false;
    let restartTimer: number | null = null;
    const recognition = new SpeechCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang =
      settings.preferredLanguage && settings.preferredLanguage !== "auto"
        ? settings.preferredLanguage
        : navigator.language || "en-US";
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      if (cancelled || triggered) return;
      for (let i = 0; i < event.results.length; i += 1) {
        const transcript = event.results[i]?.[0]?.transcript || "";
        const match = extractWakeCommand(transcript);
        if (match.triggered) {
          triggered = true;
          try {
            recognition.abort();
          } catch {
            // Ignore
          }
          recognitionRef.current = null;
          playWakeChime();
          unlockPlaybackAudio();
          if (match.command.length >= 2 && event.results[i].isFinal) {
            void sendMessage(match.command);
          } else if (match.command.length >= 2 && !event.results[i].isFinal) {
            // Wait briefly for the rest of the inline command or capture immediately
            void startStandardVoiceTurn();
          } else if (settingsRef.current.liveMode) {
            void startLiveVoiceSession();
          } else {
            void startStandardVoiceTurn();
          }
          return;
        }
      }
    };

    recognition.onerror = (ev) => {
      if (cancelled || triggered) return;
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        cancelled = true;
        flashError("Microphone permission denied for Wake Word listening.");
        setSettings((prev) => ({ ...prev, wakeWordEnabled: false }));
      }
    };

    recognition.onend = () => {
      if (cancelled || triggered) return;
      restartTimer = window.setTimeout(() => {
        if (!cancelled && !triggered) {
          try {
            recognition.start();
          } catch {
            // Ignore rapid restart error
          }
        }
      }, 450);
    };

    try {
      recognition.start();
    } catch {
      // Ignore if already started
    }

    return () => {
      cancelled = true;
      if (restartTimer) window.clearTimeout(restartTimer);
      try {
        recognition.abort();
      } catch {
        // Ignore
      }
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
    };
  }, [
    flashError,
    isLiveConnected,
    orbState,
    playWakeChime,
    sendMessage,
    settings.wakeWordEnabled,
    showStartup,
    startLiveVoiceSession,
    startStandardVoiceTurn,
    unlockPlaybackAudio,
  ]);

  // One-shot auto-listen when launched via ?listen=1 (e.g., from the Android wake-word APK)
  useEffect(() => {
    if (showStartup || autoListenHandledRef.current) return;
    if (typeof window === "undefined" || !shouldAutoListen(window.location.search)) {
      return;
    }
    autoListenHandledRef.current = true;
    const timer = window.setTimeout(() => {
      unlockPlaybackAudio();
      if (settingsRef.current.liveMode) {
        void startLiveVoiceSession();
      } else {
        void startStandardVoiceTurn();
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [showStartup, startLiveVoiceSession, startStandardVoiceTurn, unlockPlaybackAudio]);

  // Speak "Welcome back, Sir." once at opening (and gracefully wait for first gesture if autoplay is blocked)
  useEffect(() => {
    if (showStartup || welcomeSpokenRef.current) return;
    if (!settingsRef.current.autoSpeak) {
      welcomeSpokenRef.current = true;
      return;
    }
    if (typeof window !== "undefined" && shouldAutoListen(window.location.search)) {
      welcomeSpokenRef.current = true;
      return;
    }
    welcomeSpokenRef.current = true;
    const timer = window.setTimeout(() => {
      void speakText("Welcome back, Sir.", { isWelcome: true });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [showStartup, speakText]);

  useEffect(() => {
    const handleFirstGesture = () => {
      if (!pendingWelcomeRef.current) return;
      pendingWelcomeRef.current = false;
      unlockPlaybackAudio();
      if (settingsRef.current.autoSpeak && orbStateRef.current === "idle") {
        void speakText("Welcome back, Sir.");
      }
    };
    window.addEventListener("pointerdown", handleFirstGesture, { passive: true });
    window.addEventListener("keydown", handleFirstGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handleFirstGesture);
      window.removeEventListener("keydown", handleFirstGesture);
    };
  }, [speakText, unlockPlaybackAudio]);

  const handleClearMemory = useCallback(() => {
    setMessages([]);
    lastSessionImageRef.current = null;
    try {
      window.localStorage.removeItem(STORAGE_MESSAGES_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const handleApproveMemory = useCallback((suggestion: PendingMemorySuggestion) => {
    setMemories((prev) => approveMemorySuggestion(prev, suggestion));
    setPendingMemory(null);
  }, []);

  const handleAddMemory = useCallback((category: MemoryCategory, content: string) => {
    setMemories((prev) =>
      approveMemorySuggestion(prev, {
        id: `manual-${Date.now()}`,
        category,
        content,
      })
    );
  }, []);

  const handleDeleteMemory = useCallback((id: string) => {
    setMemories((prev) => removeMemoryById(prev, id));
  }, []);

  const handleClearSavedMemories = useCallback(() => {
    setMemories([]);
    setPendingMemory(null);
    try {
      window.localStorage.removeItem(MEMORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const handleRouteVoiceAnnouncement = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      const stamp = formatHudClock(new Date()).time.slice(0, 5);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-map-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "assistant",
          text: cleaned,
          timestamp: stamp,
        },
      ]);
      if (settingsRef.current.autoSpeak) {
        void speakText(cleaned);
      }
    },
    [speakText]
  );

  const handleToggleMap = useCallback(() => {
    setActiveRouteRequest((prev) => {
      if (prev) return null;
      setActiveCyberRequest(null);
      routeRequestSeqRef.current += 1;
      return {
        destination: "",
        travelMode: "DRIVING",
        requestId: routeRequestSeqRef.current,
      };
    });
  }, []);

  const handleStartupComplete = useCallback(() => {
    setShowStartup(false);
  }, []);

  const handleToggleCyber = useCallback(() => {
    setActiveCyberRequest((prev) => {
      if (prev) return null;
      setActiveRouteRequest(null);
      cyberRequestSeqRef.current += 1;
      return {
        action: "status",
        target: "stark-lab.sim",
        requestId: cyberRequestSeqRef.current,
        autoRun: false,
      };
    });
  }, []);

  const { time: clockTime, dateLabel } = formatHudClock(now);
  const greeting = getGreetingForHour(now.getHours());

  return (
    <div
      className="relative min-h-[100dvh] h-[100dvh] w-full hud-backdrop text-white flex flex-col overflow-hidden"
      data-app-state={orbState}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes("Files")) {
          e.preventDefault();
          if (!isDraggingImage) setIsDraggingImage(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingImage(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingImage(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith("image/")) {
          void handleSelectImage(file);
        }
      }}
    >
      {/* Subtle drop target overlay only while dragging an image over the viewport */}
      {isDraggingImage && (
        <div className="pointer-events-none fixed inset-4 z-50 border-2 border-dashed border-cyan-300/80 bg-cyan-950/35 backdrop-blur-xs rounded-2xl flex items-center justify-center">
          <p className="font-display text-lg tracking-[0.18em] uppercase text-cyan-100 hud-glow-text">
            Drop image or screenshot to analyze
          </p>
        </div>
      )}
      {/* Google Maps Platform demo-key quota exceeded banner */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Subtle atmospheric grid, circuit corners, orbital waves, and scan sweep */}
      <div className="pointer-events-none fixed inset-0 hud-grid" aria-hidden="true" />
      <CircuitBackdrop />
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden opacity-20"
        aria-hidden="true"
      >
        <div className="w-full h-36 bg-gradient-to-b from-transparent via-cyan-400/18 to-transparent animate-hud-scan" />
      </div>

      {/* Startup cinematic intro */}
      {showStartup && (
        <StartupSequence onComplete={handleStartupComplete} />
      )}

      {/* Top HUD Bar */}
      <TopBar
        online={online}
        configured={configured}
        clockTime={clockTime}
        dateLabel={dateLabel}
        messageCount={messages.length}
        historyOpen={historyOpen}
        mapOpen={Boolean(activeRouteRequest)}
        cyberOpen={Boolean(activeCyberRequest)}
        wakeWordActive={settings.wakeWordEnabled}
        onToggleHistory={() => setHistoryOpen((prev) => !prev)}
        onToggleMap={handleToggleMap}
        onToggleCyber={handleToggleCyber}
        onOpenSettings={() => setSettingsOpen(true)}
        onDisableWakeWord={() =>
          setSettings((prev) => ({ ...prev, wakeWordEnabled: false }))
        }
      />

      {/* Central Focus Stage: Holographic Route Map, Cyber Sandbox, OR Orb + Greeting / Active Conversation */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-2.5 sm:gap-4 px-2 py-1 overflow-y-auto hud-scrollbar">
        {activeRouteRequest ? (
          <RouteMapOverlay
            request={activeRouteRequest}
            onClose={() => setActiveRouteRequest(null)}
            onUpdateRequest={(next) => {
              routeRequestSeqRef.current = Math.max(routeRequestSeqRef.current + 1, next.requestId);
              setActiveRouteRequest({
                ...next,
                requestId: routeRequestSeqRef.current,
              });
            }}
            onVoiceAnnouncement={handleRouteVoiceAnnouncement}
          />
        ) : activeCyberRequest ? (
          <CyberSandboxOverlay
            request={activeCyberRequest}
            onClose={() => setActiveCyberRequest(null)}
            onVoiceAnnouncement={handleRouteVoiceAnnouncement}
          />
        ) : (
          <>
            <HolographicOrb
              state={orbState}
              audioLevelRef={audioLevelRef}
              compact={Boolean(pendingMemory)}
              onOrbClick={handleToggleVoice}
            />

            <GreetingAndTranscript
              greeting={greeting}
              orbState={orbState}
              messages={messages}
              liveDraftUser={liveDraftUser}
              liveDraftAssistant={liveDraftAssistant}
              showSubtitles={settings.showSubtitles}
              pendingMemory={pendingMemory}
              onApproveMemory={handleApproveMemory}
              onDismissMemory={() => setPendingMemory(null)}
              onReplaySpeech={(text) => void speakText(text)}
              onPreviewImage={setPreviewImageUrl}
            />
          </>
        )}
      </main>

      {/* Bottom Voice & Command Center */}
      <CommandCenter
        orbState={orbState}
        inputValue={inputValue}
        attachment={attachment}
        liveMode={settings.liveMode}
        isLiveConnected={isLiveConnected}
        audioLevelRef={audioLevelRef}
        recordingSeconds={recordingSeconds}
        onInputChange={setInputValue}
        onSubmit={() => void sendMessage()}
        onSelectImage={(file) => void handleSelectImage(file)}
        onClearAttachment={() => setAttachment(null)}
        onToggleVoice={handleToggleVoice}
      />

      {/* Collapsible Conversation Log & Long-Term Memory Drawer */}
      <HistoryDrawer
        open={historyOpen}
        messages={messages}
        memories={memories}
        onClose={() => setHistoryOpen(false)}
        onClear={handleClearMemory}
        onAddMemory={handleAddMemory}
        onDeleteMemory={handleDeleteMemory}
        onClearMemories={handleClearSavedMemories}
        onReplaySpeech={(text) => void speakText(text)}
        onPreviewImage={setPreviewImageUrl}
      />

      {/* Zoomable Image / Screenshot Preview Lightbox */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          onClick={() => setPreviewImageUrl(null)}
        >
          <img
            src={previewImageUrl}
            alt="Full uploaded preview"
            className="max-w-full max-h-[88vh] rounded-xl border border-cyan-400/45 shadow-[0_0_40px_rgba(0,229,255,0.22)] object-contain"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Settings Glass Modal */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        messageCount={messages.length}
        onClose={() => setSettingsOpen(false)}
        onChange={setSettings}
        onClearMemory={handleClearMemory}
        onReplayStartup={() => {
          welcomeSpokenRef.current = false;
          pendingWelcomeRef.current = false;
          setShowStartup(true);
        }}
        onPreviewVoice={(sampleText) => {
          unlockPlaybackAudio();
          void speakText(sampleText);
        }}
      />
    </div>
  );
}
