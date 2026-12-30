/**
 * Crowd alert rules: staff-defined occupancy thresholds with idempotent,
 * cooled-down notifications to every staff member and admin of the center.
 * Evaluation is cheap and runs alongside the camera feed on the AI page.
 */

import { supabase } from '@/lib/supabase';
import type { AppUser, ServiceCenter } from '@/lib/types';

export interface CrowdAlertRule {
  id: string;
  center_id: string;
  created_by: string;
  name: string;
  threshold_pct: number;
  channel: 'in_app' | 'email' | 'sms' | 'whatsapp';
  cooldown_min: number;
  active: boolean;
  created_at: string;
}

export async function getAlertRules(centerId: string): Promise<CrowdAlertRule[]> {
  const { data, error } = await supabase
    .from('crowd_alert_rules').select('*')
    .eq('center_id', centerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as CrowdAlertRule[];
}

export async function createAlertRule(rule: {
  centerId: string; createdBy: string; name: string;
  thresholdPct: number; channel: CrowdAlertRule['channel']; cooldownMin: number;
}): Promise<CrowdAlertRule> {
  const { data, error } = await supabase
    .from('crowd_alert_rules')
    .insert({
      center_id: rule.centerId,
      created_by: rule.createdBy,
      name: rule.name,
      threshold_pct: rule.thresholdPct,
      channel: rule.channel,
      cooldown_min: rule.cooldownMin,
    })
    .select()
    .single();
  if (error) throw error;
  return data as CrowdAlertRule;
}

export async function toggleAlertRule(id: string, active: boolean): Promise<void> {
  const { error } = await supabase
    .from('crowd_alert_rules').update({ active }).eq('id', id);
  if (error) throw error;
}

export async function deleteAlertRule(id: string): Promise<void> {
  const { error } = await supabase
    .from('crowd_alert_rules').delete().eq('id', id);
  if (error) throw error;
}

export interface AlertEvaluation {
  rule: CrowdAlertRule;
  utilization: number;
  /** idempotency base key for this firing window (rule + hour bucket by cooldown) */
  key: string;
}

/** Which rules are currently breached (utilization above threshold)? */
export function breachedRules(
  rules: CrowdAlertRule[],
  utilizationPct: number,
  now: Date = new Date(),
): AlertEvaluation[] {
  return rules
    .filter((r) => r.active && utilizationPct > r.threshold_pct)
    .map((r) => {
      const bucket = Math.floor(now.getTime() / (r.cooldown_min * 60_000));
      return { rule: r, utilization: utilizationPct, key: `crowd:${r.id}:${bucket}` };
    });
}

/**
 * Fire notifications for breached rules to every staff member and admin.
 * Uses the notifications table's unique idempotency key — repeat evaluations
 * inside a cooldown window are silently skipped by the database.
 */
export async function dispatchCrowdAlerts(
  evals: AlertEvaluation[],
  center: ServiceCenter,
  staff: AppUser[],
): Promise<number> {
  let sent = 0;
  for (const ev of evals) {
    const recipients = staff.filter((s) => s.role === 'staff' || s.role === 'admin');
    for (const recipient of recipients) {
      const channels: CrowdAlertRule['channel'][] = [ev.rule.channel, 'in_app'];
      const rows = Array.from(new Set(channels)).map((channel) => ({
        user_id: recipient.id,
        title: `Crowd alert: ${ev.rule.name}`,
        body: `${center.name} waiting area is at ${ev.utilization}% occupancy (threshold ${ev.rule.threshold_pct}%). Consider opening another counter.`,
        kind: 'warning' as const,
        channel,
        idempotency_key: `${ev.key}:${recipient.id}:${channel}`,
      }));
      const { data, error } = await supabase
        .from('notifications').insert(rows).select('id');
      if (error) {
        if (!error.message.includes('duplicate key')) throw error;
        continue;
      }
      sent += data?.length ?? 0;
    }
  }
  return sent;
}
