import { useEffect, useState } from 'react';
import { supabase, isApiConfigured } from '../lib/supabase.js';
import { authClient, clearFallbackJwt, isNeonAuthConfigured } from '../lib/neonAuth.js';
import { useAuth } from '../context/AuthContext.jsx';
import PageBanner from '../components/PageBanner.jsx';
import { EyeIcon } from '../components/Icons.jsx';

const dashboardForRole = {
  student: 'student-dashboard',
  faculty: 'faculty-dashboard',
  admin: 'admin-dashboard',
};

function readInviteToken() {
  const hashQuery = window.location.hash.split('?')[1] || '';
  return (
    new URLSearchParams(hashQuery).get('invite')
    || new URLSearchParams(window.location.search).get('invite')
    || ''
  ).trim().replace(/[>.,;)]+$/, '');
}

export default function RegisterPage({ navigate }) {
  const { user: currentUser, setUser, logout } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accountType, setAccountType] = useState('student');
  const [collegeId, setCollegeId] = useState('');
  const [colleges, setColleges] = useState([]);
  const [loadingColleges, setLoadingColleges] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [invitation, setInvitation] = useState(null);
  const [loadingInvite, setLoadingInvite] = useState(() => Boolean(readInviteToken()));
  const [inviteLoadError, setInviteLoadError] = useState('');
  const [inviteAlreadyAccepted, setInviteAlreadyAccepted] = useState(false);
  const [showOtpStep, setShowOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [inviteToken, setInviteToken] = useState(() => readInviteToken());

  useEffect(() => {
    const syncInviteToken = () => setInviteToken(readInviteToken());
    window.addEventListener('hashchange', syncInviteToken);
    window.addEventListener('popstate', syncInviteToken);
    return () => {
      window.removeEventListener('hashchange', syncInviteToken);
      window.removeEventListener('popstate', syncInviteToken);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadInvitation() {
      if (!inviteToken) {
        setInvitation(null);
        setInviteLoadError('');
        setInviteAlreadyAccepted(false);
        setLoadingInvite(false);
        return;
      }
      setLoadingInvite(true);
      setInviteLoadError('');
      setInviteAlreadyAccepted(false);
      setError('');

      const { data, error: inviteError } = await supabase.auth.getInvite(inviteToken);
      if (!active) return;
      setLoadingInvite(false);
      if (inviteError) {
        if (/already been accepted/i.test(inviteError.message || '')) {
          setInviteAlreadyAccepted(true);
        }
        setInviteLoadError(`Could not load faculty invitation: ${inviteError.message}`);
        return;
      }
      setInvitation(data);
      setFullName(data.full_name || '');
      setEmail(data.email || '');
      setCollegeId(String(data.college_id || ''));
    }

    async function loadColleges() {
      if (!supabase || !isApiConfigured) {
        setLoadingColleges(false);
        return;
      }

      const { data, error: queryError } = await supabase
        .from('colleges')
        .select('id, college_name')
        .order('college_name');

      if (!active) return;

      if (queryError) {
        setError('Could not load colleges: ' + queryError.message);
      } else {
        const rows = data || [];
        setColleges(rows);
        if (rows.length === 1 && !inviteToken) {
          setCollegeId(String(rows[0].id));
        }
      }

      setLoadingColleges(false);
    }

    void loadColleges();
    void loadInvitation();

    return () => {
      active = false;
    };
  }, [inviteToken]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    if (!isApiConfigured || !supabase || !isNeonAuthConfigured) {
      setError('The ProjectVault API is not configured. Check your local environment settings.');
      return;
    }

    if (!invitation && !collegeId) {
      setError('Please select your college.');
      return;
    }

    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }

    setBusy(true);

    try {
      const cleanEmail = email.trim().toLowerCase();

      if (invitation && inviteToken) {
        // Clear any existing signed-in browser session (e.g. Admin testing on same PC)
        if (currentUser) {
          clearFallbackJwt();
          await authClient.signOut().catch(() => {});
          setUser(null);
        }

        const signup = await authClient.signUp.email({
          email: cleanEmail,
          password,
          name: fullName.trim(),
        });

        let alreadyVerifiedInNeonAuth = false;

        if (signup.error) {
          const msg = String(signup.error.message || '');
          const alreadyExists = signup.error.code === 'USER_ALREADY_EXISTS' || /already exists/i.test(msg);
          if (!alreadyExists) {
            throw signup.error;
          }
          const existingLogin = await authClient.signIn.email({
            email: cleanEmail,
            password,
          });
          if (existingLogin.error) {
            const loginErrMsg = String(existingLogin.error.message || '');
            if (/not verified|verify/i.test(loginErrMsg) || existingLogin.error.code === 'EMAIL_NOT_VERIFIED') {
              await authClient.emailOtp.sendVerificationOtp({
                email: cleanEmail,
                type: 'email-verification',
              }).catch(() => {});
            } else {
              throw new Error(
                'An authentication account already exists for this email. Enter that password (or use Forgot Password on Sign In) to verify and accept this invitation.',
              );
            }
          } else if (existingLogin.data?.user?.emailVerified) {
            alreadyVerifiedInNeonAuth = true;
          }
        } else if (signup.data?.user?.emailVerified) {
          alreadyVerifiedInNeonAuth = true;
        }

        if (!alreadyVerifiedInNeonAuth) {
          setShowOtpStep(true);
          setMessage(
            `Verification code sent by Neon Auth to ${cleanEmail}. Check your Gmail inbox and spam folder, copy-paste the code below to verify your mail and activate your Faculty account.`,
          );
          return;
        }

        const { error: acceptError } = await supabase.auth.acceptInvite(inviteToken);
        if (acceptError) throw acceptError;

        const { data: profile, error: profileError } = await supabase.auth.getProjectVaultProfile();
        if (profileError) {
          setMessage('Faculty invitation accepted and activated! Sign in below with your password.');
          return;
        }

        if (profile && ['student', 'faculty', 'admin'].includes(profile.role)) {
          setUser({
            ...profile,
            name: profile.full_name,
            full_name: profile.full_name,
            collegeId: profile.college_id,
            email: profile.email,
          });
          navigate(dashboardForRole[profile.role] || 'faculty-dashboard');
          return;
        }
        setMessage('Faculty invitation accepted! You can now sign in to open your Faculty Dashboard.');
        return;
      }

      if (!invitation) {
        const { error: registrationError } = await supabase.auth.prepareRegistration({
          email: cleanEmail,
          full_name: fullName.trim(),
          college_id: Number(collegeId),
          role: accountType,
        });
        if (registrationError) throw registrationError;
      }

      const signup = await authClient.signUp.email({
        email: cleanEmail,
        password,
        name: fullName.trim(),
      });
      if (signup.error) throw signup.error;
      if (!signup.data?.user) {
        throw new Error('The API did not accept the account registration. Please try again.');
      }

      setShowOtpStep(true);
      setMessage(
        accountType === 'faculty'
          ? 'Check your inbox and spam folder for a verification code and enter it below. Faculty access activates once an administrator approves your account.'
          : 'Check your inbox and spam folder for a verification code and enter it below to activate your Student workspace.',
      );
    } catch (err) {
      setError(err.message || 'Unable to create your account.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyAndActivate(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    if (!otpCode.trim()) {
      setError('Enter the verification code sent to your email.');
      return;
    }

    setOtpBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const verifyResult = await authClient.emailOtp.verifyEmail({
        email: cleanEmail,
        otp: otpCode.trim(),
      });
      if (verifyResult.error) throw verifyResult.error;

      if (invitation && inviteToken) {
        const { error: acceptError } = await supabase.auth.acceptInvite(inviteToken);
        if (acceptError) throw acceptError;
      }

      // Sign in automatically using the password they just entered
      if (password) {
        let loginResult = await authClient.signIn.email({
          email: cleanEmail,
          password,
        });
        if (loginResult.error) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          loginResult = await authClient.signIn.email({
            email: cleanEmail,
            password,
          });
        }
        if (loginResult.error) throw loginResult.error;

        const { data: profile, error: profileError } = await supabase.auth.getProjectVaultProfile();
        if (profileError) throw profileError;

        if (profile && ['student', 'faculty', 'admin'].includes(profile.role)) {
          setUser({
            ...profile,
            name: profile.full_name,
            full_name: profile.full_name,
            collegeId: profile.college_id,
            email: profile.email,
          });
          navigate(
            profile.status === 'Pending'
              ? 'pending-approval'
              : dashboardForRole[profile.role] || 'landing',
          );
          return;
        }
      }

      setMessage(
        invitation
          ? 'Email verified and faculty invitation accepted! You can now sign in to open your Faculty Dashboard.'
          : 'Email verified! You can now sign in to open your workspace.',
      );
      setShowOtpStep(false);
    } catch (err) {
      setError(err.message || 'Unable to verify your email code. Check the code and try again.');
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleResendCode() {
    setError('');
    setMessage('');
    setResendBusy(true);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim().toLowerCase(),
        type: 'email-verification',
      });
      if (result.error) throw result.error;
      setMessage('A new verification code was sent. Check your inbox and spam folder.');
    } catch (err) {
      setError(err.message || 'Unable to resend verification code.');
    } finally {
      setResendBusy(false);
    }
  }

  const passwordReady = password.length >= 8;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageBanner
        eyebrow="Academic Onboarding"
        title={invitation ? 'Accept Faculty Invitation' : 'Create Your ProjectVault Account'}
        subtitle={
          invitation
            ? `Complete your registration to join ${invitation.college_name || 'your college'} as an active faculty member.`
            : 'Register as a student or faculty member to submit proposals, collaborate, and explore verified projects.'
        }
        image="/images/collaboration-studio.jpg"
        compact
      />

      <section className="pv-card p-5 sm:p-8">
        {(!isApiConfigured || !isNeonAuthConfigured) && (
          <p className="pv-alert-warn mb-4">
            The ProjectVault API is not configured. Check your local environment settings.
          </p>
        )}

        {loadingInvite && (
          <div className="mb-4 flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-4 text-xs font-semibold text-brand-800">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
            Verifying your faculty invitation link…
          </div>
        )}

        {inviteLoadError && (
          <div role="alert" className={`${inviteAlreadyAccepted ? 'pv-alert-info' : 'pv-alert-error'} mb-4 space-y-2`}>
            <p className="font-bold">{inviteAlreadyAccepted ? 'Invitation Already Accepted' : 'Invitation Link Issue'}</p>
            <p>{inviteLoadError}</p>
            {inviteAlreadyAccepted ? (
              <button
                type="button"
                onClick={() => navigate('login', { role: 'faculty' })}
                className="pv-btn-primary mt-1 px-4 py-2 text-xs"
              >
                Go to Sign In →
              </button>
            ) : (
              <p className="text-xs">Ask your ProjectVault administrator to click “Resend Invite” in the Admin Dashboard to generate a fresh link.</p>
            )}
          </div>
        )}

        {invitation && (
          <div className="pv-alert-info mb-5 space-y-2">
            <p className="font-bold">Official Faculty Invitation Ready</p>
            <p className="text-xs leading-5">
              Invited for <span className="font-semibold">{invitation.college_name || 'your college'}</span> ({invitation.email}). Set your password below and click <strong>Verify Your Mail &amp; Identity</strong> so Neon Auth sends a verification code to your Gmail inbox before activating your faculty account.
            </p>
            {currentUser && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200/80 bg-white/80 px-3 py-2 text-[11px] text-slate-700">
                <span>
                  Currently signed in as <strong>{currentUser.email}</strong>. Accepting below will switch this tab to <strong>{invitation.email}</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                  }}
                  className="font-bold text-brand-700 hover:underline"
                >
                  Sign Out First
                </button>
              </div>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="pv-alert-error mb-4">
            {error}
          </p>
        )}

        {message && (
          <p role="status" className="pv-alert-success mb-4">
            {message}
          </p>
        )}

        {showOtpStep ? (
          <form onSubmit={handleVerifyAndActivate} className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                {invitation ? 'Verify Your Mail & Identity (Faculty Invitation)' : 'Enter Verification Code'}
              </h2>
              <p className="mt-1 text-xs leading-5 text-slate-600">
                {invitation
                  ? <>Neon Auth sent a verification code to <span className="font-bold text-slate-800">{email}</span>. Copy and paste that code below to verify your Gmail identity and activate your faculty account.</>
                  : <>Enter the code sent to <span className="font-bold text-slate-800">{email}</span> to complete activation.</>}
              </p>
            </div>

            <div>
              <label htmlFor="register-otp" className="pv-label">Verification Code</label>
              <input
                id="register-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="Paste verification code from your Gmail"
                className="pv-input"
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="submit"
                disabled={otpBusy || resendBusy}
                className="pv-btn-primary flex-1 py-3"
              >
                {otpBusy
                  ? 'Verifying & Activating…'
                  : invitation
                    ? 'Verify Code & Accept Invitation'
                    : 'Verify & Open Workspace'}
              </button>
              <button
                type="button"
                onClick={handleResendCode}
                disabled={otpBusy || resendBusy}
                className="pv-btn-secondary py-3"
              >
                {resendBusy ? 'Sending…' : 'Verify Your Mail · Send Code'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => navigate('login')}
              className="w-full pt-2 text-center text-xs font-bold text-brand-700 hover:underline"
            >
              Already verified? Go to Sign In →
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {!invitation && (
              <div>
                <span className="pv-label">Account type</span>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    {
                      value: 'student',
                      title: 'Student Account',
                      desc: 'Propose ideas, check similarity, and submit final reports.',
                    },
                    {
                      value: 'faculty',
                      title: 'Faculty Guide',
                      desc: 'Review proposals and verify completed projects (admin approval required).',
                    },
                  ].map((option) => {
                    const selected = accountType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setAccountType(option.value)}
                        className={`rounded-2xl border p-4 text-left transition-all ${
                          selected
                            ? 'border-brand-400 bg-brand-50/70 shadow-sm'
                            : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900">{option.title}</span>
                          <span
                            className={`h-4 w-4 rounded-full border-2 ${
                              selected ? 'border-brand-600 bg-brand-600' : 'border-slate-300 bg-white'
                            }`}
                          />
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.desc}</p>
                      </button>
                    );
                  })}
                </div>
                <select
                  id="register-role"
                  aria-label="Account type"
                  value={accountType}
                  onChange={(event) => setAccountType(event.target.value)}
                  className="sr-only"
                >
                  <option value="student">Student</option>
                  <option value="faculty">Faculty (requires admin approval)</option>
                </select>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="register-name" className="pv-label">
                  Full name
                </label>
                <input
                  id="register-name"
                  required
                  maxLength={120}
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  readOnly={Boolean(invitation)}
                  className="pv-input"
                  placeholder="Enter your full name"
                />
              </div>

              <div>
                <label htmlFor="register-email" className="pv-label">
                  College email
                </label>
                <input
                  id="register-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={Boolean(invitation)}
                  className="pv-input"
                  placeholder="you@college.edu"
                />
              </div>
            </div>

            {!invitation && (
              <div>
                <label htmlFor="register-college" className="pv-label">
                  College
                </label>
                <select
                  id="register-college"
                  required
                  value={collegeId}
                  onChange={(e) => setCollegeId(e.target.value)}
                  disabled={loadingColleges || colleges.length === 0}
                  className="pv-input disabled:bg-slate-100"
                >
                  <option value="">
                    {loadingColleges ? 'Loading colleges...' : 'Select your college'}
                  </option>
                  {colleges.map((college) => (
                    <option key={college.id} value={college.id}>
                      {college.college_name}
                    </option>
                  ))}
                </select>
                {!loadingColleges && colleges.length === 0 && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    No colleges are available yet. Ask an administrator to add your college.
                  </p>
                )}
              </div>
            )}

            <div>
              <label htmlFor="register-password" className="pv-label">
                Password
              </label>
              <div className="relative">
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pv-input pr-11"
                  placeholder="At least 8 characters"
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
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full transition-all duration-300 ${
                      password.length === 0
                        ? 'w-0'
                        : password.length < 8
                          ? 'w-1/2 bg-sand-500'
                          : 'w-full bg-sage-600'
                    }`}
                  />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {passwordReady ? 'Length requirement met' : 'Min. 8 characters'}
                </span>
              </div>
            </div>

            <p className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs leading-5 text-slate-600">
              {invitation
                ? 'Next step: Neon Auth will send a verification code to your invited Gmail address. Verify your identity with that code to activate your Faculty Dashboard immediately without extra admin approval.'
                : 'Self-registered faculty accounts remain pending until an administrator approves them. Admin accounts can only be initialized through the configured administrator setup.'}
            </p>

            <button
              type="submit"
              disabled={busy || loadingInvite || Boolean(inviteLoadError) || (!invitation && (loadingColleges || colleges.length === 0)) || !isApiConfigured || !isNeonAuthConfigured}
              className="pv-btn-primary w-full py-3"
            >
              {busy
                ? (invitation ? 'Sending Verification Code…' : 'Creating account...')
                : invitation
                  ? 'Verify Your Mail & Identity →'
                  : `Create ${accountType} account`}
            </button>
          </form>
        )}

        <p className="mt-6 border-t border-slate-100 pt-4 text-center text-sm text-slate-600">
          Already registered?{' '}
          <button type="button" onClick={() => navigate('login')} className="font-bold text-brand-700 hover:underline">
            Sign in
          </button>
        </p>
      </section>
    </div>
  );
}
