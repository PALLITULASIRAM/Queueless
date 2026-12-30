import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Radio, Users, Timer, Monitor, RefreshCw } from 'lucide-react';
import { Card, Badge, Loading, ErrorState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { getTokens, getCenters, getServices, getCounters } from '@/lib/api';
import { trainFromHistory, predictToken, peopleAheadOf } from '@/lib/ml/predictor';
import type { QueueToken, ServiceCenter, ServiceCategory, Counter } from '@/lib/types';
import type { TrainedModel } from '@/lib/ml/predictor';

export default function LiveTracking() {
  const { tokenId } = useParams<{ tokenId: string }>();
  const { profile } = useAuth();
  const [token, setToken] = useState<QueueToken | null>(null);
  const [center, setCenter] = useState<ServiceCenter | null>(null);
  const [service, setService] = useState<ServiceCategory | null>(null);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [today, setToday] = useState<QueueToken[]>([]);
  const [model, setModel] = useState<TrainedModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<Date>(new Date());

  async function refresh() {
    if (!profile || !tokenId) return;
    try {
      const mine = await getTokens({ customerId: profile.id, limit: 200 });
      const t = mine.find((x) => x.id === tokenId) ?? null;
      setToken(t);
      if (t) {
        const [centers, svcs, ctrs, todays] = await Promise.all([
          getCenters(), getServices(t.center_id), getCounters(t.center_id),
          getTokens({ centerId: t.center_id, limit: 300 }),
        ]);
        setCenter(centers.find((c) => c.id === t.center_id) ?? null);
        setService(svcs.find((s) => s.id === t.service_id) ?? null);
        setCounters(ctrs);
        const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
        setToday(todays.filter((x) => new Date(x.created_at) >= midnight));
      }
      setLastSync(new Date());
    } catch { /* transient polling errors ignored */ }
  }

  useEffect(() => {
    if (!profile || !tokenId) return;
    (async () => {
      try {
        await refresh();
        setModel(await trainFromHistory());
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load tracking');
      } finally {
        setLoading(false);
      }
    })();
    const iv = setInterval(refresh, 6000);
    return () => clearInterval(iv);
  }, [profile, tokenId]);

  const ahead = useMemo(() => (token ? peopleAheadOf(token, today) : 0), [token, today]);
  const serving = useMemo(
    () => today.filter((t) => t.status === 'called' || t.status === 'serving')
      .sort((a, b) => (b.called_at ?? '').localeCompare(a.called_at ?? '')),
    [today]
  );
  const prediction = useMemo(() => {
    if (!token || !model || !service) return null;
    return predictToken(model, {
      peopleAhead: ahead,
      activeCounters: Math.max(1, counters.filter((c) => c.is_open).length),
      hourOfDay: new Date().getHours(),
      dayOfWeek: new Date().getDay(),
      baseDuration: service.base_duration_min,
    });
  }, [token, model, service, ahead, counters]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;
  if (!token) return <ErrorState message="Token not found" />;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to={`/app/token/${token.id}`} className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-teal-600">
        <ArrowLeft className="h-4 w-4" /> Token
      </Link>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Live queue</h1>
          <p className="text-sm text-slate-500">{center?.name}</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          Live · synced {lastSync.toLocaleTimeString()}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5 text-center">
          <p className="text-xs uppercase tracking-widest text-slate-400">Your token</p>
          <p className="mt-2 text-4xl font-semibold tabular-nums text-teal-600 dark:text-teal-400">
            {token.token_number}
          </p>
          <div className="mt-2 flex justify-center gap-1.5">
            <Badge kind={token.status}>{token.status}</Badge>
          </div>
        </Card>
        <Card className="p-5 text-center">
          <Users className="mx-auto h-4 w-4 text-slate-400" />
          <p className="mt-2 text-3xl font-semibold text-slate-900 dark:text-white">{ahead}</p>
          <p className="text-xs text-slate-500">people ahead of you</p>
        </Card>
        <Card className="p-5 text-center">
          <Timer className="mx-auto h-4 w-4 text-slate-400" />
          <p className="mt-2 text-3xl font-semibold text-teal-600 dark:text-teal-400">
            {token.status === 'waiting' && prediction ? `${prediction.lower}–${prediction.upper}` : '—'}
          </p>
          <p className="text-xs text-slate-500">min predicted wait</p>
        </Card>
      </div>

      <Card className="p-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
            <Radio className="h-4 w-4 text-teal-600" /> Queue now
          </h2>
          <span className="flex items-center gap-1 text-xs text-slate-400">
            <Monitor className="h-3 w-3" /> {counters.filter((c) => c.is_open).length} counters open
          </span>
        </div>
        <ul className="mt-4 space-y-2">
          {serving.map((s) => (
            <li key={s.id} className="flex items-center justify-between rounded-xl bg-amber-50 px-4 py-3 dark:bg-amber-950/30">
              <span className="text-sm font-medium text-amber-700 dark:text-amber-300">
                Token {s.token_number}
              </span>
              <Badge kind={s.status}>{s.status}</Badge>
            </li>
          ))}
          {today
            .filter((t) => t.status === 'waiting')
            .sort((a, b) => a.token_number - b.token_number)
            .slice(0, 8)
            .map((t) => (
              <li key={t.id} className="flex items-center justify-between rounded-xl px-4 py-3 odd:bg-slate-50 dark:odd:bg-slate-800/50">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Token {t.token_number}
                  {t.id === token.id && <span className="ml-2 text-xs font-normal text-teal-600">you</span>}
                </span>
                <Badge kind={t.priority}>{t.priority}</Badge>
              </li>
            ))}
        </ul>
      </Card>

      <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
        <RefreshCw className="h-3 w-3" /> Screen refreshes automatically every 6 seconds
      </p>
    </div>
  );
}
