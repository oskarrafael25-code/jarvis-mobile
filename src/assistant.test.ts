import test from "node:test";
import assert from "node:assert/strict";
import {
  buildConversationHistoryPayload,
  detectSpeechLanguageCode,
  extractWakeCommand,
  formatHudClock,
  getGreetingForHour,
  getOrbStatusLabel,
  isValidUserLocation,
  parseDataUrl,
  shouldAutoListen,
  shouldSkipStartup,
  validateImageFile,
} from "./assistant";
import {
  formatDetectedVoiceLabel,
  getBrowserSpeechTuning,
  scoreBritishAssistantVoice,
  selectBestBrowserVoice,
} from "./voiceFx";

test("getGreetingForHour returns local-time appropriate greetings", () => {
  assert.equal(getGreetingForHour(6), "Good morning");
  assert.equal(getGreetingForHour(11), "Good morning");
  assert.equal(getGreetingForHour(12), "Good afternoon");
  assert.equal(getGreetingForHour(16), "Good afternoon");
  assert.equal(getGreetingForHour(17), "Good evening");
  assert.equal(getGreetingForHour(23), "Good evening");
  assert.equal(getGreetingForHour(2), "Good evening");
});

test("formatHudClock produces formatted time, date, and context string", () => {
  const sample = new Date("2026-12-28T19:45:12");
  const formatted = formatHudClock(sample);
  assert.match(formatted.time, /19:45:12/);
  assert.match(formatted.dateLabel, /Dec 28, 2026/);
  assert.ok(formatted.isoContext.length > 10);
});

test("validateImageFile accepts valid formats and rejects invalid or oversized files", () => {
  assert.deepEqual(
    validateImageFile({ name: "photo.png", type: "image/png", size: 2048 }),
    { ok: true }
  );
  const badType = validateImageFile({
    name: "doc.pdf",
    type: "application/pdf",
    size: 2048,
  });
  assert.equal(badType.ok, false);
  const tooLarge = validateImageFile({
    name: "huge.jpg",
    type: "image/jpeg",
    size: 15 * 1024 * 1024,
  });
  assert.equal(tooLarge.ok, false);
});

test("parseDataUrl extracts mime type and base64 body", () => {
  const parsed = parseDataUrl("data:image/webp;base64,QUJDRA==");
  assert.deepEqual(parsed, { mimeType: "image/webp", data: "QUJDRA==" });
  assert.equal(parseDataUrl("invalid"), null);
});

test("buildConversationHistoryPayload filters errors and caps turn count", () => {
  const payload = buildConversationHistoryPayload(
    [
      { id: "1", role: "user", text: "Hello", timestamp: "t1" },
      { id: "2", role: "error", text: "Boom", timestamp: "t2" },
      { id: "3", role: "assistant", text: "Good evening, Sir.", timestamp: "t3" },
    ],
    2
  );
  assert.equal(payload.length, 2);
  assert.equal(payload[0].role, "user");
  assert.equal(payload[1].role, "assistant");
});

test("getOrbStatusLabel maps all orb states cleanly", () => {
  assert.equal(getOrbStatusLabel("idle"), "Standby");
  assert.equal(getOrbStatusLabel("listening"), "Listening");
  assert.equal(getOrbStatusLabel("thinking"), "Processing");
  assert.equal(getOrbStatusLabel("speaking"), "Speaking");
  assert.equal(getOrbStatusLabel("error"), "Attention Required");
});

test("shouldSkipStartup detects autostart=1 query parameter", () => {
  assert.equal(shouldSkipStartup("?autostart=1"), true);
  assert.equal(shouldSkipStartup("?foo=bar&autostart=1"), true);
  assert.equal(shouldSkipStartup("?autostart=0"), false);
  assert.equal(shouldSkipStartup(""), false);
});

test("shouldAutoListen detects listen=1 query parameter", () => {
  assert.equal(shouldAutoListen("?listen=1"), true);
  assert.equal(shouldAutoListen("?autostart=1&listen=1"), true);
  assert.equal(shouldAutoListen("?listen=0"), false);
  assert.equal(shouldAutoListen("?autostart=1"), false);
  assert.equal(shouldAutoListen(""), false);
});

test("extractWakeCommand detects Hello Jarvis and optional inline command", () => {
  assert.deepEqual(extractWakeCommand("Hello Jarvis"), {
    triggered: true,
    command: "",
  });
  assert.deepEqual(extractWakeCommand("Hey J.A.R.V.I.S., what time is it?"), {
    triggered: true,
    command: "what time is it?",
  });
  assert.deepEqual(extractWakeCommand("Wait, okay jarvis turn on focus mode"), {
    triggered: true,
    command: "turn on focus mode",
  });
  assert.deepEqual(extractWakeCommand("What is the weather today"), {
    triggered: false,
    command: "",
  });
});

test("detectSpeechLanguageCode detects non-English scripts and Malay/Indonesian phrases", () => {
  assert.equal(detectSpeechLanguageCode("你好，今天怎么样？"), "zh-CN");
  assert.equal(detectSpeechLanguageCode("こんにちは、元気ですか？"), "ja-JP");
  assert.equal(detectSpeechLanguageCode("안녕하세요"), "ko-KR");
  assert.equal(detectSpeechLanguageCode("வணக்கம்"), "ta-MY");
  assert.equal(detectSpeechLanguageCode("Apa khabar tuan, boleh saya bantu?"), "ms-MY");
  assert.equal(detectSpeechLanguageCode("All systems are online."), undefined);
});

test("selectBestBrowserVoice prefers British male for English and matching locale for non-English", () => {
  const sampleVoices = [
    { name: "Samantha", lang: "en-US" },
    { name: "Google UK English Male", lang: "en-GB" },
    { name: "Mei-Jia", lang: "zh-TW" },
    { name: "Tingting", lang: "zh-CN" },
  ];
  assert.equal(selectBestBrowserVoice(sampleVoices, "en-US")?.name, "Google UK English Male");
  assert.equal(selectBestBrowserVoice(sampleVoices, undefined)?.name, "Google UK English Male");
  assert.equal(selectBestBrowserVoice(sampleVoices, "zh-CN")?.name, "Tingting");
  assert.equal(selectBestBrowserVoice(sampleVoices, "ms-MY"), undefined);
});

test("selectBestBrowserVoice chooses natural British male over robotic, novelty, female, and default voices", () => {
  const voices = [
    { name: "eSpeak English (en-GB)", lang: "en-GB", default: true },
    { name: "Fred", lang: "en-US", default: false },
    { name: "Microsoft Libby Online (Natural) - English (United Kingdom)", lang: "en-GB" },
    { name: "Microsoft Ryan Online (Natural) - English (United Kingdom)", lang: "en-GB" },
    { name: "Zarvox", lang: "en-US" },
    { name: "Daniel (Compact)", lang: "en-GB" },
  ];
  const best = selectBestBrowserVoice(voices, "en-GB");
  assert.equal(best?.name, "Microsoft Ryan Online (Natural) - English (United Kingdom)");
  assert.ok(scoreBritishAssistantVoice(voices[3]) > scoreBritishAssistantVoice(voices[2]));
  assert.ok(scoreBritishAssistantVoice(voices[3]) > scoreBritishAssistantVoice(voices[0]));
  assert.ok(scoreBritishAssistantVoice(voices[3]) > scoreBritishAssistantVoice(voices[5]));

  const neuralTuning = getBrowserSpeechTuning(best, "en-GB");
  assert.equal(neuralTuning.rate, 0.94);
  assert.equal(neuralTuning.pitch, 0.91);

  const fallbackTuning = getBrowserSpeechTuning({ name: "Daniel", lang: "en-GB" }, "en-GB");
  assert.equal(fallbackTuning.rate, 0.92);
  assert.equal(fallbackTuning.pitch, 0.86);

  assert.equal(
    formatDetectedVoiceLabel({ name: "Google UK English Male", lang: "en-GB" }),
    "Google UK English Male (en-GB)"
  );
  assert.equal(formatDetectedVoiceLabel(undefined), "No British English voice detected yet");
});

test("isValidUserLocation validates geographic coordinate bounds", () => {
  assert.equal(isValidUserLocation({ lat: 3.0738, lng: 101.6074, accuracy: 25 }), true);
  assert.equal(isValidUserLocation({ lat: 95, lng: 101 }), false);
  assert.equal(isValidUserLocation({ lat: 3, lng: -190 }), false);
  assert.equal(isValidUserLocation({ lat: Number.NaN, lng: 101 }), false);
  assert.equal(isValidUserLocation(null), false);
});



