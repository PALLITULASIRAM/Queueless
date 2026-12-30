import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Settings2, Mail, MessageSquare, Smartphone, Monitor, Loader2 } from 'lucide-react';
import { Card, Loading, ErrorState, EmptyState, Button } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { getNotifications, markNotificationRead, markAllRead } from '@/lib/api';
import { getPreferences, savePreferences } from '@/lib/notify';
import type { NotificationPreferences } from '@/lib/notify';
import type { AppNotification } from '@/lib/types';

const kindStyles: Record<string, string> = {
  info: 'border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/40',
  success: 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40',
  warning: 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40',
  error: 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40',
};

const channelIcons: Record<string, typeof Bell> = {
  in_app: Monitor,
  email: Mail,
  sms: Smartphone,
  whatsapp: MessageSquare,
};

export default function NotificationCenter() {
  const { profile } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);

  useEffect(() => {
    if (!profile) return;
    let alive = true;
    async function load() {
      if (!profile) return;
      try {
        const n = await getNotifications(profile.id);
        if (alive) setItems(n);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Failed to load notifications');
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    const iv = setInterval(load, 10000);
    return () => { alive = false; clearInterval(iv); };
  }, [profile]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  const unread = items.filter((n) => !n.read);

  async function markRead(n: AppNotification) {
    if (n.read) return;
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    try { await markNotificationRead(n.id); } catch { /* best effort */ }
  }

  async function markAll() {
    if (!profile) return;
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    try { await markAllRead(profile.id); } catch { /* best effort */ }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Notifications</h1>
          <p className="mt-1 text-sm text-slate-500">
            {unread.length > 0 ? `${unread.length} unread` : 'All caught up'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowPrefs((s) => !s)}>
            <Settings2 className="h-4 w-4" /> Preferences
          </Button>
          {unread.length > 0 && (
            <Button variant="outline" onClick={markAll}>
              <CheckCheck className="h-4 w-4" /> Mark all read
            </Button>
          )}
        </div>
      </div>

      {showPrefs && profile && (
        <PreferencesPanel
          userId={profile.id}
          onSaved={() => setShowPrefs(false)}
        />
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-7 w-7" />}
          title="No notifications yet"
          body="Token updates, turn-approaching alerts and delay warnings will appear here."
        />
      ) : (
        <div className="space-y-2">
          {items.map((n) => {
            const ChannelIcon = channelIcons[n.channel] ?? Bell;
            return (
              <button
                key={n.id}
                onClick={() => markRead(n)}
                className={`block w-full rounded-2xl border p-4 text-left transition ${
                  n.read ? 'border-slate-200 bg-white opacity-70 dark:border-slate-800 dark:bg-slate-900' : kindStyles[n.kind]
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{n.title}</p>
                    <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{n.body}</p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                      <ChannelIcon className="h-3 w-3" /> {n.channel.replace('_', '-')} · {new Date(n.created_at).toLocaleString()}
                    </p>
                  </div>
                  {!n.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-teal-500" />}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PreferencesPanel({ userId, onSaved }: { userId: string; onSaved: () => void }) {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getPreferences(userId).then(setPrefs).catch(() => setPrefs(null));
  }, [userId]);

  if (!prefs) return <Card className="p-5"><Loading label="Loading preferences…" /></Card>;

  function toggle<K extends keyof NotificationPreferences>(key: K) {
    setPrefs((p) => (p ? { ...p, [key]: !p[key] } : p));
    setSaved(false);
  }

  async function persist() {
    if (!prefs) return;
    setBusy(true);
    try {
      await savePreferences(prefs);
      setSaved(true);
    } finally {
      setBusy(false);
    }
  }

  const channels: Array<{ key: 'channel_in_app' | 'channel_email' | 'channel_sms' | 'channel_whatsapp'; label: string; icon: typeof Bell; note: string }> = [
    { key: 'channel_in_app', label: 'In-app', icon: Monitor, note: 'always recommended' },
    { key: 'channel_email', label: 'Email', icon: Mail, note: 'queued for delivery to your address' },
    { key: 'channel_sms', label: 'SMS', icon: Smartphone, note: 'sent to your phone number' },
    { key: 'channel_whatsapp', label: 'WhatsApp', icon: MessageSquare, note: 'sent as WhatsApp message' },
  ];

  return (
    <Card className="space-y-6 p-6">
      <div>
        <h2 className="font-medium text-slate-900 dark:text-white">Notification preferences</h2>
        <p className="mt-1 text-sm text-slate-500">
          Choose which alerts you receive and through which channels. Delivery attempts are deduplicated — you will never get the same alert twice.
        </p>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-widest text-slate-400">Channels</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {channels.map((c) => (
            <button
              key={c.key}
              onClick={() => toggle(c.key)}
              className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
                prefs[c.key]
                  ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40'
                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <span className="flex items-center gap-3">
                <c.icon className="h-4 w-4 text-slate-500" />
                <span>
                  <span className="block text-sm font-medium text-slate-900 dark:text-white">{c.label}</span>
                  <span className="block text-xs text-slate-400">{c.note}</span>
                </span>
              </span>
              <span className={`h-5 w-9 rounded-full p-0.5 transition ${prefs[c.key] ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'}`}>
                <span className={`block h-4 w-4 rounded-full bg-white transition-transform ${prefs[c.key] ? 'translate-x-4' : ''}`} />
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <ToggleRow label="Turn approaching" on={prefs.notify_turn_approaching} onClick={() => toggle('notify_turn_approaching')} />
        <ToggleRow label="Leave-by reminder" on={prefs.notify_leave_by} onClick={() => toggle('notify_leave_by')} />
        <ToggleRow label="Delay alerts" on={prefs.notify_delays} onClick={() => toggle('notify_delays')} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Alert me when {prefs.approach_threshold} or fewer people are ahead
          </span>
          <input
            type="range" min={1} max={10} value={prefs.approach_threshold}
            onChange={(e) => { setPrefs({ ...prefs, approach_threshold: Number(e.target.value) }); setSaved(false); }}
            className="w-full accent-teal-600"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Leave {prefs.leave_buffer_min} min before estimated call time
          </span>
          <input
            type="range" min={0} max={60} step={5} value={prefs.leave_buffer_min}
            onChange={(e) => { setPrefs({ ...prefs, leave_buffer_min: Number(e.target.value) }); setSaved(false); }}
            className="w-full accent-teal-600"
          />
        </label>
      </div>

      <Button onClick={persist} disabled={busy} className="w-full sm:w-auto">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}
        {saved ? 'Saved' : 'Save preferences'}
      </Button>
    </Card>
  );
}

function ToggleRow({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
        on ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <span className="text-sm font-medium text-slate-900 dark:text-white">{label}</span>
      <span className={`h-5 w-9 rounded-full p-0.5 transition ${on ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'}`}>
        <span className={`block h-4 w-4 rounded-full bg-white transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  );
}
