import type {
  BankId,
  Entry,
  EntryProgress,
  EntryStatus,
  MistakeRecord,
  PracticeMode,
  ProgressState,
  SessionMode,
  SessionRecord,
  SessionScopeType,
} from '../types';
import { en, type Language, type Messages } from '../i18n/en';
import { normalizeDefaultMode } from './modes';

/** Public user JSON returned by /api/auth/* (never includes credentials). */
export interface User {
  id: string;
  username: string;
  email: string;
  autoPlayAudio: boolean;
  /** Account-wide default test mode. Normalized to 'en-zh' if a legacy server omits it. */
  defaultMode: SessionMode;
  createdAt: string;
}

export interface LibrarySummary {
  id: BankId;
  title: string;
  titleZh: string | null;
  description: string;
  order: number;
  groupCount: number;
  entryCount: number;
}

export interface LibraryGroup {
  id: string;
  order: number;
  title: string;
  titleZh?: string | null;
  entryCount: number;
}

export interface LibraryDetail {
  library: LibrarySummary;
  groups: LibraryGroup[];
  entries: Entry[];
}

export interface FieldIssue {
  field: string;
  message: string;
}

export interface AnswerResult {
  correct: boolean;
  entryId: string;
  mode: PracticeMode;
  correctAnswer: {
    term: string;
    clue: string;
    pos: string[];
  };
  progress: EntryProgress & {
    entryId: string;
    status: EntryStatus;
    lastAnsweredAt: string | null;
  };
  mistakeActive: boolean;
}

export type PlannedCount = 10 | 20 | 30 | 50 | 'all' | null;

/** One public row of GET /api/ranking (never contains an email or credentials). */
export interface RankingEntry {
  rank: number;
  username: string;
  learned: number;
  learning: number;
  /** The server flags the caller's row; the UI also matches on username. */
  isCurrentUser?: boolean;
}

/**
 * Global ranking over all libraries. `entries` holds the top `topLimit`
 * learners, while `currentUser` is always the caller's row and may duplicate
 * one of the top rows when the caller is inside the top list.
 */
export interface RankingResponse {
  entries: RankingEntry[];
  currentUser: RankingEntry;
  totalUsers: number;
  topLimit: number;
}

export interface CreateSessionInput {
  scopeType: SessionScopeType;
  libraryId?: BankId;
  groupId?: string;
  mode: SessionMode;
  plannedCount: PlannedCount;
  /** Randomize the saved question order. The UI defaults this to true. */
  shuffle?: boolean;
}

export interface AnswerInput {
  entryId: string;
  mode: PracticeMode;
  answer: string;
  sessionId?: string;
}

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
}

export interface LoginInput {
  identifier: string;
  password: string;
}

/**
 * Partial account-settings update: at least one field. The API sends only the
 * supplied fields, so changing the default mode leaves auto-play untouched.
 */
export type SettingsUpdate =
  | { autoPlayAudio: boolean; defaultMode?: SessionMode }
  | { defaultMode: SessionMode; autoPlayAudio?: boolean };

/**
 * Legacy servers predate `defaultMode`; normalize every user response so the
 * rest of the app can rely on a valid mode (default en-zh).
 */
function normalizeUser(user: User): User {
  return {
    ...user,
    defaultMode: normalizeDefaultMode((user as { defaultMode?: unknown }).defaultMode),
  };
}

interface ErrorEnvelope {
  error?: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };
}

/** Typed error thrown for every non-2xx API response (and for network failures). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: FieldIssue[];

  constructor(status: number, code: string, message: string, details: FieldIssue[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/**
 * Human-readable message for any thrown value, localized through the message
 * dictionary for the active language. API errors are mapped by machine code
 * (`VALIDATION_ERROR`, `NO_MISTAKES`, `NETWORK_ERROR`, ...); validation
 * details win when the server sent them (they are localized client-side via
 * `auth.validation.serverMessage`). Unknown codes fall back to the server's
 * own message in English and to the localized generic error in Chinese.
 */
export function getErrorMessage(
  error: unknown,
  messages: Messages = en,
  language: Language = 'en',
): string {
  const errors = messages.errors;
  if (isApiError(error)) {
    const mapped =
      error.code === 'HTTP_ERROR'
        ? errors.httpStatus(error.status)
        : errors.byCode[error.code];
    if (language === 'zh') {
      return mapped ?? errors.fallback;
    }
    if (error.details.length > 0) return error.details.map((issue) => issue.message).join(' ');
    return mapped ?? error.message ?? errors.fallback;
  }
  if (error instanceof Error && error.message) {
    return language === 'zh' ? errors.fallback : error.message;
  }
  return errors.fallback;
}

function readErrorEnvelope(payload: unknown): { code?: string; message?: string; details: FieldIssue[] } {
  if (typeof payload !== 'object' || payload === null) return { details: [] };
  const envelope = (payload as ErrorEnvelope).error;
  if (typeof envelope !== 'object' || envelope === null) return { details: [] };
  const details = Array.isArray(envelope.details)
    ? envelope.details.filter(
        (issue): issue is FieldIssue =>
          typeof issue === 'object' &&
          issue !== null &&
          typeof (issue as FieldIssue).field === 'string' &&
          typeof (issue as FieldIssue).message === 'string',
      )
    : [];
  return {
    code: typeof envelope.code === 'string' ? envelope.code : undefined,
    message: typeof envelope.message === 'string' ? envelope.message : undefined,
    details,
  };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * Single fetch wrapper for the same-origin JSON API.
 *
 * Development uses Vite's `/api` proxy and production serves the built app from
 * the API server, so a relative URL plus `credentials: 'same-origin'` works in
 * both and keeps the HttpOnly session cookie out of client JavaScript.
 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const init: RequestInit = {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers,
    signal: options.signal,
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      en.errors.byCode.NETWORK_ERROR ?? en.errors.fallback,
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const envelope = readErrorEnvelope(payload);
    throw new ApiError(
      response.status,
      envelope.code ?? 'HTTP_ERROR',
      envelope.message ?? en.errors.httpStatus(response.status),
      envelope.details,
    );
  }

  return payload as T;
}

export const api = {
  async getHealth(): Promise<{ ok: boolean; status: string; database: string }> {
    return request('/api/health');
  },

  async getLibraries(signal?: AbortSignal): Promise<LibrarySummary[]> {
    const data = await request<{ libraries: LibrarySummary[] }>('/api/libraries', { signal });
    return data.libraries;
  },

  async getLibrary(libraryId: BankId, signal?: AbortSignal): Promise<LibraryDetail> {
    return request<LibraryDetail>(`/api/libraries/${encodeURIComponent(libraryId)}`, { signal });
  },

  async register(input: RegisterInput): Promise<User> {
    const data = await request<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: { username: input.username, email: input.email, password: input.password },
    });
    return normalizeUser(data.user);
  },

  async login(input: LoginInput): Promise<User> {
    const data = await request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: { identifier: input.identifier, password: input.password },
    });
    return normalizeUser(data.user);
  },

  async logout(): Promise<void> {
    await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  async getMe(signal?: AbortSignal): Promise<User> {
    const data = await request<{ user: User }>('/api/auth/me', { signal });
    return normalizeUser(data.user);
  },

  async updateSettings(input: SettingsUpdate): Promise<User> {
    const body: Record<string, unknown> = {};
    if (input.autoPlayAudio !== undefined) body.autoPlayAudio = input.autoPlayAudio;
    if (input.defaultMode !== undefined) body.defaultMode = input.defaultMode;
    const data = await request<{ user: User }>('/api/auth/settings', {
      method: 'PATCH',
      body,
    });
    return normalizeUser(data.user);
  },

  async getProgress(signal?: AbortSignal): Promise<ProgressState> {
    return request<ProgressState>('/api/progress', { signal });
  },

  async getMistakes(signal?: AbortSignal): Promise<MistakeRecord[]> {
    const data = await request<{ mistakes: MistakeRecord[] }>('/api/mistakes', { signal });
    return data.mistakes;
  },

  async getRanking(signal?: AbortSignal): Promise<RankingResponse> {
    return request<RankingResponse>('/api/ranking', { signal });
  },

  async answer(input: AnswerInput): Promise<AnswerResult> {
    const body: Record<string, unknown> = {
      entryId: input.entryId,
      mode: input.mode,
      answer: input.answer,
    };
    if (input.sessionId !== undefined) body.sessionId = input.sessionId;
    return request<AnswerResult>('/api/answers', { method: 'POST', body });
  },

  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const body: Record<string, unknown> = {
      scopeType: input.scopeType,
      mode: input.mode,
      plannedCount: input.plannedCount,
    };
    if (input.libraryId !== undefined) body.libraryId = input.libraryId;
    if (input.groupId !== undefined) body.groupId = input.groupId;
    if (input.shuffle !== undefined) body.shuffle = input.shuffle;
    const data = await request<{ session: SessionRecord }>('/api/sessions', {
      method: 'POST',
      body,
    });
    return data.session;
  },

  async completeSession(sessionId: string): Promise<SessionRecord> {
    const data = await request<{ session: SessionRecord }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/complete`,
      { method: 'POST' },
    );
    return data.session;
  },
};
