export type UserRole = 'ADMIN' | 'USER';
export type UserStatus = 'ACTIVE' | 'LOCKED';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
export type OccurrenceStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED';
export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type NotificationChannel = 'IN_APP' | 'WEB_PUSH' | 'TELEGRAM' | 'MESSENGER' | 'ZALO';
export type JobStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'RETRY' | 'FAILED' | 'SKIPPED' | 'EXPIRED';
export type ThemeMode = 'LIGHT' | 'DARK' | 'SYSTEM';

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role: UserRole;
  status: UserStatus;
  needs_password_setup?: boolean;
  auth_provider?: 'LOCAL' | 'GOOGLE';
  has_password?: boolean;
}

export interface ProfileRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  avatar_url: string | null;
  role: UserRole;
  status: UserStatus;
  locked_reason: string | null;
  locked_at: string | null;
  email_verified: number;
  needs_password_setup?: number;
  auth_provider?: 'LOCAL' | 'GOOGLE';
  has_password?: number;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}
