import { useEffect, useMemo, useState } from 'react';
import { Megaphone, Pause, Play, CheckCircle2, SkipForward, Undo2, XCircle, ShieldCheck } from 'lucide-react';
import { Card, Button, Badge, Loading, ErrorState, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import {
  getCenters, getCounters, getTodayTokens, callNext, completeToken,
  skipToken, recallToken, cancelToken, approvePriority, reportDelay,
} from '@/lib/api';
import type { QueueToken, ServiceCenter, Counter } from '@/lib/types';

export default function QueueManagement() {
  const { profile } = useAuth();
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [centerId, setCenterId] = useState<string | null>(null);
  const [counterId, setCounterId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [cs, ks] = await Promise.all([getCenters(), getCounters()]);
        setCenters(cs);
        setCounters(ks);
        if (cs[0]) setCenterId(cs[0].id);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load queue');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function refresh() {
    if (!centerId) return;
    try {
      setTokens(await getTodayTokens(centerId));
    } catch { /* transient */ }
  }

  useEffect(() => {
    if (!centerId) return;
    refresh();
    const iv = setInterval(refresh, 6000);
    return () => clearInterval(iv);
  }, [centerId]);

  // default to a counter assigned to this staff member
  useEffect(() => {
    if (!profile || !centerId || counterId) return;
    const mine = counters.find((c) => c.center_id === centerId && c.assigned_staff === profile.id);
    const fallback = counters.find((c) => c.center_id === centerId && c.is_open);
    setCounterId(mine?.id ?? fallback?.id ?? null);
  }, [profile, centerId, counters, counterId]);

  const waiting = useMemo(
    () => tokens.filter((t) => t.status === 'waiting')
      .sort((a, b) => {
        const rank: Record<string, number> = { emergency: 1, disability: 2, elderly: 3, appointment: 4, regular: 5 };
        return rank[a.priority] - rank[b.priority] || a.created_at.localeCompare(b.created_at);
      }),
    [tokens]
  );
  const active = useMemo(
    () => tokens.filter((t) => ['called','serving'].includes(t.status)),
    [tokens]
  );
  const doneToday = useMemo(
    () => tokens.filter((t) => t.status === 'completed'),
    [tokens]
  );

  async function act(fn: () => Promise<unknown>, okMsg: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(okMsg);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Queue management</h1>
        <p className="mt-1 text-sm text-slate-500">Call, serve and manage today's queue.</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          value={centerId ?? ''}
          onChange={(e) => { setCenterId(e.target.value); setCounterId(null); }}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select
          value={counterId ?? ''}
          onChange={(e) => setCounterId(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          <option value="">Select counter…</option>
          {counters.filter((c) => c.center_id === centerId).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} {c.is_open ? '(open)' : '(closed)'}
            </option>
          ))}
        </select>
        {centerId && profile && (
          <Button
            variant="outline"
            onClick={() => act(
              () => reportDelay(centerId, 10, profile.id),
              'Delay reported; waiting customers notified'
            )}
          >
            <Megaphone className="h-4 w-4" /> Report 10-min delay
          </Button>
        )}
      </div>

      {notice && (
        <p className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-600 dark:bg-rose-950 dark:text-rose-400">
          {error}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="font-medium text-slate-900 dark:text-white">Waiting ({waiting.length})</h2>
            <span className="text-xs text-slate-400">{doneToday.length} completed today</span>
          </div>
          {waiting.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<Pause className="h-7 w-7" />}
                title="Nobody waiting"
                body="New tokens will appear here in priority order."
              />
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {waiting.map((t, i) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-8 text-center text-sm font-semibold text-slate-400">{i + 1}</span>
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        Token {t.token_number}
                      </p>
                      <p className="text-xs text-slate-500">since {new Date(t.created_at).toLocaleTimeString()}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {t.priority !== 'regular' && <Badge kind={t.priority}>{t.priority}</Badge>}
                    {t.priority !== 'regular' && profile && (
                      <Button variant="ghost" onClick={() => act(
                        () => approvePriority(t.id, t.priority, profile.id),
                        `Priority ${t.priority} confirmed for token ${t.token_number}`
                      )}>
                        <ShieldCheck className="h-4 w-4" />
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => act(
                      () => cancelToken(t.id, profile!.id),
                      `Token ${t.token_number} cancelled`
                    )}>
                      <XCircle className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-6">
            <h2 className="font-medium text-slate-900 dark:text-white">Counter actions</h2>
            {active.length > 0 && (
              <div className="mt-3 space-y-2">
                {active.map((t) => (
                  <div key={t.id} className="rounded-xl bg-amber-50 p-3 dark:bg-amber-950/30">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
                        Token {t.token_number}
                      </p>
                      <Badge kind={t.status}>{t.status}</Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button onClick={() => act(() => completeToken(t.id, profile!.id), `Token ${t.token_number} completed`)} disabled={busy}>
                        <CheckCircle2 className="h-4 w-4" /> Complete
                      </Button>
                      <Button variant="outline" onClick={() => act(() => skipToken(t.id, profile!.id), `Token ${t.token_number} skipped`)} disabled={busy}>
                        <SkipForward className="h-4 w-4" /> Skip
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 space-y-2">
              <Button
                className="w-full"
                disabled={busy || !centerId || !counterId || !profile}
                onClick={() => {
                  if (!centerId || !counterId || !profile) return;
                  act(() => callNext(centerId, counterId, profile.id), 'Next token called');
                }}
              >
                <Play className="h-4 w-4" /> Call next token
              </Button>
              {tokens.filter((t) => t.status === 'skipped').map((t) => (
                <Button key={t.id} variant="outline" className="w-full" disabled={busy}
                  onClick={() => act(() => recallToken(t.id, profile!.id), `Token ${t.token_number} recalled`)}>
                  <Undo2 className="h-4 w-4" /> Recall token {t.token_number}
                </Button>
              ))}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="font-medium text-slate-900 dark:text-white">Today</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Waiting</dt>
                <dd className="font-medium text-slate-900 dark:text-white">{waiting.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Being served</dt>
                <dd className="font-medium text-slate-900 dark:text-white">{active.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Completed</dt>
                <dd className="font-medium text-slate-900 dark:text-white">{doneToday.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Cancelled / skipped</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {tokens.filter((t) => ['cancelled','skipped'].includes(t.status)).length}
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}
