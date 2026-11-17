import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  api,
  clearSession,
  getAccessToken,
  refreshSession,
  setSession,
  setSessionExpiredHandler,
  toApiError,
  unwrap,
} from '../lib/api';
import { ADMIN_ROLE } from '../lib/constants';

/**
 * Holds the signed-in admin and the operations that change it.
 *
 * On mount it calls GET /admin/auth/me to find out whether the tab already has
 * a session - either from a token in sessionStorage, or from the httpOnly
 * refresh cookie alone after the access token expired. Until that answers,
 * `initialising` is true and the router shows a splash rather than flashing the
 * login page at someone who is in fact signed in.
 */

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [initialising, setInitialising] = useState(true);

  const signOutLocally = useCallback(() => {
    clearSession();
    setAdmin(null);
  }, []);

  /**
   * The axios interceptor calls this when a refresh has failed for good. It is
   * registered here rather than in api.js so the module stays React-free.
   */
  useEffect(() => {
    setSessionExpiredHandler(signOutLocally);
    return () => setSessionExpiredHandler(null);
  }, [signOutLocally]);

  const loadMe = useCallback(async () => {
    const response = await api.get('/admin/auth/me');
    const data = unwrap(response);
    setAdmin(data.admin);
    return data.admin;
  }, []);

  // Bootstrap: resolve the session once, at startup.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        if (getAccessToken()) {
          // A stored token may be expired; the interceptor will refresh it.
          await loadMe();
        } else {
          /**
           * No access token, but the refresh cookie may still be alive - this
           * is the normal path after a browser restart. A failure here is
           * expected and silent: it just means "not signed in".
           */
          await refreshSession();
          await loadMe();
        }
      } catch {
        if (!cancelled) {
          clearSession();
          setAdmin(null);
        }
      } finally {
        /**
         * This MUST run on every path, or the router shows its splash forever.
         *
         * It is guarded only by `cancelled`, which is scoped to this one
         * effect run. An earlier attempt also guarded it with a `mounted` ref
         * that the cleanup set to false and nothing ever set back to true - so
         * under StrictMode's mount / unmount / remount in development the ref
         * was false by the time the real run finished, this line never
         * executed, and the app hung on "Checking your session...".
         */
        if (!cancelled) setInitialising(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadMe]);

  /** Signs in and returns the admin. Throws a normalised error on failure. */
  const login = useCallback(async ({ identifier, password }) => {
    try {
      const response = await api.post('/admin/auth/login', { identifier, password });
      const data = unwrap(response);
      setSession(data);
      setAdmin(data.admin);
      return data.admin;
    } catch (error) {
      throw toApiError(error);
    }
  }, []);

  /** Used by the OTP page when the first account is let straight in. */
  const adoptSession = useCallback((data) => {
    if (!data?.accessToken) return null;
    setSession(data);
    setAdmin(data.admin);
    return data.admin;
  }, []);

  const logout = useCallback(async () => {
    try {
      // Best-effort: clears the server-side refresh slot and the cookie.
      await api.post('/admin/auth/logout', {});
    } catch {
      // A failed logout must still clear the browser side.
    } finally {
      signOutLocally();
    }
  }, [signOutLocally]);

  const value = useMemo(
    () => ({
      admin,
      initialising,
      isAuthenticated: Boolean(admin),
      isSuperAdmin: admin?.role === ADMIN_ROLE.SUPER_ADMIN,
      login,
      logout,
      adoptSession,
      refreshAdmin: loadMe,
    }),
    [admin, initialising, login, logout, adoptSession, loadMe]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside an <AuthProvider>.');
  }
  return context;
}
