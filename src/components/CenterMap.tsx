import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Link } from 'react-router-dom';
import { Users, Timer } from 'lucide-react';
import 'leaflet/dist/images/marker-icon.png';
import type { Recommendation } from '@/lib/recommend';

export type RankedRecommendation = Recommendation & { rank: number };

const WAIT_TONES = {
  low: '#0d9488',    // teal-600
  medium: '#d97706', // amber-600
  high: '#e11d48',   // rose-600
};

function pinIcon(waitMin: number, rank: number): L.DivIcon {
  const tone = waitMin < 15 ? WAIT_TONES.low : waitMin < 35 ? WAIT_TONES.medium : WAIT_TONES.high;
  return L.divIcon({
    className: 'queueless-pin',
    html:
      `<span style="position:absolute;inset:0;display:flex;align-items:center;justify-center;">` +
      `<span style="position:absolute;width:34px;height:34px;border-radius:9999px;background:${tone};opacity:.25;"></span>` +
      `<span style="position:relative;width:26px;height:26px;border-radius:9999px;background:${tone};color:#fff;` +
      `display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;` +
      `box-shadow:0 1px 4px rgba(0,0,0,.35);">${rank + 1}</span></span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

const userIcon = L.divIcon({
  className: 'queueless-pin',
  html:
    `<span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;">` +
    `<span style="position:absolute;width:36px;height:36px;border-radius:9999px;background:#0ea5e9;opacity:.2;"></span>` +
    `<span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#0284c7;border:3px solid #fff;` +
    `box-shadow:0 1px 4px rgba(0,0,0,.4);"></span></span>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

function FitBounds({ recos, userPos }: { recos: RankedRecommendation[]; userPos: { lat: number; lng: number } | null }) {
  const map = useMap();
  const points = useMemo(
    () => recos.map((r) => r.center).filter((c) => c.lat != null && c.lng != null)
      .map((c) => [c.lat as number, c.lng as number] as [number, number]),
    [recos]
  );
  useEffect(() => {
    if (points.length === 0) return;
    if (userPos) {
      map.fitBounds(L.latLngBounds([...points, [userPos.lat, userPos.lng]]), { padding: [40, 40] });
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40] });
    }
  }, [map, points, userPos]);
  return null;
}

/** Pan + open popup when a card in the ranked list is hovered/selected. */
function FocusMarker({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo([lat, lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
  }, [map, lat, lng]);
  return null;
}

export default function CenterMap({
  recos, userPos, focusId,
}: {
  recos: RankedRecommendation[];
  userPos: { lat: number; lng: number } | null;
  focusId: string | null;
}) {
  const located = recos.filter((r) => r.center.lat != null && r.center.lng != null);
  const focused = focusId ? located.find((r) => r.center.id === focusId) : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
      <MapContainer
        center={[39.78, -89.65]}
        zoom={12}
        scrollWheelZoom
        className="h-[380px] w-full"
        style={{ background: '#0f172a' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {located.map((r) => (
          <Marker
            key={r.center.id}
            position={[r.center.lat as number, r.center.lng as number]}
            icon={pinIcon(r.predictedWaitMin, r.rank)}
          >
            <Popup>
              <div style={{ minWidth: 180 }}>
                <p style={{ fontWeight: 600, margin: 0 }}>{r.center.name}</p>
                <p style={{ margin: '4px 0', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Timer size={12} /> ~{r.predictedWaitMin} min · <Users size={12} /> {r.waiting} waiting
                </p>
                <Link to={`/app/book/${r.center.id}`} style={{ color: '#0d9488', fontWeight: 500 }}>
                  Take a token here →
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
        {userPos && (
          <>
            <Marker position={[userPos.lat, userPos.lng]} icon={userIcon}>
              <Popup>You are here</Popup>
            </Marker>
            <Circle
              center={[userPos.lat, userPos.lng]}
              radius={800}
              pathOptions={{ color: '#0284c7', fillColor: '#0ea5e9', fillOpacity: 0.08, weight: 1 }}
            />
          </>
        )}
        {focused && focused.center.lat != null && focused.center.lng != null && (
          <FocusMarker lat={focused.center.lat} lng={focused.center.lng} />
        )}
        <FitBounds recos={recos} userPos={userPos} />
      </MapContainer>
    </div>
  );
}
