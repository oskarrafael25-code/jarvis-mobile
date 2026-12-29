import test from "node:test";
import assert from "node:assert/strict";
import {
  base64PcmToFloat32,
  computeRmsLevel,
  downsampleFloat32,
  float32ToInt16,
  int16ToFloat32,
  pcmFloat32ToBase64,
} from "./audio";

test("float32ToInt16 clamps and converts audio range accurately", () => {
  const input = new Float32Array([-1.5, -1, 0, 0.5, 1, 2]);
  const int16 = float32ToInt16(input);
  assert.equal(int16[0], -32768);
  assert.equal(int16[1], -32768);
  assert.equal(int16[2], 0);
  assert.ok(Math.abs(int16[3] - 16384) <= 1);
  assert.equal(int16[4], 32767);
  assert.equal(int16[5], 32767);
});

test("pcmFloat32ToBase64 round-trips through base64PcmToFloat32", () => {
  const original = new Float32Array([0, 0.25, -0.5, 0.75, -0.2]);
  const encoded = pcmFloat32ToBase64(original);
  const decoded = base64PcmToFloat32(encoded);
  assert.equal(decoded.length, original.length);
  for (let i = 0; i < original.length; i += 1) {
    assert.ok(Math.abs(decoded[i] - original[i]) < 0.001);
  }
});

test("int16ToFloat32 normalizes correctly", () => {
  const out = int16ToFloat32(new Int16Array([-32768, 0, 16384]));
  assert.equal(out[0], -1);
  assert.equal(out[1], 0);
  assert.equal(out[2], 0.5);
});

test("computeRmsLevel returns bounded RMS energy", () => {
  assert.equal(computeRmsLevel(new Float32Array([])), 0);
  assert.equal(computeRmsLevel(new Float32Array([0, 0, 0])), 0);
  const half = computeRmsLevel(new Float32Array([0.5, -0.5, 0.5, -0.5]));
  assert.ok(Math.abs(half - 0.5) < 0.001);
  assert.equal(computeRmsLevel(new Float32Array([2, -2])), 1);
});

test("downsampleFloat32 converts 48kHz to 16kHz cleanly", () => {
  const input = new Float32Array([0.3, 0.3, 0.3, -0.6, -0.6, -0.6]);
  const down = downsampleFloat32(input, 48000, 16000);
  assert.equal(down.length, 2);
  assert.ok(Math.abs(down[0] - 0.3) < 0.001);
  assert.ok(Math.abs(down[1] - -0.6) < 0.001);
  assert.equal(downsampleFloat32(input, 16000, 16000), input);
});
