import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import BrandLogo from './BrandLogo.jsx';
import Modal from './Modal.jsx';

export default function Header({ navigate, currentPage }) {
  const { user, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [inboxLoading, setInboxLoading] = useState(false);

  const loadInbox = useCallback(async () => {
    if (!user?.id || user.status === 'Pending' || !supabase?.messages?.list) {
      setMessages([]);
      setUnreadCount(0);
      return;
    }

    setInboxLoading(true);
    const { data, error } = await supabase.messages.list();
    if (!error && data) {
      setMessages(data.messages || []);
      setUnreadCount(data.unreadCount || 0);
    }
    setInboxLoading(false);
  }, [user?.id, user?.status]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox, currentPage]);

  async function handleMarkRead(messageId) {
    const { error } = await supabase.messages.markRead(messageId);
    if (!error) {
      setMessages((current) =>
        current.map((item) => (item.id === messageId ? { ...item, is_read: true } : item)),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    }
  }

  async function handleMarkAllRead() {
    const { error } = await supabase.messages.markAllRead();
    if (!error) {
      setMessages((current) => current.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
    }
  }

  const navigateTo = (page, params = {}) => {
    setMobileMenuOpen(false);
    navigate(page, params);
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');

    try {
      await logout();
      navigate('landing');
    } catch (err) {
      console.error('Sign-out error:', err);
      setSignOutError(err.message || 'Unable to sign out. Please try again.');
    } finally {
      setSigningOut(false);
    }
  };

  const guestNavItems = [
    ['Home', 'landing'],
    ['Explore Projects', 'search-projects'],
    ['Online Repos', 'explore-online-projects'],
    ['FAQ & Help', 'faq'],
    ['Register', 'register'],
  ];

  const initials = (user?.full_name || user?.name || user?.email || 'PV')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-[#fcfcfd]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 md:px-8">
        <BrandLogo onClick={() => navigateTo('landing')} />

        {!user && (
          <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
            {guestNavItems.map(([label, page]) => {
              const active = currentPage === page;
              return (
                <button
                  key={page}
                  type="button"
                  onClick={() => navigateTo(page)}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-all ${
                    active
                      ? 'border border-brand-200/80 bg-brand-50 text-brand-800 shadow-sm shadow-brand-900/[0.04]'
                      : 'border border-transparent text-slate-600 hover:bg-slate-100/80 hover:text-brand-800'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-2.5">
          {user ? (
            <div className="flex items-center gap-2">
              {signOutError && (
                <span role="alert" className="text-xs font-medium text-rose-700">
                  {signOutError}
                </span>
              )}

              {user.status !== 'Pending' && (
                <button
                  type="button"
                  onClick={() => {
                    setInboxOpen(true);
                    void loadInbox();
                  }}
                  aria-label={`Open inbox (${unreadCount} unread)`}
                  title="Open your ProjectVault Inbox"
                  className="relative inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-brand-200 hover:bg-brand-50/60 hover:text-brand-800"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="h-4 w-4" aria-hidden="true">
                    <rect x="3" y="5" width="18" height="14" rx="2.5" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 7l8.5 6 8.5-6" />
                  </svg>
                  <span className="hidden md:inline">Inbox</span>
                  {unreadCount > 0 && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigateTo('profile')}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-1.5 text-left transition-all hover:border-brand-200 hover:bg-brand-50/60"
                title="Open your profile"
                aria-label="Open profile"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-xs font-bold text-white">
                  {initials || 'PV'}
                </span>
                <span className="hidden sm:block">
                  <span className="block max-w-[140px] truncate text-xs font-bold text-slate-900">
                    {user.full_name || user.name || user.email || 'My Profile'}
                  </span>
                  <span className="mt-0.5 inline-block rounded-md bg-brand-100/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-700">
                    {user.role}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="pv-btn-secondary px-3.5 py-2 text-xs"
              >
                {signingOut ? 'Signing Out...' : 'Sign Out'}
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigateTo('login')}
                className="pv-btn-primary px-4 py-2 text-xs sm:text-sm"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-expanded={mobileMenuOpen}
                aria-label="Toggle navigation menu"
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 md:hidden"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
                  {mobileMenuOpen ? (
                    <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                  ) : (
                    <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
                  )}
                </svg>
              </button>
            </>
          )}
        </div>
      </div>

      {!user && mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="animate-fade-up border-t border-slate-200/80 bg-[#fcfcfd] px-4 py-3 md:hidden"
        >
          <div className="grid grid-cols-2 gap-2">
            {guestNavItems.map(([label, page]) => {
              const active = currentPage === page;
              return (
                <button
                  key={page}
                  type="button"
                  onClick={() => navigateTo(page)}
                  className={`rounded-xl px-3 py-2.5 text-left text-xs font-semibold ${
                    active
                      ? 'border border-brand-200 bg-brand-50 text-brand-800'
                      : 'border border-slate-200/70 bg-slate-50/70 text-slate-700 hover:bg-brand-50/50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <Modal
        open={inboxOpen}
        title="ProjectVault Mail Inbox"
        onClose={() => setInboxOpen(false)}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Official mails, notices, and invitations delivered to {user?.email}.
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-bold text-brand-700 hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>

          {inboxLoading ? (
            <p className="text-sm text-slate-500">Loading inbox…</p>
          ) : messages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-sm text-slate-500">
              No messages in your inbox yet.
            </div>
          ) : (
            <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
              {messages.map((item) => (
                <article
                  key={item.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    item.is_read
                      ? 'border-slate-200 bg-slate-50/50'
                      : 'border-brand-300 bg-brand-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">{item.subject}</h3>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        From {item.sender_name} · {new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>
                    {!item.is_read && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(item.id)}
                        className="rounded-lg border border-brand-200 bg-white px-2.5 py-1 text-[11px] font-bold text-brand-700 hover:bg-brand-50"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="mt-2.5 whitespace-pre-wrap text-xs leading-5 text-slate-700">
                    {item.body}
                  </p>
                  {item.action_url && (
                    <a
                      href={item.action_url}
                      onClick={() => setInboxOpen(false)}
                      className="mt-3 inline-block text-xs font-bold text-brand-700 hover:underline"
                    >
                      Open Link ↗
                    </a>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </header>
  );
}
