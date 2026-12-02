import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { PROJECT_FILES_BUCKET } from '../lib/projectFiles.js';
import PageBanner from '../components/PageBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import DeleteProjectModal, { PROJECTS_CHANGED_EVENT } from '../components/DeleteProjectModal.jsx';
import SimilaritySummaryLine from '../components/SimilaritySummaryLine.jsx';
import FeatureComparisonPanel from '../components/FeatureComparisonPanel.jsx';

export default function FinalVerificationPage({ navigate }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [comments, setComments] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [similarityByProject, setSimilarityByProject] = useState({});
  const [expandedAnalysis, setExpandedAnalysis] = useState({});
  const [analyzingId, setAnalyzingId] = useState(null);
  const [attachmentLinks, setAttachmentLinks] = useState({});
  const [loadingAttachmentsId, setLoadingAttachmentsId] = useState(null);

  const loadProjects = useCallback(async () => {
    if (!user?.id || user.role !== 'faculty' || !supabase) {
      setProjects([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    const { data, error: queryError } = await supabase
      .from('projects')
      .select('id, title, description, technologies, github_url, demo_url, report_path, demo_video_path, student_id, faculty_guide_id, status, faculty_feedback, updated_at')
      .eq('faculty_guide_id', user.id)
      .in('status', ['submitted', 'Submitted'])
      .order('updated_at', { ascending: false });

    if (queryError) {
      setError(queryError.message);
      setProjects([]);
      setSimilarityByProject({});
    } else {
      const list = data || [];
      setProjects(list);
      if (list.length > 0 && supabase.proposalSimilarity?.getSummaries) {
        const { data: summaries } = await supabase.proposalSimilarity.getSummaries(list.map((p) => p.id));
        setSimilarityByProject(summaries || {});
      } else {
        setSimilarityByProject({});
      }
    }

    setLoading(false);
  }, [user?.id, user?.role]);

  async function toggleFeatureComparison(project) {
    if (expandedAnalysis[project.id]?.open) {
      setExpandedAnalysis((prev) => ({ ...prev, [project.id]: { ...prev[project.id], open: false } }));
      return;
    }
    setExpandedAnalysis((prev) => ({ ...prev, [project.id]: { ...(prev[project.id] || {}), open: true, loading: true } }));
    const { data, error: simErr } = await supabase.proposalSimilarity.getProjectAnalysis(project.id);
    if (simErr) setError(simErr.message);
    setExpandedAnalysis((prev) => ({
      ...prev,
      [project.id]: { open: true, loading: false, data: data || prev[project.id]?.data || null },
    }));
  }

  async function runSubmissionSimilarityCheck(project) {
    if (!supabase?.proposalSimilarity?.analyzeProject || analyzingId) return;
    setAnalyzingId(project.id);
    setError('');
    const { data, error: simErr } = await supabase.proposalSimilarity.analyzeProject(project.id);
    if (simErr) {
      setError(simErr.message || 'Unable to run similarity check.');
    } else {
      setExpandedAnalysis((prev) => ({
        ...prev,
        [project.id]: { open: true, loading: false, data: { hasCheck: true, ...data } },
      }));
      const { data: summaries } = await supabase.proposalSimilarity.getSummaries([project.id]);
      if (summaries?.[project.id]) {
        setSimilarityByProject((prev) => ({ ...prev, [project.id]: summaries[project.id] }));
      }
    }
    setAnalyzingId(null);
  }

  async function loadProjectAttachments(project) {
    if (!supabase?.storage || loadingAttachmentsId === project.id) return;
    setLoadingAttachmentsId(project.id);
    setError('');
    try {
      const next = { reportUrl: '', videoUrl: '' };
      if (project.report_path) {
        const { data, error: err } = await supabase.storage
          .from(PROJECT_FILES_BUCKET)
          .createSignedUrl(project.report_path, 3600);
        if (err) throw err;
        next.reportUrl = data?.signedUrl || '';
      }
      if (project.demo_video_path) {
        const { data, error: err } = await supabase.storage
          .from(PROJECT_FILES_BUCKET)
          .createSignedUrl(project.demo_video_path, 3600);
        if (err) throw err;
        next.videoUrl = data?.signedUrl || '';
      }
      setAttachmentLinks((prev) => ({ ...prev, [project.id]: next }));
    } catch (err) {
      setError(err.message || 'Could not load project report/video links.');
    } finally {
      setLoadingAttachmentsId(null);
    }
  }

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

  async function reviewFinal(project, decision) {
    if (!supabase || !user?.id || savingId !== null) return;

    const comment = (comments[project.id] || '').trim();

    if ((decision === 'changes_requested' || decision === 'rejected') && !comment) {
      setError('Please provide feedback when requesting changes or rejecting a submission.');
      return;
    }

    setSavingId(project.id);
    setError('');
    setMessage('');

    try {
      const { error: reviewError } = await supabase
        .from('project_reviews')
        .insert({
          project_id: project.id,
          faculty_id: user.id,
          review_type: 'final',
          decision,
          comments: comment || null,
        });

      if (reviewError) throw reviewError;

      const statusByDecision = {
        verified: 'verified',
        rejected: 'rejected',
        changes_requested: 'changes_requested',
      };

      const { data: updatedProject, error: updateError } = await supabase
        .from('projects')
        .update({
          status: statusByDecision[decision],
          faculty_feedback: comment || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', project.id)
        .eq('faculty_guide_id', user.id)
        .in('status', ['submitted', 'Submitted'])
        .select('id')
        .maybeSingle();

      if (updateError) {
        throw new Error(
          'The review record was saved, but the project status update failed: ' +
          updateError.message
        );
      }

      if (!updatedProject) {
        throw new Error(
          'The review record was saved, but the project status was not updated. Refresh and check the project.'
        );
      }

      const labels = {
        verified: 'Final project verified successfully.',
        rejected: 'Final submission rejected. Feedback saved.',
        changes_requested: 'Changes requested. Feedback saved.',
      };

      setMessage(labels[decision]);
      setProjects((current) => current.filter((item) => item.id !== project.id));
    } catch (err) {
      setError(err.message || 'Could not save the final review.');
    } finally {
      setSavingId(null);
    }
  }

  if (user?.role !== 'faculty') {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageBanner
          eyebrow="Faculty Verification"
          title="Final Verification"
          subtitle="Restricted to faculty guides."
          image="/images/study-lounge.jpg"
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
        eyebrow="Official Sign-off"
        title="Final Verification"
        subtitle="Inspect completed projects assigned to you, review final submissions, and grant official ProjectVault verification."
        image="/images/study-lounge.jpg"
        actions={
          <button
            type="button"
            onClick={loadProjects}
            disabled={loading}
            className="rounded-xl border border-white/25 bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/25"
          >
            {loading ? 'Refreshing…' : 'Refresh Queue'}
          </button>
        }
      />

      {error && (
        <p role="alert" className="pv-alert-error">
          {error}
        </p>
      )}

      {message && (
        <p role="status" className="pv-alert-success">
          {message}
        </p>
      )}

      {loading ? (
        <ProjectCardSkeleton count={3} layout="list" />
      ) : projects.length === 0 ? (
        <div className="pv-card p-10 text-center">
          <h2 className="text-xl font-extrabold text-slate-900">No projects awaiting final verification</h2>
          <p className="mt-2 text-sm text-slate-600">
            Submitted projects assigned to you will appear here for final verification.
          </p>
          <button type="button" onClick={loadProjects} className="pv-btn-primary mt-5">
            Check Again
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {projects.map((project, index) => (
            <article
              key={project.id}
              className="pv-card animate-fade-up space-y-4 p-6"
              style={{ animationDelay: `${Math.min(index, 6) * 55}ms` }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">{project.title}</h2>
                  <p className="mt-1 break-all text-xs text-slate-500">Student ID: {project.student_id}</p>
                </div>
                <StatusBadge status="submitted" />
              </div>

              <SimilaritySummaryLine
                summary={similarityByProject[project.id]}
                analyzing={analyzingId === project.id}
                onInspect={() => toggleFeatureComparison(project)}
                onAnalyze={() => runSubmissionSimilarityCheck(project)}
              />

              {expandedAnalysis[project.id]?.open && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  {expandedAnalysis[project.id]?.loading ? (
                    <p className="text-xs text-slate-500">Loading report, GitHub code &amp; feature comparison…</p>
                  ) : (
                    <FeatureComparisonPanel
                      analysis={expandedAnalysis[project.id]?.data}
                      projectTitle={project.title}
                      onAnalyze={() => runSubmissionSimilarityCheck(project)}
                      analyzing={analyzingId === project.id}
                      compact
                    />
                  )}
                </div>
              )}

              <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
                {project.description}
              </p>

              {project.technologies?.length > 0 && (
                <div>
                  <p className="pv-label">Technologies</p>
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

              <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                {(!project.report_path || !project.demo_video_path) && (
                  <p className="rounded-lg border border-sand-200 bg-sand-50 px-3 py-1.5 text-xs font-semibold text-sand-900">
                    {!project.report_path && !project.demo_video_path
                      ? 'Optional Files Pending · Student submitted Live Demo Link & GitHub repo first (report and demo video can be uploaded later).'
                      : !project.report_path
                        ? 'Project Report Optional / Pending · Student can upload the PDF/DOCX report later.'
                        : 'Demo Video Optional / Not Uploaded · Live Demo Link and Report are ready to inspect.'}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  {project.demo_url && (
                    <a
                      href={project.demo_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pv-btn-secondary px-3 py-1.5 text-xs"
                    >
                      Open Live Demo ↗
                    </a>
                  )}
                  {(project.report_path || project.demo_video_path) && !attachmentLinks[project.id] && (
                    <button
                      type="button"
                      disabled={loadingAttachmentsId === project.id}
                      onClick={() => loadProjectAttachments(project)}
                      className="pv-btn-secondary border-brand-200 bg-brand-50 px-3 py-1.5 text-xs text-brand-800"
                    >
                      {loadingAttachmentsId === project.id
                        ? 'Loading Files…'
                        : project.report_path && project.demo_video_path
                          ? 'Load Report & Demo Video'
                          : project.report_path
                            ? 'Load Report'
                            : 'Load Demo Video'}
                    </button>
                  )}
                  {attachmentLinks[project.id]?.reportUrl && (
                    <a
                      href={attachmentLinks[project.id].reportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pv-btn-primary px-3 py-1.5 text-xs"
                    >
                      View / Download Report ↗
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('project-detail', { id: project.id })}
                    className="pv-btn-secondary px-3 py-1.5 text-xs"
                  >
                    Inspect Full Details &amp; Similarity →
                  </button>
                </div>

                {attachmentLinks[project.id]?.videoUrl && (
                  <div>
                    <p className="pv-label mb-2">Uploaded Demo Video</p>
                    <video
                      controls
                      preload="metadata"
                      className="max-h-72 w-full rounded-xl border border-slate-200 bg-slate-900"
                    >
                      <source src={attachmentLinks[project.id].videoUrl} />
                      Your browser does not support video playback.
                    </video>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-4">
                <label htmlFor={`final-feedback-${project.id}`} className="pv-label">
                  Verification Notes / Feedback
                </label>
                <textarea
                  id={`final-feedback-${project.id}`}
                  value={comments[project.id] || ''}
                  onChange={(event) =>
                    setComments((current) => ({
                      ...current,
                      [project.id]: event.target.value,
                    }))
                  }
                  rows={3}
                  maxLength={3000}
                  placeholder="Enter verification notes or explain required changes..."
                  className="pv-input"
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={savingId !== null}
                  onClick={() => reviewFinal(project, 'verified')}
                  className="pv-btn-sage"
                >
                  {savingId === project.id ? 'Saving...' : 'Verify & Publish Project'}
                </button>

                <button
                  type="button"
                  disabled={savingId !== null}
                  onClick={() => reviewFinal(project, 'changes_requested')}
                  className="pv-btn-sand"
                >
                  Request Changes
                </button>

                <button
                  type="button"
                  disabled={savingId !== null}
                  onClick={() => reviewFinal(project, 'rejected')}
                  className="pv-btn-muted-rose"
                >
                  Reject Final Submission
                </button>

                <button
                  type="button"
                  disabled={savingId !== null}
                  onClick={() => setProjectToDelete(project)}
                  className="pv-btn-secondary ml-auto border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                >
                  Delete Project
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <DeleteProjectModal
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onDeleted={(deleted) => {
          setProjects((current) => current.filter((item) => item.id !== deleted.id));
          setMessage(`Project "${deleted.title}" was deleted across all dashboards.`);
        }}
      />

      <button type="button" onClick={() => navigate('dashboard')} className="pv-btn-secondary">
        ← Back to Dashboard
      </button>
    </div>
  );
}
