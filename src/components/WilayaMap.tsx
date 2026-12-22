import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, LocateFixed, Navigation } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getWilayaByCode } from '../data/wilayas';
import { useI18n } from '../i18n/I18nContext';
import {
  fetchRouteWithFallback,
  googleMapsNavUrl,
  wazeNavUrl,
  type RouteResult,
} from '../lib/geo';
import type { LatLng } from '../types';

interface WilayaMapProps {
  wilayaCode: string;
  restaurantLocation?: LatLng;
  restaurantLabel?: string;
  customerLocation?: LatLng;
  draggableCustomer?: boolean;
  onCustomerLocationChange?: (pos: LatLng) => void;
  driverLocation?: LatLng;
  showNavLinks?: boolean;
  heightClass?: string;
}

function makePinIcon(color: string, symbol: string) {
  return L.divIcon({
    className: 'talabati-pin-div',
    iconSize: [34, 34],
    iconAnchor: [17, 32],
    html: `<div style="width:34px;height:34px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);background:${color};border:2.5px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,.28);display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);color:#fff;font-size:13px;font-weight:700;line-height:1;">${symbol}</span></div>`,
  });
}

function makeDriverIcon() {
  return L.divIcon({
    className: 'talabati-driver-marker',
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    html: `<div style="width:38px;height:38px;border-radius:999px;background:#0F172A;border:3px solid #fff;box-shadow:0 6px 16px rgba(15,23,42,.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:15px;">▲</div>`,
  });
}

export function WilayaMap({
  wilayaCode,
  restaurantLocation,
  restaurantLabel,
  customerLocation,
  draggableCustomer = false,
  onCustomerLocationChange,
  driverLocation,
  showNavLinks = false,
  heightClass = 'h-64',
}: WilayaMapProps) {
  const { t, locale } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const restMarkerRef = useRef<L.Marker | null>(null);
  const custMarkerRef = useRef<L.Marker | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [gpsNotice, setGpsNotice] = useState('');

  const wilaya = getWilayaByCode(wilayaCode);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const center: [number, number] = customerLocation
      ? [customerLocation.lat, customerLocation.lng]
      : restaurantLocation
        ? [restaurantLocation.lat, restaurantLocation.lng]
        : [wilaya.lat, wilaya.lng];

    const map = L.map(containerRef.current, {
      center,
      zoom: 13,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      restMarkerRef.current = null;
      custMarkerRef.current = null;
      driverMarkerRef.current = null;
      routeLineRef.current = null;
    };
  }, []);

  // Re-center on Wilaya change if no fixed pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!customerLocation && !restaurantLocation) {
      map.setView([wilaya.lat, wilaya.lng], 13);
    }
  }, [wilaya.lat, wilaya.lng, customerLocation, restaurantLocation]);

  // Restaurant marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!restaurantLocation) {
      restMarkerRef.current?.remove();
      restMarkerRef.current = null;
      return;
    }
    const pos: [number, number] = [restaurantLocation.lat, restaurantLocation.lng];
    if (!restMarkerRef.current) {
      restMarkerRef.current = L.marker(pos, {
        icon: makePinIcon('#C81E2B', 'R'),
      }).addTo(map);
    } else {
      restMarkerRef.current.setLatLng(pos);
    }
    if (restaurantLabel) {
      restMarkerRef.current.bindTooltip(restaurantLabel, { direction: 'top' });
    }
  }, [restaurantLocation?.lat, restaurantLocation?.lng, restaurantLabel]);

  // Customer marker (optionally draggable)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!customerLocation) {
      custMarkerRef.current?.remove();
      custMarkerRef.current = null;
      return;
    }
    const pos: [number, number] = [customerLocation.lat, customerLocation.lng];
    if (!custMarkerRef.current) {
      const marker = L.marker(pos, {
        draggable: draggableCustomer,
        icon: makePinIcon('#006E3A', 'C'),
      }).addTo(map);

      if (draggableCustomer) {
        marker.on('dragend', () => {
          const ll = marker.getLatLng();
          onCustomerLocationChange?.({ lat: ll.lat, lng: ll.lng });
        });
      }
      custMarkerRef.current = marker;
    } else {
      custMarkerRef.current.setLatLng(pos);
    }
  }, [customerLocation?.lat, customerLocation?.lng, draggableCustomer]);

  // Live Driver marker (smooth CSS transform glide)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!driverLocation) {
      driverMarkerRef.current?.remove();
      driverMarkerRef.current = null;
      return;
    }
    const pos: [number, number] = [driverLocation.lat, driverLocation.lng];
    if (!driverMarkerRef.current) {
      driverMarkerRef.current = L.marker(pos, {
        icon: makeDriverIcon(),
        zIndexOffset: 500,
      }).addTo(map);
    } else {
      driverMarkerRef.current.setLatLng(pos);
    }
  }, [driverLocation?.lat, driverLocation?.lng]);

  // Route polyline & fit bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const from = driverLocation || restaurantLocation;
    const to = customerLocation;
    if (!from || !to) {
      routeLineRef.current?.remove();
      routeLineRef.current = null;
      setRoute(null);
      return;
    }

    let cancelled = false;
    fetchRouteWithFallback(from, to).then((result) => {
      if (cancelled || !mapRef.current) return;
      setRoute(result);
      if (routeLineRef.current) {
        routeLineRef.current.setLatLngs(result.points);
      } else {
        routeLineRef.current = L.polyline(result.points, {
          color: '#006E3A',
          weight: 4,
          opacity: 0.85,
          dashArray: result.source === 'fallback' ? '6 8' : undefined,
        }).addTo(mapRef.current);
      }
      const bounds = L.latLngBounds(result.points);
      if (restaurantLocation) {
        bounds.extend([restaurantLocation.lat, restaurantLocation.lng]);
      }
      mapRef.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    });

    return () => {
      cancelled = true;
    };
  }, [
    restaurantLocation?.lat,
    restaurantLocation?.lng,
    driverLocation?.lat,
    driverLocation?.lng,
    customerLocation?.lat,
    customerLocation?.lng,
  ]);

  const handleLocateMe = () => {
    setGpsNotice('');
    if (!navigator.geolocation) {
      setGpsNotice(t('wilaya.gpsDenied'));
      mapRef.current?.setView([wilaya.lat, wilaya.lng], 13);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        mapRef.current?.setView([next.lat, next.lng], 15);
        if (draggableCustomer) onCustomerLocationChange?.(next);
      },
      () => {
        setGpsNotice(t('wilaya.gpsDenied'));
        mapRef.current?.setView([wilaya.lat, wilaya.lng], 13);
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 10000 }
    );
  };

  const navDest = customerLocation || restaurantLocation;

  return (
    <div className="space-y-2">
      <div className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 ${heightClass}`}>
        <div ref={containerRef} className="h-full w-full" />

        {/* Top-left/right metadata bar (unboxed clean surface) */}
        <div className="pointer-events-none absolute left-3 right-3 top-3 z-[400] flex items-center justify-between gap-2">
          <div className="pointer-events-auto rounded-lg bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-sm tabular-nums">
            <span>
              {wilaya.code} · {locale === 'ar' ? wilaya.ar : wilaya.latin}
            </span>
            {route && (
              <>
                <span className="mx-1.5 text-slate-300">·</span>
                <span>
                  {route.distanceKm} {t('common.km')}
                </span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span className="text-[#006E3A]">
                  {route.etaMin} {t('common.minutes')}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleLocateMe}
            className="pointer-events-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white/95 px-3 text-xs font-semibold text-slate-800 shadow-sm hover:bg-white cursor-pointer"
            title={t('wilaya.locateMe')}
          >
            <LocateFixed className="h-4 w-4 text-[#006E3A]" />
            <span className="hidden sm:inline">{t('wilaya.locateMe')}</span>
          </button>
        </div>

        {draggableCustomer && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-[400] flex justify-center">
            <div className="rounded-lg bg-slate-900/85 px-3 py-1.5 text-[11px] font-medium text-white shadow-sm">
              {t('customer.dragPinHint')}
            </div>
          </div>
        )}
      </div>

      {gpsNotice && <p className="text-xs text-amber-700">{gpsNotice}</p>}

      {showNavLinks && navDest && (
        <div className="flex items-center gap-2">
          <a
            href={googleMapsNavUrl(navDest)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Navigation className="h-3.5 w-3.5 text-[#006E3A]" />
            <span>{t('customer.openMaps')}</span>
            <ExternalLink className="h-3 w-3 text-slate-400" />
          </a>
          <a
            href={wazeNavUrl(navDest)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Navigation className="h-3.5 w-3.5 text-[#006E3A]" />
            <span>{t('customer.openWaze')}</span>
            <ExternalLink className="h-3 w-3 text-slate-400" />
          </a>
        </div>
      )}
    </div>
  );
}
