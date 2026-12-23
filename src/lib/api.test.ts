import { describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  api,
  getErrorMessage,
  isApiError,
  type User,
} from './api';

interface FakeResponse {
  status: number;
  body?: unknown;
}

function stubFetch({ status, body }: FakeResponse) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const user: User = {
  id: 'u1',
  username: 'alice',
  email: 'alice@example.com',
  autoPlayAudio: false,
  defaultMode: 'en-zh',
  createdAt: '2026-12-20T10:00:00.000Z',
};

function lastCall(fetchMock: ReturnType<typeof vi.fn>): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return { url, init };
}

describe('typed API client', () => {
  it('posts JSON credentials with the session cookie and returns the user', async () => {
    const fetchMock = stubFetch({ status: 200, body: { user } });
    const result = await api.login({ identifier: 'alice', password: 'password123' });

    expect(result).toEqual(user);
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/auth/login');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({ identifier: 'alice', password: 'password123' });
  });

  it('sends GET requests without a body or JSON content type', async () => {
    const fetchMock = stubFetch({ status: 200, body: { user } });
    await api.getMe();
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/auth/me');
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.headers).not.toHaveProperty('Content-Type');
  });

  it('throws typed ApiError with the server envelope and validation details', async () => {
    stubFetch({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed.',
          details: [
            { field: 'email', message: 'Enter a valid email address.' },
            { field: 'password', message: 'Password is too short.' },
          ],
        },
      },
    });

    let caught: unknown;
    try {
      await api.register({ username: 'alice', email: 'nope', password: 'x' });
    } catch (error) {
      caught = error;
    }
    expect(isApiError(caught)).toBe(true);
    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(400);
    expect(apiError.code).toBe('VALIDATION_ERROR');
    expect(apiError.details).toHaveLength(2);
    expect(apiError.isUnauthorized).toBe(false);
    expect(getErrorMessage(caught)).toBe('Enter a valid email address. Password is too short.');
  });

  it('exposes 401 UNAUTHENTICATED for the auth guards', async () => {
    stubFetch({ status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } } });
    await expect(api.getProgress()).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Authentication required.',
      details: [],
    });
  });

  it('turns network failures into a friendly NETWORK_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(api.getLibraries()).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
    try {
      await api.getLibraries();
    } catch (error) {
      expect(getErrorMessage(error)).toMatch(/Could not reach the server/i);
    }
  });

  it('loads libraries and builds encoded library URLs', async () => {
    const fetchMock = stubFetch({
      status: 200,
      body: { libraries: [], groups: [], entries: [], library: {} },
    });
    await api.getLibraries();
    expect(lastCall(fetchMock).url).toBe('/api/libraries');
    await api.getLibrary('roots');
    expect(lastCall(fetchMock).url).toBe('/api/libraries/roots');
  });

  it('shapes session, answer, settings and logout requests exactly like the API contract', async () => {
    const fetchMock = stubFetch({ status: 200, body: { ok: true, user, session: {}, correct: true } });

    await api.logout();
    let call = lastCall(fetchMock);
    expect(call.url).toBe('/api/auth/logout');
    expect(call.init.method).toBe('POST');
    expect(call.init.body).toBeUndefined();

    await api.updateSettings({ autoPlayAudio: true });
    call = lastCall(fetchMock);
    expect(call.url).toBe('/api/auth/settings');
    expect(call.init.method).toBe('PATCH');
    expect(JSON.parse(String(call.init.body))).toEqual({ autoPlayAudio: true });

    await api.updateSettings({ defaultMode: 'zh-en' });
    call = lastCall(fetchMock);
    expect(call.url).toBe('/api/auth/settings');
    expect(call.init.method).toBe('PATCH');
    expect(JSON.parse(String(call.init.body))).toEqual({ defaultMode: 'zh-en' });

    await api.updateSettings({ autoPlayAudio: false, defaultMode: 'mixed' });
    call = lastCall(fetchMock);
    expect(JSON.parse(String(call.init.body))).toEqual({
      autoPlayAudio: false,
      defaultMode: 'mixed',
    });

    await api.createSession({ scopeType: 'library', libraryId: 'units', mode: 'mixed', plannedCount: 10 });
    call = lastCall(fetchMock);
    expect(call.url).toBe('/api/sessions');
    expect(JSON.parse(String(call.init.body))).toEqual({
      scopeType: 'library',
      libraryId: 'units',
      mode: 'mixed',
      plannedCount: 10,
    });

    await api.createSession({
      scopeType: 'group',
      libraryId: 'units',
      groupId: 'unit-01',
      mode: 'en-zh',
      plannedCount: 'all',
    });
    call = lastCall(fetchMock);
    expect(JSON.parse(String(call.init.body))).toEqual({
      scopeType: 'group',
      libraryId: 'units',
      groupId: 'unit-01',
      mode: 'en-zh',
      plannedCount: 'all',
    });

    await api.createSession({
      scopeType: 'libraries',
      mode: 'en-zh',
      plannedCount: 20,
      shuffle: true,
    });
    call = lastCall(fetchMock);
    expect(call.url).toBe('/api/sessions');
    // An all-libraries session never carries a libraryId or groupId.
    expect(JSON.parse(String(call.init.body))).toEqual({
      scopeType: 'libraries',
      mode: 'en-zh',
      plannedCount: 20,
      shuffle: true,
    });

    await api.getRanking();
    call = lastCall(fetchMock);
    expect(call.url).toBe('/api/ranking');
    expect(call.init.method).toBe('GET');

    await api.answer({ entryId: 'units:unit-01:able', mode: 'en-zh', answer: 'adj 有能力的' });
    call = lastCall(fetchMock);
    expect(call.url).toBe('/api/answers');
    expect(JSON.parse(String(call.init.body))).toEqual({
      entryId: 'units:unit-01:able',
      mode: 'en-zh',
      answer: 'adj 有能力的',
    });

    await api.answer({ entryId: 'units:unit-01:able', mode: 'spelling', answer: 'able', sessionId: 's1' });
    call = lastCall(fetchMock);
    expect(JSON.parse(String(call.init.body))).toEqual({
      entryId: 'units:unit-01:able',
      mode: 'spelling',
      answer: 'able',
      sessionId: 's1',
    });

    await api.completeSession('s 1');
    call = lastCall(fetchMock);
    expect(call.url).toBe('/api/sessions/s%201/complete');
    expect(call.init.method).toBe('POST');
    expect(call.init.body).toBeUndefined();

    await api.getMistakes();
    expect(lastCall(fetchMock).url).toBe('/api/mistakes');
  });

  it('normalizes account defaultMode from legacy or invalid server payloads', async () => {
    const { defaultMode: _omitted, ...legacyUser } = user;
    stubFetch({ status: 200, body: { user: legacyUser } });
    await expect(api.getMe()).resolves.toMatchObject({ defaultMode: 'en-zh' });

    stubFetch({ status: 200, body: { user: { ...user, defaultMode: 'nonsense' } } });
    await expect(api.getMe()).resolves.toMatchObject({ defaultMode: 'en-zh' });

    stubFetch({ status: 200, body: { user: { ...user, defaultMode: 'zh-en' } } });
    await expect(api.getMe()).resolves.toMatchObject({ defaultMode: 'zh-en' });

    stubFetch({ status: 200, body: { user: { ...user, defaultMode: 'spelling' } } });
    await expect(api.login({ identifier: 'alice', password: 'password123' })).resolves.toMatchObject({
      defaultMode: 'spelling',
    });

    stubFetch({ status: 200, body: { user: { ...user, defaultMode: 'mixed' } } });
    await expect(
      api.register({ username: 'alice', email: 'alice@example.com', password: 'password123' }),
    ).resolves.toMatchObject({ defaultMode: 'mixed' });

    stubFetch({ status: 200, body: { user: { ...user, defaultMode: 'zh-en' } } });
    await expect(api.updateSettings({ autoPlayAudio: true })).resolves.toMatchObject({
      defaultMode: 'zh-en',
    });
  });
});
