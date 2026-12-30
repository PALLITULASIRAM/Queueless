import { useEffect, useMemo, useState } from 'react';
import { Monitor, Users, ListOrdered, Timer, AlertTriangle } from 'lucide-react';
import { Card, StatCard, Badge, Loading, ErrorState, Button } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { getCounters, getTodayTokens, getCenters } from '@/lib/api';
import { trainFromHistory, predictToken } from '@/lib/ml/predictor';
import type { Counter, QueueToken, ServiceCenter } from '@/lib/types';
import type { TrainedModel } from '@/lib/ml/predictor';

export default function StaffDashboard() {
  const { profile } = useAuth();
  const [counters, setCounters] = useState<Counter[]>([]);
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [tokensByCenter, setTokensByCenter] = useState<Record<string, QueueToken[]>>({});
  const [model, setModel] = useState<TrainedModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    (async () => {
      try {
        const cs = await getCenters();
        setCenters(cs);
        const myCounters = await getCounters();
        setCounters(myCounters.filter((c) => c.assigned_staff === profile.id));
        const map: Record<string, QueueToken[]> = {};
        for (const c of cs) map[c.id] = await getTodayTokens(c.id);
        setTokensByCenter(map);
        setModel(await trainFromHistory());
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load staff dashboard');
      } finally {
        setLoading(false);
      }
    })();
  }, [profile]);

  const myCounterIds = useMemo(() => new Set(counters.map((c) => c.id)), [counters]);
  const myCenters = centers.filter((c) => counters.some((k) => k.center_id === c.id && k.assigned_staff === profile?.id));

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  const waitingTotal = Object.entries(tokensByCenter)
    .filter(([cid]) => myCenters.some((c) => c.id === cid))
    .flatMap(([, ts]) => ts)
    .filter((t) => t.status === 'waiting').length;
  const beingServed = Object.entries(tokensByCenter)
    .filter(([cid]) => myCenters.some((c) => c.id === cid))
    .flatMap(([, ts]) => ts)
    .filter((t) => t.counter_id && myCounterIds.has(t.counter_id) && ['called','serving'].includes(t.status));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {myCenters.map((c) => c.name).join(', ') || 'No assigned center'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">Your counters and live queue status.</p>
      </div>

      {counters.length === 0 ? (
        <Card className="p-6">
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            No counters are assigned to you yet. Ask an administrator to assign you a counter.
          </p>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="My counters" value={counters.length} icon={<Monitor className="h-5 w-5" />} />
            <StatCard label="Open now" value={counters.filter((c) => c.is_open).length} icon={<Monitor className="h-5 w-5" />} accent="emerald" />
            <StatCard label="Waiting" value={waitingTotal} icon={<Users className="h-5 w-5" />} accent="amber" />
            <StatCard label="At my counter" value={beingServed.length} icon={<ListOrdered className="h-5 w-5" />} accent="sky" />
          </div>

          {counters.map((c) => {
            const tokens = tokensByCenter[c.center_id] ?? [];
            const waiting = tokens.filter((t) => t.status === 'waiting');
            const serving = tokens.find(
              (t) => t.counter_id === c.id && ['called','serving'].includes(t.status)
            );
            const next = waiting[0];
            const pred = model && next
              ? predictToken(model, {
                  peopleAhead: 0,
                  activeCounters: Math.max(1, tokens.filter((t) => t.status === 'called').length),
                  hourOfDay: new Date().getHours(),
                  dayOfWeek: new Date().getDay(),
                  baseDuration: 12,
                })
              : null;
            return (
              <Card key={c.id} className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-medium text-slate-900 dark:text-white">{c.name}</h2>
                      <Badge kind={c.is_open ? 'completed' : 'cancelled'}>
                        {c.is_open ? 'open' : 'closed'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      {centers.find((x) => x.id === c.center_id)?.name}
                    </p>
                  </div>
                  <div className="flex items-center gap-6">
                    <div className="text-center">
                      <p className="text-xs uppercase tracking-widest text-slate-400">Serving</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                        {serving ? serving.token_number : '—'}
                      </p>
                    </div>
                    <div className="text-center">
                      <p className="text-xs uppercase tracking-widest text-slate-400">Next up</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                        {next ? next.token_number : '—'}
                      </p>
                      {pred && next && (
                        <p className="text-xs text-teal-600 dark:text-teal-400">~{pred.minutes} min</p>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </>
      )}
    </div>
  );
}
