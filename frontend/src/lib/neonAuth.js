import { createAuthClient } from '@neon/neon-js/auth';
import { BetterAuthReactAdapter } from '@neon/neon-js/auth/react/adapters';

function resolveAuthUrl() {
  const configured = (import.meta.env.VITE_NEON_AUTH_URL || '').trim();
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:5173';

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
    && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(configured)
    && !['127.0.0.1', 'localhost'].includes(window.location.hostname)
  ) {
    return `${origin}/api/neon-auth`;
  }

  return configured;
}

const authUrl = resolveAuthUrl();

export const isNeonAuthConfigured = Boolean(authUrl);
export const authClient = createAuthClient(authUrl, {
  adapter: BetterAuthReactAdapter(),
});

export async function getAuthToken() {
  const sessionResult = await authClient.getSession();
  if (!sessionResult.data?.session) return null;
  if (sessionResult.data.session.token) return sessionResult.data.session.token;

  const tokenResult = await authClient.token();
  if (tokenResult.error) throw tokenResult.error;
  return tokenResult.data?.token || null;
}
