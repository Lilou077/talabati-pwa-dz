import type { LatLng } from '../types';

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinDLng * sinDLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function estimateEtaMinutes(distanceKm: number, prepMin = 0): number {
  // Average urban Algerian scooter/car speed ~24 km/h
  const travelMin = Math.max(4, Math.round((distanceKm / 24) * 60));
  return travelMin + prepMin;
}

export interface RouteResult {
  points: [number, number][];
  distanceKm: number;
  etaMin: number;
  source: 'osrm' | 'fallback';
}

const routeCache = new Map<string, RouteResult>();

export async function fetchRouteWithFallback(
  from: LatLng,
  to: LatLng
): Promise<RouteResult> {
  const key = `${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;
  const cached = routeCache.get(key);
  if (cached) return cached;

  const fallbackDist = haversineKm(from, to);
  const fallback: RouteResult = {
    points: [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ],
    distanceKm: Number(fallbackDist.toFixed(2)),
    etaMin: estimateEtaMinutes(fallbackDist),
    source: 'fallback',
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return fallback;
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) return fallback;
    const json = await res.json();
    const route = json?.routes?.[0];
    if (!route?.geometry?.coordinates?.length) return fallback;

    const points: [number, number][] = route.geometry.coordinates.map(
      ([lng, lat]: [number, number]) => [lat, lng]
    );
    const distanceKm = Number(((route.distance || 0) / 1000).toFixed(2));
    const etaMin = Math.max(3, Math.round((route.duration || 0) / 60));
    const result: RouteResult = { points, distanceKm, etaMin, source: 'osrm' };
    routeCache.set(key, result);
    return result;
  } catch {
    return fallback;
  }
}

export function googleMapsNavUrl(dest: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}`;
}

export function wazeNavUrl(dest: LatLng): string {
  return `https://waze.com/ul?ll=${dest.lat},${dest.lng}&navigate=yes`;
}

export function shouldSendLocationUpdate(
  prev: { lat: number; lng: number; ts: number } | null,
  next: LatLng,
  accuracyMeters: number | null,
  nowMs = Date.now()
): boolean {
  if (accuracyMeters !== null && accuracyMeters > 120) return false;
  if (!prev) return true;
  const elapsedMs = nowMs - prev.ts;
  const movedMeters = haversineKm(prev, next) * 1000;
  return elapsedMs >= 4500 || movedMeters >= 15;
}
