export type Role = 'admin' | 'manager' | 'guard' | 'cctv';

export interface User {
  id: string;
  staffId: string | null;
  fullName: string;
  email: string | null;
  mobile: string | null;
  role: Role;
  shift: string | null;
  post: string | null;
  status: 'active' | 'disabled';
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  onDutySince?: string | null;
  todayCheckIn?: string | null;
  todayCheckOut?: string | null;
}

export interface Attendance {
  id: string;
  userId: string;
  guardName: string | null;
  staffId: string | null;
  shift: string | null;
  workDate: string;
  checkInAt: string;
  checkOutAt: string | null;
  dutyMinutes: number | null;
  status: 'on_duty' | 'completed';
  checkInIp: string | null;
  checkOutIp: string | null;
}

export interface Photo {
  id: string;
  mime: string;
  size: number;
  fileName: string;
}

export interface Report {
  id: string;
  userId: string;
  guardName: string | null;
  staffId: string | null;
  guardShift: string | null;
  reportDate: string;
  shift: string;
  category: string;
  categoryLabel: string;
  title: string;
  details: string;
  priority: string;
  status: 'submitted' | 'reviewed' | 'action_required' | 'closed';
  reviewNote: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
  photo: Photo | null;
}

export interface CctvRequest {
  id: string;
  userId: string;
  guardName: string | null;
  staffId: string | null;
  location: string;
  description: string;
  requestDate: string;
  requestTime: string | null;
  priority: string;
  status: 'pending' | 'acknowledged' | 'in_progress' | 'completed' | 'rejected';
  response: string | null;
  respondedByName: string | null;
  respondedAt: string | null;
  createdAt: string;
  photo: Photo | null;
}

export interface ChatMessage {
  id: string;
  threadKey: string;
  senderId: string;
  senderName: string;
  senderRole: Role;
  body: string;
  kind: 'message' | 'announcement';
  createdAt: string;
  photo: Photo | null;
  mine: boolean;
}

export interface Thread {
  threadKey: string;
  type: 'department' | 'direct';
  title: string;
  subtitle: string;
  peer: User | null;
  lastMessage: { body: string; senderName: string; senderId: string; kind: string; createdAt: string } | null;
  unread: number;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Meta {
  hotelName: string;
  timezone: string;
  serverTime: string;
  today: string;
  database: string;
  needsSetup: boolean;
  shifts: string[];
  reportCategories: { value: string; label: string }[];
  priorities: string[];
  reportStatuses: string[];
  cctvStatuses: string[];
  roles: { value: Role; label: string }[];
}

export interface RosterEntry {
  userId: string;
  fullName: string;
  staffId: string | null;
  role: Role;
  shift: string | null;
  status: 'on_duty' | 'completed' | 'off_duty';
  onDutySince: string | null;
  todayCheckIn: string | null;
  todayCheckOut: string | null;
  todayMinutes: number | null;
}

export interface AdminDashboard {
  role: Role;
  today: string;
  stats: {
    guards: number;
    disabled: number;
    onDuty: number;
    reportsToday: number;
    reportsPending: number;
    cctvOpen: number;
    unreadMessages: number;
    notifications: number;
    dutyHoursThisWeek: number;
  };
  onDuty: { fullName: string; staffId: string | null; shift: string | null; since: string }[];
  recentReports: Report[];
}

export interface GuardDashboard {
  role: Role;
  today: string;
  shift: string | null;
  duty: {
    status: 'on_duty' | 'completed' | 'off_duty';
    openShift: Attendance | null;
    todayRecord: Attendance | null;
  };
  stats: {
    dutyHoursThisWeek: number;
    shiftsThisWeek: number;
    reportsToday: number;
    cctvOpen: number;
    unreadMessages: number;
    notifications: number;
  };
  announcements: { id: string; body: string; senderName: string; createdAt: string }[];
}

export type Dashboard = AdminDashboard | GuardDashboard;

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const BASE = '/api';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'same-origin',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    throw new ApiError(res.status, payload?.error || `Request failed (${res.status})`, payload?.code || 'error');
  }
  return payload as T;
}

function json(body: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(body) };
}

function patch(body: unknown): RequestInit {
  return { method: 'PATCH', body: JSON.stringify(body) };
}

export const api = {
  meta: () => request<Meta>('/meta'),
  setupStatus: () => request<{ needsSetup: boolean; setupTokenRequired: boolean; hotelName: string; database: string }>('/setup/status'),
  setup: (body: Record<string, unknown>) => request<{ user: User }>('/setup', json(body)),
  login: (identifier: string, password: string) =>
    request<{ user: User }>('/auth/login', json({ identifier, password })),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  me: () => request<{ user: User; unreadMessages: number; unreadNotifications: number; today: string }>('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/password', json({ currentPassword, newPassword })),

  users: (params: Record<string, string> = {}) =>
    request<{ users: User[] }>(`/users?${new URLSearchParams(params).toString()}`),
  createUser: (body: Record<string, unknown>) => request<{ user: User }>('/users', json(body)),
  updateUser: (id: string, body: Record<string, unknown>) => request<{ user: User }>(`/users/${id}`, patch(body)),
  resetPassword: (id: string, password: string) =>
    request<{ ok: boolean }>(`/users/${id}/password`, json({ password })),
  setUserStatus: (id: string, status: 'active' | 'disabled') =>
    request<{ ok: boolean; status: string }>(`/users/${id}/status`, json({ status })),

  checkIn: () => request<{ attendance: Attendance }>('/attendance/check-in', { method: 'POST' }),
  checkOut: () => request<{ attendance: Attendance }>('/attendance/check-out', { method: 'POST' }),
  myAttendance: () => request<{ records: Attendance[]; openShift: Attendance | null; today: string }>('/attendance/me'),
  attendanceRecords: (params: Record<string, string> = {}) =>
    request<{ records: Attendance[] }>(`/attendance?${new URLSearchParams(params).toString()}`),
  liveRoster: () =>
    request<{ today: string; total: number; onDutyCount: number; completedToday: number; roster: RosterEntry[] }>(
      '/attendance/live',
    ),

  reports: (params: Record<string, string> = {}) =>
    request<{ reports: Report[] }>(`/reports?${new URLSearchParams(params).toString()}`),
  createReport: (body: Record<string, unknown>) => request<{ report: Report }>('/reports', json(body)),
  reviewReport: (id: string, status: string, reviewNote: string) =>
    request<{ ok: boolean }>(`/reports/${id}`, patch({ status, reviewNote })),

  cctv: (params: Record<string, string> = {}) =>
    request<{ requests: CctvRequest[] }>(`/cctv?${new URLSearchParams(params).toString()}`),
  createCctv: (body: Record<string, unknown>) => request<{ request: CctvRequest }>('/cctv', json(body)),
  respondCctv: (id: string, status: string, response: string) =>
    request<{ ok: boolean }>(`/cctv/${id}`, patch({ status, response })),

  threads: () => request<{ threads: Thread[] }>('/threads'),
  messages: (thread: string) => request<{ threadKey: string; messages: ChatMessage[] }>(`/messages?thread=${encodeURIComponent(thread)}`),
  sendMessage: (body: Record<string, unknown>) => request<{ message: ChatMessage }>('/messages', json(body)),
  markRead: (thread: string) => request<{ ok: boolean }>('/messages/read', json({ thread })),

  notifications: () => request<{ notifications: AppNotification[]; unread: number }>('/notifications'),
  markNotificationsRead: (id?: string) => request<{ ok: boolean }>('/notifications/read', json(id ? { id } : {})),

  dashboard: () => request<Dashboard>('/dashboard'),
  audit: () => request<{ entries: { id: string; actorName: string; action: string; entity: string; detail: string; ip: string; createdAt: string }[] }>('/audit'),
};

export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(`${BASE}${path}`, { credentials: 'same-origin' });
  if (!res.ok) {
    let message = `Export failed (${res.status})`;
    try {
      const payload = await res.json();
      if (payload?.error) message = payload.error;
    } catch {
      /* keep default */
    }
    throw new ApiError(res.status, message, 'export_failed');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Reads an image file, downscales it on-device and returns a compact data URL. */
export function readPhoto(file: File, maxEdge = 1400): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file (JPEG, PNG or WEBP)'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('Image is too large. Please choose a photo under 12 MB'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not open that image'));
      img.onload = () => {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process that image'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
