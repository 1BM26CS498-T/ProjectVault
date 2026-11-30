import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import Modal from '../components/Modal.jsx';
import PageBanner from '../components/PageBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import DeleteProjectModal, { PROJECTS_CHANGED_EVENT } from '../components/DeleteProjectModal.jsx';
import SimilaritySummaryLine from '../components/SimilaritySummaryLine.jsx';
import FeatureComparisonPanel from '../components/FeatureComparisonPanel.jsx';
import { SearchIcon } from '../components/Icons.jsx';

export default function VerifiedHistoryPage({ navigate }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedProject, setSelectedProject] = useState(null);
  const [selectedAnalysis, setSelectedAnalysis] = useState(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [analyzingId, setAnalyzingId] = useState(null);
  const [similarityByProject, setSimilarityByProject] = useState({});
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [deleteNotice, setDeleteNotice] = useState('');

  const loadVerifiedProjects = useCallback(async () => {
    if (!user?.id || user.role !== 'faculty' || !supabase) {
      setProjects([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const { data: projectData, error: projectError } = await supabase
        .from('projects')
        .select(
          'id, title, description, technologies, github_url, student_id, faculty_guide_id, status, faculty_feedback, created_at, updated_at'
        )
        .eq('faculty_guide_id', user.id)
        .in('status', ['verified', 'Verified'])
        .order('updated_at', { ascending: false });

      if (projectError) throw projectError;

      const rawProjects = projectData || [];

      if (rawProjects.length === 0) {
        setProjects([]);
        setLoading(false);
        return;
      }

      const studentIds = [...new Set(rawProjects.map((p) => p.student_id).filter(Boolean))];
      let profilesMap = {};
      if (studentIds.length > 0) {
        try {
          const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, full_name, email')
            .in('id', studentIds);

          if (profilesData) {
            profilesMap = Object.fromEntries(
              profilesData.map((profile) => [profile.id, profile])
            );
          }
        } catch (profileErr) {
          console.warn('Could not load student profiles:', profileErr);
        }
      }

      const projectIds = rawProjects.map((p) => p.id);
      let teamMap = {};
      try {
        const { data: teamData } = await supabase
          .from('project_team_members')
          .select('project_id, member_name')
          .in('project_id', projectIds);

        if (teamData) {
          teamData.forEach((row) => {
            if (!teamMap[row.project_id]) teamMap[row.project_id] = [];
            if (row.member_name) teamMap[row.project_id].push(row.member_name);
          });
        }
      } catch (teamErr) {
        console.warn('Could not load team members:', teamErr);
      }

      let reviewMap = {};
      try {
        const { data: reviewData } = await supabase
          .from('project_reviews')
          .select('project_id, faculty_id, review_type, decision, comments, created_at')
          .eq('faculty_id', user.id)
          .eq('review_type', 'final')
          .eq('decision', 'verified')
          .in('project_id', projectIds)
          .order('created_at', { ascending: false });

        if (reviewData) {
          reviewData.forEach((rev) => {
            if (!reviewMap[rev.project_id]) {
              reviewMap[rev.project_id] = rev;
            }
          });
        }
      } catch (revErr) {
        console.warn('Could not load project reviews:', revErr);
      }

      const combined = rawProjects.map((project) => {
        const studentProfile = project.student_id ? profilesMap[project.student_id] : null;
        const review = reviewMap[project.id];
        const team =
          teamMap[project.id] ||
          (Array.isArray(project.team_members) ? project.team_members : []);

        const verificationDate = review?.created_at || project.updated_at || project.created_at;

        let techList = [];
        if (Array.isArray(project.technologies)) {
          techList = project.technologies;
        } else if (typeof project.technologies === 'string' && project.technologies.trim()) {
          techList = project.technologies
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
        }

        return {
          ...project,
          student_name: studentProfile?.full_name || null,
          student_email: studentProfile?.email || null,
          team_members: team,
          technologies: techList,
          verification_date: verificationDate,
          verification_comments: review?.comments || project.faculty_feedback || null,
        };
      });

      setProjects(combined);
      if (combined.length > 0 && supabase.proposalSimilarity?.getSummaries) {
        const { data: summaries } = await supabase.proposalSimilarity.getSummaries(
          combined.map((p) => p.id),
        );
        setSimilarityByProject(summaries || {});
      } else {
        setSimilarityByProject({});
      }
    } catch (err) {
      console.error('Error loading verified history:', err);
      setError(err.message || 'Unable to load verified project history.');
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    void loadVerifiedProjects();
  }, [loadVerifiedProjects]);

  useEffect(() => {
    const onProjectsChanged = () => {
      void loadVerifiedProjects();
    };
    window.addEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
    return () => window.removeEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
  }, [loadVerifiedProjects]);

  function formatVerificationDate(dateString) {
    if (!dateString) return 'Date unavailable';
    try {
      const date = new Date(dateString);
      if (Number.isNaN(date.getTime())) return 'Date unavailable';
      return date.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return 'Date unavailable';
    }
  }

  const filteredProjects = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return projects;

    return projects.filter((project) => {
      const searchContent = [
        project.title,
        project.description,
        project.student_name,
        project.student_email,
        ...(project.team_members || []),
        ...(project.technologies || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return searchContent.includes(term);
    });
  }, [projects, search]);

  if (user?.role !== 'faculty') {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageBanner
          eyebrow="Faculty Archive"
          title="Verified Project History"
          subtitle="Restricted to faculty guides."
          image="/images/research-desk.jpg"
          compact
        />
        <section className="pv-card p-6">
          <p className="text-sm text-slate-600">This page is available to faculty members only.</p>
          <button type="button" onClick={() => navigate('dashboard')} className="pv-btn-secondary mt-4">
            Back to Dashboard
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageBanner
        eyebrow="Faculty Archive"
        title="Verified Project History"
        subtitle="Browse the complete record of completed student projects you have officially evaluated and verified."
        image="/images/research-desk.jpg"
        actions={
          <button
            type="button"
            onClick={loadVerifiedProjects}
            disabled={loading}
            className="rounded-xl border border-white/25 bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/25"
          >
            {loading ? 'Refreshing…' : 'Refresh Archive'}
          </button>
        }
      />

      {error && (
        <p role="alert" className="pv-alert-error">
          {error}
        </p>
      )}

      {deleteNotice && (
        <p role="status" className="pv-alert-success">
          {deleteNotice}
        </p>
      )}

      {!loading && !error && projects.length > 0 && (
        <div className="pv-card flex flex-wrap items-center justify-between gap-4 p-4">
          <p className="text-xs font-bold text-slate-600">
            {filteredProjects.length} verified project{filteredProjects.length === 1 ? '' : 's'}
          </p>
          <label className="relative w-full max-w-md">
            <span className="sr-only">Search verified projects</span>
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, student, description, or technology..."
              className="pv-input pl-10"
            />
          </label>
        </div>
      )}

      {loading ? (
        <ProjectCardSkeleton count={3} layout="list" />
      ) : projects.length === 0 ? (
        <div className="pv-card p-10 text-center">
          <h2 className="text-xl font-extrabold text-slate-900">No verified projects yet</h2>
          <p className="mt-2 text-sm text-slate-600">
            Completed projects that you evaluate and verify will appear here in your verification archive.
          </p>
          <button
            type="button"
            onClick={() => navigate('final-verification')}
            className="pv-btn-primary mt-5"
          >
            Go to Final Verification
          </button>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="pv-card p-8 text-center text-sm text-slate-600">
          No verified projects matched &quot;{search}&quot;.
        </div>
      ) : (
        <div className="space-y-5">
          {filteredProjects.map((project, index) => (
            <article
              key={project.id}
              className="pv-card animate-fade-up space-y-4 p-6"
              style={{ animationDelay: `${Math.min(index, 6) * 55}ms` }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">{project.title}</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Verified on {formatVerificationDate(project.verification_date)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status="verified" />
                  <button
                    type="button"
                    onClick={async () => {
                      setSelectedProject(project);
                      setSelectedAnalysis(null);
                      if (supabase.proposalSimilarity?.getProjectAnalysis) {
                        setLoadingAnalysis(true);
                        const { data: simData } = await supabase.proposalSimilarity.getProjectAnalysis(project.id);
                        setSelectedAnalysis(simData || null);
                        setLoadingAnalysis(false);
                      }
                    }}
                    className="pv-btn-secondary px-3 py-1.5 text-xs"
                  >
                    View Details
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
                analyzing={analyzingId === project.id}
                onInspect={async () => {
                  setSelectedProject(project);
                  setSelectedAnalysis(null);
                  if (supabase.proposalSimilarity?.getProjectAnalysis) {
                    setLoadingAnalysis(true);
                    const { data: simData } = await supabase.proposalSimilarity.getProjectAnalysis(project.id);
                    setSelectedAnalysis(simData || null);
                    setLoadingAnalysis(false);
                  }
                }}
                onAnalyze={async () => {
                  if (!supabase?.proposalSimilarity?.analyzeProject || analyzingId) return;
                  setAnalyzingId(project.id);
                  const { error: simErr } = await supabase.proposalSimilarity.analyzeProject(project.id);
                  if (simErr) {
                    setError(simErr.message || 'Unable to run similarity check.');
                  } else {
                    const { data: summaries } = await supabase.proposalSimilarity.getSummaries([project.id]);
                    if (summaries?.[project.id]) {
                      setSimilarityByProject((prev) => ({ ...prev, [project.id]: summaries[project.id] }));
                    }
                  }
                  setAnalyzingId(null);
                }}
              />

              {(project.student_name || project.team_members?.length > 0 || project.student_id) && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs text-slate-600">
                  {project.student_name && (
                    <p>
                      <span className="font-bold text-slate-800">Student: </span>
                      {project.student_name}
                      {project.student_email && (
                        <span className="ml-1 text-slate-500">({project.student_email})</span>
                      )}
                    </p>
                  )}
                  {!project.student_name && project.student_id && (
                    <p>
                      <span className="font-bold text-slate-800">Student ID: </span>
                      {project.student_id}
                    </p>
                  )}
                  {project.team_members?.length > 0 && (
                    <p className="mt-1">
                      <span className="font-bold text-slate-800">Team: </span>
                      {project.team_members.join(', ')}
                    </p>
                  )}
                </div>
              )}

              {project.description && (
                <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
                  {project.description}
                </p>
              )}

              {project.technologies?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {project.technologies.map((tech, idx) => (
                    <span
                      key={`${tech}-${idx}`}
                      className="rounded-full border border-sage-200 bg-sage-50 px-3 py-0.5 text-xs font-semibold text-sage-800"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              )}

              {project.github_url && (
                <p className="break-all text-sm">
                  <span className="font-semibold text-slate-700">GitHub Repository: </span>
                  <a
                    href={project.github_url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-brand-700 hover:underline"
                  >
                    {project.github_url} ↗
                  </a>
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selectedProject)}
        title="Verified Project Details"
        onClose={() => setSelectedProject(null)}
      >
        {selectedProject && (
          <div className="space-y-4">
            <div>
              <StatusBadge status="verified" />
              <h3 className="mt-2.5 text-xl font-extrabold text-slate-900">
                {selectedProject.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Verified on {formatVerificationDate(selectedProject.verification_date)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
              <h4 className="pv-label">Student & Team</h4>
              <p className="text-sm font-semibold text-slate-800">
                {selectedProject.student_name ||
                  (selectedProject.student_id
                    ? `Student ID: ${selectedProject.student_id}`
                    : 'Student not specified')}
              </p>
              {selectedProject.student_email && (
                <p className="text-xs text-slate-500">{selectedProject.student_email}</p>
              )}
              {selectedProject.team_members?.length > 0 && (
                <p className="mt-1 text-xs text-slate-600">
                  <span className="font-semibold">Team members: </span>
                  {selectedProject.team_members.join(', ')}
                </p>
              )}
            </div>

            <div>
              <h4 className="pv-label">Description</h4>
              <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">
                {selectedProject.description || 'No description provided.'}
              </p>
            </div>

            {selectedProject.technologies?.length > 0 && (
              <div>
                <h4 className="pv-label">Technologies</h4>
                <div className="flex flex-wrap gap-1.5">
                  {selectedProject.technologies.map((tech, idx) => (
                    <span
                      key={`${tech}-${idx}`}
                      className="rounded-full border border-sage-200 bg-sage-50 px-2.5 py-0.5 text-xs font-semibold text-sage-800"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedProject.github_url && (
              <div>
                <h4 className="pv-label">GitHub Repository</h4>
                <a
                  href={selectedProject.github_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block break-all text-sm font-semibold text-brand-700 hover:underline"
                >
                  {selectedProject.github_url} ↗
                </a>
              </div>
            )}

            {selectedProject.verification_comments && (
              <div className="rounded-xl border border-brand-200/70 bg-brand-50/50 p-3.5">
                <h4 className="pv-label">Verification Feedback / Notes</h4>
                <p className="whitespace-pre-wrap text-sm text-slate-700">
                  {selectedProject.verification_comments}
                </p>
              </div>
            )}

            <div className="border-t border-slate-100 pt-4">
              {loadingAnalysis ? (
                <p className="text-xs text-slate-500">Loading GitHub code &amp; feature comparison…</p>
              ) : (
                <FeatureComparisonPanel
                  analysis={selectedAnalysis}
                  projectTitle={selectedProject.title}
                  compact
                  analyzing={analyzingId === selectedProject.id}
                  onAnalyze={async () => {
                    if (!supabase?.proposalSimilarity?.analyzeProject || analyzingId) return;
                    setAnalyzingId(selectedProject.id);
                    const { data: simData, error: simErr } = await supabase.proposalSimilarity.analyzeProject(selectedProject.id);
                    if (simErr) {
                      setError(simErr.message);
                    } else {
                      setSelectedAnalysis({ hasCheck: true, ...simData });
                      const { data: summaries } = await supabase.proposalSimilarity.getSummaries([selectedProject.id]);
                      if (summaries?.[selectedProject.id]) {
                        setSimilarityByProject((prev) => ({ ...prev, [selectedProject.id]: summaries[selectedProject.id] }));
                      }
                    }
                    setAnalyzingId(null);
                  }}
                />
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const target = selectedProject;
                  setSelectedProject(null);
                  setProjectToDelete(target);
                }}
                className="pv-btn-muted-rose"
              >
                Delete Project
              </button>
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="pv-btn-secondary"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <DeleteProjectModal
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onDeleted={(deleted) => {
          setProjects((current) => current.filter((item) => item.id !== deleted.id));
          setDeleteNotice(`Project "${deleted.title}" was deleted across all dashboards.`);
        }}
      />

      <button type="button" onClick={() => navigate('dashboard')} className="pv-btn-secondary">
        ← Back to Dashboard
      </button>
    </div>
  );
}
