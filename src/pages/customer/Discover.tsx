import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, MapPin, Stethoscope, Landmark, FlaskConical, UtensilsCrossed,
  Headset, Building2, Clock, ChevronRight, Sparkles, Users, Monitor,
  Navigation, Timer, Trophy, ShieldCheck,
} from 'lucide-react';
import { Card, Loading, ErrorState, EmptyState } from '@/components/ui';
import CenterMap from '@/components/CenterMap';
import { getCenters, getCounters, getTokens } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { trainFromHistory, predictToken } from '@/lib/ml/predictor';
import { recommend } from '@/lib/recommend';
import type { Recommendation } from '@/lib/recommend';
import type { ServiceCenter, CenterType, ServiceCategory, Counter } from '@/lib/types';
import type { TrainedModel } from '@/lib/ml/predictor';

const typeIcons: Record<CenterType, typeof Building2> = {
  hospital: Stethoscope,
  bank: Landmark,
  government: Building2,
  laboratory: FlaskConical,
  restaurant: UtensilsCrossed,
  service: Headset,
};

export default function Discover() {
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [services, setServices] = useState<ServiceCategory[]>([]);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [tokens, setTokens] = useState<Awaited<ReturnType<typeof getTokens>>>([]);
  const [model, setModel] = useState<TrainedModel | null>(null);
  const [query, setQuery] = useState('');
  const [selectedService, setSelectedService] = useState<string>('all');
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locDenied, setLocDenied] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [cs, svcs, ctrs, tks, trained] = await Promise.all([
          getCenters(),
          allServices(),
          getCounters(),
          getTokens({ limit: 900 }),
          trainFromHistory(),
        ]);
        setCenters(cs);
        setServices(svcs);
        setCounters(ctrs);
        setTokens(tks);
        setModel(trained);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load centers');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  function requestLocation() {
    if (!('geolocation' in navigator)) { setLocDenied(true); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setLocDenied(false); },
      () => setLocDenied(true),
      { timeout: 8000 }
    );
  }

  useEffect(() => { requestLocation(); }, []);

  const serviceNames = useMemo(
    () => Array.from(new Set(services.map((s) => s.name))).sort(),
    [services]
  );

  const recoFor = useMemo(() => {
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const todays = tokens.filter((t) => new Date(t.created_at) >= midnight);
    return (serviceName: string): Recommendation[] | null => {
      if (!model) return null;
      const matching = serviceName === 'all'
        ? services
        : services.filter((s) => s.name === serviceName);
      const eligibleCenters = centers.filter((c) =>
        matching.some((s) => s.center_id === c.id)
      );
      return recommend({
        centers: eligibleCenters,
        services: matching,
        tokens: todays,
        counters,
        userPos,
        predict: (input) => predictToken(model, input),
      });
    };
  }, [centers, services, counters, tokens, model, userPos]);

  const reco = useMemo(() => recoFor(selectedService), [recoFor, selectedService]);

  const filtered = useMemo(() => {
    if (!reco) return [];
    const q = query.trim().toLowerCase();
    if (!q) return reco;
    return reco.filter((r) =>
      r.center.name.toLowerCase().includes(q) ||
      r.center.city.toLowerCase().includes(q) ||
      r.center.type.includes(q)
    );
  }, [reco, query]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  const best = filtered[0];

  const ranked = filtered.map((r, i) => ({ ...r, rank: i }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <Sparkles className="h-6 w-6 text-teal-600" /> Smart Recommendations
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Centers ranked by predicted wait, distance and counter capacity — updated live.
          </p>
        </div>
        {userPos ? (
          <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" /> Using your location
          </span>
        ) : locDenied ? (
          <button onClick={requestLocation} className="flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-300">
            <Navigation className="h-3.5 w-3.5" /> Enable location for accurate distance
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, city or type…"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>
        <select
          value={selectedService}
          onChange={(e) => setSelectedService(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-teal-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          <option value="all">All services</option>
          {serviceNames.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </div>

      {!reco || reco.length === 0 ? (
        <EmptyState
          icon={<Search className="h-7 w-7" />}
          title={selectedService === 'all' ? 'No centers match' : 'No center offers this service'}
          body={selectedService === 'all'
            ? 'Try a different search term or clear the filter.'
            : 'Pick another service — new options will be ranked instantly.'}
        />
      ) : (
        <>
          {best && (
            <Card className="border-teal-200 bg-gradient-to-br from-teal-50 to-emerald-50 p-6 dark:border-teal-800 dark:from-teal-950/60 dark:to-emerald-950/40">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-widest text-teal-700 dark:text-teal-300">
                    <Trophy className="h-3.5 w-3.5" /> Best choice now
                  </p>
                  <h2 className="mt-2 text-xl font-semibold text-slate-900 dark:text-white">{best.center.name}</h2>
                  <p className="mt-1 flex items-center gap-1 text-sm text-slate-500">
                    <MapPin className="h-3.5 w-3.5" /> {best.center.address}, {best.center.city}
                    {best.distanceKm != null && ` · ${best.distanceKm.toFixed(1)} km`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-3xl font-semibold text-teal-600 dark:text-teal-400">~{best.predictedWaitMin} min</p>
                  <p className="text-xs text-slate-500">predicted wait</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {best.reasons.map((r) => (
                  <span key={r} className="rounded-full bg-white px-2.5 py-1 text-xs text-slate-600 shadow-sm dark:bg-slate-900 dark:text-slate-300">{r}</span>
                ))}
              </div>
              <Link
                to={`/app/book/${best.center.id}`}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-teal-700"
              >
                Take a token here <ChevronRight className="h-4 w-4" />
              </Link>
            </Card>
          )}

          {ranked.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-medium uppercase tracking-widest text-slate-400">
                  <MapPin className="h-4 w-4" /> On the map
                </h2>
                <button
                  onClick={() => setShowMap((s) => !s)}
                  className="text-xs font-medium text-teal-600 hover:underline dark:text-teal-400"
                >
                  {showMap ? 'Hide map' : 'Show map'}
                </button>
              </div>
              {showMap && <CenterMap recos={ranked} userPos={userPos} focusId={focusId} />}
            </section>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {ranked.map((r) => (
              <div
                key={r.center.id}
                onMouseEnter={() => setFocusId(r.center.id)}
                onFocus={() => setFocusId(r.center.id)}
              >
                <RecoCard reco={r} rank={r.rank} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

async function allServices() {
  const { data, error } = await supabase
    .from('service_categories').select('*').eq('active', true).order('name');
  if (error) throw error;
  return data as ServiceCategory[];
}

function RecoCard({ reco, rank }: { reco: Recommendation; rank: number }) {
  const Icon = typeIcons[reco.center.type] ?? Building2;
  const isOpen = (() => {
    const h = new Date().getHours();
    return h >= reco.center.open_hour && h < reco.center.close_hour;
  })();
  const waitTone = reco.predictedWaitMin < 15
    ? 'text-emerald-600 dark:text-emerald-400'
    : reco.predictedWaitMin < 35
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-rose-600 dark:text-rose-400';

  return (
    <Card className="group h-full p-5 transition hover:border-teal-300 hover:shadow-md dark:hover:border-teal-700">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-teal-50 p-3 text-teal-600 dark:bg-teal-950 dark:text-teal-400">
          <Icon className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate font-medium text-slate-900 dark:text-white">
              <span className="mr-1.5 text-xs font-normal text-slate-400">#{rank + 1}</span>
              {reco.center.name}
            </h3>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
              isOpen ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                     : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}>
              {isOpen ? 'Open' : 'Closed'}
            </span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />
              {reco.distanceKm != null ? `${reco.distanceKm.toFixed(1)} km` : 'distance n/a'}
            </span>
            <span className="flex items-center gap-1"><Users className="h-3 w-3" /> {reco.waiting} waiting</span>
            <span className="flex items-center gap-1"><Monitor className="h-3 w-3" /> {reco.openCounters} open</span>
          </p>
          <p className={`mt-2 flex items-center gap-1 text-sm font-medium ${waitTone}`}>
            <Timer className="h-3.5 w-3.5" /> ~{reco.predictedWaitMin} min
            <span className="font-normal text-slate-400">({reco.lower}–{reco.upper} range)</span>
          </p>
          <div className="mt-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-400" style={{ width: `${reco.score}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">match score {reco.score}/100 · {reco.reasons.join(' · ')}</p>
          </div>
        </div>
        <Link to={`/app/book/${reco.center.id}`} className="self-center">
          <ChevronRight className="h-5 w-5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-teal-500" />
        </Link>
      </div>
    </Card>
  );
}
