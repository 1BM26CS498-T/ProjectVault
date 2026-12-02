import { createAuthClient } from '@neon/neon-js/auth';
import { BetterAuthReactAdapter } from '@neon/neon-js/auth/react/adapters';

const JWT_STORAGE_KEY = 'pv_neon_auth_jwt';
let memoryJwt = null;

function isValidJwtFormat(token) {
  if (typeof token !== 'string' || token.split('.').length !== 3) return false;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now() + 5000) {
      return false;
    }
    return Boolean(payload.sub);
  } catch {
    return false;
  }
}

function storeFallbackJwt(token) {
  if (!isValidJwtFormat(token)) return;
  memoryJwt = token;
  if (typeof window !== 'undefined') {
    for (const store of [window.sessionStorage, window.localStorage]) {
      if (!store) continue;
      try {
        store.setItem(JWT_STORAGE_KEY, token);
      } catch {
        // Ignore storage quota / privacy mode errors
      }
    }
  }
}

function clearFallbackJwt() {
  memoryJwt = null;
  if (typeof window !== 'undefined') {
    for (const store of [window.sessionStorage, window.localStorage]) {
      if (!store) continue;
      try {
        store.removeItem(JWT_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }
}

function readFallbackJwt() {
  if (isValidJwtFormat(memoryJwt)) return memoryJwt;
  memoryJwt = null;
  if (typeof window !== 'undefined') {
    for (const store of [window.sessionStorage, window.localStorage]) {
      if (!store) continue;
      try {
        const stored = store.getItem(JWT_STORAGE_KEY);
        if (isValidJwtFormat(stored)) {
          memoryJwt = stored;
          return stored;
        }
        store.removeItem(JWT_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }
  return null;
}

function resolveAuthUrl() {
  const configured = (import.meta.env.VITE_NEON_AUTH_URL || '').trim().replace(/\/$/, '');
  const apiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:5173';

  // Route Neon Auth through our backend proxy when VITE_API_URL is configured so mobile Chrome
  // receives first-party-proxied CORS and set-auth-jwt headers even when third-party cookies are blocked.
  if (apiUrl) {
    if (!configured || /neon\.tech|neonauth/i.test(configured)) {
      return `${apiUrl}/api/neon-auth`;
    }
  }

  if (!configured) {
    return `${origin}/api/neon-auth`;
  }

  // Relative proxy paths like /api/neon-auth work on desktop localhost AND phones on LAN
  if (configured.startsWith('/')) {
    return `${origin}${configured}`;
  }

  // Avoid pointing a phone at its own 127.0.0.1 when accessed via LAN IP or domain
  if (
    typeof window !== 'undefined'
    && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(`${configured}/`)
    && !['127.0.0.1', 'localhost'].includes(window.location.hostname)
  ) {
    return `${apiUrl || origin}/api/neon-auth`;
  }

  return configured;
}

const authUrl = resolveAuthUrl();

export const isNeonAuthConfigured = Boolean(authUrl);
export const authClient = createAuthClient(authUrl, {
  adapter: BetterAuthReactAdapter({
    fetchOptions: {
      credentials: 'include',
      onSuccess: (ctx) => {
        const url = String(ctx?.request?.url || '');
        if (url.includes('/sign-out')) {
          clearFallbackJwt();
          return;
        }
        const headerJwt = ctx?.response?.headers?.get?.('set-auth-jwt');
        if (headerJwt) storeFallbackJwt(headerJwt);
        const dataToken = ctx?.data?.session?.token || ctx?.data?.token;
        if (dataToken && isValidJwtFormat(dataToken)) {
          storeFallbackJwt(dataToken);
        }
      },
    },
  }),
});

export async function getAuthToken() {
  const cachedJwt = readFallbackJwt();
  if (cachedJwt) return cachedJwt;

  try {
    const sessionResult = await authClient.getSession();
    const sessionToken = sessionResult?.data?.session?.token;
    if (isValidJwtFormat(sessionToken)) {
      storeFallbackJwt(sessionToken);
      return sessionToken;
    }

    if (sessionResult?.data?.session) {
      const tokenResult = await authClient.token();
      const jwt = tokenResult?.data?.token;
      if (isValidJwtFormat(jwt)) {
        storeFallbackJwt(jwt);
        return jwt;
      }
    }
  } catch {
    // Fall through to direct token check
  }

  // Last attempt: exchange active cookie directly for JWT if getSession didn't include it
  try {
    const tokenResult = await authClient.token();
    const jwt = tokenResult?.data?.token;
    if (isValidJwtFormat(jwt)) {
      storeFallbackJwt(jwt);
      return jwt;
    }
  } catch {
    // Ignore
  }

  return null;
}

export { clearFallbackJwt, readFallbackJwt };
