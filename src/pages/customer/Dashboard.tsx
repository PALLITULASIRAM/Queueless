import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ticket, Compass, Bell, Clock, Users, MapPin, ChevronRight, Timer, QrCode,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Card, StatCard, Badge, EmptyState, Loading, ErrorState } from '@/components/ui';
import { getTokens, getCenters } from '@/lib/api';
import { notifyForToken, getPreferences } from '@/lib/notify';
import type { QueueToken, ServiceCenter } from '@/lib/types';
import { trainFromHistory, predictToken, peopleAheadOf } from '@/lib/ml/predictor';
import type { TrainedModel } from '@/lib/ml/predictor';

export default function CustomerDashboard() {
  const { profile } = useAuth();
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [model, setModel] = useState<TrainedModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    (async () => {
      try {
        const [t, c] = await Promise.all([
          getTokens({ customerId: profile.id, limit: 100 }),
          getCenters(),
        ]);
        setTokens(t);
        setCenters(c);
        const trained = await trainFromHistory();
        setModel(trained);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    })();
  }, [profile]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  const active = tokens.filter((t) => t.status === 'waiting' || t.status === 'called' || t.status === 'serving');
  const recent = tokens.filter((t) => !active.some((a) => a.id === t.id)).slice(0, 5);
  const centerName = (id: string) => centers.find((c) => c.id === id)?.name ?? 'Center';
  const serviceName = (id: string) => {
    // services are fetched on demand per page; show generic label here
    void id;
    return 'Service';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Hello, {profile?.full_name?.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-500">Track your queues and take new tokens.</p>
        </div>
        <Link
          to="/app/discover"
          className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-teal-600/20 hover:bg-teal-700"
        >
          <Compass className="h-4 w-4" />
          Find a center
        </Link>
      </div>

      {active.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium uppercase tracking-widest text-slate-400">Active tokens</h2>
          {active.map((t) => (
            <ActiveTokenCard key={t.id} token={t} centerName={centerName(t.center_id)} model={model} allTodayTokens={tokens.filter((x) => x.center_id === t.center_id)} centers={centers} />
          ))}
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active tokens" value={active.length} icon={<Ticket className="h-5 w-5" />} />
        <StatCard label="Completed" value={tokens.filter((t) => t.status === 'completed').length} icon={<Clock className="h-5 w-5" />} accent="emerald" />
        <StatCard label="Available centers" value={centers.length} icon={<MapPin className="h-5 w-5" />} accent="sky" />
      </section>

      <Card className="p-6">
        <h2 className="font-medium text-slate-900 dark:text-white">Recent activity</h2>
        {recent.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<QrCode className="h-7 w-7" />}
              title="No tokens yet"
              body="Find a service center nearby and take your first digital token."
              action={
                <Link to="/app/discover" className="text-sm font-medium text-teal-600 hover:underline dark:text-teal-400">
                  Browse centers
                </Link>
              }
            />
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {recent.map((t) => (
              <li key={t.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Token #{t.token_number} · {centerName(t.center_id)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(t.created_at).toLocaleDateString()} · {serviceName(t.service_id)}
                  </p>
                </div>
                <Badge kind={t.status}>{t.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function ActiveTokenCard({
  token, centerName, model, allTodayTokens, centers,
}: {
  token: QueueToken;
  centerName: string;
  model: TrainedModel | null;
  allTodayTokens: QueueToken[];
  centers: ServiceCenter[];
}) {
  const ahead = peopleAheadOf(token, allTodayTokens);
  const pred = model
    ? predictToken(model, {
        peopleAhead: ahead,
        activeCounters: 1,
        hourOfDay: new Date().getHours(),
        dayOfWeek: new Date().getDay(),
        baseDuration: 12,
      })
    : null;

  // proactive notifications from the dashboard too
  const { profile } = useAuth();
  useEffect(() => {
    if (!profile || !pred || token.status !== 'waiting' || ahead === 0) return;
    (async () => {
      try {
        const center = centers.find((c) => c.id === token.center_id);
        if (!center) return;
        const prefs = await getPreferences(profile.id);
        await notifyForToken({
          token, center,
          service: { id: '', center_id: center.id, name: 'Service', description: '', base_duration_min: 12, icon: '', active: true, created_at: '' },
          counters: [],
          ahead,
          predictedWaitMin: pred.minutes,
          prefs,
          recentArrivals: 0,
        });
      } catch { /* best effort */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, token.id, ahead, pred?.minutes]);

  return (
    <Link to={`/app/token/${token.id}`}>
      <Card className="group p-5 transition hover:border-teal-300 hover:shadow-md dark:hover:border-teal-700">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-600 text-xl font-semibold text-white">
              {token.token_number}
            </div>
            <div>
              <p className="font-medium text-slate-900 dark:text-white">{centerName}</p>
              <div className="mt-1 flex items-center gap-2">
                <Badge kind={token.status}>{token.status}</Badge>
                {token.priority !== 'regular' && <Badge kind={token.priority}>{token.priority}</Badge>}
              </div>
            </div>
          </div>
          <div className="text-right">
            {token.status === 'waiting' ? (
              <>
                <p className="flex items-center justify-end gap-1 text-sm text-slate-500">
                  <Users className="h-3.5 w-3.5" /> {ahead} ahead
                </p>
                {pred && (
                  <p className="mt-1 flex items-center justify-end gap-1 text-sm font-medium text-teal-600 dark:text-teal-400">
                    <Timer className="h-3.5 w-3.5" /> ~{pred.minutes} min
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm font-medium text-amber-600 dark:text-amber-400">Your turn</p>
            )}
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-teal-500" />
        </div>
      </Card>
    </Link>
  );
}
