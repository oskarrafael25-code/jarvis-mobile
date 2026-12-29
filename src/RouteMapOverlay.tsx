import { useCallback, useEffect, useRef, useState } from "react";
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import {
  Bike,
  Car,
  Clock,
  ExternalLink,
  Footprints,
  LocateFixed,
  MapPin,
  Navigation,
  RotateCcw,
  Route as RouteIcon,
  Search,
  TrainFront,
  X,
} from "lucide-react";
import type {
  LatLngPoint,
  MapRouteRequest,
  ResolvedRouteSummary,
  TravelModeOption,
} from "../utils/maps";
import {
  buildGoogleMapsDirectionsUrl,
  buildRouteVoiceSummary,
  computeSegmentLengths,
  easeOutCubic,
  formatDistanceMeters,
  formatDurationMillis,
  formatEtaClock,
  isMapsQuotaError,
  sliceAnimatedPath,
} from "../utils/maps";

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || "";
const ANIMATION_DURATION_MS = 2400;

interface RouteMapOverlayProps {
  request: MapRouteRequest | null;
  onClose: () => void;
  onUpdateRequest: (next: MapRouteRequest) => void;
  onVoiceAnnouncement: (text: string) => void;
}

type PlaceSummary = {
  name: string;
  address: string;
  location: LatLngPoint;
};

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;
type SearchByTextPromise = ReturnType<typeof google.maps.places.Place.searchByText>;

function toLatLngPoint(raw: unknown): LatLngPoint | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { lat?: unknown; lng?: unknown };
  const lat = typeof obj.lat === "function" ? Number(obj.lat()) : Number(obj.lat);
  const lng = typeof obj.lng === "function" ? Number(obj.lng()) : Number(obj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function serializeEndpoint(ep: string | LatLngPoint | null | undefined): string {
  if (!ep) return "";
  if (typeof ep === "string") return ep.trim();
  return `${ep.lat.toFixed(6)},${ep.lng.toFixed(6)}`;
}

const TRAVEL_MODES: Array<{
  id: TravelModeOption;
  label: string;
  icon: typeof Car;
}> = [
  { id: "DRIVING", label: "Drive", icon: Car },
  { id: "WALKING", label: "Walk", icon: Footprints },
  { id: "TRANSIT", label: "Transit", icon: TrainFront },
  { id: "BICYCLING", label: "Bike", icon: Bike },
];

function HolographicRouteLayer({
  destinationQuery,
  originInput,
  gpsOrigin,
  travelMode,
  requestId,
  replayToken,
  onStatusChange,
  onRouteResolved,
  onPlaceOnlyResolved,
  onError,
  onProgressChange,
  onAnimationDone,
}: {
  destinationQuery: string;
  originInput: string;
  gpsOrigin: LatLngPoint | null;
  travelMode: TravelModeOption;
  requestId: number;
  replayToken: number;
  onStatusChange: (status: "idle" | "searching" | "routing" | "animating" | "locked" | "error") => void;
  onRouteResolved: (summary: ResolvedRouteSummary) => void;
  onPlaceOnlyResolved: (place: PlaceSummary) => void;
  onError: (msg: string) => void;
  onProgressChange: (pct: number) => void;
  onAnimationDone: () => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary("routes");
  const placesLib = useMapsLibrary("places");

  const basePolylineRef = useRef<google.maps.Polyline | null>(null);
  const glowPolylineRef = useRef<google.maps.Polyline | null>(null);
  const corePolylineRef = useRef<google.maps.Polyline | null>(null);
  const fullPathRef = useRef<LatLngPoint[]>([]);
  const pathMetricsRef = useRef<{ cumulative: number[]; total: number }>({
    cumulative: [],
    total: 0,
  });
  const animRafRef = useRef<number | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRouteRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const inFlightPlaceRef = useRef<{ key: string; promise: SearchByTextPromise } | null>(null);
  const lastReplayRef = useRef(0);
  const announcedRequestRef = useRef<string | null>(null);

  const [originMarker, setOriginMarker] = useState<LatLngPoint | null>(null);
  const [destMarker, setDestMarker] = useState<PlaceSummary | null>(null);
  const [beaconPos, setBeaconPos] = useState<LatLngPoint | null>(null);

  const callbacksRef = useRef({
    onStatusChange,
    onRouteResolved,
    onPlaceOnlyResolved,
    onError,
    onProgressChange,
    onAnimationDone,
  });
  callbacksRef.current = {
    onStatusChange,
    onRouteResolved,
    onPlaceOnlyResolved,
    onError,
    onProgressChange,
    onAnimationDone,
  };

  const stopAnimation = useCallback(() => {
    if (animRafRef.current !== null) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  const clearPolylines = useCallback(() => {
    stopAnimation();
    if (basePolylineRef.current) {
      basePolylineRef.current.setMap(null);
      basePolylineRef.current = null;
    }
    if (glowPolylineRef.current) {
      glowPolylineRef.current.setMap(null);
      glowPolylineRef.current = null;
    }
    if (corePolylineRef.current) {
      corePolylineRef.current.setMap(null);
      corePolylineRef.current = null;
    }
    setBeaconPos(null);
  }, [stopAnimation]);

  const startPolylineAnimation = useCallback(
    (targetMap: google.maps.Map, path: LatLngPoint[]) => {
      clearPolylines();
      if (path.length === 0) return;

      fullPathRef.current = path;
      const metrics = computeSegmentLengths(path);
      pathMetricsRef.current = metrics;

      basePolylineRef.current = new google.maps.Polyline({
        path,
        map: targetMap,
        strokeColor: "#0ea5e9",
        strokeOpacity: 0.28,
        strokeWeight: 4,
        geodesic: true,
        zIndex: 1,
      });

      glowPolylineRef.current = new google.maps.Polyline({
        path: [path[0]],
        map: targetMap,
        strokeColor: "#0088ff",
        strokeOpacity: 0.34,
        strokeWeight: 13,
        geodesic: true,
        zIndex: 2,
      });

      corePolylineRef.current = new google.maps.Polyline({
        path: [path[0]],
        map: targetMap,
        strokeColor: "#00e5ff",
        strokeOpacity: 1,
        strokeWeight: 4.5,
        geodesic: true,
        zIndex: 3,
      });

      setBeaconPos(path[0]);
      callbacksRef.current.onStatusChange("animating");
      callbacksRef.current.onProgressChange(0);

      const startedAt = performance.now();
      const tick = (now: number) => {
        const linear = Math.min(1, (now - startedAt) / ANIMATION_DURATION_MS);
        const eased = easeOutCubic(linear);
        const sliced = sliceAnimatedPath(fullPathRef.current, eased, pathMetricsRef.current);

        glowPolylineRef.current?.setPath(sliced.points);
        corePolylineRef.current?.setPath(sliced.points);
        if (sliced.head) {
          setBeaconPos(sliced.head);
        }
        callbacksRef.current.onProgressChange(Math.round(eased * 100));

        if (linear < 1) {
          animRafRef.current = window.requestAnimationFrame(tick);
        } else {
          animRafRef.current = null;
          callbacksRef.current.onStatusChange("locked");
          callbacksRef.current.onProgressChange(100);
          callbacksRef.current.onAnimationDone();
        }
      };

      animRafRef.current = window.requestAnimationFrame(tick);
    },
    [clearPolylines]
  );

  // Allow replaying animation without re-fetching Google Maps Routes API
  useEffect(() => {
    if (replayToken === lastReplayRef.current) return;
    lastReplayRef.current = replayToken;
    if (map && fullPathRef.current.length > 1) {
      startPolylineAnimation(map, fullPathRef.current);
    }
  }, [map, replayToken, startPolylineAnimation]);

  const originEndpoint: string | LatLngPoint | null = originInput.trim()
    ? originInput.trim()
    : gpsOrigin;
  const originKey = serializeEndpoint(originEndpoint);
  const destinationKey = destinationQuery.trim();

  useEffect(() => {
    if (!destinationKey) {
      clearPolylines();
      setOriginMarker(null);
      setDestMarker(null);
      callbacksRef.current.onStatusChange("idle");
      return;
    }

    if (!map || !routesLib || !placesLib) {
      return;
    }

    const requestKey = `${requestId}:${originKey}->${destinationKey}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;

    const run = async () => {
      try {
        callbacksRef.current.onStatusChange("searching");

        // Step 1: Resolve destination via Places API (New) Text Search
        const placeKey = `${requestId}:${destinationKey}`;
        let placePromise: SearchByTextPromise;
        if (inFlightPlaceRef.current?.key === placeKey) {
          placePromise = inFlightPlaceRef.current.promise;
        } else {
          placePromise = placesLib.Place.searchByText({
            textQuery: destinationKey,
            fields: ["displayName", "formattedAddress", "location", "viewport"],
            maxResultCount: 1,
          });
          inFlightPlaceRef.current = { key: placeKey, promise: placePromise };
        }

        const placeResult = await placePromise;
        if (cancelled) return;
        if (inFlightPlaceRef.current?.key === placeKey) {
          inFlightPlaceRef.current = null;
        }

        const topPlace = placeResult.places?.[0];
        const destPoint = toLatLngPoint(topPlace?.location);
        if (!topPlace || !destPoint) {
          lastFetchedKeyRef.current = requestKey;
          clearPolylines();
          setOriginMarker(null);
          setDestMarker(null);
          callbacksRef.current.onStatusChange("error");
          callbacksRef.current.onError(
            `Could not locate "${destinationKey}" on Google Maps. Try adding a city or landmark.`
          );
          return;
        }

        const placeSummary: PlaceSummary = {
          name: topPlace.displayName || destinationKey,
          address: topPlace.formattedAddress || destinationKey,
          location: destPoint,
        };
        setDestMarker(placeSummary);

        // If no origin yet (e.g. GPS pending or denied), center on destination first
        if (!originKey || !originEndpoint) {
          lastFetchedKeyRef.current = requestKey;
          clearPolylines();
          setOriginMarker(null);
          if (topPlace.viewport) {
            map.fitBounds(topPlace.viewport);
          } else {
            map.setCenter(destPoint);
            map.setZoom(15);
          }
          callbacksRef.current.onStatusChange("locked");
          callbacksRef.current.onPlaceOnlyResolved(placeSummary);
          return;
        }

        // Step 2: Compute real route via Routes library (Route.computeRoutes)
        callbacksRef.current.onStatusChange("routing");

        let routePromise: ComputeRoutesPromise;
        if (inFlightRouteRef.current?.key === requestKey) {
          routePromise = inFlightRouteRef.current.promise;
        } else {
          routePromise = routesLib.Route.computeRoutes({
            origin: originEndpoint,
            destination: destPoint,
            travelMode,
            fields: ["path", "distanceMeters", "durationMillis", "viewport"],
          });
          inFlightRouteRef.current = { key: requestKey, promise: routePromise };
        }

        const routeResponse = await routePromise;
        if (cancelled) return;
        if (inFlightRouteRef.current?.key === requestKey) {
          inFlightRouteRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const primaryRoute = routeResponse.routes?.[0];
        if (!primaryRoute) {
          clearPolylines();
          if (topPlace.viewport) {
            map.fitBounds(topPlace.viewport);
          } else {
            map.setCenter(destPoint);
            map.setZoom(15);
          }
          callbacksRef.current.onStatusChange("error");
          callbacksRef.current.onError(
            `No ${travelMode.toLowerCase()} route found to ${placeSummary.name}. Try switching travel mode.`
          );
          return;
        }

        const rawPath = (primaryRoute.path ?? [])
          .map(toLatLngPoint)
          .filter((p): p is LatLngPoint => p !== null);

        const resolvedOrigin =
          rawPath.length > 0
            ? rawPath[0]
            : typeof originEndpoint === "object"
            ? originEndpoint
            : null;
        setOriginMarker(resolvedOrigin);

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, {
            top: 64,
            right: 44,
            bottom: 40,
            left: 44,
          });
        } else if (rawPath.length > 0) {
          map.setCenter(rawPath[Math.floor(rawPath.length / 2)]);
        }

        const distanceMeters = primaryRoute.distanceMeters ?? 0;
        const durationMillis = primaryRoute.durationMillis ?? 0;
        const etaClock = formatEtaClock(durationMillis);
        const originLabel =
          typeof originEndpoint === "string" ? originEndpoint : "Current location";
        const directionsUrl = buildGoogleMapsDirectionsUrl({
          origin: originEndpoint,
          destination: destPoint,
          travelMode,
        });
        const voiceSummary = buildRouteVoiceSummary({
          destinationName: placeSummary.name,
          distanceMeters,
          durationMillis,
          travelMode,
          etaClock,
        });

        const summary: ResolvedRouteSummary = {
          destinationName: placeSummary.name,
          destinationAddress: placeSummary.address,
          destinationLocation: destPoint,
          originLabel,
          distanceMeters,
          durationMillis,
          etaClock,
          travelMode,
          directionsUrl,
          voiceSummary,
        };

        if (announcedRequestRef.current !== requestKey) {
          announcedRequestRef.current = requestKey;
          callbacksRef.current.onRouteResolved(summary);
        }

        if (rawPath.length > 1) {
          startPolylineAnimation(map, rawPath);
        } else {
          callbacksRef.current.onStatusChange("locked");
          callbacksRef.current.onProgressChange(100);
        }
      } catch (err) {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (inFlightPlaceRef.current?.key === `${requestId}:${destinationKey}`) {
          inFlightPlaceRef.current = null;
        }
        if (inFlightRouteRef.current?.key === requestKey) {
          inFlightRouteRef.current = null;
        }
        console.error("[RouteMapOverlay] Maps request failed:", err);
        if (isMapsQuotaError(err)) {
          window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
        }
        callbacksRef.current.onStatusChange("error");
        callbacksRef.current.onError(
          err instanceof Error
            ? err.message
            : "Unable to load route data right now."
        );
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [
    clearPolylines,
    destinationKey,
    map,
    originEndpoint,
    originKey,
    placesLib,
    requestId,
    routesLib,
    startPolylineAnimation,
    travelMode,
  ]);

  useEffect(() => {
    return () => {
      clearPolylines();
    };
  }, [clearPolylines]);

  return (
    <>
      {originMarker && (
        <AdvancedMarker position={originMarker} title="Starting point">
          <div className="relative flex items-center justify-center">
            <span className="absolute w-7 h-7 rounded-full bg-emerald-400/25 animate-ping" />
            <span className="relative w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white shadow-[0_0_12px_rgba(52,211,153,0.95)]" />
          </div>
        </AdvancedMarker>
      )}

      {destMarker && (
        <AdvancedMarker position={destMarker.location} title={destMarker.name}>
          <div className="relative flex flex-col items-center">
            <span className="w-8 h-8 rounded-full bg-cyan-950/90 border-2 border-cyan-300 flex items-center justify-center shadow-[0_0_18px_rgba(0,229,255,0.85)]">
              <MapPin className="w-4 h-4 text-cyan-200" />
            </span>
            <span className="w-2 h-2 rotate-45 -mt-1 bg-cyan-300 shadow-[0_0_10px_rgba(0,229,255,0.9)]" />
          </div>
        </AdvancedMarker>
      )}

      {beaconPos && (
        <AdvancedMarker position={beaconPos} zIndex={50} title="Route tracer">
          <div className="relative flex items-center justify-center pointer-events-none">
            <span className="absolute w-8 h-8 rounded-full bg-cyan-400/35 animate-ping" />
            <span className="relative w-3.5 h-3.5 rounded-full bg-white border-2 border-cyan-300 shadow-[0_0_16px_rgba(0,229,255,1)]" />
          </div>
        </AdvancedMarker>
      )}
    </>
  );
}

export function RouteMapOverlay({
  request,
  onClose,
  onUpdateRequest,
  onVoiceAnnouncement,
}: RouteMapOverlayProps) {
  const [gpsOrigin, setGpsOrigin] = useState<LatLngPoint | null>(null);
  const [gpsState, setGpsState] = useState<"idle" | "locating" | "ready" | "unavailable">("idle");
  const [originDraft, setOriginDraft] = useState(request?.origin || "");
  const [destDraft, setDestDraft] = useState(request?.destination || "");
  const [routeStatus, setRouteStatus] = useState<
    "idle" | "searching" | "routing" | "animating" | "locked" | "error"
  >("idle");
  const [summary, setSummary] = useState<ResolvedRouteSummary | null>(null);
  const [placeOnly, setPlaceOnly] = useState<PlaceSummary | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [animProgress, setAnimProgress] = useState(0);
  const [replayToken, setReplayToken] = useState(0);
  const announcedPlaceRef = useRef<number | null>(null);

  useEffect(() => {
    setOriginDraft(request?.origin || "");
    setDestDraft(request?.destination || "");
    setMapError(null);
    setSummary(null);
    setPlaceOnly(null);
    setAnimProgress(0);
  }, [request?.requestId, request?.destination, request?.origin]);

  const requestGps = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsState("unavailable");
      return;
    }
    setGpsState("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsOrigin({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setGpsState("ready");
      },
      () => {
        setGpsState("unavailable");
      },
      { enableHighAccuracy: false, timeout: 6500, maximumAge: 60000 }
    );
  }, []);

  // Automatically request current GPS location once when map opens without an explicit origin
  useEffect(() => {
    if (!request) return;
    if (!request.origin && gpsState === "idle") {
      requestGps();
    }
  }, [gpsState, request, requestGps]);

  const handleRouteResolved = useCallback(
    (resolved: ResolvedRouteSummary) => {
      setSummary(resolved);
      setPlaceOnly(null);
      setMapError(null);
      onVoiceAnnouncement(resolved.voiceSummary);
    },
    [onVoiceAnnouncement]
  );

  const handlePlaceOnlyResolved = useCallback(
    (place: PlaceSummary) => {
      setPlaceOnly(place);
      setMapError(null);
      if (request && announcedPlaceRef.current !== request.requestId && gpsState === "unavailable") {
        announcedPlaceRef.current = request.requestId;
        onVoiceAnnouncement(
          `I located ${place.name} at ${place.address}, Sir. Share or enter your starting point for live routing and ETA.`
        );
      }
    },
    [gpsState, onVoiceAnnouncement, request]
  );

  if (!request) return null;

  const statusText = (() => {
    if (routeStatus === "searching") return "Scanning place...";
    if (routeStatus === "routing") return "Computing route...";
    if (routeStatus === "animating") return `Plotting ${animProgress}%`;
    if (routeStatus === "locked") return summary ? "Route Locked" : "Location Found";
    if (routeStatus === "error") return "Route Alert";
    if (gpsState === "locating" && !request.origin) return "Acquiring GPS...";
    return "Standby";
  })();

  const handleModeSwitch = (mode: TravelModeOption) => {
    if (mode === request.travelMode) return;
    onUpdateRequest({
      ...request,
      travelMode: mode,
      requestId: request.requestId + 1,
    });
  };

  const handleApplyRouteForm = (e: React.FormEvent) => {
    e.preventDefault();
    const nextDest = destDraft.trim();
    if (!nextDest) return;
    const nextOrigin = originDraft.trim() || undefined;
    onUpdateRequest({
      destination: nextDest,
      ...(nextOrigin ? { origin: nextOrigin } : {}),
      travelMode: request.travelMode,
      requestId: request.requestId + 1,
    });
  };

  return (
    <section
      aria-label="Holographic Route Map"
      className="relative z-20 w-full max-w-4xl mx-auto px-3 sm:px-5 animate-hud-fade-up"
    >
      <div className="relative hud-glass hud-chamfer border border-cyan-400/40 overflow-hidden shadow-[0_18px_55px_rgba(0,0,0,0.68),0_0_28px_rgba(0,229,255,0.14)]">
        {/* Top Holographic Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 sm:px-5 py-2.5 border-b border-cyan-400/20 bg-slate-950/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 shrink-0 hud-chamfer-sm bg-cyan-500/15 border border-cyan-400/45 flex items-center justify-center">
              <Navigation className="w-3.5 h-3.5 text-cyan-300" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-display text-xs sm:text-sm font-semibold tracking-[0.14em] uppercase text-white truncate">
                  {summary?.destinationName || placeOnly?.name || request.destination || "Route Map"}
                </h2>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-mono tracking-wider uppercase text-cyan-300/90 shrink-0">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      routeStatus === "error"
                        ? "bg-rose-400"
                        : routeStatus === "animating"
                        ? "bg-cyan-300 animate-pulse"
                        : "bg-emerald-400"
                    }`}
                  />
                  {statusText}
                </span>
              </div>
              <p className="text-[11px] text-cyan-200/65 truncate">
                {summary?.destinationAddress ||
                  placeOnly?.address ||
                  (request.origin
                    ? `From ${request.origin}`
                    : gpsState === "ready"
                    ? "From your current GPS location"
                    : "Enter a destination or enable location")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {summary && (
              <button
                type="button"
                onClick={() => setReplayToken((t) => t + 1)}
                title="Replay route animation"
                aria-label="Replay route animation"
                className="w-8 h-8 hud-chamfer-sm border border-cyan-400/30 bg-slate-950/60 text-cyan-300 hover:text-white hover:border-cyan-300/70 hover:bg-cyan-500/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Close map and return to orb"
              aria-label="Close map and return to orb"
              className="w-8 h-8 hud-chamfer-sm border border-cyan-400/30 bg-slate-950/60 text-cyan-300 hover:text-white hover:border-rose-400/60 hover:bg-rose-500/15 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Manual Destination / Origin Bar */}
        <form
          onSubmit={handleApplyRouteForm}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 px-3 sm:px-4 py-2 border-b border-cyan-400/15 bg-slate-950/45"
        >
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <LocateFixed className="w-3.5 h-3.5 text-emerald-300/80 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={originDraft}
                onChange={(e) => setOriginDraft(e.target.value)}
                placeholder={
                  gpsState === "ready"
                    ? "Origin: Current GPS location"
                    : "Start location (optional or tap GPS)"
                }
                aria-label="Starting location"
                className="w-full h-8 pl-8 pr-2 text-xs bg-slate-900/75 border border-cyan-400/20 rounded-sm text-white placeholder:text-cyan-200/40 focus:outline-none focus:border-cyan-300/60"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setOriginDraft("");
                requestGps();
              }}
              title="Use my current GPS location"
              aria-label="Use my current GPS location"
              className="h-8 px-2.5 border border-cyan-400/25 bg-slate-900/70 text-cyan-300 hover:text-white hover:border-cyan-300/60 text-[11px] font-mono shrink-0 flex items-center gap-1 rounded-sm cursor-pointer"
            >
              <LocateFixed className="w-3 h-3" />
              GPS
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-cyan-300/80 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={destDraft}
                onChange={(e) => setDestDraft(e.target.value)}
                placeholder="Destination (e.g., Petronas Twin Towers)"
                aria-label="Destination"
                className="w-full h-8 pl-8 pr-2 text-xs bg-slate-900/75 border border-cyan-400/20 rounded-sm text-white placeholder:text-cyan-200/40 focus:outline-none focus:border-cyan-300/60"
              />
            </div>
            <button
              type="submit"
              className="h-8 px-3 border border-cyan-300/55 bg-cyan-500/20 hover:bg-cyan-400/30 text-cyan-100 text-[11px] font-display tracking-wider uppercase shrink-0 rounded-sm cursor-pointer transition-colors"
            >
              Route
            </button>
          </div>
        </form>

        {/* Map Viewport (Explicit height required per CF2) */}
        <div className="relative w-full h-[230px] sm:h-[310px] md:h-[350px] bg-slate-950">
          {!MAPS_API_KEY ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-2">
              <RouteIcon className="w-8 h-8 text-amber-300/80" />
              <p className="text-sm text-amber-200">
                Google Maps API key is not configured yet.
              </p>
              <p className="text-xs text-cyan-200/60 max-w-sm">
                Please enable Google Maps in the project setup panel and refresh to activate live routing.
              </p>
            </div>
          ) : (
            <APIProvider
              apiKey={MAPS_API_KEY}
              libraries={["routes", "places", "marker"]}
              language="en"
            >
              <GoogleMap
                defaultCenter={{ lat: 3.1579, lng: 101.7116 }}
                defaultZoom={12}
                mapId="DEMO_MAP_ID"
                colorScheme="DARK"
                gestureHandling="greedy"
                disableDefaultUI={true}
                zoomControl={true}
                internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                style={{ width: "100%", height: "100%" }}
              >
                <HolographicRouteLayer
                  destinationQuery={request.destination}
                  originInput={request.origin || ""}
                  gpsOrigin={gpsOrigin}
                  travelMode={request.travelMode}
                  requestId={request.requestId}
                  replayToken={replayToken}
                  onStatusChange={setRouteStatus}
                  onRouteResolved={handleRouteResolved}
                  onPlaceOnlyResolved={handlePlaceOnlyResolved}
                  onError={setMapError}
                  onProgressChange={setAnimProgress}
                  onAnimationDone={() => undefined}
                />
              </GoogleMap>
            </APIProvider>
          )}

          {/* Subtle holographic edge vignette (never covers map attribution) */}
          <div
            className="pointer-events-none absolute inset-0 shadow-[inset_0_0_40px_rgba(2,12,28,0.55)]"
            aria-hidden="true"
          />

          {/* Compact error readout overlay */}
          {mapError && (
            <div className="pointer-events-auto absolute top-2.5 left-2.5 right-2.5 bg-rose-950/90 border border-rose-400/50 text-rose-100 text-xs px-3 py-2 hud-chamfer-sm">
              {mapError}
            </div>
          )}
        </div>

        {/* Route reveal progress bar sitting cleanly outside the map attribution zone */}
        <div className="w-full h-[3px] bg-slate-900/75 overflow-hidden">
          {summary && (routeStatus === "animating" || routeStatus === "locked") && (
            <div
              className="h-full bg-gradient-to-r from-cyan-500 via-cyan-300 to-white shadow-[0_0_10px_rgba(0,229,255,0.9)] transition-[width] duration-75"
              style={{ width: `${animProgress}%` }}
            />
          )}
        </div>

        {/* Bottom ETA, Distance & Travel Mode Telemetry Bar */}
        <div className="px-3.5 sm:px-5 py-2.5 bg-slate-950/75 border-t border-cyan-400/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {/* Travel modes */}
          <div className="flex items-center gap-1 flex-wrap" role="group" aria-label="Travel mode">
            {TRAVEL_MODES.map(({ id, label, icon: Icon }) => {
              const active = request.travelMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleModeSwitch(id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono border transition-colors cursor-pointer hud-chamfer-sm ${
                    active
                      ? "border-cyan-300/80 bg-cyan-500/20 text-white shadow-[0_0_10px_rgba(0,229,255,0.2)]"
                      : "border-cyan-400/20 bg-slate-900/55 text-cyan-200/70 hover:text-white hover:border-cyan-300/45"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* ETA + Distance readout */}
          <div className="flex items-center justify-between sm:justify-end gap-4 min-w-0">
            {summary ? (
              <>
                <div className="flex items-center gap-4 tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-cyan-300 shrink-0" />
                    <div className="leading-tight">
                      <div className="font-display text-sm font-semibold text-white">
                        {formatDurationMillis(summary.durationMillis)}
                      </div>
                      <div className="text-[10px] font-mono text-cyan-300/80">
                        ETA {summary.etaClock}
                      </div>
                    </div>
                  </div>
                  <div className="h-6 w-px bg-cyan-400/20" aria-hidden="true" />
                  <div className="leading-tight">
                    <div className="font-display text-sm font-semibold text-cyan-100">
                      {formatDistanceMeters(summary.distanceMeters)}
                    </div>
                    <div className="text-[10px] font-mono text-cyan-200/60">
                      Distance
                    </div>
                  </div>
                </div>
                <a
                  href={summary.directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-cyan-400/35 bg-cyan-500/12 hover:bg-cyan-500/25 text-[11px] font-mono text-cyan-200 hover:text-white transition-colors hud-chamfer-sm shrink-0"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            ) : (
              <div className="text-[11px] font-mono text-cyan-200/65">
                {gpsState === "unavailable" && !request.origin
                  ? "Enter a start location above for ETA"
                  : routeStatus === "searching" || routeStatus === "routing"
                  ? "Calculating distance & ETA..."
                  : "Ask J.A.R.V.I.S. where any place is"}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
