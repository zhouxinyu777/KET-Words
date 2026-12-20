import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  getErrorMessage,
  isApiError,
  type LoginInput,
  type RegisterInput,
  type User,
} from '../lib/api';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  /** Set when the initial `/api/auth/me` check fails for a non-401 reason (e.g. network/server down). */
  bootError: string | null;
  login: (input: LoginInput) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
  /** Persists the per-user en-zh auto-play audio switch via PATCH /api/auth/settings. */
  updateAutoPlayAudio: (enabled: boolean) => Promise<User>;
  /** Retries the initial session check after a boot error. */
  retry: () => Promise<void>;
  /** Drops local auth state after any user-owned endpoint answers 401. */
  expireSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Owns the signed-in user. The HttpOnly session cookie is the only credential;
 * this provider restores the user from GET /api/auth/me on boot and never stores
 * auth data in localStorage.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const requestRef = useRef(0);
  // Deduplicates the boot-time /api/auth/me check across React StrictMode's
  // double effect in development (one session probe per page load).
  const inFlightRef = useRef<Promise<void> | null>(null);

  const bootstrap = useCallback((): Promise<void> => {
    if (inFlightRef.current) return inFlightRef.current;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setStatus('loading');
    setBootError(null);
    const run = (async () => {
      try {
        const currentUser = await api.getMe();
        if (requestRef.current !== requestId) return;
        setUser(currentUser);
        setStatus('authenticated');
      } catch (error) {
        if (requestRef.current !== requestId) return;
        setUser(null);
        if (isApiError(error) && error.status === 401) {
          setStatus('unauthenticated');
          return;
        }
        setBootError(getErrorMessage(error));
        setStatus('error');
      }
    })();
    inFlightRef.current = run;
    void run.finally(() => {
      if (inFlightRef.current === run) inFlightRef.current = null;
    });
    return run;
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const login = useCallback(async (input: LoginInput): Promise<User> => {
    const nextUser = await api.login(input);
    requestRef.current += 1;
    setUser(nextUser);
    setBootError(null);
    setStatus('authenticated');
    return nextUser;
  }, []);

  const register = useCallback(async (input: RegisterInput): Promise<User> => {
    const nextUser = await api.register(input);
    requestRef.current += 1;
    setUser(nextUser);
    setBootError(null);
    setStatus('authenticated');
    return nextUser;
  }, []);

  const expireSession = useCallback(() => {
    requestRef.current += 1;
    setUser(null);
    setBootError(null);
    setStatus('unauthenticated');
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api.logout();
    } catch (error) {
      // A 401 already means the session is gone; anything else keeps the local
      // user signed in so the caller can show the error and allow a retry.
      if (!(isApiError(error) && error.status === 401)) throw error;
    }
    expireSession();
  }, [expireSession]);

  const updateAutoPlayAudio = useCallback(
    async (enabled: boolean): Promise<User> => {
      try {
        const nextUser = await api.updateSettings(enabled);
        setUser(nextUser);
        return nextUser;
      } catch (error) {
        if (isApiError(error) && error.status === 401) expireSession();
        throw error;
      }
    },
    [expireSession],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      bootError,
      login,
      register,
      logout,
      updateAutoPlayAudio,
      retry: bootstrap,
      expireSession,
    }),
    [status, user, bootError, login, register, logout, updateAutoPlayAudio, bootstrap, expireSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside an AuthProvider');
  return value;
}
