import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, BrainCircuit, Sparkles, Bot, ListOrdered, Monitor, Map,
  LogOut, Sun, Moon, QrCode,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { supabase } from '@/lib/supabase';

const nav = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/prediction', label: 'AI Predictions', icon: BrainCircuit, end: false },
  { to: '/admin/intelligence', label: 'AI Intelligence', icon: Sparkles, end: false },
  { to: '/admin/agent', label: 'Queue Agent', icon: Bot, end: false },
  { to: '/admin/floormap', label: 'Floor Map', icon: Map, end: false },
  { to: '/admin/queue', label: 'Queue', icon: ListOrdered, end: false },
  { to: '/admin/counters', label: 'Counters', icon: Monitor, end: false },
];

export default function AdminLayout() {
  const { profile } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <button onClick={() => navigate('/admin')} className="flex items-center gap-2">
            <div className="rounded-xl bg-teal-600 p-1.5 text-white">
              <QrCode className="h-5 w-5" />
            </div>
            <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              QueueLess <span className="text-sm font-normal text-slate-500">Admin</span>
            </span>
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={toggle}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <button
              onClick={async () => { await supabase.auth.signOut(); navigate('/login'); }}
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <aside className="sticky top-24 hidden h-fit w-56 shrink-0 md:block">
          <nav className="space-y-1">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`
                }
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            ))}
          </nav>
          {profile && (
            <div className="mt-6 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-sm font-medium text-slate-900 dark:text-white">{profile.full_name}</p>
              <p className="mt-0.5 text-xs capitalize text-slate-500">{profile.role}</p>
            </div>
          )}
        </aside>

        <main className="min-w-0 flex-1 pb-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
