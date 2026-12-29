import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAppUiAction, parseDirectAppCommand } from "./commands";

test("parseDirectAppCommand handles bare and conversational map commands", () => {
  for (const phrase of [
    "map",
    "open map",
    "show map",
    "show me the map",
    "Jarvis, show me the map!",
    "please open the map now",
    "peta",
    "buka peta",
    "tunjukkan peta",
    "tampilkan peta dong",
    "where am i",
    "lokasi saya",
  ]) {
    const cmd = parseDirectAppCommand(phrase, "Sir");
    assert.ok(cmd, `Expected command for "${phrase}"`);
    assert.equal(cmd.kind, "ui");
    assert.equal(cmd.action, "open_map");
    assert.match(cmd.reply, /Sir/);
  }
});

test("parseDirectAppCommand extracts destination and travel mode for map routes", () => {
  const cmd1 = parseDirectAppCommand("show me the map of KLCC");
  assert.deepEqual(cmd1?.kind, "map_route");
  if (cmd1?.kind === "map_route") {
    assert.equal(cmd1.destination, "KLCC");
    assert.equal(cmd1.travelMode, "DRIVING");
  }

  const cmd2 = parseDirectAppCommand("open map to Monas walking");
  assert.equal(cmd2?.kind, "map_route");
  if (cmd2?.kind === "map_route") {
    assert.equal(cmd2.destination, "Monas");
    assert.equal(cmd2.travelMode, "WALKING");
  }

  const cmd3 = parseDirectAppCommand("buka peta ke Bandara Soekarno Hatta");
  assert.equal(cmd3?.kind, "map_route");
  if (cmd3?.kind === "map_route") {
    assert.equal(cmd3.destination, "Bandara Soekarno Hatta");
  }

  const cmd4 = parseDirectAppCommand("directions to Mid Valley by transit");
  assert.equal(cmd4?.kind, "map_route");
  if (cmd4?.kind === "map_route") {
    assert.equal(cmd4.destination, "Mid Valley");
    assert.equal(cmd4.travelMode, "TRANSIT");
  }
});

test("parseDirectAppCommand handles settings, history, sandbox, close, and clear commands", () => {
  assert.equal(parseDirectAppCommand("settings")?.kind, "ui");
  assert.equal(
    (parseDirectAppCommand("open settings") as { action?: string })?.action,
    "open_settings"
  );
  assert.equal(
    (parseDirectAppCommand("buka pengaturan") as { action?: string })?.action,
    "open_settings"
  );
  assert.equal(
    (parseDirectAppCommand("close map") as { action?: string })?.action,
    "close_map"
  );
  assert.equal(
    (parseDirectAppCommand("tutup peta") as { action?: string })?.action,
    "close_map"
  );
  assert.equal(
    (parseDirectAppCommand("show history") as { action?: string })?.action,
    "open_history"
  );
  assert.equal(
    (parseDirectAppCommand("buka riwayat") as { action?: string })?.action,
    "open_history"
  );
  assert.equal(
    (parseDirectAppCommand("open cyber sandbox") as { action?: string })?.action,
    "open_sandbox"
  );
  assert.equal(
    (parseDirectAppCommand("clear chat") as { action?: string })?.action,
    "clear_chat"
  );
  assert.equal(
    (parseDirectAppCommand("close all") as { action?: string })?.action,
    "go_home"
  );
});

test("parseDirectAppCommand avoids hijacking concept/coding questions", () => {
  for (const question of [
    "what is a map in JavaScript?",
    "explain how Google Maps works",
    "write a map function in Python",
    "how do settings work in React?",
    "apa itu peta digital?",
  ]) {
    assert.equal(parseDirectAppCommand(question), null, `Should not hijack "${question}"`);
  }
});

test("normalizeAppUiAction validates known actions only", () => {
  assert.equal(normalizeAppUiAction("open_map"), "open_map");
  assert.equal(normalizeAppUiAction(" OPEN_SETTINGS "), "open_settings");
  assert.equal(normalizeAppUiAction("hack_nasa"), null);
  assert.equal(normalizeAppUiAction(null), null);
});
