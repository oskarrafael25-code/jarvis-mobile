export type TravelModeOption = "DRIVING" | "WALKING" | "TRANSIT" | "BICYCLING";

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface MapRouteRequest {
  destination: string;
  origin?: string;
  travelMode: TravelModeOption;
  requestId: number;
}

export interface ResolvedRouteSummary {
  destinationName: string;
  destinationAddress: string;
  destinationLocation: LatLngPoint;
  originLabel: string;
  distanceMeters: number;
  durationMillis: number;
  etaClock: string;
  travelMode: TravelModeOption;
  directionsUrl: string;
  voiceSummary: string;
}

const EARTH_RADIUS_METERS = 6371000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function normalizeTravelMode(mode?: string): TravelModeOption {
  const upper = (mode || "").trim().toUpperCase();
  if (upper === "WALKING" || upper === "WALK") return "WALKING";
  if (upper === "TRANSIT" || upper === "PUBLIC_TRANSIT") return "TRANSIT";
  if (upper === "BICYCLING" || upper === "BICYCLE" || upper === "BIKE") return "BICYCLING";
  return "DRIVING";
}

export function travelModeLabel(mode: TravelModeOption): string {
  switch (mode) {
    case "WALKING":
      return "walking";
    case "TRANSIT":
      return "transit";
    case "BICYCLING":
      return "cycling";
    default:
      return "driving";
  }
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0 m";
  if (meters < 1000) {
    return `${Math.round(meters / 10) * 10 || Math.round(meters)} m`;
  }
  const km = meters / 1000;
  if (km >= 100) {
    return `${Math.round(km)} km`;
  }
  return `${km.toFixed(1)} km`;
}

export function formatDurationMillis(durationMillis: number): string {
  if (!Number.isFinite(durationMillis) || durationMillis <= 0) return "1 min";
  const totalMinutes = Math.max(1, Math.round(durationMillis / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (mins === 0) {
    return `${hours} hr`;
  }
  return `${hours} hr ${mins} min`;
}

export function formatEtaClock(durationMillis: number, now: Date = new Date()): string {
  const safeMs = Number.isFinite(durationMillis) && durationMillis > 0 ? durationMillis : 0;
  const arrival = new Date(now.getTime() + safeMs);
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(arrival);
}

export function buildRouteVoiceSummary(params: {
  destinationName: string;
  distanceMeters: number;
  durationMillis: number;
  travelMode: TravelModeOption;
  etaClock: string;
}): string {
  const distanceText = formatDistanceMeters(params.distanceMeters)
    .replace(" km", " kilometers")
    .replace(" m", " meters");
  const durationText = formatDurationMillis(params.durationMillis)
    .replace(" hr", " hour")
    .replace(" min", " minutes");
  const modePhrase =
    params.travelMode === "WALKING"
      ? "on foot"
      : params.travelMode === "TRANSIT"
      ? "by transit"
      : params.travelMode === "BICYCLING"
      ? "by bicycle"
      : "by car";
  return `Route locked to ${params.destinationName}, Sir. It is ${distanceText} away—estimated ${durationText} ${modePhrase}, arriving around ${params.etaClock}.`;
}

export function buildGoogleMapsDirectionsUrl(params: {
  destination: string | LatLngPoint;
  origin?: string | LatLngPoint;
  travelMode: TravelModeOption;
}): string {
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  const destStr =
    typeof params.destination === "string"
      ? params.destination
      : `${params.destination.lat},${params.destination.lng}`;
  url.searchParams.set("destination", destStr);
  if (params.origin) {
    const origStr =
      typeof params.origin === "string"
        ? params.origin
        : `${params.origin.lat},${params.origin.lng}`;
    url.searchParams.set("origin", origStr);
  }
  url.searchParams.set("travelmode", params.travelMode.toLowerCase());
  return url.toString();
}

export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function computeSegmentLengths(path: LatLngPoint[]): {
  cumulative: number[];
  total: number;
} {
  if (path.length === 0) return { cumulative: [], total: 0 };
  const cumulative: number[] = [0];
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += haversineDistanceMeters(path[i - 1], path[i]);
    cumulative.push(total);
  }
  return { cumulative, total };
}

export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

export function sliceAnimatedPath(
  path: LatLngPoint[],
  progress: number,
  precomputed?: { cumulative: number[]; total: number }
): { points: LatLngPoint[]; head: LatLngPoint | null } {
  if (path.length === 0) {
    return { points: [], head: null };
  }
  if (path.length === 1) {
    return { points: [path[0]], head: path[0] };
  }
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0) {
    return { points: [path[0]], head: path[0] };
  }
  if (clamped >= 1) {
    return { points: path.slice(), head: path[path.length - 1] };
  }

  const metrics = precomputed ?? computeSegmentLengths(path);
  if (metrics.total <= 0) {
    return { points: [path[0]], head: path[0] };
  }

  const targetDist = clamped * metrics.total;
  const points: LatLngPoint[] = [path[0]];

  for (let i = 1; i < path.length; i += 1) {
    const segStartDist = metrics.cumulative[i - 1];
    const segEndDist = metrics.cumulative[i];
    if (segEndDist < targetDist) {
      points.push(path[i]);
      continue;
    }
    const segLen = segEndDist - segStartDist;
    const ratio = segLen > 0 ? (targetDist - segStartDist) / segLen : 0;
    const interp: LatLngPoint = {
      lat: path[i - 1].lat + (path[i].lat - path[i - 1].lat) * ratio,
      lng: path[i - 1].lng + (path[i].lng - path[i - 1].lng) * ratio,
    };
    points.push(interp);
    return { points, head: interp };
  }

  return { points: path.slice(), head: path[path.length - 1] };
}

export function isMapsQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();
  if (
    lower.includes("resource_exhausted") ||
    lower.includes("over_query_limit") ||
    lower.includes("overquotamaperror") ||
    lower.includes("quotaexceedederror") ||
    lower.includes("quota exceeded") ||
    lower.includes("status 429")
  ) {
    return true;
  }
  if (err && typeof err === "object") {
    const rec = err as { status?: unknown; code?: unknown };
    if (rec.status === 429 || rec.code === 429 || rec.status === "RESOURCE_EXHAUSTED") {
      return true;
    }
  }
  return false;
}
