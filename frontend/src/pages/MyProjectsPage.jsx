import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import {
  DEMO_VIDEO_MAX_BYTES,
  REPORT_MAX_BYTES,
  removeSubmissionFiles,
  uploadSubmissionFiles,
} from '../lib/projectFiles.js';
import PageBanner from '../components/PageBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import WorkflowStepper from '../components/WorkflowStepper.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import DeleteProjectModal, { PROJECTS_CHANGED_EVENT } from '../components/DeleteProjectModal.jsx';
import SimilaritySummaryLine from '../components/SimilaritySummaryLine.jsx';
import { ArrowRightIcon } from '../components/Icons.jsx';

export default function MyProjectsPage({ navigate }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [verifiers, setVerifiers] = useState({});
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadForms, setUploadForms] = useState({});
  const [uploadingId, setUploadingId] = useState(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [uploadMessage, setUploadMessage] = useState('');
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [similarityByProject, setSimilarityByProject] = useState({});
  const [analyzingProjectId, setAnalyzingProjectId] = useState(null);

  const loadProjects = useCallback(async () => {
    if (!user?.id) {
      setProjects([]);
      setLoading(false);
      return;
    }

    if (!supabase) {
      setError('The ProjectVault API is unavailable. Check that the backend is running and connected to PostgreSQL.');
      setProjects([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const { data, error: fetchError } = await supabase
        .from('projects')
        .select('id, title, description, technologies, github_url, demo_url, team_name, report_path, demo_video_path, status, faculty_feedback, created_at, updated_at')
        .eq('student_id', user.id)
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;

      const projectList = data || [];
      setProjects(projectList);

      if (projectList.length > 0 && supabase.proposalSimilarity?.getSummaries) {
        const { data: summaries } = await supabase.proposalSimilarity.getSummaries(
          projectList.map((p) => p.id),
        );
        setSimilarityByProject(summaries || {});
      } else {
        setSimilarityByProject({});
      }

      const verifiedIds = projectList
        .filter((p) => (p.status || '').toLowerCase() === 'verified')
        .map((p) => p.id);

      if (verifiedIds.length > 0) {
        try {
          const { data: reviewData } = await supabase
            .from('project_reviews')
            .select('project_id, faculty_id')
            .in('project_id', verifiedIds)
            .eq('review_type', 'final')
            .eq('decision', 'verified');

          if (reviewData && reviewData.length > 0) {
            const facultyIds = [
              ...new Set(reviewData.map((r) => r.faculty_id).filter(Boolean)),
            ];

            if (facultyIds.length > 0) {
              const { data: profilesData } = await supabase
                .from('profiles')
                .select('id, full_name')
                .in('id', facultyIds);

              const nameMap = Object.fromEntries(
                (profilesData || []).map((prof) => [prof.id, prof.full_name])
              );

              const verifierMap = {};
              reviewData.forEach((rev) => {
                if (!verifierMap[rev.project_id] && nameMap[rev.faculty_id]) {
                  verifierMap[rev.project_id] = nameMap[rev.faculty_id];
                }
              });

              setVerifiers(verifierMap);
            }
          }
        } catch (revErr) {
          console.error('Could not load verifier names:', revErr);
        }
      }
    } catch (fetchError) {
      setError(fetchError.message || 'Could not load projects.');
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    const onProjectsChanged = () => {
      void loadProjects();
    };
    window.addEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
    return () => window.removeEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
  }, [loadProjects]);

  function updateUploadForm(projectId, field, value) {
    setUploadForms((previous) => ({
      ...previous,
      [projectId]: {
        ...(previous[projectId] || {}),
        [field]: value,
      },
    }));
  }

  async function submitFinalProject(event, project) {
    event.preventDefault();
    setUploadError('');
    setUploadMessage('');

    if (!supabase || !user?.id) {
      setUploadError('Please sign in with your ProjectVault account before submitting final files.');
      return;
    }

    const form = uploadForms[project.id] || {};
    if (!form.reportFile || !form.videoFile || !form.demoUrl?.trim()) {
      setUploadError('Add the final report, demo video, and a live demo link before submitting.');
      return;
    }
    if (form.reportFile.size > REPORT_MAX_BYTES) {
      setUploadError('The project report must be 20 MB or smaller.');
      return;
    }
    if (form.videoFile.size > DEMO_VIDEO_MAX_BYTES) {
      setUploadError('The demo video must be 500 MB or smaller.');
      return;
    }

    try {
      const demoUrl = new URL(form.demoUrl.trim());
      if (!['http:', 'https:'].includes(demoUrl.protocol)) throw new Error();
    } catch {
      setUploadError('Enter a valid demo link starting with https://.');
      return;
    }

    setUploadingId(project.id);
    setVideoProgress(0);

    let uploadedPaths = [];
    try {
      const uploads = await uploadSubmissionFiles({
        userId: user.id,
        projectId: project.id,
        reportFile: form.reportFile,
        videoFile: form.videoFile,
        onVideoProgress: setVideoProgress,
      });
      uploadedPaths = uploads.uploadedPaths;

      let finalSubmissionData = null;
      try {
        const { data: rpcData, error: submitError } = await supabase.rpc('submit_project_final', {
          p_project_id: project.id,
          p_demo_url: form.demoUrl.trim(),
          p_report_path: uploads.reportPath,
          p_demo_video_path: uploads.videoPath,
        });
        if (submitError) throw submitError;
        finalSubmissionData = rpcData;
      } catch (updateError) {
        try {
          await removeSubmissionFiles(uploadedPaths);
        } catch (cleanupError) {
          throw new Error(`${updateError.message}. ${cleanupError.message}`);
        }
        throw updateError;
      }

      setProjects((current) => current.map((item) => item.id === project.id
        ? {
            ...item,
            demo_url: form.demoUrl.trim(),
            report_path: uploads.reportPath,
            demo_video_path: uploads.videoPath,
            status: 'submitted',
            updated_at: new Date().toISOString(),
          }
        : item));
      setUploadForms((previous) => ({ ...previous, [project.id]: {} }));

      if (supabase.proposalSimilarity?.getSummaries) {
        const { data: updatedSummaries } = await supabase.proposalSimilarity.getSummaries([project.id]);
        if (updatedSummaries?.[project.id]) {
          setSimilarityByProject((prev) => ({ ...prev, [project.id]: updatedSummaries[project.id] }));
        }
      }

      const simPct = finalSubmissionData?.overallSimilarity ?? 0;
      const teacherNote = finalSubmissionData?.needsTeacherApproval
        ? ` Combined similarity is ${simPct}% (70–80% range) — sent for teacher approval & publication.`
        : ` Combined report & GitHub code similarity: ${simPct}%.`;
      setUploadMessage(`Final report and demo submitted for faculty verification.${teacherNote}`);
    } catch (submitError) {
      setUploadError(submitError.message || 'Could not submit the final project files.');
    } finally {
      setUploadingId(null);
    }
  }

  const visibleProjects = useMemo(() => {
    if (statusFilter === 'all') return projects;
    return projects.filter((p) => (p.status || 'pending').toLowerCase() === statusFilter);
  }, [projects, statusFilter]);

  return (
    <div className="space-y-6">
      <PageBanner
        eyebrow="Student Portfolio"
        title="My Projects"
        subtitle="Track proposal approvals, respond to faculty feedback, and submit final reports and demo videos."
        image="/images/hero-campus.jpg"
        actions={
          <button
            type="button"
            onClick={() => navigate('propose')}
            className="rounded-xl bg-sage-100 px-4 py-2.5 text-sm font-bold text-slate-900 shadow-sm hover:bg-white"
          >
            + Submit Project
          </button>
        }
      />

      {!user && (
        <div className="pv-alert-warn">
          Please sign in to view your projects.
        </div>
      )}

      {user && loading && <ProjectCardSkeleton count={3} layout="list" />}

      {user && !loading && error && (
        <div role="alert" className="pv-alert-error flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="font-bold">Unable to load your projects.</p>
            <p className="mt-1 text-sm">{error}</p>
          </div>
          <button type="button" onClick={() => window.location.reload()} className="pv-btn-secondary">
            Try Again
          </button>
        </div>
      )}

      {user && !loading && !error && projects.length === 0 && (
        <div className="pv-card p-10 text-center">
          <h2 className="text-xl font-extrabold text-slate-900">No projects yet</h2>
          <p className="mt-2 text-sm text-slate-600">
            Your submitted proposals will appear here so you can track every milestone.
          </p>
          <button
            type="button"
            onClick={() => navigate('propose')}
            className="pv-btn-primary mt-5"
          >
            Submit Your First Proposal
          </button>
        </div>
      )}

      {user && !loading && !error && projects.length > 0 && (
        <div className="space-y-5">
          <div className="pv-card flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-xs font-bold text-slate-600">
              Showing {visibleProjects.length} of {projects.length} project{projects.length === 1 ? '' : 's'}
            </p>
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
              {[
                ['all', 'All'],
                ['pending', 'Pending'],
                ['approved', 'Approved'],
                ['submitted', 'Submitted'],
                ['verified', 'Verified'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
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

          {uploadError && (
            <div role="alert" className="pv-alert-error">
              {uploadError}
            </div>
          )}
          {uploadMessage && (
            <div role="status" className="pv-alert-success">
              {uploadMessage}
            </div>
          )}

          {visibleProjects.map((project, index) => {
            const statusLower = (project.status || 'pending').toLowerCase();
            return (
              <article
                key={project.id}
                className="pv-card animate-fade-up space-y-5 p-6"
                style={{ animationDelay: `${Math.min(index, 6) * 60}ms` }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">{project.title}</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Submitted {project.created_at ? new Date(project.created_at).toLocaleDateString() : 'date unavailable'}
                      {project.team_name ? ` · Team: ${project.team_name}` : ''}
                    </p>
                  </div>

                  <StatusBadge status={project.status} />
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
                      setUploadError(simErr.message || 'Unable to run similarity check.');
                    } else {
                      const { data: summaries } = await supabase.proposalSimilarity.getSummaries([project.id]);
                      if (summaries?.[project.id]) {
                        setSimilarityByProject((prev) => ({ ...prev, [project.id]: summaries[project.id] }));
                      }
                    }
                    setAnalyzingProjectId(null);
                  }}
                />

                <WorkflowStepper status={project.status} />

                {(statusLower === 'approved' || statusLower === 'submitted') && (
                  <div className="pv-alert-info">
                    <p className="font-semibold">
                      {statusLower === 'submitted'
                        ? 'Complete project package submitted. Awaiting faculty verification & publication.'
                        : 'Proposal approved! Upload your final report and demo video below for faculty verification.'}
                    </p>
                  </div>
                )}

                {statusLower === 'verified' && (
                  <div className="pv-alert-success">
                    <span className="font-semibold">Verified By: </span>
                    {verifiers[project.id] ? (
                      <span className="font-bold">{verifiers[project.id]}</span>
                    ) : (
                      <span>Verification record unavailable</span>
                    )}
                  </div>
                )}

                {project.description && (
                  <p className="whitespace-pre-line text-sm leading-6 text-slate-600">
                    {project.description}
                  </p>
                )}

                {project.technologies?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {project.technologies.map((technology, idx) => (
                      <span
                        key={`${technology}-${idx}`}
                        className="rounded-full border border-sage-200 bg-sage-50 px-3 py-0.5 text-xs font-semibold text-sage-800"
                      >
                        {technology}
                      </span>
                    ))}
                  </div>
                )}

                {project.github_url && (
                  <p className="text-sm">
                    <a
                      href={project.github_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-brand-700 hover:underline"
                    >
                      View GitHub Repository ↗
                    </a>
                  </p>
                )}

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    Faculty Feedback
                  </h3>
                  <p className="mt-1.5 whitespace-pre-line text-sm text-slate-600">
                    {project.faculty_feedback || 'No feedback has been added yet.'}
                  </p>
                </div>

                {['pending', 'approved', 'changes_requested'].includes(statusLower) && (
                  <form
                    onSubmit={(event) => submitFinalProject(event, project)}
                    className="rounded-2xl border border-brand-200/80 bg-brand-50/40 p-5"
                  >
                    <h3 className="text-base font-extrabold text-slate-900">
                      {statusLower === 'changes_requested'
                        ? 'Upload Updated Deliverables'
                        : 'Submit Final Deliverables'}
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                      Reports: PDF/DOCX up to 20 MB. Videos: MP4/MOV/WEBM/M4V up to 500 MB.
                    </p>

                    <div className="mt-4 grid gap-4 md:grid-cols-3">
                      <div>
                        <label htmlFor={`report-${project.id}`} className="pv-label">
                          Final Report
                        </label>
                        <input
                          id={`report-${project.id}`}
                          type="file"
                          required
                          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          onChange={(event) => updateUploadForm(project.id, 'reportFile', event.target.files?.[0] || null)}
                          className="pv-input bg-white p-2 text-xs"
                        />
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {uploadForms[project.id]?.reportFile?.name || 'Required · max 20 MB'}
                        </p>
                      </div>

                      <div>
                        <label htmlFor={`video-${project.id}`} className="pv-label">
                          Demo Video
                        </label>
                        <input
                          id={`video-${project.id}`}
                          type="file"
                          required
                          accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v"
                          onChange={(event) => updateUploadForm(project.id, 'videoFile', event.target.files?.[0] || null)}
                          className="pv-input bg-white p-2 text-xs"
                        />
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {uploadForms[project.id]?.videoFile
                            ? `${uploadForms[project.id].videoFile.name} · ${(uploadForms[project.id].videoFile.size / (1024 * 1024)).toFixed(1)} MB`
                            : 'Required · max 500 MB'}
                        </p>
                      </div>

                      <div>
                        <label htmlFor={`demo-${project.id}`} className="pv-label">
                          Live Demo Link
                        </label>
                        <input
                          id={`demo-${project.id}`}
                          type="url"
                          required
                          value={uploadForms[project.id]?.demoUrl ?? project.demo_url ?? ''}
                          onChange={(event) => updateUploadForm(project.id, 'demoUrl', event.target.value)}
                          placeholder="https://your-demo.example"
                          className="pv-input bg-white"
                        />
                      </div>
                    </div>

                    {uploadingId === project.id && (
                      <div className="mt-4" aria-live="polite">
                        <div className="flex justify-between text-xs font-semibold text-slate-600">
                          <span>Uploading demo video</span>
                          <span>{videoProgress}%</span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-brand-600 transition-all duration-300"
                            style={{ width: `${videoProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={uploadingId !== null}
                      className="pv-btn-primary mt-4"
                    >
                      {uploadingId === project.id ? 'Uploading final submission…' : 'Submit for Faculty Verification'}
                    </button>
                  </form>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setProjectToDelete(project)}
                    className="pv-btn-muted-rose px-3.5 py-1.5 text-xs"
                  >
                    Delete Project
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('project-detail', { id: project.id })}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-700 hover:text-brand-900"
                  >
                    View Project Details
                    <ArrowRightIcon className="h-4 w-4" />
                  </button>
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
          setUploadMessage(`Project "${deleted.title}" was deleted across all dashboards.`);
        }}
      />
    </div>
  );
}
