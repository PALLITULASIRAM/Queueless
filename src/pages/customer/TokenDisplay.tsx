import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Timer, Users, Monitor, Radio, CheckCircle2 } from 'lucide-react';
import { Card, Badge, Loading, ErrorState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { getTokens, getCenters, getServices, getCounters } from '@/lib/api';
import { trainFromHistory, predictToken, peopleAheadOf } from '@/lib/ml/predictor';
import { getPreferences, notifyForToken } from '@/lib/notify';
import type { QueueToken, ServiceCenter, ServiceCategory, Counter } from '@/lib/types';
import type { TrainedModel } from '@/lib/ml/predictor';

export default function TokenDisplay() {
  const { tokenId } = useParams<{ tokenId: string }>();
  const { profile } = useAuth();
  const [token, setToken] = useState<QueueToken | null>(null);
  const [center, setCenter] = useState<ServiceCenter | null>(null);
  const [service, setService] = useState<ServiceCategory | null>(null);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [allToday, setAllToday] = useState<QueueToken[]>([]);
  const [model, setModel] = useState<TrainedModel | null>(null);
  const [recentArrivals, setRecentArrivals] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile || !tokenId) return;
    let alive = true;
    (async () => {
      try {
        const mine = await getTokens({ customerId: profile.id, limit: 200 });
        if (!alive) return;
        const t = mine.find((x) => x.id === tokenId) ?? null;
        setToken(t);
        if (t) {
          const [centers, svcs, ctrs, today] = await Promise.all([
            getCenters(), getServices(t.center_id), getCounters(t.center_id), getTokens({ centerId: t.center_id, limit: 300 }),
          ]);
          if (!alive) return;
          setCenter(centers.find((c) => c.id === t.center_id) ?? null);
          setService(svcs.find((s) => s.id === t.service_id) ?? null);
          setCounters(ctrs);
          const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
          setAllToday(today.filter((x) => new Date(x.created_at) >= midnight));
          const hourAgo = Date.now() - 3600_000;
          setRecentArrivals(today.filter((x) => new Date(x.created_at).getTime() >= hourAgo).length);
        }
        setModel(await trainFromHistory());
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Failed to load token');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [profile, tokenId]);

  // live polling to keep the display in sync
  useEffect(() => {
    if (!profile || !tokenId) return;
    const iv = setInterval(async () => {
      try {
        const mine = await getTokens({ customerId: profile.id, limit: 200 });
        const t = mine.find((x) => x.id === tokenId);
        if (t) setToken(t);
      } catch { /* transient */ }
    }, 8000);
    return () => clearInterval(iv);
  }, [profile, tokenId]);

  const ahead = useMemo(() => (token ? peopleAheadOf(token, allToday) : 0), [token, allToday]);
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

  // proactive notifications: turn approaching, leave-by, delay alerts
  useEffect(() => {
    if (!profile || !token || !center || !service || !prediction || token.status !== 'waiting') return;
    (async () => {
      try {
        const prefs = await getPreferences(profile.id);
        await notifyForToken({
          token, center, service, counters,
          ahead,
          predictedWaitMin: prediction.minutes,
          prefs,
          recentArrivals,
        });
      } catch { /* best effort — never block tracking on notification failures */ }
    })();
  }, [profile, token, center, service, counters, ahead, prediction, recentArrivals]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;
  if (!token) return <ErrorState message="Token not found" />;

  const isOpenHour = center
    ? new Date().getHours() >= center.open_hour && new Date().getHours() < center.close_hour
    : true;
  const nowServing = allToday
    .filter((t) => t.status === 'called' || t.status === 'serving')
    .sort((a, b) => (b.called_at ?? '').localeCompare(a.called_at ?? ''))[0];
  const progress = token.status === 'completed' ? 100
    : nowServing && ahead === 0 ? 90
    : Math.max(5, 100 - (ahead / Math.max(1, ahead + 2)) * 100);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link to="/app" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-teal-600">
        <ArrowLeft className="h-4 w-4" /> Dashboard
      </Link>

      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
        <Card className="overflow-hidden">
          <div className="bg-gradient-to-br from-teal-600 to-emerald-600 p-8 text-center text-white">
            <p className="text-xs uppercase tracking-widest text-teal-100">{center?.name}</p>
            <p className="mt-6 text-7xl font-semibold tabular-nums tracking-tight">
              {String(token.token_number).padStart(3, '0')}
            </p>
            <p className="mt-2 text-sm text-teal-100">{service?.name ?? 'Service'}</p>
            <div className="mt-4 flex justify-center gap-2">
              <Badge kind={token.status}>{token.status}</Badge>
              {token.priority !== 'regular' && <Badge kind={token.priority}>{token.priority}</Badge>}
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800">
            <div className="p-4 text-center">
              <Users className="mx-auto h-4 w-4 text-slate-400" />
              <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">{ahead}</p>
              <p className="text-xs text-slate-500">people ahead</p>
            </div>
            <div className="p-4 text-center">
              <Timer className="mx-auto h-4 w-4 text-slate-400" />
              <p className="mt-1 text-xl font-semibold text-teal-600 dark:text-teal-400">
                {token.status === 'waiting' && prediction ? `${prediction.lower}–${prediction.upper}` : '—'}
              </p>
              <p className="text-xs text-slate-500">
                {token.status === 'waiting' ? 'min wait (AI)' : 'wait over'}
              </p>
            </div>
            <div className="p-4 text-center">
              <Monitor className="mx-auto h-4 w-4 text-slate-400" />
              <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
                {counters.filter((c) => c.is_open).length}
              </p>
              <p className="text-xs text-slate-500">counters open</p>
            </div>
          </div>

          <div className="border-t border-slate-100 px-6 py-5 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Queue progress</span>
              <span>{isOpenHour ? 'Center open' : 'Center closed'}</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-400"
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.8 }}
              />
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
              <Radio className="h-3 w-3" /> Live updating · prediction basis: {prediction?.basis ?? '—'}
              {prediction && ` · updated ${prediction.predictedAt.toLocaleTimeString()}`}
            </p>
          </div>
        </Card>
      </motion.div>

      {nowServing && (
        <Card className="p-5">
          <p className="text-sm text-slate-500">Now serving</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            #{nowServing.token_number}
          </p>
        </Card>
      )}

      {token.status === 'completed' && (
        <Card className="flex items-center gap-3 border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900 dark:bg-emerald-950/40">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          <p className="text-sm text-emerald-700 dark:text-emerald-300">
            Service completed{token.completed_at ? ` at ${new Date(token.completed_at).toLocaleTimeString()}` : ''}.
            Thank you for using QueueLess.
          </p>
        </Card>
      )}
    </div>
  );
}
