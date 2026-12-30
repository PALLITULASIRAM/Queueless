import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History as HistoryIcon, QrCode } from 'lucide-react';
import { Card, Badge, Loading, ErrorState, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { getTokens, getCenters } from '@/lib/api';
import type { QueueToken, ServiceCenter } from '@/lib/types';

export default function History() {
  const { profile } = useAuth();
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    (async () => {
      try {
        const [t, c] = await Promise.all([
          getTokens({ customerId: profile.id, limit: 300 }),
          getCenters(),
        ]);
        setTokens(t);
        setCenters(c);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load history');
      } finally {
        setLoading(false);
      }
    })();
  }, [profile]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  const past = tokens.filter((t) => ['completed', 'cancelled', 'skipped'].includes(t.status));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Booking history</h1>
        <p className="mt-1 text-sm text-slate-500">Your past tokens and visits.</p>
      </div>

      {past.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="h-7 w-7" />}
          title="No past visits"
          body="Completed, cancelled and skipped tokens will show up here."
          action={
            <Link to="/app/discover" className="text-sm font-medium text-teal-600 hover:underline dark:text-teal-400">
              Take a token
            </Link>
          }
        />
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {past.map((t) => {
              const center = centers.find((c) => c.id === t.center_id);
              const waitMin = t.called_at
                ? Math.round((new Date(t.called_at).getTime() - new Date(t.created_at).getTime()) / 60000)
                : null;
              return (
                <li key={t.id} className="flex items-center justify-between gap-4 p-4">
                  <div className="flex items-center gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {t.token_number}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {center?.name ?? 'Center'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(t.created_at).toLocaleString()}
                        {waitMin != null && ` · waited ~${waitMin} min`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {t.priority !== 'regular' && <Badge kind={t.priority}>{t.priority}</Badge>}
                    <Badge kind={t.status}>{t.status}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
