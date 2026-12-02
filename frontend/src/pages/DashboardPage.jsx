import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import PageBanner from '../components/PageBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import DeleteProjectModal, { PROJECTS_CHANGED_EVENT } from '../components/DeleteProjectModal.jsx';
import SimilaritySummaryLine from '../components/SimilaritySummaryLine.jsx';
import {
  ArrowRightIcon,
  CheckBadgeIcon,
  DocumentPlusIcon,
  FolderIcon,
  GlobeIcon,
  HelpIcon,
  SearchIcon,
  ShieldIcon,
} from '../components/Icons.jsx';

export default function DashboardPage({ navigate }) {
  const { user } = useAuth();
  const role = user?.role || 'guest';

  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState('');
  const [projectSearch, setProjectSearch] = useState('');
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [deleteNotice, setDeleteNotice] = useState('');
  const [similarityByProject, setSimilarityByProject] = useState({});
  const [analyzingProjectId, setAnalyzingProjectId] = useState(null);
  const [inboxMessages, setInboxMessages] = useState([]);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [inboxLoading, setInboxLoading] = useState(false);

  const loadInbox = useCallback(async () => {
    if (!user?.id || !supabase?.messages?.list) {
      setInboxMessages([]);
      setUnreadMessages(0);
      return;
    }
    setInboxLoading(true);
    const { data, error } = await supabase.messages.list();
    if (!error && data) {
      setInboxMessages(data.messages || []);
      setUnreadMessages(data.unreadCount || 0);
    }
    setInboxLoading(false);
  }, [user?.id]);

  const loadDashboardProjects = useCallback(async () => {
    if (!user?.id || !supabase) {
      setProjects([]);
      setProjectsLoading(false);
      return;
    }

    setProjectsLoading(true);
    setProjectsError('');

    try {
      let query = supabase
        .from('projects')
        .select('id, title, team_name, status, student_id, faculty_guide_id, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .limit(50);

      if (role === 'student') {
        query = query.eq('student_id', user.id);
      } else if (role === 'faculty') {
        query = query.eq('faculty_guide_id', user.id);
      }

      const { data, error } = await query;
      if (error) throw error;
      const list = data || [];
      setProjects(list);
      if (list.length > 0 && supabase.proposalSimilarity?.getSummaries) {
        const { data: summaries } = await supabase.proposalSimilarity.getSummaries(list.map((p) => p.id));
        setSimilarityByProject(summaries || {});
      } else {
        setSimilarityByProject({});
      }
    } catch (err) {
      setProjectsError(err.message || 'Unable to load dashboard projects.');
      setProjects([]);
    } finally {
      setProjectsLoading(false);
    }
  }, [user?.id, role]);

  useEffect(() => {
    void loadDashboardProjects();
    void loadInbox();
  }, [loadDashboardProjects, loadInbox]);

  useEffect(() => {
    const onProjectsChanged = () => {
      void loadDashboardProjects();
    };
    window.addEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
    return () => window.removeEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
  }, [loadDashboardProjects]);

  const filteredProjects = useMemo(() => {
    const term = projectSearch.trim().toLowerCase();
    if (!term) return projects;
    return projects.filter((project) =>
      [project.title, project.team_name, project.status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [projects, projectSearch]);

  const studentActions = [
    {
      title: 'Explore All Colleges',
      description: 'Search approved and verified projects across participating colleges.',
      page: 'search-projects',
      Icon: SearchIcon,
      image: '/images/research-desk.jpg',
      tag: 'Catalogue',
    },
    {
      title: 'My Projects',
      description: 'Track proposal status, faculty feedback, and submit final reports & videos.',
      page: 'my-projects',
      Icon: FolderIcon,
      image: '/images/collaboration-studio.jpg',
      tag: 'Workspace',
    },
    {
      title: 'Submit Project',
      description: 'Enter project details, check GitHub & text similarity, and submit with live demo link (report & video optional).',
      page: 'propose',
      Icon: DocumentPlusIcon,
      image: '/images/study-lounge.jpg',
      tag: 'Submit',
    },
    {
      title: 'Explore Online Projects',
      description: 'Discover global open-source GitHub repositories for reference and inspiration.',
      page: 'explore-online-projects',
      Icon: GlobeIcon,
      image: '/images/hero-campus.jpg',
      tag: 'Global',
    },
  ];

  const facultyActions = [
    {
      title: 'Final Verification & Publish',
      description: 'Inspect student submissions (live demo, GitHub code, optional report/video & similarity) and verify in 1 step.',
      page: 'final-verification',
      Icon: CheckBadgeIcon,
      image: '/images/study-lounge.jpg',
      tag: 'Sign-off & Publish',
    },
    {
      title: 'Verified Project History',
      description: 'Review the complete archive of projects officially verified under your guidance.',
      page: 'verified-history',
      Icon: ShieldIcon,
      image: '/images/research-desk.jpg',
      tag: 'Archive',
    },
    {
      title: 'Browse Campus Catalogue',
      description: 'Explore previously approved and verified student work across institutions.',
      page: 'search-projects',
      Icon: SearchIcon,
      image: '/images/hero-campus.jpg',
      tag: 'Catalogue',
    },
    {
      title: 'Explore Online Projects',
      description: 'Search global open-source GitHub repositories for reference and similarity comparison.',
      page: 'explore-online-projects',
      Icon: GlobeIcon,
      image: '/images/collaboration-studio.jpg',
      tag: 'Global',
    },
  ];

  const adminActions = [
    {
      title: 'Manage Colleges & Faculty',
      description: 'Open the administration console for institutions, accounts, and live metrics.',
      page: 'admin',
      Icon: ShieldIcon,
      image: '/images/study-lounge.jpg',
      tag: 'Control Center',
    },
    {
      title: 'Browse Project Catalogue',
      description: 'Explore approved and verified projects across the repository.',
      page: 'search-projects',
      Icon: SearchIcon,
      image: '/images/research-desk.jpg',
      tag: 'Catalogue',
    },
    {
      title: 'Explore Online Projects',
      description: 'Search global open-source GitHub repositories across the platform.',
      page: 'explore-online-projects',
      Icon: GlobeIcon,
      image: '/images/hero-campus.jpg',
      tag: 'Global',
    },
    {
      title: 'Review Community Questions',
      description: 'View the public FAQ portal and inspect published guidance.',
      page: 'faq',
      Icon: HelpIcon,
      image: '/images/collaboration-studio.jpg',
      tag: 'Community',
    },
  ];

  const actions =
    role === 'admin'
      ? adminActions
      : role === 'faculty'
        ? facultyActions
        : studentActions;

  const bannerConfig =
    role === 'admin'
      ? {
          eyebrow: 'Institutional Administration',
          title: 'Admin Dashboard',
          subtitle: `Welcome, ${user?.full_name || user?.name || 'Administrator'}. Oversee participating colleges, faculty approvals, and platform governance.`,
          image: '/images/study-lounge.jpg',
        }
      : role === 'faculty'
        ? {
            eyebrow: 'Faculty Mentorship Workspace',
            title: 'Faculty Dashboard',
            subtitle: `Welcome, ${user?.full_name || user?.name || 'Faculty Member'}. Review student proposals, verify final deliverables, and explore campus archives.`,
            image: '/images/collaboration-studio.jpg',
          }
        : {
            eyebrow: 'Student Project Workspace',
            title: 'Student Dashboard',
            subtitle: `Welcome, ${user?.full_name || user?.name || 'Student'}. Discover campus work, submit proposals, and track your verification milestones.`,
            image: '/images/hero-campus.jpg',
          };

  const sectionSubtitle =
    role === 'admin'
      ? 'All platform project records. Deleting any project updates Student, Faculty, Admin, and Catalogue dashboards immediately.'
      : role === 'faculty'
        ? 'Projects assigned to you. Deleting a project updates the Student, Faculty, Admin, and Catalogue dashboards.'
        : 'Your submitted projects. Deleting a project updates your dashboard as well as Faculty, Admin, and Catalogue views.';

  return (
    <div className="space-y-6">
      <PageBanner
        eyebrow={bannerConfig.eyebrow}
        title={bannerConfig.title}
        subtitle={bannerConfig.subtitle}
        image={bannerConfig.image}
        actions={
          role === 'admin' ? (
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="rounded-xl border border-white/25 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/25"
            >
              Account &amp; Profile
            </button>
          ) : null
        }
      />

      <div className="grid gap-5 md:grid-cols-2">
        {actions.map(({ title, description, page, Icon, image, tag }, index) => (
          <button
            key={page}
            type="button"
            onClick={() => navigate(page)}
            className="pv-card pv-card-interactive group animate-fade-up flex flex-col overflow-hidden text-left"
            style={{ animationDelay: `${index * 70}ms` }}
          >
            <div className="relative h-32 w-full overflow-hidden bg-slate-100">
              <img
                src={image}
                alt=""
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#384357]/80 via-[#384357]/45 to-transparent" />
              <div className="absolute inset-x-5 bottom-3 flex items-center justify-between">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/90 text-brand-700 shadow-sm">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="rounded-full border border-white/30 bg-slate-900/35 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                  {tag}
                </span>
              </div>
            </div>
            <div className="flex flex-1 flex-col p-6">
              <h2 className="text-lg font-extrabold text-slate-900 group-hover:text-brand-700 transition-colors">
                {title}
              </h2>
              <p className="mt-1.5 flex-1 text-sm leading-6 text-slate-600">{description}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-brand-700">
                Open Workspace
                <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Synchronized Project Management Panel across every dashboard */}
      {user && (
        <section className="pv-card space-y-4 p-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                {role === 'admin' ? 'All Projects' : role === 'faculty' ? 'Assigned Projects' : 'Your Projects'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">{sectionSubtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative w-56 sm:w-64">
                <span className="sr-only">Filter dashboard projects</span>
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={projectSearch}
                  onChange={(event) => setProjectSearch(event.target.value)}
                  placeholder="Filter projects..."
                  className="pv-input py-2 pl-9 text-xs"
                />
              </label>
              <button
                type="button"
                onClick={loadDashboardProjects}
                disabled={projectsLoading}
                className="pv-btn-secondary px-3 py-2 text-xs"
              >
                {projectsLoading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>

          {deleteNotice && (
            <p role="status" className="pv-alert-success">
              {deleteNotice}
            </p>
          )}

          {projectsError && (
            <p role="alert" className="pv-alert-error">
              {projectsError}
            </p>
          )}

          {projectsLoading ? (
            <p className="text-sm text-slate-500">Loading projects…</p>
          ) : filteredProjects.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
              {projects.length === 0
                ? 'No projects to display yet.'
                : 'No projects match your filter.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredProjects.map((project) => (
                <div
                  key={project.id}
                  className="space-y-2 py-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => navigate('project-detail', { id: project.id })}
                        className="block truncate text-left text-sm font-bold text-slate-900 hover:text-brand-700 hover:underline"
                      >
                        {project.title}
                      </button>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {project.team_name ? `Team: ${project.team_name} · ` : ''}
                        {project.created_at
                          ? `Created ${new Date(project.created_at).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={project.status || 'pending'} />
                      <button
                        type="button"
                        onClick={() => navigate('project-detail', { id: project.id })}
                        className="pv-btn-secondary px-3 py-1.5 text-xs"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => setProjectToDelete(project)}
                        className="pv-btn-muted-rose px-3 py-1.5 text-xs"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <SimilaritySummaryLine
                    summary={similarityByProject[project.id]}
                    analyzing={analyzingProjectId === project.id}
                    onInspect={() => navigate('project-detail', { id: project.id })}
                    onAnalyze={async () => {
                      if (!supabase?.proposalSimilarity?.analyzeProject || analyzingProjectId) return;
                      setAnalyzingProjectId(project.id);
                      const { error: simErr } = await supabase.proposalSimilarity.analyzeProject(project.id);
                      if (simErr) {
                        setProjectsError(simErr.message || 'Unable to check similarity.');
                      } else {
                        const { data: summaries } = await supabase.proposalSimilarity.getSummaries([project.id]);
                        if (summaries?.[project.id]) {
                          setSimilarityByProject((prev) => ({ ...prev, [project.id]: summaries[project.id] }));
                        }
                      }
                      setAnalyzingProjectId(null);
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {user && (
        <section className="pv-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-extrabold text-slate-900">Messages & Official Mail</h2>
                {unreadMessages > 0 && (
                  <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    {unreadMessages} unread
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Notices, invitations, and messages sent to {user.email}.
              </p>
            </div>
            <button
              type="button"
              onClick={loadInbox}
              disabled={inboxLoading}
              className="pv-btn-secondary px-3 py-1.5 text-xs"
            >
              {inboxLoading ? 'Refreshing…' : 'Refresh Inbox'}
            </button>
          </div>

          {inboxLoading && inboxMessages.length === 0 ? (
            <p className="text-sm text-slate-500">Checking your inbox…</p>
          ) : inboxMessages.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
              No messages in your inbox yet.
            </p>
          ) : (
            <div className="space-y-3">
              {inboxMessages.slice(0, 5).map((item) => (
                <article
                  key={item.id}
                  className={`rounded-xl border p-4 ${
                    item.is_read
                      ? 'border-slate-200 bg-slate-50/50'
                      : 'border-brand-300 bg-brand-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">{item.subject}</h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        From {item.sender_name} · {new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>
                    {!item.is_read && (
                      <button
                        type="button"
                        onClick={async () => {
                          const { error } = await supabase.messages.markRead(item.id);
                          if (!error) {
                            setInboxMessages((curr) =>
                              curr.map((m) => (m.id === item.id ? { ...m, is_read: true } : m)),
                            );
                            setUnreadMessages((c) => Math.max(0, c - 1));
                          }
                        }}
                        className="rounded-lg border border-brand-200 bg-white px-2.5 py-1 text-xs font-bold text-brand-700 hover:bg-brand-50"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                    {item.body}
                  </p>
                  {item.action_url && (
                    <a
                      href={item.action_url}
                      className="mt-2.5 inline-block text-xs font-bold text-brand-700 hover:underline"
                    >
                      Open Link ↗
                    </a>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <DeleteProjectModal
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onDeleted={(deleted) => {
          setProjects((current) => current.filter((item) => item.id !== deleted.id));
          setDeleteNotice(`Project "${deleted.title}" was deleted across all dashboards.`);
        }}
      />
    </div>
  );
}
