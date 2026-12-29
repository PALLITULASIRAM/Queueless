import { useEffect, useState } from 'react';
import { Monitor, Plus, Users, Check } from 'lucide-react';
import { Card, Button, Badge, Loading, ErrorState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import {
  getCenters, getCounters, getAllUsers, setCounterOpen, assignCounter,
} from '@/lib/api';
import type { ServiceCenter, Counter, AppUser } from '@/lib/types';

export default function CounterManagement() {
  const { profile } = useAuth();
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    try {
      const [cs, ks, us] = await Promise.all([getCenters(), getCounters(), getAllUsers()]);
      setCenters(cs);
      setCounters(ks);
      setUsers(us);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load counters');
    }
  }

  useEffect(() => {
    (async () => {
      await refresh();
      setLoading(false);
    })();
  }, []);

  async function toggleOpen(c: Counter) {
    if (!profile) return;
    setError(null);
    try {
      await setCounterOpen(c.id, !c.is_open, profile.id);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update counter');
    }
  }

  async function assign(c: Counter, staffId: string) {
    setError(null);
    setNotice(null);
    try {
      await assignCounter(c.id, staffId || null);
      setNotice(`${c.name} staff updated`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not assign staff');
    }
  }

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Counters</h1>
        <p className="mt-1 text-sm text-slate-500">Open, close and assign staff to service counters.</p>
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

      {centers.map((center) => {
        const list = counters.filter((c) => c.center_id === center.id);
        if (list.length === 0) return null;
        return (
          <Card key={center.id} className="overflow-hidden">
            <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <h2 className="font-medium text-slate-900 dark:text-white">{center.name}</h2>
              <p className="text-xs text-slate-500">
                {list.filter((c) => c.is_open).length} of {list.length} counters open
              </p>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.map((c) => {
                const staff = users.find((u) => u.id === c.assigned_staff);
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-slate-100 p-2 text-slate-500 dark:bg-slate-800">
                        <Monitor className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-white">{c.name}</p>
                        <p className="flex items-center gap-1 text-xs text-slate-500">
                          <Users className="h-3 w-3" />
                          {staff ? staff.full_name : 'Unassigned'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge kind={c.is_open ? 'completed' : 'cancelled'}>
                        {c.is_open ? 'open' : 'closed'}
                      </Badge>
                      <select
                        value={c.assigned_staff ?? ''}
                        onChange={(e) => assign(c, e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        <option value="">Unassigned</option>
                        {users.filter((u) => u.role === 'staff').map((u) => (
                          <option key={u.id} value={u.id}>{u.full_name}</option>
                        ))}
                      </select>
                      <Button variant={c.is_open ? 'outline' : 'primary'} onClick={() => toggleOpen(c)}>
                        {c.is_open ? <><Check className="h-4 w-4" /> Close</> : <><Plus className="h-4 w-4" /> Open</>}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
