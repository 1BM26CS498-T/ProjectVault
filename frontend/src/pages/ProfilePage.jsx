import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { authClient } from '../lib/neonAuth.js';
import PageBanner from '../components/PageBanner.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import { EyeIcon } from '../components/Icons.jsx';

export default function ProfilePage() {
  const { user } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');
  const [college, setCollege] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      if (!user?.id) {
        setLoading(false);
        return;
      }

      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('id, full_name, email, role, college_id')
        .eq('id', user.id)
        .single();

      if (!active) return;

      if (profileError) {
        setError(profileError.message);
        setLoading(false);
        return;
      }

      setFullName(data.full_name || '');
      setEmail(data.email || user.email || '');
      setRole(data.role || user.role || '');

      if (data.college_id) {
        const { data: collegeData, error: collegeError } = await supabase
          .from('colleges')
          .select('college_name')
          .eq('id', data.college_id)
          .maybeSingle();

        if (!active) return;

        if (collegeError) {
          setError('Profile loaded, but college information could not be loaded.');
        } else {
          setCollege(collegeData?.college_name || '');
        }
      } else {
        setCollege('');
      }

      setLoading(false);
    }

    loadProfile();
    return () => { active = false; };
  }, [user?.id, user?.email, user?.role]);

  async function saveProfile(event) {
    event.preventDefault();
    setMessage('');
    setError('');

    const cleanName = fullName.trim();
    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }

    if (!user?.id) {
      setError('Please log in again to update your profile.');
      return;
    }

    setSaving(true);

    const { data, error: updateError } = await supabase
      .from('profiles')
      .update({ full_name: cleanName })
      .eq('id', user.id)
      .select('full_name')
      .single();

    setSaving(false);

    if (updateError) {
      setError(
        updateError.code === '42501'
          ? 'Permission denied. Contact an administrator if this profile cannot be updated.'
          : updateError.message
      );
      return;
    }

    setFullName(data.full_name);
    setMessage('Profile updated successfully.');
  }

  async function changePassword(event) {
    event.preventDefault();
    setPasswordMessage('');
    setPasswordError('');

    if (!user?.email) {
      setPasswordError('Please sign in again before changing your password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('Your new password must contain at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('The new passwords do not match.');
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordError('Choose a password different from your current password.');
      return;
    }

    setPasswordBusy(true);
    try {
      const { error: updateError } = await authClient.changePassword({
        currentPassword,
        newPassword,
      });
      if (updateError) throw updateError;

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('Password changed successfully.');
    } catch (err) {
      setPasswordError(err.message || 'Unable to change password.');
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageBanner
        eyebrow="Account Settings"
        title="My Profile"
        subtitle="Manage your academic profile details, institutional affiliation, and account security."
        image="/images/portal-backdrop.jpg"
        compact
      />

      {loading ? (
        <ProjectCardSkeleton count={2} layout="list" />
      ) : (
        <div className="space-y-6">
          <form onSubmit={saveProfile} className="pv-card space-y-5 p-6 sm:p-8">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-extrabold text-slate-900">Personal Information</h2>
              <p className="mt-0.5 text-xs text-slate-500">Your verified role and institution are managed by ProjectVault.</p>
            </div>

            <div>
              <label htmlFor="profile-name" className="pv-label">
                Full name
              </label>
              <input
                id="profile-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                required
                maxLength={100}
                className="pv-input"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-email" className="pv-label">
                  Email address
                </label>
                <input
                  id="profile-email"
                  value={email}
                  readOnly
                  className="pv-input cursor-not-allowed bg-slate-100 text-slate-600"
                />
                <p className="mt-1 text-xs text-slate-500">Contact an administrator to update your email.</p>
              </div>

              <div>
                <label htmlFor="profile-role" className="pv-label">
                  Role
                </label>
                <input
                  id="profile-role"
                  value={role}
                  readOnly
                  className="pv-input cursor-not-allowed bg-slate-100 capitalize text-slate-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="profile-college" className="pv-label">
                College
              </label>
              <input
                id="profile-college"
                value={college || 'No college assigned'}
                readOnly
                className="pv-input cursor-not-allowed bg-slate-100 text-slate-600"
              />
            </div>

            {error && <p role="alert" className="pv-alert-error">{error}</p>}
            {message && <p role="status" className="pv-alert-success">{message}</p>}

            <button
              type="submit"
              disabled={saving}
              className="pv-btn-primary"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>

          <form onSubmit={changePassword} className="pv-card space-y-5 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Change Password</h2>
                <p className="mt-0.5 text-xs text-slate-500">Enter your current password and choose a strong new password.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswords((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <EyeIcon off={showPasswords} className="h-3.5 w-3.5" />
                {showPasswords ? 'Hide' : 'Show'}
              </button>
            </div>

            <div>
              <label htmlFor="current-password" className="pv-label">Current password</label>
              <input
                id="current-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="pv-input"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="new-password" className="pv-label">New password</label>
                <input
                  id="new-password"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="pv-input"
                />
                <p className="mt-1 text-xs text-slate-500">Use at least 8 characters.</p>
              </div>
              <div>
                <label htmlFor="confirm-password" className="pv-label">Confirm new password</label>
                <input
                  id="confirm-password"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="pv-input"
                />
              </div>
            </div>

            {passwordError && <p role="alert" className="pv-alert-error">{passwordError}</p>}
            {passwordMessage && <p role="status" className="pv-alert-success">{passwordMessage}</p>}

            <button type="submit" disabled={passwordBusy} className="pv-btn-primary">
              {passwordBusy ? 'Changing password...' : 'Change Password'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
