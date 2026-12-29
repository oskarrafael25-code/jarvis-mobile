import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzePasswordStrength,
  buildSimulatedPorts,
  decodeHex,
  detectSandboxCommandIntent,
  encodeHex,
  formatCommandEcho,
  isLocalPasswordCommand,
  isSandboxCloseIntent,
  normalizeSandboxTarget,
  rot13,
  runCyberSandboxCommand,
  sha256Hex,
  utf8DecodeBase64,
  utf8EncodeBase64,
} from "./cyberSandbox";

test("normalizeSandboxTarget keeps fictional targets and sandboxes real-looking domains or IPs", () => {
  assert.deepEqual(normalizeSandboxTarget(""), {
    label: "stark-lab.sim",
    wasRealLike: false,
  });
  assert.deepEqual(normalizeSandboxTarget("alpha-node.sandbox"), {
    label: "alpha-node.sandbox",
    wasRealLike: false,
  });
  assert.deepEqual(normalizeSandboxTarget("https://example.com/admin"), {
    label: "sandbox:example-com.sim",
    wasRealLike: true,
  });
  assert.deepEqual(normalizeSandboxTarget("192.168.1.44"), {
    label: "sandbox:192-168-1-44.sim",
    wasRealLike: true,
  });
});

test("base64, hex, rot13, and sha256 helpers produce accurate deterministic outputs", () => {
  const b64 = utf8EncodeBase64("Hello J.A.R.V.I.S.!");
  assert.deepEqual(utf8DecodeBase64(b64), { ok: true, text: "Hello J.A.R.V.I.S.!" });
  assert.equal(utf8DecodeBase64("!!!invalid").ok, false);

  const hex = encodeHex("OK");
  assert.equal(hex, "4f 4b");
  assert.deepEqual(decodeHex(hex), { ok: true, text: "OK" });
  assert.equal(decodeHex("4f4").ok, false);

  assert.equal(rot13("Jarvis"), "Wneivf");
  assert.equal(rot13("Wneivf"), "Jarvis");

  // Standard NIST test vector for "abc"
  assert.equal(
    sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  );
});

test("analyzePasswordStrength rates weak vs strong passwords and detects common patterns", () => {
  const weak = analyzePasswordStrength("password1234");
  assert.equal(weak.checks.avoidsCommonPattern, false);
  assert.ok(weak.score < 45);

  const strong = analyzePasswordStrength("K9!vQ2#mL8$pR4@x");
  assert.equal(strong.checks.hasLower, true);
  assert.equal(strong.checks.hasUpper, true);
  assert.equal(strong.checks.hasDigit, true);
  assert.equal(strong.checks.hasSymbol, true);
  assert.equal(strong.checks.avoidsCommonPattern, true);
  assert.ok(strong.score >= 80);
});

test("formatCommandEcho masks password candidates so secrets are never displayed in logs", () => {
  assert.equal(isLocalPasswordCommand("password secret"), true);
  assert.equal(isLocalPasswordCommand("scan stark-lab"), false);
  const echoed = formatCommandEcho("password MySecretPass!99");
  assert.ok(!echoed.includes("MySecretPass"));
  assert.match(echoed, /password •+ \(15 chars\)/);
});

test("buildSimulatedPorts returns deterministic service profiles", () => {
  const a = buildSimulatedPorts("stark-lab.sim");
  const b = buildSimulatedPorts("stark-lab.sim");
  assert.deepEqual(a, b);
  assert.equal(a.length, 6);
});

test("runCyberSandboxCommand handles clear, exit, help, crypto, password, and animated drills", () => {
  assert.deepEqual(runCyberSandboxCommand("clear"), { type: "clear" });
  assert.deepEqual(runCyberSandboxCommand("exit"), { type: "exit" });

  const helpRes = runCyberSandboxCommand("help");
  assert.equal(helpRes.type, "immediate");

  const hashRes = runCyberSandboxCommand("hash abc");
  assert.equal(hashRes.type, "immediate");
  if (hashRes.type === "immediate") {
    assert.match(hashRes.lines[0].text, /ba7816bf8f01cfea/);
  }

  const scanRes = runCyberSandboxCommand("scan example.com");
  assert.equal(scanRes.type, "animated");
  if (scanRes.type === "animated") {
    assert.equal(scanRes.action, "scan");
    assert.equal(scanRes.targetLabel, "sandbox:example-com.sim");
    assert.ok(scanRes.lines.some((l) => l.kind === "warn" && l.text.includes("No real traffic sent")));
  }

  const breachRes = runCyberSandboxCommand("breach alpha-node.sandbox");
  assert.equal(breachRes.type, "animated");
  if (breachRes.type === "animated") {
    assert.equal(breachRes.action, "breach");
    assert.ok(breachRes.lines.some((l) => l.kind === "defense"));
  }

  const badRes = runCyberSandboxCommand("foobar");
  assert.equal(badRes.type, "immediate");
  if (badRes.type === "immediate") {
    assert.equal(badRes.lines[0].kind, "error");
  }
});

test("detectSandboxCommandIntent only triggers on explicit commands and never on normal chat", () => {
  assert.deepEqual(detectSandboxCommandIntent("start hacking mode"), {
    action: "breach",
    target: "stark-lab.sim",
  });
  assert.deepEqual(detectSandboxCommandIntent("hack example.com"), {
    action: "breach",
    target: "sandbox:example-com.sim",
  });
  assert.deepEqual(detectSandboxCommandIntent("run a simulated security scan on vault-demo.lab"), {
    action: "scan",
    target: "vault-demo.lab",
  });
  assert.deepEqual(detectSandboxCommandIntent("run a security audit on gateway-01.local"), {
    action: "defend",
    target: "gateway-01.local",
  });
  assert.equal(detectSandboxCommandIntent("What is the weather in Tokyo?"), null);
  assert.equal(detectSandboxCommandIntent("Show me the route to KLCC"), null);
  assert.equal(detectSandboxCommandIntent("close hacking mode"), null);
  assert.equal(isSandboxCloseIntent("close hacking mode"), true);
  assert.equal(isSandboxCloseIntent("exit cyber sandbox"), true);
  assert.equal(isSandboxCloseIntent("hello jarvis"), false);
});
