import { useAuth } from '../context/AuthContext.jsx';
import {
  CheckBadgeIcon,
  DashboardIcon,
  DocumentPlusIcon,
  FolderIcon,
  GlobeIcon,
  HelpIcon,
  HomeIcon,
  SearchIcon,
  ShieldIcon,
  UserIcon,
} from './Icons.jsx';

const dashboardLabels = {
  student: 'Student Dashboard',
  faculty: 'Faculty Dashboard',
  admin: 'Admin Dashboard',
};

const rolePages = {
  admin: [
    ['Manage ProjectVault', 'admin', ShieldIcon],
  ],
};

export default function Sidebar({ navigate, currentPage }) {
  const { user } = useAuth();

  function navButton(label, page, IconComponent, params = {}, active = currentPage === page) {
    return (
      <button
        key={`${page}-${params.role || ''}`}
        type="button"
        onClick={() => navigate(page, params)}
        aria-current={active ? 'page' : undefined}
        className={`group relative flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition-all ${
          active
            ? 'border-brand-200/80 bg-brand-50/90 text-brand-800 shadow-sm shadow-brand-900/[0.04]'
            : 'border-transparent text-slate-600 hover:border-slate-200/70 hover:bg-slate-50/90 hover:text-brand-800'
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
            active
              ? 'bg-brand-600 text-white'
              : 'bg-slate-100 text-slate-500 group-hover:bg-brand-100/70 group-hover:text-brand-700'
          }`}
        >
          <IconComponent className="h-3.5 w-3.5" />
        </span>
        <span className="truncate">{label}</span>
      </button>
    );
  }

  return (
    <aside className="pv-card h-fit p-4 lg:sticky lg:top-24">
      <div className="border-b border-slate-100 px-2 pb-3 pt-1">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-brand-600">
          Workspace Navigation
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          Academic Project Management
        </p>
      </div>

      <nav aria-label="Workspace navigation" className="mt-3 grid grid-cols-2 gap-1.5 lg:flex lg:flex-col">
        {user?.role === 'student' ? (
          <>
            {navButton(dashboardLabels.student, 'student-dashboard', DashboardIcon, {}, currentPage === 'student-dashboard' || currentPage === 'dashboard')}
            {navButton('Submit Project', 'propose', DocumentPlusIcon)}
            {navButton('My Projects', 'my-projects', FolderIcon)}
            {navButton('Explore Projects', 'search-projects', SearchIcon)}
            {navButton('Online Projects', 'explore-online-projects', GlobeIcon)}
          </>
        ) : user?.role === 'faculty' ? (
          <>
            {navButton(dashboardLabels.faculty, 'faculty-dashboard', DashboardIcon, {}, currentPage === 'faculty-dashboard' || currentPage === 'dashboard')}
            {navButton('Final Verification', 'final-verification', CheckBadgeIcon)}
            {navButton('Verified History', 'verified-history', ShieldIcon)}
            {navButton('Explore Projects', 'search-projects', SearchIcon)}
            {navButton('Online Projects', 'explore-online-projects', GlobeIcon)}
          </>
        ) : (
          <>
            {navButton('Home', 'landing', HomeIcon)}
            {navButton('Explore Projects', 'search-projects', SearchIcon)}
            {navButton('Online Projects', 'explore-online-projects', GlobeIcon)}
            {navButton('FAQ & Help', 'faq', HelpIcon)}

            {user ? (
              <>
                <div className="col-span-2 my-1.5 border-t border-slate-100 lg:col-span-1" />
                {navButton(dashboardLabels[user.role], `${user.role}-dashboard`, DashboardIcon, {}, currentPage === `${user.role}-dashboard` || currentPage === 'dashboard')}
                {(rolePages[user.role] || []).map(([label, page, IconComp]) =>
                  navButton(label, page, IconComp)
                )}
                {navButton('My Profile', 'profile', UserIcon)}
              </>
            ) : null}
          </>
        )}
      </nav>

      <div className="relative mt-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-[#475368] p-4 text-white">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center opacity-35"
          style={{ backgroundImage: "url('/images/portal-backdrop.jpg')" }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#3f4a5e]/88 to-[#53706a]/80"
        />
        <div className="relative">
          <p className="text-[11px] font-bold uppercase tracking-wider text-sage-200">
            Official Standards
          </p>
          <p className="mt-1 text-sm font-bold text-white">
            Guided Academic Excellence
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-100/90">
            Propose, compare, collaborate with faculty, and archive verified student work.
          </p>
        </div>
      </div>
    </aside>
  );
}
