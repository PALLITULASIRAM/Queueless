import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CalendarCheck, Clock, Loader2, Ticket, AlertTriangle, Users, Monitor,
} from 'lucide-react';
import { Card, Button, Loading, ErrorState, Badge } from '@/components/ui';
import { getCenters, getServices, getCounters, getTodayTokens, createToken } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { trainFromHistory, predictToken } from '@/lib/ml/predictor';
import type { ServiceCenter, ServiceCategory, Counter, QueueToken } from '@/lib/types';
import type { TrainedModel } from '@/lib/ml/predictor';

export default function Booking() {
  const { centerId } = useParams<{ centerId: string }>();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [center, setCenter] = useState<ServiceCenter | null>(null);
  const [services, setServices] = useState<ServiceCategory[]>([]);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [todayTokens, setTodayTokens] = useState<QueueToken[]>([]);
  const [model, setModel] = useState<TrainedModel | null>(null);
  const [selected, setSelected] = useState<ServiceCategory | null>(null);
  const [priority, setPriority] = useState('regular');
  const [scheduledFor, setScheduledFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!centerId) return;
    (async () => {
      try {
        const [centers, svcs, ctrs] = await Promise.all([
          getCenters(), getServices(centerId), getCounters(centerId),
        ]);
        const c = centers.find((x) => x.id === centerId) ?? null;
        setCenter(c);
        setServices(svcs);
        setCounters(ctrs);
        if (profile) {
          const t = await getTodayTokens(centerId);
          setTodayTokens(t);
        }
        setModel(await trainFromHistory());
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load booking page');
      } finally {
        setLoading(false);
      }
    })();
  }, [centerId, profile]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;
  if (!center) return <ErrorState message="Service center not found" />;

  const openCounters = counters.filter((c) => c.is_open).length;
  const waitingCount = todayTokens.filter((t) => t.status === 'waiting').length;
  const activeToken = profile
    ? todayTokens.find((t) => t.customer_id === profile.id && ['waiting','called','serving'].includes(t.status))
    : undefined;

  const prediction = model && selected
    ? predictToken(model, {
        peopleAhead: waitingCount,
        activeCounters: Math.max(1, openCounters),
        hourOfDay: new Date().getHours(),
        dayOfWeek: new Date().getDay(),
        baseDuration: selected.base_duration_min,
      })
    : null;

  async function takeToken() {
    if (!profile || !selected || !centerId) return;
    setBusy(true);
    setError(null);
    try {
      const token = await createToken({
        centerId,
        serviceId: selected.id,
        customerId: profile.id,
        priority,
        scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : null,
      });
      navigate(`/app/token/${token.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create token');
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to="/app/discover" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-teal-600">
        <ArrowLeft className="h-4 w-4" /> All centers
      </Link>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{center.name}</h1>
        <p className="mt-1 text-sm text-slate-500">{center.description}</p>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {center.open_hour}:00 – {center.close_hour}:00</span>
          <span className="flex items-center gap-1"><Monitor className="h-3.5 w-3.5" /> {openCounters} counters open</span>
          <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {waitingCount} waiting now</span>
        </div>
      </div>

      {activeToken && (
        <Card className="border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40">
          <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            You already hold an active token at this center today.
            <Link to={`/app/token/${activeToken.id}`} className="ml-1 font-medium underline">
              View it
            </Link>
          </p>
        </Card>
      )}

      <section>
        <h2 className="mb-3 text-sm font-medium uppercase tracking-widest text-slate-400">Choose a service</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {services.map((s) => (
            <button
              key={s.id}
              onClick={() => setSelected(s)}
              className={`rounded-2xl border p-4 text-left transition ${
                selected?.id === s.id
                  ? 'border-teal-500 bg-teal-50 ring-2 ring-teal-500/20 dark:bg-teal-950/40'
                  : 'border-slate-200 bg-white hover:border-teal-300 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="font-medium text-slate-900 dark:text-white">{s.name}</p>
                <Badge kind="regular">{s.base_duration_min} min</Badge>
              </div>
              <p className="mt-1 text-sm text-slate-500">{s.description}</p>
            </button>
          ))}
        </div>
      </section>

      {selected && (
        <Card className="space-y-4 p-6">
          <h2 className="font-medium text-slate-900 dark:text-white">Token options</h2>
          <div>
            <label htmlFor="priority" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Priority request
            </label>
            <select
              id="priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="regular">Regular</option>
              <option value="elderly">Elderly</option>
              <option value="disability">Person with disability</option>
              <option value="appointment">Booked appointment</option>
              <option value="emergency">Emergency (staff approval required)</option>
            </select>
            <p className="mt-1 text-xs text-slate-400">
              Emergency and special priorities are confirmed by staff before they take effect.
            </p>
          </div>
          <div>
            <label htmlFor="when" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Appointment time (optional)
            </label>
            <input
              id="when"
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {prediction && (
            <div className="rounded-xl bg-teal-50 p-4 dark:bg-teal-950/40">
              <p className="text-sm font-medium text-teal-700 dark:text-teal-300">
                AI estimate: {prediction.lower}–{prediction.upper} min
                <span className="ml-1 font-normal text-teal-600/70 dark:text-teal-400/70">
                  (predicted {prediction.minutes} min, {prediction.basis})
                </span>
              </p>
              <p className="mt-1 text-xs text-teal-600/80 dark:text-teal-400/80">
                Based on {model?.sampleCount ?? 0} historical visits, {waitingCount} people currently waiting
                and {openCounters} open counters.
              </p>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600 dark:bg-rose-950 dark:text-rose-400">
              {error}
            </p>
          )}

          <Button onClick={takeToken} disabled={busy} className="w-full">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ticket className="h-4 w-4" />}
            Take my token
          </Button>
        </Card>
      )}
    </div>
  );
}

