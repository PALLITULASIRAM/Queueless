import { Link, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  QrCode, ArrowRight, Clock, BrainCircuit, Radio, ShieldCheck, Building2,
  Stethoscope, Landmark, Landmark as Landmark2, FlaskConical, UtensilsCrossed, Headset, Sun, Moon,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

const features = [
  {
    icon: Clock,
    title: 'Skip the physical line',
    body: 'Take a digital token, watch your position live, and arrive exactly when it is your turn.',
  },
  {
    icon: BrainCircuit,
    title: 'AI wait predictions',
    body: 'A gradient-boosted model trained on your own historical queue data estimates your wait in minutes.',
  },
  {
    icon: Radio,
    title: 'Real-time tracking',
    body: 'Every counter call updates all screens instantly over a live connection — no refresh needed.',
  },
  {
    icon: ShieldCheck,
    title: 'Fair, auditable priority',
    body: 'Emergency, elderly and accessibility priorities are handled transparently with full audit logs.',
  },
];

const centerTypes = [
  { icon: Stethoscope, label: 'Hospitals' },
  { icon: Landmark, label: 'Banks' },
  { icon: Landmark2, label: 'Government offices' },
  { icon: FlaskConical, label: 'Laboratories' },
  { icon: UtensilsCrossed, label: 'Restaurants' },
  { icon: Headset, label: 'Service centers' },
];

export default function Landing() {
  const { session } = useAuth();
  const { theme, toggle } = useTheme();
  if (session) return <Navigate to="/go" replace />;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <div className="flex items-center gap-2">
          <div className="rounded-xl bg-teal-500 p-1.5 text-slate-950">
            <QrCode className="h-5 w-5" />
          </div>
          <span className="text-lg font-semibold tracking-tight">QueueLess</span>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={toggle} className="rounded-xl p-2 text-slate-400 hover:text-white" aria-label="Toggle theme">
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <Link to="/login" className="rounded-xl px-4 py-2 text-sm font-medium text-slate-200 hover:text-white">
            Sign in
          </Link>
          <Link
            to="/register"
            className="rounded-xl bg-teal-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-teal-400"
          >
            Get started
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 text-center">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <p className="mx-auto mb-4 w-fit rounded-full border border-teal-500/30 bg-teal-500/10 px-4 py-1 text-xs font-medium text-teal-300">
            Smart queue management with AI wait prediction
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
            Skip the Wait.
            <br />
            <span className="bg-gradient-to-r from-teal-300 to-emerald-300 bg-clip-text text-transparent">
              Know Your Time.
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-slate-400">
            QueueLess replaces physical lines with digital tokens, live queue positions and
            AI-powered waiting-time predictions for hospitals, banks, government offices and more.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-6 py-3 text-sm font-medium text-slate-950 transition hover:bg-teal-400"
            >
              Take a token
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-6 py-3 text-sm font-medium text-slate-200 transition hover:bg-slate-900"
            >
              Sign in
            </Link>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.5 }}
          className="mx-auto mt-16 max-w-3xl rounded-3xl border border-slate-800 bg-slate-900/70 p-8 shadow-2xl shadow-teal-500/5"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <p className="text-xs uppercase tracking-widest text-slate-500">Now serving</p>
              <p className="text-3xl font-semibold text-teal-300">B-042</p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-widest text-slate-500">Your token</p>
              <p className="text-3xl font-semibold">B-047</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4 pt-4 text-center">
            <div>
              <p className="text-2xl font-semibold">5</p>
              <p className="text-xs text-slate-500">people ahead</p>
            </div>
            <div>
              <p className="text-2xl font-semibold text-teal-300">~18 min</p>
              <p className="text-xs text-slate-500">predicted wait</p>
            </div>
            <div>
              <p className="text-2xl font-semibold">4</p>
              <p className="text-xs text-slate-500">counters open</p>
            </div>
          </div>
        </motion.div>
      </section>

      <section className="border-t border-slate-800/60 bg-slate-900/40 py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
            Everything a modern queue needs
          </h2>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08 }}
                className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6"
              >
                <div className="mb-4 w-fit rounded-xl bg-teal-500/10 p-2.5 text-teal-300">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="font-medium">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{f.body}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-slate-800/60 py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4">
            {centerTypes.map((c) => (
              <div key={c.label} className="flex items-center gap-2 text-sm text-slate-500">
                <c.icon className="h-4 w-4" />
                {c.label}
              </div>
            ))}
          </div>
          <p className="mt-10 flex items-center justify-center gap-2 text-xs text-slate-600">
            <Building2 className="h-3.5 w-3.5" />
            One platform for every walk-in service
          </p>
        </div>
      </section>

      <footer className="border-t border-slate-800/60 py-8 text-center text-xs text-slate-600">
        QueueLess — Smart Queue Management & AI Waiting-Time Prediction
      </footer>
    </div>
  );
}
