import { useState } from 'react';
import { authClient, isNeonAuthConfigured } from '../lib/neonAuth.js';
import PageBanner from '../components/PageBanner.jsx';
import { EyeIcon } from '../components/Icons.jsx';

export default function ResetPasswordPage({ navigate }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const hashQuery = window.location.hash.split('?')[1] || '';
  const resetToken = new URLSearchParams(window.location.search).get('token')
    || new URLSearchParams(hashQuery).get('token');
  const token = resetToken;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    if (!token) {
      setError('This link is invalid or expired. Request a new email and try again.');
      return;
    }

    setBusy(true);
    try {
      if (!isNeonAuthConfigured) throw new Error('Neon Auth is not configured.');
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) throw result.error;

      setMessage('Your password has been updated. You can now sign in with your new password.');
      window.history.replaceState({}, document.title, window.location.pathname);
      window.setTimeout(() => navigate('login'), 1200);
    } catch (err) {
      setError(err.message || 'Unable to update your password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageBanner
        eyebrow="Account Recovery"
        title="Reset Your Password"
        subtitle="Choose a strong new password with at least 8 characters to secure your ProjectVault account."
        image="/images/portal-backdrop.jpg"
        compact
      />

      <section className="pv-card p-6 sm:p-8">
        {error && <p role="alert" className="pv-alert-error mb-4">{error}</p>}
        {message && <p role="status" className="pv-alert-success mb-4">{message}</p>}

        {!token && !error && (
          <p role="alert" className="pv-alert-warn mb-4">
            This link is missing its reset token. Request another password reset email.
          </p>
        )}

        {token && !message && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-new-password" className="pv-label">New password</label>
              <div className="relative">
                <input
                  id="reset-new-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="pv-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <EyeIcon off={showPassword} className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="reset-confirm-password" className="pv-label">Confirm new password</label>
              <input
                id="reset-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="pv-input"
              />
            </div>
            <button type="submit" disabled={busy} className="pv-btn-primary w-full py-3">
              {busy ? 'Updating password...' : 'Update Password'}
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => navigate('login')}
          className="mt-5 text-sm font-semibold text-brand-700 hover:underline"
        >
          ← Back to login
        </button>
      </section>
    </div>
  );
}
