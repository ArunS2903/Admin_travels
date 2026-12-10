import axios from 'axios';

/**
 * The single axios instance every page uses.
 *
 * Session handling
 * ----------------
 * The access token is short-lived (JWT_ACCESS_TTL, 15 minutes by default) and
 * lives in memory plus sessionStorage, so a page reload inside a tab keeps the
 * session but closing the tab ends it.
 *
 * The refresh token is primarily an httpOnly cookie the backend sets, which
 * JavaScript cannot read - that is the point. `withCredentials: true` is what
 * makes the browser send it. Some browsers drop a cross-site cookie even when
 * it is SameSite=None;Secure, so the backend also returns the refresh token in
 * the login body and we keep that as a fallback: a refresh is retried with the
 * stored copy if the cookie-only attempt fails.
 *
 * On a 401 with code TOKEN_EXPIRED the interceptor refreshes once and replays
 * the original request. Concurrent 401s share one in-flight refresh, so ten
 * widgets loading at once do not fire ten refreshes and rotate the token out
 * from under each other.
 */

const ACCESS_TOKEN_KEY = 'travels.admin.accessToken';
const REFRESH_TOKEN_KEY = 'travels.admin.refreshToken';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? '/api/v1' : 'http://localhost:5000/api/v1');

/** sessionStorage can throw in private mode, so every access is guarded. */
function readStored(key) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key, value) {
  try {
    if (value == null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Non-fatal: the in-memory copy still carries this tab's session.
  }
}

let accessToken = readStored(ACCESS_TOKEN_KEY);
let refreshTokenFallback = readStored(REFRESH_TOKEN_KEY);

export function getAccessToken() {
  return accessToken;
}

export function setSession({ accessToken: access, refreshToken } = {}) {
  accessToken = access || null;
  writeStored(ACCESS_TOKEN_KEY, accessToken);

  // Only overwrite the fallback when the server actually sent one.
  if (refreshToken !== undefined) {
    refreshTokenFallback = refreshToken || null;
    writeStored(REFRESH_TOKEN_KEY, refreshTokenFallback);
  }
}

export function clearSession() {
  accessToken = null;
  refreshTokenFallback = null;
  writeStored(ACCESS_TOKEN_KEY, null);
  writeStored(REFRESH_TOKEN_KEY, null);
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  // Sends and accepts the httpOnly refresh cookie.
  withCredentials: true,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }

  /**
   * FormData has to carry a multipart Content-Type with the boundary the
   * browser generated. The instance default of `application/json` would
   * override it and the server would fail to parse the body, so it is removed
   * here and the browser is left to set the right one.
   *
   * Done in the interceptor rather than per call, because relying on axios to
   * treat an explicit `undefined` header as "delete this" is a detail of its
   * merge behaviour that a version bump could change.
   */
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    delete config.headers['Content-Type'];
    delete config.headers['content-type'];
  }

  return config;
});

/**
 * Called when a refresh fails for good. Set by AuthContext so the app can drop
 * to the login page from anywhere, without this module importing React.
 */
let onSessionExpired = () => {};

export function setSessionExpiredHandler(handler) {
  onSessionExpired = typeof handler === 'function' ? handler : () => {};
}

/** Bare client for the refresh call, so it cannot recurse through the interceptor. */
const refreshClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

let refreshInFlight = null;

async function performRefresh() {
  // Try the cookie alone first; it is the credential we would rather use.
  try {
    const { data } = await refreshClient.post('/admin/auth/refresh', {});
    setSession(data.data);
    return data.data.accessToken;
  } catch (cookieError) {
    // The cookie was missing or stale. Fall back to the stored copy, if any.
    if (!refreshTokenFallback) throw cookieError;

    const { data } = await refreshClient.post('/admin/auth/refresh', {
      refreshToken: refreshTokenFallback,
    });
    setSession(data.data);
    return data.data.accessToken;
  }
}

/** One refresh at a time, shared by every caller that is waiting on it. */
function refreshSession() {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;

    if (!response || !config) return Promise.reject(error);

    const code = response.data?.code;
    const isExpired = response.status === 401 && (code === 'TOKEN_EXPIRED' || code === 'AUTH_REQUIRED');

    // `_retried` stops an endless loop when the replayed request 401s again.
    const isRefreshCall = config.url?.includes('/admin/auth/refresh');

    if (isExpired && !config._retried && !isRefreshCall) {
      config._retried = true;
      try {
        const fresh = await refreshSession();
        config.headers = { ...config.headers, Authorization: `Bearer ${fresh}` };
        return api(config);
      } catch (refreshError) {
        clearSession();
        onSessionExpired();
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export { refreshSession };

/**
 * Normalises any failure into `{ message, code, fields, status }`.
 *
 * The backend answers with one envelope for every error
 * ({ success, message, code, details }), so a page never has to inspect an
 * axios error itself - and a network failure or a timeout gets a sentence a
 * person can act on rather than "Network Error".
 */
export function toApiError(error) {
  if (error?.response) {
    const { status, data } = error.response;
    return {
      status,
      code: data?.code || 'UNKNOWN',
      message: data?.message || 'Something went wrong. Please try again.',
      fields: data?.details?.fields || null,
      details: data?.details || null,
    };
  }

  if (error?.code === 'ECONNABORTED') {
    return {
      status: 0,
      code: 'TIMEOUT',
      message: 'The server took too long to answer. Check your connection and try again.',
      fields: null,
      details: null,
    };
  }

  return {
    status: 0,
    code: 'NETWORK_ERROR',
    message: `Cannot reach the API at ${API_BASE_URL}. Is the backend running?`,
    fields: null,
    details: null,
  };
}

/** Unwraps the `data` field of the success envelope. */
export function unwrap(response) {
  return response?.data?.data;
}

/** The API's own origin: `API_BASE_URL` with the `/api/v1` prefix removed. */
export const API_ORIGIN = (() => {
  const index = API_BASE_URL.indexOf('/api/');
  const origin = index === -1 ? API_BASE_URL : API_BASE_URL.slice(0, index);
  return origin.replace(/\/+$/, '');
})();

/**
 * Turns a stored image reference into a URL this browser can load.
 *
 * With `STORAGE_PROVIDER=local` the backend serves a photo as a root-relative
 * path (`/uploads/vehicles/ab12.jpg`), deliberately: the absolute URL it used
 * to store was built from the uploading request's host, so a photo uploaded at
 * `localhost:5000` was unreachable from the customer app on a phone.
 *
 * That relativity has to be undone *here* rather than assumed, because this
 * panel is served from its own origin - Vite on :5173 in development - so a
 * bare `/uploads/...` would resolve against the panel and 404. The API origin
 * is where those files actually live.
 *
 * A full `http(s)` URL is passed through: that is Cloudinary or a CDN and is
 * already correct.
 */
export function resolveMediaUrl(reference) {
  const value = String(reference || '').trim();
  if (!value) return null;

  if (/^https?:\/\//i.test(value)) return value;
  return `${API_ORIGIN}${value.startsWith('/') ? '' : '/'}${value}`;
}
