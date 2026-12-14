export type UserRole = 'ADMIN' | 'USER';
export type UserStatus = 'ACTIVE' | 'LOCKED';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
export type OccurrenceStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED';
export type NotificationChannel = 'IN_APP' | 'WEB_PUSH' | 'TELEGRAM' | 'MESSENGER' | 'ZALO';
export type ThemeMode = 'LIGHT' | 'DARK' | 'SYSTEM';

export interface User {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role: UserRole;
  status: UserStatus;
  locked_reason?: string | null;
  needs_password_setup?: boolean;
  auth_provider?: 'LOCAL' | 'GOOGLE';
  has_password?: boolean;
  created_at?: string;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  color: string;
  icon: string | null;
  schedule_count?: number;
}

export interface ScheduleOccurrence {
  id: string;
  schedule_id: string;
  original_start_at: string;
  start_at: string;
  end_at: string | null;
  status: OccurrenceStatus;
  title: string;
  title_override: string | null;
  description: string | null;
  location: string | null;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
  all_day: number | boolean;
  priority: Priority;
  is_recurring: number | boolean;
  completed_at: string | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  channel: NotificationChannel;
  status: string;
  is_read: number;
  sent_at: string | null;
  created_at: string;
}

export interface UserSettings {
  user_id: string;
  theme: ThemeMode;
  font_size?: 'SMALL' | 'NORMAL' | 'LARGE';
  timezone: string;
  language: 'vi' | 'en';
  time_format: '12H' | '24H';
  default_reminder: number;
  week_start: number;
  quiet_hours_enabled: number;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  daily_summary_enabled: number;
  daily_summary_time: string | null;
}

export interface IntegrationItem {
  id: string;
  provider: 'TELEGRAM' | 'MESSENGER' | 'ZALO';
  external_user_id: string;
  external_chat_id: string | null;
  status: 'CONNECTED' | 'DISCONNECTED';
  connected_at: string;
}
