import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Header from './components/Header.jsx';
import Sidebar from './components/Sidebar.jsx';
import Footer from './components/Footer.jsx';
import PageBanner from './components/PageBanner.jsx';
import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import ProjectDetailPage from './pages/ProjectDetailPage.jsx';
import SubmitProposalPage from './pages/SubmitProposalPage.jsx';
import SimilarCheckPage from './pages/SimilarCheckPage.jsx';
import MyProposalsPage from './pages/MyProposalsPage.jsx';
import FinalVerificationPage from './pages/FinalVerificationPage.jsx';
import VerifiedHistoryPage from './pages/VerifiedHistoryPage.jsx';
import ProposalDetailPage from './pages/ProposalDetailPage.jsx';
import MyProjectsPage from './pages/MyProjectsPage.jsx';
import SearchProjectsPage from './pages/SearchProjectsPage.jsx';
import EditProjectPage from './pages/EditProjectPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import FaqPage from './pages/FaqPage.jsx';
import ExploreOnlineProjectsPage from './pages/ExploreOnlineProjectsPage.jsx';

const dashboardForRole = {
  student: 'student-dashboard',
  faculty: 'faculty-dashboard',
  admin: 'admin-dashboard',
};

const pageRoles = {
  dashboard: ['student', 'faculty', 'admin'],
  'student-dashboard': ['student'],
  'faculty-dashboard': ['faculty'],
  'admin-dashboard': ['admin'],
  profile: ['student', 'faculty', 'admin'],
  propose: ['student'],
  similar: ['student'],
  'my-projects': ['student'],
  'edit-project': ['student', 'faculty', 'admin'],
  proposals: ['faculty'],
  'proposal-detail': ['faculty'],
  'final-verification': ['faculty'],
  'verified-history': ['faculty'],
  admin: ['admin'],
};

function hasInviteTokenInUrl() {
  const hashQuery = window.location.hash.split('?')[1] || '';
  return Boolean(
    new URLSearchParams(hashQuery).get('invite')
    || new URLSearchParams(window.location.search).get('invite'),
  );
}

function initialRoute() {
  const hashRaw = window.location.hash.slice(1);
  const hashQuery = hashRaw.split('?')[1] || '';
  if (new URLSearchParams(hashQuery).get('invite')) {
    return { page: 'register', params: {} };
  }
  const path = hashRaw.split('?')[0].replace(/^\/+/, '');
  if (path) {
    return { page: path, params: {} };
  }
  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.get('invite')) {
    return { page: 'register', params: {} };
  }
  if (searchParams.get('token')) {
    return { page: 'reset-password', params: {} };
  }
  const pathname = window.location.pathname.replace(/^\/+|\/+$/g, '');
  if (pathname === 'register' || pathname === 'accept-invite') {
    return { page: 'register', params: {} };
  }
  return { page: 'landing', params: {} };
}

function AppContent() {
  const [route, setRoute] = useState(initialRoute);
  const [draftProposal, setDraftProposal] = useState(null);
  const { user, loading, logout } = useAuth();

  useEffect(() => {
    const syncFromUrl = () => {
      const next = initialRoute();
      if (hasInviteTokenInUrl() || next.page !== 'landing' || window.location.hash) {
        setRoute(next);
      }
    };
    window.addEventListener('hashchange', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, []);

  useEffect(() => {
    if (loading) return;

    if (route.page === 'register' && hasInviteTokenInUrl()) {
      return;
    }

    if (user?.status === 'Pending' && (user.role !== 'faculty' || route.page !== 'pending-approval')) {
      navigate(user.role === 'faculty' ? 'pending-approval' : 'landing');
      return;
    }

    if (route.page === 'pending-approval') {
      if (!user) {
        navigate('login');
        return;
      }
      if (user.status === 'Active') {
        navigate(dashboardForRole[user.role] || 'landing');
        return;
      }
    }

    if (route.page === 'dashboard' && user) {
      navigate(dashboardForRole[user.role] || 'landing');
      return;
    }

    if (pageRoles[route.page]) {
      if (!user) {
        navigate('login', {
          role: Object.entries(dashboardForRole).find(([, page]) => page === route.page)?.[0],
        });
        return;
      }

      if (!pageRoles[route.page].includes(user.role)) {
        navigate(dashboardForRole[user.role] || 'landing');
      }
    }
  }, [user, loading, route.page]);

  const navigate = (page, params = {}) => {
    if (page !== 'register' && (hasInviteTokenInUrl() || window.location.hash)) {
      window.history.replaceState(null, '', `${window.location.pathname}#/${page}`);
    }
    setRoute({ page, params });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderPage = () => {
    if (loading && pageRoles[route.page]) {
      return (
        <div className="pv-card flex items-center gap-3 p-8 text-slate-600">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
          Loading your official workspace…
        </div>
      );
    }
    if (!loading && pageRoles[route.page] && !user) {
      return <LoginPage navigate={navigate} intendedRole={route.params.role} />;
    }
    if (!loading && user && pageRoles[route.page] && !pageRoles[route.page].includes(user.role)) {
      return <DashboardPage navigate={navigate} />;
    }

    switch (route.page) {
      case 'landing':
        return <LandingPage navigate={navigate} />;
      case 'login':
        return <LoginPage navigate={navigate} intendedRole={route.params.role} />;
      case 'reset-password':
        return <ResetPasswordPage navigate={navigate} />;
      case 'register':
        return <RegisterPage navigate={navigate} />;
      case 'pending-approval':
        return (
          <div className="mx-auto max-w-2xl space-y-6">
            <PageBanner
              eyebrow="Faculty Account"
              title="Awaiting Administrator Approval"
              subtitle="Your academic email has been verified. Faculty review and verification tools activate once an administrator confirms your account."
              image="/images/study-lounge.jpg"
              compact
            />
            <section className="pv-card p-6 sm:p-8">
              <div className="pv-alert-warn">
                Signed in as <span className="font-semibold">{user?.email}</span> · Status: <span className="font-semibold">Pending Approval</span>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate('search-projects')}
                  className="pv-btn-secondary"
                >
                  Browse Public Catalogue
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('landing');
                  }}
                  className="pv-btn-primary"
                >
                  Sign Out
                </button>
              </div>
            </section>
          </div>
        );
      case 'dashboard':
        return <DashboardPage navigate={navigate} />;
      case 'student-dashboard':
      case 'faculty-dashboard':
      case 'admin-dashboard':
        return <DashboardPage navigate={navigate} />;
      case 'profile':
        return <ProfilePage navigate={navigate} />;
      case 'search-projects':
        return <SearchProjectsPage navigate={navigate} />;
      case 'explore-online-projects':
        return <ExploreOnlineProjectsPage navigate={navigate} />;
      case 'project-detail':
        return <ProjectDetailPage id={route.params.id} navigate={navigate} />;
      case 'propose':
        return <SubmitProposalPage setDraftProposal={setDraftProposal} draftProposal={draftProposal} navigate={navigate} editId={route.params.id} />;
      case 'similar':
        return <SimilarCheckPage draftProposal={draftProposal} setDraftProposal={setDraftProposal} navigate={navigate} />;
      case 'proposals':
        return <MyProposalsPage navigate={navigate} />;
      case 'proposal-detail':
        return <ProposalDetailPage id={route.params.id} navigate={navigate} />;
      case 'my-projects':
        return <MyProjectsPage navigate={navigate} />;
      case 'edit-project':
        return <EditProjectPage id={route.params.id} navigate={navigate} />;
      case 'admin':
        return <AdminPage navigate={navigate} />;
      case 'faq':
        return <FaqPage navigate={navigate} />;
      case 'final-verification':
        return <FinalVerificationPage navigate={navigate} />;
      case 'verified-history':
        return <VerifiedHistoryPage navigate={navigate} />;
      default:
        return <LandingPage navigate={navigate} />;
    }
  };

  return (
    <div className="flex min-h-screen flex-col font-sans text-slate-800">
      <Header navigate={navigate} currentPage={route.page} />
      <div
        className={`mx-auto grid w-full max-w-7xl flex-1 items-start gap-6 px-4 py-6 md:px-8 md:py-8 ${
          user ? 'lg:grid-cols-[260px_minmax(0,1fr)]' : ''
        }`}
      >
        {user && <Sidebar navigate={navigate} currentPage={route.page} />}
        <main className="min-w-0">
          <div key={route.page} className="page-enter">
            {renderPage()}
          </div>
        </main>
      </div>
      <Footer navigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
