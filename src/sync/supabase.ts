import AsyncStorage from '@react-native-async-storage/async-storage';
import {SUPABASE_ANON_KEY, SUPABASE_URL, isCloudConfigured} from '../config';

const AUTH_KEY = 'optimizer.auth.v1';

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  /** Unix ms. */
  expires_at: number;
  user_id: string;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface RawAuthResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: {id?: string};
  error?: string;
  error_description?: string;
  msg?: string;
}

let cached: AuthSession | null = null;
let inFlight: Promise<AuthSession> | null = null;

function timeoutSignal(ms: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

async function postAuth(
  path: string,
  body: Record<string, unknown>,
): Promise<RawAuthResponse> {
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: timeoutSignal(20_000),
  });

  const text = await response.text();
  let data: RawAuthResponse = {};
  try {
    data = text ? (JSON.parse(text) as RawAuthResponse) : {};
  } catch {
    data = {msg: text.slice(0, 200)};
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data.error ?? 'auth_failed',
      data.error_description ?? data.msg ?? `Auth failed (${response.status})`,
    );
  }
  return data;
}

function toSession(raw: RawAuthResponse): AuthSession {
  if (!raw.access_token || !raw.user?.id) {
    throw new ApiError(500, 'auth_shape', 'Auth response was missing a token');
  }
  return {
    access_token: raw.access_token,
    refresh_token: raw.refresh_token ?? '',
    expires_at: Date.now() + Math.max(60, (raw.expires_in ?? 3600) - 90) * 1000,
    user_id: raw.user.id,
  };
}

async function readStored(): Promise<AuthSession | null> {
  if (cached) {
    return cached;
  }
  const raw = await AsyncStorage.getItem(AUTH_KEY);
  if (!raw) {
    return null;
  }
  try {
    cached = JSON.parse(raw) as AuthSession;
    return cached;
  } catch {
    await AsyncStorage.removeItem(AUTH_KEY);
    return null;
  }
}

async function persist(session: AuthSession): Promise<void> {
  cached = session;
  await AsyncStorage.setItem(AUTH_KEY, JSON.stringify(session));
}

async function signInAnonymously(): Promise<AuthSession> {
  // Supabase anonymous sign-in is a normal /signup with no email/password.
  const raw = await postAuth('/auth/v1/signup', {
    data: {},
    gotrue_meta_security: {},
  });
  return toSession(raw);
}

async function refresh(session: AuthSession): Promise<AuthSession> {
  if (!session.refresh_token) {
    const fresh = await signInAnonymously();
    await persist(fresh);
    return fresh;
  }
  try {
    const raw = await postAuth('/auth/v1/token?grant_type=refresh_token', {
      refresh_token: session.refresh_token,
    });
    const next = toSession(raw);
    await persist(next);
    return next;
  } catch (error) {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
      const fresh = await signInAnonymously();
      await persist(fresh);
      return fresh;
    }
    throw error;
  }
}

/**
 * Returns a valid session, signing in anonymously on first use and
 * refreshing at ~90 seconds before expiry.
 */
export async function ensureAuth(force = false): Promise<AuthSession> {
  if (!isCloudConfigured()) {
    throw new ApiError(0, 'not_configured', 'Cloud sync is not configured');
  }
  if (inFlight) {
    return inFlight;
  }
  inFlight = (async () => {
    const stored = await readStored();
    if (stored && !force && stored.expires_at > Date.now()) {
      return stored;
    }
    if (stored) {
      return refresh(stored);
    }
    // Persist the very first anonymous session. Without this every API call
    // signs up a brand-new user, so the token no longer matches the owner_id
    // written moments earlier (RLS 42501) and the backend fills with orphans.
    const fresh = await signInAnonymously();
    await persist(fresh);
    return fresh;
  })();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

export async function currentAuth(): Promise<AuthSession | null> {
  return readStored();
}

export async function clearAuth(): Promise<void> {
  cached = null;
  await AsyncStorage.removeItem(AUTH_KEY);
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  prefer?: string;
  /** Auth endpoints use the anon key only. */
  auth?: boolean;
  /** Pin the exact session that owns the row being written. */
  session?: AuthSession;
  timeoutMs?: number;
}

export async function apiRequest<T = unknown>(
  options: RequestOptions,
): Promise<T | null> {
  if (!isCloudConfigured()) {
    throw new ApiError(0, 'not_configured', 'Cloud sync is not configured');
  }
  const session =
    options.auth === false
      ? null
      : options.session ?? (await ensureAuth());
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (session) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  const response = await fetch(`${SUPABASE_URL}${options.path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: timeoutSignal(options.timeoutMs ?? 20_000),
  });

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {message: text.slice(0, 300)};
    }
  }

  if (!response.ok) {
    const record = (data ?? {}) as {
      code?: string;
      message?: string;
      hint?: string;
    };
    throw new ApiError(
      response.status,
      record.code ?? 'http_error',
      record.message ?? record.hint ?? `Request failed (${response.status})`,
    );
  }

  return data as T;
}
