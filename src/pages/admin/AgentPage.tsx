import { useEffect, useState } from 'react';
import { Bot, Sparkles, CheckCircle2, AlertCircle, Loader2, Info } from 'lucide-react';
import { Card, Button, Loading, ErrorState, Badge } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { getCenters, getCounters, getTodayTokens, getWaitingHistory, setCounterOpen } from '@/lib/api';
import { runAgent } from '@/lib/agent';
import type { AgentInsight } from '@/lib/agent';
import type { ServiceCenter, Counter, QueueToken, WaitingHistoryRow } from '@/lib/types';

export default function AgentPage() {
  const { profile } = useAuth();
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [centerId, setCenterId] = useState<string | null>(null);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [history, setHistory] = useState<WaitingHistoryRow[]>([]);
  const [insights, setInsights] = useState<AgentInsight[]>([]);
  const [approved, setApproved] = useState<Record<string, 'approved' | 'dismissed'>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [cs, ks, hist] = await Promise.all([getCenters(), getCounters(), getWaitingHistory(4000)]);
        setCenters(cs);
        setCounters(ks);
        setHistory(hist);
        if (cs[0]) setCenterId(cs[0].id);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load agent');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!centerId) return;
    getTodayTokens(centerId)
      .then(setTokens)
      .catch(() => setError('Failed to load live tokens'));
  }, [centerId]);

  useEffect(() => {
    const center = centers.find((c) => c.id === centerId);
    if (!center) return;
    setInsights(runAgent({
      center,
      tokens,
      counters: counters.filter((c) => c.center_id === centerId),
      history: history.filter((h) => h.center_id === centerId),
    }));
  }, [centers, centerId, counters, tokens, history]);

  async function approve(insight: AgentInsight) {
    if (!profile || !insight.action?.counterId) return;
    setBusyId(insight.id);
    setError(null);
    try {
      if (insight.action.kind === 'open_counter') {
        await setCounterOpen(insight.action.counterId, true, profile.id);
      } else if (insight.action.kind === 'close_counter') {
        await setCounterOpen(insight.action.counterId, false, profile.id);
      }
      setApproved((prev) => ({ ...prev, [insight.id]: 'approved' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <Loading />;
  const center = centers.find((c) => c.id === centerId);

  const severityIcon = {
    critical: <AlertCircle className="h-5 w-5 text-rose-500" />,
    warning: <AlertCircle className="h-5 w-5 text-amber-500" />,
    info: <Info className="h-5 w-5 text-sky-500" />,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          <Bot className="h-6 w-6 text-teal-600" /> Queue Intelligence Agent
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Monitors live queue conditions and recommends actions. Nothing changes without your approval.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          value={centerId ?? ''}
          onChange={(e) => { setCenterId(e.target.value); setApproved({}); }}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {center && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Sparkles className="h-3.5 w-3.5" />
            Analyzing {tokens.filter((t) => t.status === 'waiting').length} waiting customers,
            {' '}{counters.filter((c) => c.center_id === centerId && c.is_open).length} open counters
          </div>
        )}
      </div>

      {error && (
        <p className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-600 dark:bg-rose-950 dark:text-rose-400">
          {error}
        </p>
      )}

      <div className="space-y-4">
        {insights.map((ins) => {
          const state = approved[ins.id];
          const actionable = ins.action && ins.action.kind !== 'none' && !state;
          return (
            <Card key={ins.id} className={`p-6 ${ins.severity === 'critical' ? 'border-rose-200 dark:border-rose-900' : ''}`}>
              <div className="flex items-start gap-3">
                {severityIcon[ins.severity]}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-medium text-slate-900 dark:text-white">{ins.title}</h2>
                    <Badge kind={ins.severity === 'critical' ? 'emergency' : ins.severity === 'warning' ? 'warning' : 'info'}>
                      {ins.severity}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {ins.explanation}
                  </p>
                  <ul className="mt-3 space-y-1">
                    {ins.evidence.map((e, i) => (
                      <li key={i} className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="h-1 w-1 rounded-full bg-slate-400" /> {e}
                      </li>
                    ))}
                  </ul>
                  {ins.action && (
                    <div className="mt-4 flex items-center gap-2">
                      {state === 'approved' ? (
                        <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-4 w-4" /> Applied
                        </p>
                      ) : state === 'dismissed' ? (
                        <p className="text-sm text-slate-400">Dismissed</p>
                      ) : actionable ? (
                        <>
                          <Button onClick={() => approve(ins)} disabled={busyId === ins.id}>
                            {busyId === ins.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                            Approve: {ins.action.label}
                          </Button>
                          <Button variant="ghost" onClick={() => setApproved((p) => ({ ...p, [ins.id]: 'dismissed' }))}>
                            Dismiss
                          </Button>
                        </>
                      ) : (
                        <p className="text-xs text-slate-400">{ins.action.label}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="p-6">
        <h2 className="font-medium text-slate-900 dark:text-white">How this agent works</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          The agent re-evaluates live queue conditions on every screen update: waiting load per open
          counter, stuck services, idle capacity, historical peak-hour patterns and emergency backlog.
          Each recommendation lists the operational data behind it. Approving an action (opening or
          closing a counter) is executed server-side with your identity and is written to the audit log.
        </p>
      </Card>
    </div>
  );
}
