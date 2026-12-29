export type Role = 'admin' | 'staff' | 'customer';
export type TokenStatus = 'waiting' | 'called' | 'serving' | 'completed' | 'cancelled' | 'skipped';
export type Priority = 'emergency' | 'disability' | 'elderly' | 'appointment' | 'regular';
export type CenterType = 'hospital' | 'bank' | 'government' | 'laboratory' | 'restaurant' | 'service';

export interface AppUser {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  phone: string | null;
  avatar_url: string | null;
  theme: 'light' | 'dark';
  created_at: string;
}

export interface ServiceCenter {
  id: string;
  name: string;
  type: CenterType;
  address: string;
  city: string;
  description: string;
  open_hour: number;
  close_hour: number;
  active: boolean;
  lat: number | null;
  lng: number | null;
  created_at: string;
}

export interface ServiceCategory {
  id: string;
  center_id: string;
  name: string;
  description: string;
  base_duration_min: number;
  icon: string;
  active: boolean;
  created_at: string;
}

export interface Counter {
  id: string;
  center_id: string;
  name: string;
  counter_number: number;
  assigned_staff: string | null;
  is_open: boolean;
  created_at: string;
}

export interface QueueToken {
  id: string;
  token_number: number;
  center_id: string;
  service_id: string;
  customer_id: string;
  counter_id: string | null;
  status: TokenStatus;
  priority: Priority;
  priority_approved_by: string | null;
  note: string;
  scheduled_for: string | null;
  called_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface PredictionLog {
  id: string;
  token_id: string | null;
  center_id: string;
  predicted_min: number;
  lower_bound: number | null;
  upper_bound: number | null;
  model_version: string;
  actual_min: number | null;
  absolute_error: number | null;
  features: Record<string, unknown>;
  created_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  channel: 'in_app' | 'email' | 'sms' | 'whatsapp';
  read: boolean;
  token_id: string | null;
  created_at: string;
}

export interface WaitingHistoryRow {
  id: string;
  center_id: string;
  service_id: string;
  people_ahead: number;
  active_counters: number;
  wait_minutes: number;
  hour_of_day: number;
  day_of_week: number;
  base_duration: number;
  recorded_at: string;
}

export interface AuditLog {
  id: string;
  actor: string | null;
  action: string;
  entity: string;
  entity_id: string;
  detail: Record<string, unknown>;
  created_at: string;
}
