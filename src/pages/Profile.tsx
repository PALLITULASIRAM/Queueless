import { useEffect, useState, type FormEvent } from 'react';
import { User, Sun, Moon, CheckCircle2, Monitor } from 'lucide-react';
import { Card, Button, Loading, Badge } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { updateProfile } from '@/lib/api';

export default function Profile() {
  const { profile, refreshProfile } = useAuth();
  const { theme, toggle } = useTheme();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name);
      setPhone(profile.phone ?? '');
    }
  }, [profile]);

  if (!profile) return <Loading />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await updateProfile(profile!.id, { full_name: fullName, phone });
      await refreshProfile();
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setBusy(false);
    }
  }

  async function setTheme(mode: 'light' | 'dark') {
    if (!profile || mode === theme) return;
    toggle();
    try {
      await updateProfile(profile.id, { theme: mode });
    } catch { /* theme preference is also stored locally */ }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Profile & settings</h1>
        <p className="mt-1 text-sm text-slate-500">Manage your account details and appearance.</p>
      </div>

      <Card className="p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-600 text-xl font-semibold text-white">
            {profile.full_name?.charAt(0).toUpperCase() || <User className="h-6 w-6" />}
          </div>
          <div>
            <p className="font-medium text-slate-900 dark:text-white">{profile.full_name}</p>
            <p className="text-sm text-slate-500">{profile.email}</p>
            <div className="mt-1">
              <Badge kind="regular">{profile.role}</Badge>
            </div>
          </div>
        </div>

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="fn" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Full name
            </label>
            <input
              id="fn"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="ph" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Phone (for SMS & WhatsApp notifications)
            </label>
            <input
              id="ph"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 555 000 0000"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600 dark:bg-rose-950 dark:text-rose-400">
              {error}
            </p>
          )}
          {saved && (
            <p className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> Profile saved
            </p>
          )}

          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="font-medium text-slate-900 dark:text-white">Appearance</h2>
        <div className="mt-3 flex gap-3">
          <button
            onClick={() => setTheme('light')}
            className={`flex flex-1 items-center gap-2 rounded-xl border p-4 text-sm transition ${
              theme === 'light'
                ? 'border-teal-500 bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300'
                : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            <Sun className="h-4 w-4" /> Light
          </button>
          <button
            onClick={() => setTheme('dark')}
            className={`flex flex-1 items-center gap-2 rounded-xl border p-4 text-sm transition ${
              theme === 'dark'
                ? 'border-teal-500 bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300'
                : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            <Moon className="h-4 w-4" /> Dark
          </button>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
          <Monitor className="h-4 w-4 text-slate-400" /> Notification channels
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          In-app notifications are active now. Email, SMS and WhatsApp delivery use development
          simulation until provider credentials (SendGrid / Twilio) are configured for this workspace —
          notification records are still created and visible in the Notification Center.
        </p>
      </Card>
    </div>
  );
}
