import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildGoogleMapsDirectionsUrl,
  buildRouteVoiceSummary,
  computeSegmentLengths,
  easeOutCubic,
  formatDistanceMeters,
  formatDurationMillis,
  formatEtaClock,
  isMapsQuotaError,
  normalizeTravelMode,
  sliceAnimatedPath,
} from "./maps.ts";

describe("maps helpers", () => {
  it("normalizes travel modes cleanly", () => {
    assert.equal(normalizeTravelMode("walk"), "WALKING");
    assert.equal(normalizeTravelMode("TRANSIT"), "TRANSIT");
    assert.equal(normalizeTravelMode("bike"), "BICYCLING");
    assert.equal(normalizeTravelMode("unknown"), "DRIVING");
    assert.equal(normalizeTravelMode(undefined), "DRIVING");
  });

  it("formats distances in meters and kilometers", () => {
    assert.equal(formatDistanceMeters(0), "0 m");
    assert.equal(formatDistanceMeters(453), "450 m");
    assert.equal(formatDistanceMeters(12400), "12.4 km");
    assert.equal(formatDistanceMeters(142600), "143 km");
  });

  it("formats durations into minutes and hours", () => {
    assert.equal(formatDurationMillis(15_000), "1 min");
    assert.equal(formatDurationMillis(18 * 60_000), "18 min");
    assert.equal(formatDurationMillis(60 * 60_000), "1 hr");
    assert.equal(formatDurationMillis(75 * 60_000), "1 hr 15 min");
  });

  it("formats arrival ETA clock and spoken summary", () => {
    const base = new Date("2026-12-27T10:00:00");
    const eta = formatEtaClock(25 * 60_000, base);
    assert.match(eta, /10:25/);
    const speech = buildRouteVoiceSummary({
      destinationName: "Petronas Twin Towers",
      distanceMeters: 8400,
      durationMillis: 17 * 60_000,
      travelMode: "DRIVING",
      etaClock: eta,
    });
    assert.match(speech, /Petronas Twin Towers/);
    assert.match(speech, /8\.4 kilometers/);
    assert.match(speech, /17 minutes/);
    assert.match(speech, /by car/);
  });

  it("builds valid Google Maps directions links", () => {
    const url = buildGoogleMapsDirectionsUrl({
      origin: { lat: 3.139, lng: 101.6869 },
      destination: "Petronas Twin Towers",
      travelMode: "WALKING",
    });
    assert.match(url, /^https:\/\/www\.google\.com\/maps\/dir\//);
    assert.match(url, /travelmode=walking/);
    assert.match(url, /destination=Petronas\+Twin\+Towers/);
    assert.match(url, /origin=3\.139%2C101\.6869/);
  });

  it("slices animated route path smoothly by arc length", () => {
    const path = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 1 },
      { lat: 0, lng: 2 },
    ];
    const metrics = computeSegmentLengths(path);
    assert.ok(metrics.total > 200_000);

    const start = sliceAnimatedPath(path, 0, metrics);
    assert.equal(start.points.length, 1);
    assert.deepEqual(start.head, path[0]);

    const mid = sliceAnimatedPath(path, 0.25, metrics);
    assert.equal(mid.points.length, 2);
    assert.ok(Math.abs((mid.head?.lng ?? 0) - 0.5) < 0.01);

    const end = sliceAnimatedPath(path, 1, metrics);
    assert.equal(end.points.length, 3);
    assert.deepEqual(end.head, path[2]);

    assert.equal(easeOutCubic(0), 0);
    assert.equal(easeOutCubic(1), 1);
    assert.ok(easeOutCubic(0.5) > 0.5);
  });

  it("detects Google Maps quota exhaustion errors without false positives", () => {
    assert.equal(isMapsQuotaError(new Error("RESOURCE_EXHAUSTED: quota exceeded")), true);
    assert.equal(isMapsQuotaError({ status: 429 }), true);
    assert.equal(isMapsQuotaError("OVER_QUERY_LIMIT"), true);
    assert.equal(isMapsQuotaError(new Error("Zero results found")), false);
    assert.equal(isMapsQuotaError(new Error("Network offline")), false);
  });
});
