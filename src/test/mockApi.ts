import { vi } from 'vitest';
import { GENERATED_VOCAB } from '../data/generated';
import { getGloss } from '../lib/gloss';
import { DEFAULT_TEST_MODE } from '../lib/modes';
import type {
  LibraryDetail,
  LibrarySummary,
  RankingEntry,
  RankingResponse,
  User,
} from '../lib/api';
import { BANK_IDS, PRACTICE_MODES } from '../types';
import type {
  BankId,
  BankModeStats,
  DailyStat,
  Entry,
  EntryProgress,
  MistakeRecord,
  ModeStat,
  PracticeMode,
  ProgressState,
  SessionMode,
  SessionRecord,
  SessionScopeType,
} from '../types';

const ALL_ENTRIES: readonly Entry[] = BANK_IDS.flatMap((bank) => GENERATED_VOCAB[bank].entries);
const ENTRY_MAP = new Map(ALL_ENTRIES.map((entry) => [entry.id, entry] as const));
const ENTRIES_BY_BANK: Record<BankId, readonly Entry[]> = {
  units: GENERATED_VOCAB.units.entries,
  topics: GENERATED_VOCAB.topics.entries,
  roots: GENERATED_VOCAB.roots.entries,
};

/** Mirrors server/src/data/library-meta.ts so API-driven pages get the same metadata. */
const LIBRARY_META: Array<{ id: BankId; order: number; title: string; titleZh: string; description: string }> = [
  {
    id: 'units',
    order: 1,
    title: 'Unit Words',
    titleZh: '单元词汇',
    description: 'The core KET word list, organised into 30 study units.',
  },
  {
    id: 'topics',
    order: 2,
    title: 'Topic Words',
    titleZh: '话题词汇',
    description: 'Everyday vocabulary grouped into 43 useful topics, from food to travel.',
  },
  {
    id: 'roots',
    order: 3,
    title: 'Roots & Affixes',
    titleZh: '词根词缀',
    description: 'Prefixes, roots, and suffixes that help you unlock unfamiliar words.',
  },
];

export interface MockAccount {
  username: string;
  password: string;
  user: User;
}

/**
 * Extra ranking totals for learners other than the signed-in account.
 * A seed matching an account (case-insensitive) overrides that account's
 * totals; an unmatched seed adds a learner row. The signed-in user's own
 * totals always come from their live progress (`entries`/answers).
 */
export interface MockRankingSeed {
  username: string;
  learned: number;
  learning: number;
}

export interface MockFailure {
  method: string;
  pathPrefix: string;
  status: number;
  code: string;
  message: string;
}

export interface ApiCall {
  method: string;
  path: string;
  body: unknown;
}

export interface MockApiOptions {
  /** Initial signed-in user; omit/null for a signed-out browser. */
  user?: User | null;
  accounts?: MockAccount[];
  entries?: Record<string, EntryProgress>;
  modeStats?: Partial<Record<BankId, Partial<Record<PracticeMode, ModeStat>>>>;
  dailyStats?: DailyStat[];
  sessions?: SessionRecord[];
  /** Entry ids that start as active mistakes. */
  mistakes?: string[];
  /** Optional ranking totals for other learners; see MockRankingSeed. */
  ranking?: MockRankingSeed[];
  /** Optional one-shot failure consumed by the first matching request. */
  failure?: MockFailure;
}

/** Helper for building an EntryProgress row the way the server would report it. */
export function progressEntry(
  seen: number,
  correct: number,
  wrong: number,
  correctStreak: number,
): EntryProgress {
  const learned = correctStreak >= 2;
  return {
    learned,
    status: learned ? 'learned' : 'learning',
    correctStreak,
    seen,
    correct,
    wrong,
    lastAnsweredAt: new Date().toISOString(),
  };
}

export function emptyModeStats(): BankModeStats {
  const result = {} as BankModeStats;
  for (const bank of BANK_IDS) {
    result[bank] = {} as Record<PracticeMode, ModeStat>;
    for (const mode of PRACTICE_MODES) result[bank][mode] = { correct: 0, total: 0 };
  }
  return result;
}

function normalizeSpelling(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[\u2010-\u2015\u2212-]/g, ' ')
    .replace(/[.,()]/g, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function glossKey(entry: Entry): string {
  const pos = [...entry.pos]
    .map((token) => token.toLowerCase())
    .sort()
    .join('/');
  const clue = entry.clue.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return `${pos}|${clue}`;
}

function normalizeGloss(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ');
}

/** Mirrors the server's answer rules (same-library synonyms, variants, clue-only en-zh). */
function evaluateAnswer(entry: Entry, mode: PracticeMode, answer: string): boolean {
  const bankEntries = ENTRIES_BY_BANK[entry.bank];
  const candidates = bankEntries.filter(
    (candidate) => candidate.id === entry.id || glossKey(candidate) === glossKey(entry),
  );
  if (mode === 'en-zh') {
    const normalized = normalizeGloss(answer);
    return candidates.some(
      (candidate) =>
        normalized === normalizeGloss(getGloss(candidate)) ||
        normalized === normalizeGloss(candidate.clue),
    );
  }
  const accepted = new Set<string>();
  for (const candidate of candidates) {
    for (const variant of candidate.variants) {
      const normalized = normalizeSpelling(variant);
      if (normalized) accepted.add(normalized);
    }
  }
  return accepted.has(normalizeSpelling(answer));
}

interface MockResponse {
  status: number;
  body?: unknown;
}

function toResponse({ status, body }: MockResponse): Response {
  const text = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
  } as unknown as Response;
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: Array<{ field: string; message: string }>,
): MockResponse {
  return {
    status,
    body: { error: { code, message, ...(details ? { details } : {}) } },
  };
}

function librarySummaries(): LibrarySummary[] {
  return LIBRARY_META.map((meta) => ({
    id: meta.id,
    title: meta.title,
    titleZh: meta.titleZh,
    description: meta.description,
    order: meta.order,
    groupCount: GENERATED_VOCAB[meta.id].groups.length,
    entryCount: GENERATED_VOCAB[meta.id].entries.length,
  }));
}

function libraryDetail(bank: BankId): LibraryDetail {
  const summary = librarySummaries().find((library) => library.id === bank);
  if (!summary) throw new Error(`Unknown bank ${bank}`);
  const data = GENERATED_VOCAB[bank];
  const counts = new Map<string, number>();
  for (const entry of data.entries) counts.set(entry.groupId, (counts.get(entry.groupId) ?? 0) + 1);
  return {
    library: summary,
    groups: data.groups.map((group) => ({
      id: group.id,
      order: group.order,
      title: group.title,
      ...(group.titleZh ? { titleZh: group.titleZh } : {}),
      entryCount: counts.get(group.id) ?? 0,
    })),
    entries: data.entries,
  };
}

function isBankId(value: unknown): value is BankId {
  return typeof value === 'string' && (BANK_IDS as readonly string[]).includes(value);
}

function isPracticeMode(value: unknown): value is PracticeMode {
  return typeof value === 'string' && (PRACTICE_MODES as readonly string[]).includes(value);
}

function isSessionMode(value: unknown): value is SessionMode {
  return value === 'mixed' || isPracticeMode(value);
}

function shuffleIds(ids: readonly string[]): string[] {
  const copy = [...ids];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    const current = copy[index];
    const other = copy[target];
    if (current === undefined || other === undefined) continue;
    copy[index] = other;
    copy[target] = current;
  }
  return copy;
}

function compareUsernames(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
}

const RANKING_TOP_LIMIT = 10;

/**
 * Internal mistake row. `mistakesCorrectStreak` mirrors migration 006: it is
 * independent of the global correctStreak/learned and is never returned by the
 * API, so only the MockApi (and product tests) can inspect it.
 */
export interface MockMistakeRow {
  active: boolean;
  mistakeCount: number;
  firstMistakenAt: string;
  lastMistakenAt: string;
  mistakesCorrectStreak: number;
}

/**
 * In-memory stand-in for the MySQL/Express backend, wired into `fetch` so
 * component tests exercise the real API client, AuthProvider, route guards,
 * AuthedApp and progress contexts end to end without a server.
 */
export class MockApi {
  currentUser: User | null;
  accounts: MockAccount[];
  entries: Record<string, EntryProgress>;
  modeStats: BankModeStats;
  dailyStats: DailyStat[];
  sessions: SessionRecord[];
  mistakes: Map<string, MockMistakeRow>;
  calls: ApiCall[] = [];
  private failure: MockFailure | null = null;
  private sessionAnswers = new Map<string, Set<string>>();
  private rankingSeeds: MockRankingSeed[];
  private counter = 0;

  constructor(options: MockApiOptions = {}) {
    this.failure = options.failure ?? null;
    this.rankingSeeds = (options.ranking ?? []).map((seed) => ({ ...seed }));
    this.currentUser = options.user ?? null;
    this.accounts = [...(options.accounts ?? [])];
    // Mirror the backend migration: the shared guest account always exists
    // (username guest / password 12345678). Tests may pass their own row.
    if (!this.accounts.some((account) => account.username.toLowerCase() === 'guest')) {
      const guestUser = makeUser({
        id: 'user-guest',
        username: 'guest',
      });
      this.accounts.push({
        username: 'guest',
        password: '12345678',
        user: guestUser,
      });
    }
    this.entries = {};
    for (const [entryId, row] of Object.entries(options.entries ?? {})) {
      this.entries[entryId] = { ...row, entryId };
    }
    this.modeStats = emptyModeStats();
    if (options.modeStats) {
      for (const bank of BANK_IDS) {
        for (const mode of PRACTICE_MODES) {
          const stat = options.modeStats[bank]?.[mode];
          if (stat) this.modeStats[bank][mode] = { ...stat };
        }
      }
    }
    this.dailyStats = [...(options.dailyStats ?? [])];
    this.sessions = (options.sessions ?? []).map((session) => ({ ...session, entryIds: [...session.entryIds] }));
    this.mistakes = new Map();
    const now = new Date().toISOString();
    for (const entryId of options.mistakes ?? []) {
      this.mistakes.set(entryId, {
        active: true,
        mistakeCount: 1,
        firstMistakenAt: now,
        lastMistakenAt: now,
        mistakesCorrectStreak: 0,
      });
    }
    for (const session of this.sessions) this.sessionAnswers.set(session.id, new Set());
  }

  install(): void {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => this.handleRequest(input, init)),
    );
  }

  /** Makes the next matching request fail once (for error/retry tests). */
  queueFailure(failure: MockFailure): void {
    this.failure = failure;
  }

  private todayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private sessionById(id: string): SessionRecord | undefined {
    return this.sessions.find((session) => session.id === id);
  }

  private activeMistakeIds(): string[] {
    // Active rows are independent of global LEARNED: a learned-but-active entry
    // stays here until the strict MISTAKES-only streak resolves it.
    return [...this.mistakes.entries()]
      .filter(([, row]) => row.active)
      .map(([entryId]) => entryId);
  }

  progressResponse(): ProgressState {
    const entries: Record<string, EntryProgress> = {};
    let learned = 0;
    let learning = 0;
    let totalAnswers = 0;
    let correctAnswers = 0;

    for (const [entryId, row] of Object.entries(this.entries)) {
      if (row.seen <= 0) continue;
      const status = row.learned ? 'learned' : 'learning';
      entries[entryId] = { ...row, entryId, status };
      if (row.learned) learned += 1;
      else learning += 1;
      totalAnswers += row.seen;
      correctAnswers += row.correct;
    }

    const practised = learned + learning;
    const todayKey = this.todayKey();
    const today = this.dailyStats.find((day) => day.date === todayKey) ?? {
      date: todayKey,
      answered: 0,
      correct: 0,
    };
    const completed = this.sessions
      .filter((session) => session.status === 'completed')
      .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
      .slice(0, 20)
      .map((session) => ({ ...session, entryIds: [...session.entryIds] }));

    return {
      entries,
      summary: {
        totalEntries: ALL_ENTRIES.length,
        practised,
        learned,
        learning,
        new: Math.max(0, ALL_ENTRIES.length - practised),
        totalAnswers,
        correctAnswers,
        accuracy: totalAnswers > 0 ? Math.round((correctAnswers / totalAnswers) * 100) : null,
        today,
        activeMistakes: this.activeMistakeIds().length,
        testsCompleted: this.sessions.filter((session) => session.status === 'completed').length,
      },
      modeStats: this.modeStats,
      dailyStats: [...this.dailyStats].sort((a, b) => a.date.localeCompare(b.date)),
      sessions: completed,
    };
  }

  mistakesResponse(): MistakeRecord[] {
    const result: MistakeRecord[] = [];
    for (const [entryId, info] of this.mistakes) {
      if (!info.active) continue;
      const entry = ENTRY_MAP.get(entryId);
      if (!entry) continue;
      const row = this.entries[entryId];
      result.push({
        entryId,
        mistakeCount: info.mistakeCount,
        firstMistakenAt: info.firstMistakenAt,
        lastMistakenAt: info.lastMistakenAt,
        entry,
        // The response carries the entry's real global progress: learned may be
        // true while the mistake row stays active. No mistakes-only streak is exposed.
        progress: {
          learned: row?.learned ?? false,
          correctStreak: row?.correctStreak ?? 0,
          seen: row?.seen ?? 0,
          correct: row?.correct ?? 0,
          wrong: row?.wrong ?? 0,
        },
      });
    }
    return result.sort((a, b) => b.lastMistakenAt.localeCompare(a.lastMistakenAt));
  }

  /**
   * Mirrors GET /api/ranking: every account (including guest), competition
   * ranks over learned then learning totals, top 10 plus the caller's row.
   */
  rankingResponse(): RankingResponse {
    interface RankedRow {
      id: string;
      username: string;
      learned: number;
      learning: number;
    }

    const rows = new Map<string, RankedRow>();
    for (const account of this.accounts) {
      rows.set(account.user.id, {
        id: account.user.id,
        username: account.user.username,
        learned: 0,
        learning: 0,
      });
    }
    for (const seed of this.rankingSeeds) {
      // A seed for the signed-in username is ignored: their totals are live.
      if (
        this.currentUser &&
        seed.username.toLowerCase() === this.currentUser.username.toLowerCase()
      ) {
        continue;
      }
      const existing = [...rows.values()].find(
        (row) => row.username.toLowerCase() === seed.username.toLowerCase(),
      );
      if (existing) {
        existing.learned = seed.learned;
        existing.learning = seed.learning;
      } else {
        const id = `ranking-seed:${seed.username.toLowerCase()}`;
        rows.set(id, {
          id,
          username: seed.username,
          learned: seed.learned,
          learning: seed.learning,
        });
      }
    }

    const currentId = this.currentUser?.id;
    if (this.currentUser) {
      let current = rows.get(this.currentUser.id);
      if (!current) {
        // A signed-in user does not need a credentials row in the mock.
        current = {
          id: this.currentUser.id,
          username: this.currentUser.username,
          learned: 0,
          learning: 0,
        };
        rows.set(current.id, current);
      }
      // The caller's totals always come from live progress, never a seed.
      let learned = 0;
      let learning = 0;
      for (const row of Object.values(this.entries)) {
        if (row.seen <= 0) continue;
        if (row.learned) learned += 1;
        else learning += 1;
      }
      current.learned = learned;
      current.learning = learning;
    }

    const sorted = [...rows.values()].sort(
      (a, b) =>
        b.learned - a.learned ||
        b.learning - a.learning ||
        compareUsernames(a.username, b.username) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

    let rank = 0;
    let previousLearned: number | null = null;
    let previousLearning: number | null = null;
    const ranked = sorted.map((row, index) => {
      if (row.learned !== previousLearned || row.learning !== previousLearning) {
        rank = index + 1;
        previousLearned = row.learned;
        previousLearning = row.learning;
      }
      return { ...row, rank };
    });

    const toEntry = (row: (typeof ranked)[number]): RankingEntry => ({
      rank: row.rank,
      username: row.username,
      learned: row.learned,
      learning: row.learning,
      isCurrentUser: row.id === currentId,
    });

    const current = ranked.find((row) => row.id === currentId);
    if (!current) throw new Error('Mock ranking request without a signed-in user.');

    return {
      entries: ranked.slice(0, RANKING_TOP_LIMIT).map(toEntry),
      currentUser: toEntry(current),
      totalUsers: ranked.length,
      topLimit: RANKING_TOP_LIMIT,
    };
  }

  private async handleRequest(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(rawUrl, 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();
    let body: Record<string, unknown> | undefined;
    if (typeof init?.body === 'string' && init.body.length > 0) {
      body = JSON.parse(init.body) as Record<string, unknown>;
    }
    this.calls.push({ method, path, body });

    if (
      this.failure &&
      this.failure.method === method &&
      path.startsWith(this.failure.pathPrefix)
    ) {
      const { status, code, message } = this.failure;
      this.failure = null;
      return toResponse(errorResponse(status, code, message));
    }

    return toResponse(await this.route(method, path, body));
  }

  private async route(
    method: string,
    path: string,
    body: Record<string, unknown> | undefined,
  ): Promise<MockResponse> {
    if (path === '/api/health' && method === 'GET') {
      return { status: 200, body: { ok: true, status: 'ok', database: 'up' } };
    }
    if (path === '/api/libraries' && method === 'GET') {
      return { status: 200, body: { libraries: librarySummaries() } };
    }
    const libraryMatch = /^\/api\/libraries\/([^/]+)$/.exec(path);
    if (libraryMatch && method === 'GET') {
      const bank = decodeURIComponent(libraryMatch[1] ?? '');
      if (!isBankId(bank)) return errorResponse(404, 'LIBRARY_NOT_FOUND', 'Library not found.');
      return { status: 200, body: libraryDetail(bank) };
    }

    // ---- Auth ----
    if (path === '/api/auth/me' && method === 'GET') {
      if (!this.currentUser) return errorResponse(401, 'UNAUTHENTICATED', 'Authentication required.');
      return { status: 200, body: { user: this.currentUser } };
    }
    if (path === '/api/auth/login' && method === 'POST') {
      const identifier = typeof body?.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const account = this.accounts.find(
        (item) => item.username.toLowerCase() === identifier,
      );
      if (!account || account.password !== password) {
        return errorResponse(401, 'INVALID_CREDENTIALS', 'Incorrect username or password.');
      }
      this.currentUser = account.user;
      return { status: 200, body: { user: account.user } };
    }
    if (path === '/api/auth/register' && method === 'POST') {
      const username = typeof body?.username === 'string' ? body.username.trim() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      if (this.accounts.some((item) => item.username.toLowerCase() === username.toLowerCase())) {
        return errorResponse(409, 'USERNAME_TAKEN', 'That username is already taken.');
      }
      const user: User = {
        id: `user-${++this.counter}`,
        username,
        autoPlayAudio: false,
        defaultMode: DEFAULT_TEST_MODE,
        createdAt: new Date().toISOString(),
      };
      this.accounts.push({ username, password, user });
      this.currentUser = user;
      return { status: 201, body: { user } };
    }
    if (path === '/api/auth/logout' && method === 'POST') {
      this.currentUser = null;
      return { status: 200, body: { ok: true } };
    }

    if (!this.currentUser) return errorResponse(401, 'UNAUTHENTICATED', 'Authentication required.');

    if (path === '/api/auth/settings' && method === 'PATCH') {
      // Mirrors server/API.md: at least one of autoPlayAudio/defaultMode, strict
      // types, unknown keys rejected, all-or-nothing, only supplied fields written.
      const keys = Object.keys(body ?? {});
      const hasAudio = keys.includes('autoPlayAudio');
      const hasMode = keys.includes('defaultMode');
      const unknownKey = keys.find((key) => key !== 'autoPlayAudio' && key !== 'defaultMode');
      if (unknownKey) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          { field: unknownKey, message: 'Unknown field.' },
        ]);
      }
      if (!hasAudio && !hasMode) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          {
            field: 'body',
            message: 'At least one of autoPlayAudio or defaultMode is required.',
          },
        ]);
      }
      const issues: Array<{ field: string; message: string }> = [];
      if (hasAudio && typeof body?.autoPlayAudio !== 'boolean') {
        issues.push({
          field: 'autoPlayAudio',
          message: 'autoPlayAudio must be a boolean when provided.',
        });
      }
      if (hasMode && !isSessionMode(body?.defaultMode)) {
        issues.push({
          field: 'defaultMode',
          message: 'defaultMode must be one of "en-zh", "zh-en", "spelling", or "mixed".',
        });
      }
      if (issues.length > 0) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', issues);
      }
      const nextUser: User = { ...this.currentUser };
      if (hasAudio) nextUser.autoPlayAudio = body?.autoPlayAudio as boolean;
      if (hasMode) nextUser.defaultMode = body?.defaultMode as SessionMode;
      this.currentUser = nextUser;
      const account = this.accounts.find((item) => item.user.id === this.currentUser?.id);
      if (account) account.user = this.currentUser;
      return { status: 200, body: { user: this.currentUser } };
    }

    // ---- Progress, mistakes & ranking ----
    if (path === '/api/progress' && method === 'GET') {
      return { status: 200, body: this.progressResponse() };
    }
    if (path === '/api/mistakes' && method === 'GET') {
      return { status: 200, body: { mistakes: this.mistakesResponse() } };
    }
    if (path === '/api/ranking' && method === 'GET') {
      return { status: 200, body: this.rankingResponse() };
    }

    // ---- Sessions ----
    if (path === '/api/sessions' && method === 'POST') {
      return this.createSession(body ?? {});
    }
    const completeMatch = /^\/api\/sessions\/([^/]+)\/complete$/.exec(path);
    if (completeMatch && method === 'POST') {
      const session = this.sessionById(decodeURIComponent(completeMatch[1] ?? ''));
      if (!session) return errorResponse(404, 'SESSION_NOT_FOUND', 'Test session not found.');
      if (session.status !== 'active') {
        return errorResponse(409, 'SESSION_NOT_ACTIVE', 'Test session is no longer active.');
      }
      session.status = 'completed';
      session.completedAt = new Date().toISOString();
      return { status: 200, body: { session: { ...session, entryIds: [...session.entryIds] } } };
    }
    if (path === '/api/sessions' && method === 'GET') {
      return {
        status: 200,
        body: {
          sessions: this.sessions.map((session) => ({
            ...session,
            entryIds: [...session.entryIds],
          })),
        },
      };
    }

    // ---- Answers ----
    if (path === '/api/answers' && method === 'POST') {
      return this.answer(body ?? {});
    }

    return errorResponse(404, 'NOT_FOUND', 'API route not found.');
  }

  private createSession(body: Record<string, unknown>): MockResponse {
    const scopeType = body.scopeType;
    const mode = body.mode;
    const libraryId = body.libraryId;
    const groupId = body.groupId;
    const planned = body.plannedCount;
    const shuffle = body.shuffle === true;
    if (!isSessionMode(mode)) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
        { field: 'mode', message: 'mode must be one of en-zh, zh-en, spelling, or mixed.' },
      ]);
    }

    let entryIds: string[] = [];
    let scopeId = 'all';
    let resolvedLibraryId: BankId | null = null;
    let resolvedGroupId: string | null = null;

    if (scopeType === 'library') {
      if (!isBankId(libraryId)) return errorResponse(404, 'LIBRARY_NOT_FOUND', 'Library not found.');
      if (!(planned === 10 || planned === 20 || planned === 30 || planned === 50)) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          {
            field: 'plannedCount',
            message: 'plannedCount must be 10, 20, 30, or 50 when scopeType is library.',
          },
        ]);
      }
      const pool = ENTRIES_BY_BANK[libraryId];
      const notLearned = pool.filter((entry) => !this.entries[entry.id]?.learned);
      const learned = pool.filter((entry) => this.entries[entry.id]?.learned);
      entryIds = [...notLearned, ...learned].slice(0, planned).map((entry) => entry.id);
      resolvedLibraryId = libraryId;
      scopeId = 'all';
    } else if (scopeType === 'group') {
      if (!isBankId(libraryId)) return errorResponse(404, 'LIBRARY_NOT_FOUND', 'Library not found.');
      const group = GENERATED_VOCAB[libraryId].groups.find((item) => item.id === groupId);
      if (typeof groupId !== 'string' || !group) {
        return errorResponse(404, 'GROUP_NOT_FOUND', 'Group not found.');
      }
      const pool = ENTRIES_BY_BANK[libraryId].filter((entry) => entry.groupId === groupId);
      if (planned === 'all' || planned === null) {
        entryIds = pool.map((entry) => entry.id);
      } else if (planned === 10 || planned === 20 || planned === 30) {
        const notLearned = pool.filter((entry) => !this.entries[entry.id]?.learned);
        const learned = pool.filter((entry) => this.entries[entry.id]?.learned);
        entryIds = [...notLearned, ...learned].slice(0, planned).map((entry) => entry.id);
      } else {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          {
            field: 'plannedCount',
            message: 'plannedCount must be 10, 20, 30, "all", or null when scopeType is group.',
          },
        ]);
      }
      resolvedLibraryId = libraryId;
      resolvedGroupId = groupId;
      scopeId = groupId;
    } else if (scopeType === 'libraries') {
      if (libraryId !== undefined && libraryId !== null) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          {
            field: 'libraryId',
            message: "libraryId must be absent or null when scopeType is 'libraries'.",
          },
        ]);
      }
      if (groupId !== undefined && groupId !== null) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          {
            field: 'groupId',
            message: "groupId must be absent or null when scopeType is 'libraries'.",
          },
        ]);
      }
      if (!(planned === 10 || planned === 20 || planned === 30 || planned === 50)) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          {
            field: 'plannedCount',
            message: 'plannedCount must be 10, 20, 30, or 50 when scopeType is libraries.',
          },
        ]);
      }
      // Tier 0 = New, 1 = Learning, 2 = Learned, in catalogue order
      // (units, then topics, then roots). Fill New first, then Learning, then
      // Learned; shuffle only changes the saved order, never the tiers.
      const tiers: [Entry[], Entry[], Entry[]] = [[], [], []];
      for (const entry of ALL_ENTRIES) {
        const row = this.entries[entry.id];
        const tier = row?.learned ? 2 : (row?.seen ?? 0) > 0 ? 1 : 0;
        tiers[tier].push(entry);
      }
      let remaining = Math.min(planned, ALL_ENTRIES.length);
      const picked: Entry[] = [];
      for (const tier of tiers) {
        if (remaining === 0) break;
        const chosen = tier.slice(0, remaining);
        picked.push(...chosen);
        remaining -= chosen.length;
      }
      entryIds = picked.map((entry) => entry.id);
      resolvedLibraryId = null;
      resolvedGroupId = null;
      scopeId = 'all';
    } else if (scopeType === 'mistakes') {
      if (!(planned === 'all' || planned === null)) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          { field: 'plannedCount', message: 'plannedCount must be "all" or null when scopeType is mistakes.' },
        ]);
      }
      if (libraryId !== undefined && libraryId !== null && !isBankId(libraryId)) {
        return errorResponse(404, 'LIBRARY_NOT_FOUND', 'Library not found.');
      }
      resolvedLibraryId = isBankId(libraryId) ? libraryId : null;
      entryIds = this.mistakesResponse()
        .filter((mistake) => !resolvedLibraryId || mistake.entry.bank === resolvedLibraryId)
        .map((mistake) => mistake.entryId);
      if (entryIds.length === 0) {
        return errorResponse(409, 'NO_MISTAKES', 'There are no active mistakes to review.');
      }
      scopeId = 'mistakes';
    } else {
      return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
        { field: 'scopeType', message: 'scopeType must be library, group, libraries, or mistakes.' },
      ]);
    }

    if (entryIds.length === 0) {
      return errorResponse(409, 'EMPTY_SCOPE', 'No entries are available in this scope.');
    }
    if (shuffle) entryIds = shuffleIds(entryIds);

    const now = new Date().toISOString();
    const session: SessionRecord = {
      id: `session-${++this.counter}`,
      libraryId: resolvedLibraryId,
      scopeType: scopeType as SessionScopeType,
      scopeId,
      groupId: resolvedGroupId,
      mode,
      plannedCount: entryIds.length,
      entryIds,
      status: 'active',
      correct: 0,
      total: 0,
      startedAt: now,
      completedAt: null,
    };
    this.sessions.push(session);
    this.sessionAnswers.set(session.id, new Set());
    return { status: 201, body: { session: { ...session, entryIds: [...session.entryIds] } } };
  }

  private answer(body: Record<string, unknown>): MockResponse {
    const entryId = typeof body.entryId === 'string' ? body.entryId : '';
    const mode = body.mode;
    const answerText = typeof body.answer === 'string' ? body.answer : '';
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : undefined;

    const entry = ENTRY_MAP.get(entryId);
    if (!entry) return errorResponse(404, 'ENTRY_NOT_FOUND', 'Entry not found.');
    if (!isPracticeMode(mode)) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
        { field: 'mode', message: 'mode must be one of en-zh, zh-en, or spelling.' },
      ]);
    }
    if (answerText.trim().length === 0) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed.', [
        { field: 'answer', message: 'answer must not be blank.' },
      ]);
    }

    let session: SessionRecord | undefined;
    if (sessionId !== undefined) {
      session = this.sessionById(sessionId);
      if (!session) return errorResponse(404, 'SESSION_NOT_FOUND', 'Test session not found.');
      if (session.status !== 'active') {
        return errorResponse(409, 'SESSION_NOT_ACTIVE', 'Test session is no longer active.');
      }
      if (!session.entryIds.includes(entryId)) {
        return errorResponse(400, 'ENTRY_NOT_IN_SESSION', 'Entry is not part of this session.');
      }
      if (this.sessionAnswers.get(sessionId)?.has(entryId)) {
        return errorResponse(409, 'ALREADY_ANSWERED', 'This entry was already answered in the session.');
      }
    }

    const correct = evaluateAnswer(entry, mode, answerText);
    const now = new Date().toISOString();
    const previous = this.entries[entryId];
    const correctStreak = correct ? (previous?.correctStreak ?? 0) + 1 : 0;
    const learned = correctStreak >= 2;
    const progress: EntryProgress = {
      entryId,
      status: learned ? 'learned' : 'learning',
      learned,
      correctStreak,
      seen: (previous?.seen ?? 0) + 1,
      correct: (previous?.correct ?? 0) + (correct ? 1 : 0),
      wrong: (previous?.wrong ?? 0) + (correct ? 0 : 1),
      lastAnsweredAt: now,
    };
    this.entries[entryId] = progress;

    const modeStat = this.modeStats[entry.bank][mode];
    modeStat.correct += correct ? 1 : 0;
    modeStat.total += 1;

    const todayKey = this.todayKey();
    const today = this.dailyStats.find((day) => day.date === todayKey);
    if (today) {
      today.answered += 1;
      today.correct += correct ? 1 : 0;
    } else {
      this.dailyStats.push({ date: todayKey, answered: 1, correct: correct ? 1 : 0 });
    }

    // Strict MISTAKES-only mistake clearing (mirrors migration 006 / t60):
    // - a wrong answer anywhere activates/reactivates the row and resets its
    //   mistakes-only streak to 0;
    // - only a correct answer inside an active MISTAKES-scoped session with an
    //   active row increments that streak; reaching 2 resolves the row;
    // - correct answers in other scopes / unscoped (including Review Words)
    //   leave the row and its streak untouched, even when globally LEARNED.
    if (!correct) {
      const existing = this.mistakes.get(entryId);
      this.mistakes.set(entryId, {
        active: true,
        mistakeCount: (existing?.mistakeCount ?? 0) + 1,
        firstMistakenAt: existing?.firstMistakenAt ?? now,
        lastMistakenAt: now,
        mistakesCorrectStreak: 0,
      });
    } else if (session?.scopeType === 'mistakes') {
      const existing = this.mistakes.get(entryId);
      if (existing?.active) {
        const mistakesCorrectStreak = existing.mistakesCorrectStreak + 1;
        this.mistakes.set(entryId, {
          ...existing,
          active: mistakesCorrectStreak < 2,
          mistakesCorrectStreak: mistakesCorrectStreak >= 2 ? 0 : mistakesCorrectStreak,
        });
      }
    }

    if (session && sessionId !== undefined) {
      this.sessionAnswers.get(sessionId)?.add(entryId);
      session.correct += correct ? 1 : 0;
      session.total += 1;
    }

    return {
      status: 200,
      body: {
        correct,
        entryId,
        mode,
        correctAnswer: { term: entry.term, clue: entry.clue, pos: entry.pos },
        progress,
        // Actual active state, including a globally learned-but-active row.
        mistakeActive: this.mistakes.get(entryId)?.active === true,
      },
    };
  }
}

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-alice',
    username: 'alice',
    autoPlayAudio: false,
    defaultMode: DEFAULT_TEST_MODE,
    createdAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

export function makeAccount(overrides: Partial<MockAccount> = {}): MockAccount {
  const user = overrides.user ?? makeUser({ username: overrides.username ?? 'alice' });
  return {
    username: user.username,
    password: 'password123',
    ...overrides,
    user,
  };
}

export function getGeneratedEntry(entryId: string): Entry {
  const entry = ENTRY_MAP.get(entryId);
  if (!entry) throw new Error(`Unknown generated entry ${entryId}`);
  return entry;
}
