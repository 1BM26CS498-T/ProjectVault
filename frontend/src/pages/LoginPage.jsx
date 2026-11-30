import { useState } from 'react';
import { supabase, isApiConfigured } from '../lib/supabase.js';
import { authClient, isNeonAuthConfigured } from '../lib/neonAuth.js';
import { useAuth } from '../context/AuthContext.jsx';
import PageBanner from '../components/PageBanner.jsx';
import { EyeIcon } from '../components/Icons.jsx';

const roleLabels = {
  student: 'student',
  faculty: 'faculty',
  admin: 'administrator',
};

const dashboardForRole = {
  student: 'student-dashboard',
  faculty: 'faculty-dashboard',
  admin: 'admin-dashboard',
};

export default function LoginPage({ navigate, intendedRole }) {
  const { user, setUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [showVerification, setShowVerification] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const intendedRoleName = roleLabels[intendedRole] || intendedRole || '';

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (!isApiConfigured || !supabase || !isNeonAuthConfigured) {
      setError('ProjectVault needs both its API and Neon Auth configuration. Check your local environment settings.');
      return;
    }

    setBusy(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const loginResult = await authClient.signIn.email({
        email: cleanEmail,
        password,
      });

      if (loginResult.error) {
        const msg = String(loginResult.error.message || '');
        if (loginResult.error.code === 'EMAIL_NOT_VERIFIED' || /not verified|verify your email/i.test(msg)) {
          setShowVerification(true);
        }
        throw loginResult.error;
      }

      const { data: profile, error: profileError } = await supabase.auth.getProjectVaultProfile();

      if (profileError) {
        if (profileError.code === 'email_not_verified') {
          setShowVerification(true);
        }
        throw profileError;
      }
      if (!profile || !['student', 'faculty', 'admin'].includes(profile.role)) {
        throw new Error('Your account does not have a ProjectVault role yet. Ask your administrator to finish setting it up.');
      }

      if (intendedRole && profile.role !== intendedRole) {
        setNotice(`Your verified account role is ${roleLabels[profile.role] || profile.role}; opening the correct workspace.`);
      }

      setUser({
        ...profile,
        name: profile.full_name,
        full_name: profile.full_name,
        collegeId: profile.college_id,
        email: profile.email,
      });
      navigate(profile.status === 'Pending'
        ? 'pending-approval'
        : dashboardForRole[profile.role] || 'landing');
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordReset() {
    setError('');
    setNotice('');

    if (!isNeonAuthConfigured) {
      setError('Neon Auth is not configured. Set VITE_NEON_AUTH_URL in the frontend environment.');
      return;
    }

    if (!email.trim()) {
      setError('Enter your account email address first.');
      return;
    }

    setResetBusy(true);

    try {
      const resetResult = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/#/reset-password`,
      });
      if (resetResult.error) throw resetResult.error;

      setNotice(
        'If this email belongs to an account, a password recovery email will be sent if email delivery is configured. Check your inbox and spam folder.'
      );
    } catch (err) {
      setError(err.message || 'Unable to request password recovery.');
    } finally {
      setResetBusy(false);
    }
  }

  async function handleVerifyEmail(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (!isNeonAuthConfigured) {
      setError('Neon Auth is not configured. Check your local environment settings.');
      return;
    }

    setVerificationBusy(true);

    try {
      const result = await authClient.emailOtp.verifyEmail({
        email: email.trim().toLowerCase(),
        otp: verificationCode.trim(),
      });
      if (result.error) throw result.error;

      setVerificationCode('');
      setShowVerification(false);
      setNotice('Email verified. Sign in to continue to your ProjectVault workspace.');
    } catch (err) {
      setError(err.message || 'Unable to verify your email. Check the code and try again.');
    } finally {
      setVerificationBusy(false);
    }
  }

  async function handleResendVerificationCode() {
    setError('');
    setNotice('');

    if (!isNeonAuthConfigured) {
      setError('Neon Auth is not configured. Check your local environment settings.');
      return;
    }

    if (!email.trim()) {
      setError('Enter your account email address first.');
      return;
    }

    setResendBusy(true);

    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim().toLowerCase(),
        type: 'email-verification',
      });
      if (result.error) throw result.error;

      setNotice('A new verification code was requested. Check your inbox and spam folder.');
    } catch (err) {
      setError(err.message || 'Unable to send a new verification code.');
    } finally {
      setResendBusy(false);
    }
  }

  if (user) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <PageBanner
          eyebrow="Authenticated Session"
          title="You are signed in"
          subtitle={`Active account: ${user.full_name || user.name || user.email}`}
          image="/images/study-lounge.jpg"
          compact
        />
        <section className="pv-card p-6 sm:p-8">
          {intendedRole && user.role !== intendedRole && (
            <p role="status" className="pv-alert-warn mb-4">
              This sign-in is for {roleLabels[intendedRole] || intendedRole} access. Your account is {roleLabels[user.role] || user.role}; use its dashboard to continue.
            </p>
          )}
          {notice && (
            <p role="status" className="pv-alert-info mb-4">
              {notice}
            </p>
          )}
          <button
            type="button"
            onClick={() => navigate(dashboardForRole[user.role] || 'landing')}
            className="pv-btn-primary w-full py-3"
          >
            Go to Dashboard
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageBanner
        eyebrow="ProjectVault Authentication"
        title={
          intendedRoleName
            ? `${intendedRoleName[0].toUpperCase()}${intendedRoleName.slice(1)} Sign In`
            : 'Welcome back to ProjectVault'
        }
        subtitle={
          intendedRole
            ? `Sign in with your verified ${roleLabels[intendedRole] || intendedRole} account to access your workspace.`
            : 'Sign in with your academic credentials to access proposals, reviews, and verified projects.'
        }
        image="/images/study-lounge.jpg"
        compact
      />

      <div className="grid gap-6 md:grid-cols-[1.2fr_.8fr]">
        <section className="pv-card p-6 sm:p-8">
          {intendedRole && (
            <p className="pv-alert-info mb-4">
              This sign-in targets the {roleLabels[intendedRole] || intendedRole} workspace. Your verified account role determines dashboard access.
            </p>
          )}

          {(!isApiConfigured || !isNeonAuthConfigured) && (
            <p className="pv-alert-warn mb-4">
              The ProjectVault API is not configured. Check your local environment settings.
            </p>
          )}

          {error && (
            <p role="alert" className="pv-alert-error mb-4">
              {error}
            </p>
          )}

          {notice && (
            <p role="status" className="pv-alert-success mb-4">
              {notice}
            </p>
          )}

          {showVerification ? (
            <form onSubmit={handleVerifyEmail} className="space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Verify Your Email</h2>
                <p className="mt-1 text-xs text-slate-500">Enter the numeric verification code sent to your email address.</p>
              </div>
              <div>
                <label htmlFor="verification-email" className="pv-label">
                  Email address
                </label>
                <input
                  id="verification-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pv-input"
                  placeholder="you@college.edu"
                />
              </div>
              <div>
                <label htmlFor="verification-code" className="pv-label">
                  Email verification code
                </label>
                <input
                  id="verification-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  className="pv-input"
                  placeholder="Enter the code from your email"
                />
              </div>
              <button
                type="submit"
                disabled={verificationBusy || resendBusy}
                className="pv-btn-primary w-full py-3"
              >
                {verificationBusy ? 'Verifying...' : 'Verify Email'}
              </button>
              <button
                type="button"
                onClick={handleResendVerificationCode}
                disabled={verificationBusy || resendBusy}
                className="pv-btn-secondary w-full py-2.5"
              >
                {resendBusy ? 'Sending code...' : 'Send a New Code'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowVerification(false);
                  setError('');
                  setNotice('');
                }}
                className="w-full text-center text-xs font-semibold text-brand-700 hover:underline"
              >
                Back to sign in
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="pv-label">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pv-input"
                  placeholder="you@college.edu"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="pv-label">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pv-input pr-11"
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    <EyeIcon off={showPassword} className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setShowVerification(true);
                    setError('');
                    setNotice('');
                  }}
                  className="font-semibold text-brand-700 hover:underline"
                >
                  I have a verification code
                </button>
                <button
                  type="button"
                  onClick={handlePasswordReset}
                  disabled={resetBusy || busy || !isApiConfigured}
                  className="font-semibold text-brand-700 hover:underline disabled:opacity-60"
                >
                  {resetBusy ? 'Sending request...' : 'Forgot password?'}
                </button>
              </div>

              <button
                type="submit"
                disabled={busy || resetBusy || !isApiConfigured}
                className="pv-btn-primary w-full py-3"
              >
                {busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          <p className="mt-6 border-t border-slate-100 pt-4 text-center text-sm text-slate-600">
            New to ProjectVault?{' '}
            <button
              type="button"
              onClick={() => navigate('register')}
              className="font-bold text-brand-700 hover:underline"
            >
              Create an account
            </button>
          </p>
        </section>

        <aside className="pv-card flex flex-col justify-between overflow-hidden">
          <div className="relative h-40 overflow-hidden bg-slate-100">
            <img src="/images/portal-backdrop.jpg" alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#3f4a5e]/75 via-[#3f4a5e]/25 to-transparent" />
            <p className="absolute bottom-3 left-4 text-xs font-bold uppercase tracking-wider text-white">
              Verified Access Policy
            </p>
          </div>
          <div className="flex-1 space-y-3 p-5 text-sm text-slate-600">
            <h2 className="text-base font-extrabold text-slate-900">Role-Secured Workspaces</h2>
            <p className="leading-6">
              Confirmed email and the account role stored by ProjectVault determine which workspace opens. Email text alone never grants faculty or admin access.
            </p>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 text-xs leading-5 text-slate-600">
              Need help getting started? Visit the{' '}
              <button
                type="button"
                onClick={() => navigate('faq')}
                className="font-bold text-brand-700 hover:underline"
              >
                FAQ & Help Center
              </button>
              .
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
