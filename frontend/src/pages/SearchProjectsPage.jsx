import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import PageBanner from '../components/PageBanner.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import DeleteProjectModal, { PROJECTS_CHANGED_EVENT } from '../components/DeleteProjectModal.jsx';
import SimilaritySummaryLine from '../components/SimilaritySummaryLine.jsx';
import { ArrowRightIcon, SearchIcon } from '../components/Icons.jsx';

const projectImages = [
  '/images/research-desk.jpg',
  '/images/collaboration-studio.jpg',
  '/images/study-lounge.jpg',
  '/images/hero-campus.jpg',
];

function getTechnologies(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === 'string') return value.split(',').map((item) => item.trim()).filter(Boolean);
  return [];
}

export default function SearchProjectsPage({ navigate }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [collegeLookupError, setCollegeLookupError] = useState('');
  const [retry, setRetry] = useState(0);
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [similarityByProject, setSimilarityByProject] = useState({});

  useEffect(() => {
    let active = true;

    async function loadProjects() {
      setLoading(true);
      setError('');
      setCollegeLookupError('');

      if (!supabase) {
        setError('The ProjectVault API is unavailable. Check that the backend is running and connected to PostgreSQL.');
        setProjects([]);
        setLoading(false);
        return;
      }

      try {
        const { data, error: queryError } = await supabase
          .from('projects')
          .select('id, title, description, technologies, github_url, demo_url, college_id, team_name, student_id, faculty_guide_id, created_at, status', { auth: false })
          .in('status', ['approved', 'verified', 'Approved', 'Verified'])
          .order('created_at', { ascending: false });

        if (queryError) throw queryError;

        const projectRows = data || [];
        const collegeIds = [...new Set(projectRows.map((project) => project.college_id).filter(Boolean))];
        let collegeNames = {};

        if (collegeIds.length > 0) {
          const { data: colleges, error: collegesError } = await supabase
            .from('colleges')
            .select('id, college_name', { auth: false })
            .in('id', collegeIds);

          if (collegesError) {
            if (active) setCollegeLookupError(`Project colleges could not be loaded: ${collegesError.message}`);
          } else {
            collegeNames = Object.fromEntries(
              (colleges || []).map((college) => [String(college.id), college.college_name])
            );
          }
        }

        if (active) {
          setProjects(projectRows.map((project) => ({
            ...project,
            collegeName: collegeNames[String(project.college_id)] || '',
          })));
          if (projectRows.length > 0 && supabase.proposalSimilarity?.getSummaries) {
            const { data: summaries } = await supabase.proposalSimilarity.getSummaries(
              projectRows.map((p) => p.id),
            );
            if (active) setSimilarityByProject(summaries || {});
          } else if (active) {
            setSimilarityByProject({});
          }
        }
      } catch (loadError) {
        if (active) {
          setError(`Could not load approved projects: ${loadError.message || 'Check your database connection and access policies.'}`);
          setProjects([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProjects();
    const onProjectsChanged = () => {
      setRetry((value) => value + 1);
    };
    window.addEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
    return () => {
      active = false;
      window.removeEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
    };
  }, [retry]);

  const topTechnologies = useMemo(() => {
    const counts = new Map();
    projects.forEach((project) => {
      getTechnologies(project.technologies).forEach((tech) => {
        counts.set(tech, (counts.get(tech) || 0) + 1);
      });
    });
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([tech]) => tech);
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const term = search.trim().toLowerCase();

    return projects.filter((project) => {
      const normalizedStatus = (project.status || '').toLowerCase();
      if (statusFilter === 'verified' && normalizedStatus !== 'verified') return false;
      if (statusFilter === 'approved' && normalizedStatus !== 'approved') return false;

      if (!term) return true;
      return [
        project.title,
        project.description,
        project.team_name,
        project.collegeName,
        ...getTechnologies(project.technologies),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [projects, search, statusFilter]);

  const sortedProjects = useMemo(() => [...filteredProjects].sort((a, b) => {
    if (sortBy === 'title') return (a.title || '').localeCompare(b.title || '');
    if (sortBy === 'college') return (a.collegeName || '').localeCompare(b.collegeName || '') || (a.title || '').localeCompare(b.title || '');
    if (sortBy === 'technology') {
      const techA = getTechnologies(a.technologies).join(', ');
      const techB = getTechnologies(b.technologies).join(', ');
      return techA.localeCompare(techB) || (a.title || '').localeCompare(b.title || '');
    }
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  }), [filteredProjects, sortBy]);

  return (
    <div className="space-y-6">
      <PageBanner
        eyebrow="Campus Project Catalogue"
        title="Explore Approved & Verified Projects"
        subtitle="Browse student engineering work across participating colleges, inspect technology stacks, and find inspiration for your next submission."
        image="/images/research-desk.jpg"
        actions={
          <button
            type="button"
            onClick={() => navigate('explore-online-projects')}
            className="rounded-xl border border-white/25 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/25"
          >
            Search Global GitHub Repos →
          </button>
        }
      />

      <section className="pv-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Filter & Search</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {loading ? 'Fetching approved projects…' : `${filteredProjects.length} ${filteredProjects.length === 1 ? 'project' : 'projects'} matching criteria`}
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {[
              ['all', 'All'],
              ['verified', 'Verified'],
              ['approved', 'Approved'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                  statusFilter === key
                    ? 'bg-white text-brand-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <label className="relative block">
            <span className="sr-only">Search all college projects</span>
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search project, college, team, or technology"
              className="pv-input pl-10"
            />
          </label>
          <label>
            <span className="sr-only">Sort projects</span>
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
              className="pv-input"
            >
              <option value="newest">Sort: Newest</option>
              <option value="title">Sort: Project name</option>
              <option value="college">Sort: College name</option>
              <option value="technology">Sort: Technology</option>
            </select>
          </label>
        </div>

        {topTechnologies.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-semibold text-slate-500">Popular stacks:</span>
            {topTechnologies.map((tech) => {
              const active = search.toLowerCase() === tech.toLowerCase();
              return (
                <button
                  key={tech}
                  type="button"
                  onClick={() => setSearch(active ? '' : tech)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                    active
                      ? 'border-brand-400 bg-brand-100 text-brand-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-800'
                  }`}
                >
                  {tech}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {collegeLookupError && (
        <p role="status" className="pv-alert-warn">
          {collegeLookupError} Projects are still shown, but college sorting may be incomplete.
        </p>
      )}

      {loading && <ProjectCardSkeleton count={6} />}

      {error && (
        <div role="alert" className="pv-alert-error flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="font-bold">The project list couldn’t be loaded.</p>
            <p className="mt-1 text-sm">{error}</p>
          </div>
          <button type="button" onClick={() => setRetry((value) => value + 1)} className="pv-btn-primary">
            Try Again
          </button>
        </div>
      )}

      {!loading && !error && filteredProjects.length === 0 && (
        <div className="pv-card border-dashed px-6 py-12 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-700" aria-hidden="true">
            <SearchIcon className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-xl font-extrabold text-slate-900">
            {projects.length ? 'No matching projects' : 'No approved projects yet'}
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">
            {projects.length
              ? 'Try clearing filters or searching another technology or college name.'
              : 'Approved projects will show up here once faculty review is complete.'}
          </p>
          {(search || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
              className="pv-btn-secondary mt-5"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}

      {!loading && !error && filteredProjects.length > 0 && (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {sortedProjects.map((project, index) => {
            const technologies = getTechnologies(project.technologies);
            const isVerified = project.status?.toLowerCase() === 'verified';

            return (
              <article
                key={project.id}
                className="pv-card pv-card-interactive group animate-fade-up flex min-w-0 flex-col overflow-hidden"
                style={{ animationDelay: `${Math.min(index, 8) * 55}ms` }}
              >
                <div className="relative h-44 overflow-hidden bg-slate-100">
                  <img
                    src={projectImages[index % projectImages.length]}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#343d4b]/75 via-[#343d4b]/15 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
                    <StatusBadge status={isVerified ? 'verified' : 'approved'} />
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h2 className="line-clamp-2 text-lg font-extrabold text-slate-900 group-hover:text-brand-700 transition-colors">
                    {project.title}
                  </h2>

                  <div className="mt-1.5 space-y-0.5">
                    {project.collegeName && (
                      <p className="text-xs font-semibold text-sage-700">{project.collegeName}</p>
                    )}
                    {project.team_name && (
                      <p className="text-xs font-medium text-slate-500">Team: {project.team_name}</p>
                    )}
                  </div>

                  <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm leading-6 text-slate-600">
                    {project.description || 'No project description was provided.'}
                  </p>

                  {technologies.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {technologies.slice(0, 5).map((technology, itemIndex) => (
                        <span
                          key={`${technology}-${itemIndex}`}
                          className="rounded-full border border-sage-200/80 bg-sage-50 px-2.5 py-0.5 text-xs font-semibold text-sage-800"
                        >
                          {technology}
                        </span>
                      ))}
                      {technologies.length > 5 && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          +{technologies.length - 5}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-auto space-y-3 border-t border-slate-100 pt-3">
                    <SimilaritySummaryLine
                      summary={similarityByProject[project.id]}
                      onInspect={() => navigate('project-detail', { id: project.id })}
                    />

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => navigate('project-detail', { id: project.id })}
                      className="pv-btn-primary px-4 py-2 text-xs"
                    >
                      View Details
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </button>
                    {project.demo_url && (
                      <a
                        href={project.demo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-brand-700 hover:underline"
                      >
                        Demo ↗
                      </a>
                    )}
                    {project.github_url && (
                      <a
                        href={project.github_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-slate-600 hover:text-slate-900 hover:underline"
                      >
                        Repository ↗
                      </a>
                    )}
                    {user &&
                      (user.role === 'admin' ||
                        (user.role === 'student' && project.student_id === user.id) ||
                        (user.role === 'faculty' && project.faculty_guide_id === user.id)) && (
                        <button
                          type="button"
                          onClick={() => setProjectToDelete(project)}
                          className="ml-auto text-xs font-bold text-rose-700 hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <DeleteProjectModal
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onDeleted={(deleted) => {
          setProjects((current) => current.filter((item) => item.id !== deleted.id));
        }}
      />
    </div>
  );
}
