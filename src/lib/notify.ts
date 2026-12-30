import { supabase } from '@/lib/supabase';
import type { QueueToken, AppNotification, ServiceCenter, ServiceCategory, Counter } from '@/lib/types';

export interface NotificationPreferences {
  user_id: string;
  channel_in_app: boolean;
  channel_email: boolean;
  channel_sms: boolean;
  channel_whatsapp: boolean;
  notify_turn_approaching: boolean;
  notify_leave_by: boolean;
  notify_delays: boolean;
  approach_threshold: number;
  leave_buffer_min: number;
  quiet_start: number;
  quiet_end: number;
}

const DEFAULT_PREFS: Omit<NotificationPreferences, 'user_id'> = {
  channel_in_app: true,
  channel_email: false,
  channel_sms: true,
  channel_whatsapp: true,
  notify_turn_approaching: true,
  notify_leave_by: true,
  notify_delays: true,
  approach_threshold: 3,
  leave_buffer_min: 15,
  quiet_start: 22,
  quiet_end: 7,
};

export async function getPreferences(userId: string): Promise<NotificationPreferences> {
  const { data } = await supabase
    .from('notification_preferences').select('*').eq('user_id', userId).maybeSingle();
  return data ?? { user_id: userId, ...DEFAULT_PREFS };
}

export async function savePreferences(prefs: NotificationPreferences): Promise<void> {
  const { error } = await supabase
    .from('notification_preferences')
    .upsert(prefs, { onConflict: 'user_id', ignoreDuplicates: false });
  if (error) throw error;
}

/**
 * Idempotent notification insert. A unique index on `idempotency_key` means a
 * repeated cycle that produces the same key (same token + same event kind +
 * same minute) is silently skipped instead of sending again.
 */
export async function sendNotification(input: {
  userId: string;
  idempotencyKey: string;
  title: string;
  body: string;
  kind: AppNotification['kind'];
  channels: Array<'in_app' | 'email' | 'sms' | 'whatsapp'>;
  tokenId?: string | null;
}): Promise<boolean> {
  if (input.channels.length === 0) return false;
  const rows = input.channels.map((channel) => ({
    user_id: input.userId,
    title: input.title,
    body: input.body,
    kind: input.kind,
    channel,
    token_id: input.tokenId ?? null,
    idempotency_key: `${input.idempotencyKey}:${channel}`,
  }));
  const { data, error } = await supabase
    .from('notifications').insert(rows).select('id');
  if (error) {
    // unique violation → already sent in a previous cycle; anything else is real
    if (!error.message.includes('duplicate key')) throw error;
    return false;
  }
  return (data?.length ?? 0) > 0;
}

export interface NotifyContext {
  token: QueueToken;
  center: ServiceCenter;
  service: ServiceCategory;
  counters: Counter[];
  ahead: number;
  predictedWaitMin: number;
  prefs: NotificationPreferences;
  /** waiting tokens at this center over the last hour vs the hour before */
  recentArrivals: number;
  now?: Date;
}

export interface EngineEvent {
  key: string;      // idempotency base key
  title: string;
  body: string;
  kind: AppNotification['kind'];
}

/** Minute-level bucket used in idempotency keys so re-evaluation in the same minute is safe. */
function minuteBucket(now: Date): string {
  return `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
}

function inQuietHours(now: Date, prefs: NotificationPreferences): boolean {
  const h = now.getHours();
  const { quiet_start: s, quiet_end: e } = prefs;
  return s > e ? (h >= s || h < e) : (h >= s && h < e);
}

/**
 * Decide which proactive notifications a customer's token deserves right now.
 * Pure function — the caller fetches data and calls sendNotification per event.
 */
export function evaluateEvents(ctx: NotifyContext): EngineEvent[] {
  const now = ctx.now ?? new Date();
  if (ctx.token.status !== 'waiting') return [];
  if (inQuietHours(now, ctx.prefs)) return [];

  const events: EngineEvent[] = [];
  const bucket = minuteBucket(now);
  const open = Math.max(1, ctx.counters.filter((c) => c.is_open).length);
  const estCallIn = Math.max(0, Math.round((ctx.predictedWaitMin * 60) / 60)); // minutes until likely called

  // 1. Turn approaching: at or below the customer's chosen threshold
  if (ctx.prefs.notify_turn_approaching && ctx.ahead > 0 && ctx.ahead <= ctx.prefs.approach_threshold) {
    events.push({
      key: `approach:${ctx.token.id}:${ctx.ahead}`,
      title: 'Your turn is approaching',
      body: `${ctx.ahead} ${ctx.ahead === 1 ? 'person is' : 'people are'} ahead of you at ${ctx.center.name}. Estimated call in about ${estCallIn} min. Please head to the waiting area.`,
      kind: 'warning',
    });
  }

  // 2. Leave-by recommendation: predicted call time minus travel buffer
  if (ctx.prefs.notify_leave_by && ctx.ahead > ctx.prefs.approach_threshold) {
    const callAt = new Date(now.getTime() + estCallIn * 60000);
    const leaveAt = new Date(callAt.getTime() - ctx.prefs.leave_buffer_min * 60000);
    const leaveIn = Math.round((leaveAt.getTime() - now.getTime()) / 60000);
    if (leaveIn <= 0) {
      events.push({
        key: `leave:${ctx.token.id}:${bucket}`,
        title: 'Time to leave for your appointment',
        body: `With the current queue you would be called around ${callAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Allowing your ${ctx.prefs.leave_buffer_min}-minute travel buffer, you should leave now to reach ${ctx.center.name} on time.`,
        kind: 'info',
      });
    }
  }

  // 3. Unexpected delay: arrivals spiked or wait grew vs the stable baseline
  if (ctx.prefs.notify_delays && ctx.recentArrivals >= 5) {
    events.push({
      key: `delay:${ctx.token.id}:${bucket}`,
      title: 'Unexpected delay at ' + ctx.center.name,
      body: `${ctx.recentArrivals} customers joined the queue in the last hour. Your estimated wait increased to about ${ctx.predictedWaitMin} min. We will keep you posted.`,
      kind: 'error',
    });
  }

  return events;
}

export async function notifyForToken(ctx: NotifyContext): Promise<number> {
  const events = evaluateEvents(ctx);
  let sent = 0;
  for (const ev of events) {
    const channels = (['in_app', 'email', 'sms', 'whatsapp'] as const)
      .filter((c) => ctx.prefs[`channel_${c}` as const]);
    const ok = await sendNotification({
      userId: ctx.token.customer_id,
      idempotencyKey: ev.key,
      title: ev.title,
      body: ev.body,
      kind: ev.kind,
      channels,
      tokenId: ctx.token.id,
    });
    if (ok) sent += 1;
  }
  return sent;
}
