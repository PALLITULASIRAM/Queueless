import { supabase } from '@/lib/supabase';
import type {
  AppUser, ServiceCenter, ServiceCategory, Counter, QueueToken,
  PredictionLog, AppNotification, WaitingHistoryRow, AuditLog,
} from '@/lib/types';

export async function getCenters() {
  const { data, error } = await supabase
    .from('service_centers').select('*').eq('active', true).order('name');
  if (error) throw error;
  return data as ServiceCenter[];
}

export async function getServices(centerId: string) {
  const { data, error } = await supabase
    .from('service_categories').select('*').eq('center_id', centerId)
    .eq('active', true).order('name');
  if (error) throw error;
  return data as ServiceCategory[];
}

export async function getCounters(centerId?: string) {
  let q = supabase.from('counters').select('*').order('counter_number');
  if (centerId) q = q.eq('center_id', centerId);
  const { data, error } = await q;
  if (error) throw error;
  return data as Counter[];
}

export async function getAllUsers() {
  const { data, error } = await supabase.from('app_users').select('*').order('full_name');
  if (error) throw error;
  return data as AppUser[];
}

export async function getTokens(filters: {
  centerId?: string; customerId?: string; statuses?: string[]; limit?: number;
} = {}) {
  let q = supabase.from('queue_tokens').select('*').order('created_at', { ascending: false });
  if (filters.centerId) q = q.eq('center_id', filters.centerId);
  if (filters.customerId) q = q.eq('customer_id', filters.customerId);
  if (filters.statuses) q = q.in('status', filters.statuses);
  q = q.limit(filters.limit ?? 500);
  const { data, error } = await q;
  if (error) throw error;
  return data as QueueToken[];
}

export async function getTodayTokens(centerId: string) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from('queue_tokens').select('*')
    .eq('center_id', centerId)
    .gte('created_at', start.toISOString())
    .order('token_number');
  if (error) throw error;
  return data as QueueToken[];
}

export async function createToken(input: {
  centerId: string; serviceId: string; customerId: string;
  priority?: string; note?: string; scheduledFor?: string | null;
}) {
  const { data, error } = await supabase
    .from('queue_tokens')
    .insert({
      center_id: input.centerId,
      service_id: input.serviceId,
      customer_id: input.customerId,
      priority: input.priority ?? 'regular',
      note: input.note ?? '',
      scheduled_for: input.scheduledFor ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data as QueueToken;
}

export async function callNext(centerId: string, counterId: string, actorId: string) {
  const { data, error } = await supabase.rpc('call_next_token', {
    p_center_id: centerId, p_counter_id: counterId, p_actor: actorId,
  });
  if (error) throw error;
  return (data as QueueToken[])[0] ?? null;
}

export async function completeToken(tokenId: string, actorId: string) {
  const { error } = await supabase.rpc('complete_token', {
    p_token_id: tokenId, p_actor: actorId,
  });
  if (error) throw error;
}

export async function skipToken(tokenId: string, actorId: string) {
  const { error } = await supabase.rpc('skip_token', { p_token_id: tokenId, p_actor: actorId });
  if (error) throw error;
}

export async function recallToken(tokenId: string, actorId: string) {
  const { error } = await supabase.rpc('recall_token', { p_token_id: tokenId, p_actor: actorId });
  if (error) throw error;
}

export async function cancelToken(tokenId: string, actorId: string) {
  const { error } = await supabase.rpc('cancel_token', { p_token_id: tokenId, p_actor: actorId });
  if (error) throw error;
}

export async function approvePriority(tokenId: string, priority: string, actorId: string) {
  const { error } = await supabase.rpc('approve_priority', {
    p_token_id: tokenId, p_priority: priority, p_actor: actorId,
  });
  if (error) throw error;
}

export async function reportDelay(centerId: string, minutes: number, actorId: string) {
  const { error } = await supabase.rpc('report_delay', {
    p_center_id: centerId, p_minutes: minutes, p_actor: actorId,
  });
  if (error) throw error;
}

export async function setCounterOpen(counterId: string, open: boolean, actorId: string) {
  const { error } = await supabase.rpc('set_counter_open', {
    p_counter_id: counterId, p_open: open, p_actor: actorId,
  });
  if (error) throw error;
}

export async function assignCounter(counterId: string, staffId: string | null) {
  const { error } = await supabase
    .from('counters').update({ assigned_staff: staffId }).eq('id', counterId);
  if (error) throw error;
}

export async function getNotifications(userId: string) {
  const { data, error } = await supabase
    .from('notifications').select('*').eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return data as AppNotification[];
}

export async function markNotificationRead(id: string) {
  const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id);
  if (error) throw error;
}

export async function markAllRead(userId: string) {
  const { error } = await supabase
    .from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false);
  if (error) throw error;
}

export async function getWaitingHistory(limit = 8000) {
  const { data, error } = await supabase
    .from('waiting_time_history').select('*').order('recorded_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data as WaitingHistoryRow[];
}

export async function getPredictionLogs(limit = 3000) {
  const { data, error } = await supabase
    .from('prediction_logs').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data as PredictionLog[];
}

export async function insertPredictionLog(log: {
  token_id: string | null; center_id: string; predicted_min: number;
  lower_bound: number | null; upper_bound: number | null;
  model_version: string; features: Record<string, unknown>;
}) {
  const { error } = await supabase.from('prediction_logs').insert(log);
  if (error) throw error;
}

export async function getAuditLogs(limit = 200) {
  const { data, error } = await supabase
    .from('audit_logs').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data as AuditLog[];
}

export async function updateProfile(id: string, patch: { full_name?: string; phone?: string; theme?: string }) {
  const { error } = await supabase.from('app_users').update(patch).eq('id', id);
  if (error) throw error;
}
