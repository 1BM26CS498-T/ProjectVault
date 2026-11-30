import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { PROJECT_FILES_BUCKET } from '../lib/projectFiles.js';
import PageBanner from '../components/PageBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import WorkflowStepper from '../components/WorkflowStepper.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import DeleteProjectModal from '../components/DeleteProjectModal.jsx';
import FeatureComparisonPanel from '../components/FeatureComparisonPanel.jsx';

export default function ProjectDetailPage({ id, navigate }) {
  const { user } = useAuth();
  const [project, setProject] = useState(null);
  const [verifierName, setVerifierName] = useState(null);
  const [verificationDate, setVerificationDate] = useState(null);
  const [attachments, setAttachments] = useState({ reportUrl: '', videoUrl: '' });
  const [attachmentError, setAttachmentError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [similarityAnalysis, setSimilarityAnalysis] = useState(null);
  const [analyzingSimilarity, setAnalyzingSimilarity] = useState(false);
  const [similarityError, setSimilarityError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadProjectDetails() {
      if (!id) {
        setError('No project selected.');
        setLoading(false);
        return;
      }

      if (!supabase) {
        setError('The ProjectVault API is unavailable.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      setVerifierName(null);
      setVerificationDate(null);
      setAttachments({ reportUrl: '', videoUrl: '' });
      setAttachmentError('');

      try {
        const { data: projectData, error: projectError } = await supabase
          .from('projects')
          .select(
            'id, title, description, features, domain, technologies, github_url, demo_url, team_name, report_path, demo_video_path, student_id, faculty_guide_id, status, faculty_feedback, created_at, updated_at'
          )
          .eq('id', id)
          .maybeSingle();

        if (projectError) throw projectError;
        if (!projectData) {
          throw new Error('Project not found.');
        }

        if (!active) return;
        setProject(projectData);

        if (supabase.proposalSimilarity?.getProjectAnalysis) {
          const { data: simData } = await supabase.proposalSimilarity.getProjectAnalysis(id);
          if (active && simData) {
            setSimilarityAnalysis(simData);
          }
        }

        const isVerified = (projectData.status || '').toLowerCase() === 'verified';
        const canViewPrivateFiles = user?.role === 'admin'
          || user?.id === projectData.student_id
          || user?.id === projectData.faculty_guide_id;
        const hasSubmittedFiles = ['submitted', 'verified'].includes((projectData.status || '').toLowerCase());

        if (canViewPrivateFiles && hasSubmittedFiles && (projectData.report_path || projectData.demo_video_path)) {
          const urls = { reportUrl: '', videoUrl: '' };
          const attachmentErrors = [];

          if (projectData.report_path) {
            const { data, error: signedUrlError } = await supabase.storage
              .from(PROJECT_FILES_BUCKET)
              .createSignedUrl(projectData.report_path, 3600);
            if (signedUrlError) attachmentErrors.push(`Report: ${signedUrlError.message}`);
            else urls.reportUrl = data.signedUrl;
          }

          if (projectData.demo_video_path) {
            const { data, error: signedUrlError } = await supabase.storage
              .from(PROJECT_FILES_BUCKET)
              .createSignedUrl(projectData.demo_video_path, 3600);
            if (signedUrlError) attachmentErrors.push(`Demo video: ${signedUrlError.message}`);
            else urls.videoUrl = data.signedUrl;
          }

          if (active) {
            setAttachments(urls);
            if (attachmentErrors.length) setAttachmentError(attachmentErrors.join(' '));
          }
        }

        if (isVerified) {
          try {
            const { data: reviewData, error: reviewError } = await supabase
              .from('project_reviews')
              .select('faculty_id, reviewed_at, review_type, decision')
              .eq('project_id', id)
              .eq('review_type', 'final')
              .eq('decision', 'verified')
              .order('reviewed_at', { ascending: false })
              .limit(1)
              .maybeSingle();

            if (reviewError) throw reviewError;

            if (reviewData?.faculty_id) {
              const { data: profileData, error: profileError } = await supabase
                .from('profiles')
                .select('full_name')
                .eq('id', reviewData.faculty_id)
                .maybeSingle();

              if (profileError) throw profileError;

              if (active && profileData?.full_name) {
                setVerifierName(profileData.full_name);
              }
              if (active && reviewData.reviewed_at) {
                setVerificationDate(reviewData.reviewed_at);
              }
            } else if (active && projectData.updated_at) {
              setVerificationDate(projectData.updated_at);
            }
          } catch (reviewErr) {
            console.warn('Could not load verifier information:', reviewErr);
          }
        }
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load project details.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadProjectDetails();

    return () => {
      active = false;
    };
  }, [id, user?.id, user?.role]);

  function formatStatus(status) {
    const val = (status || 'pending').toLowerCase();
    if (val === 'approved') return 'Approved (Awaiting Final Verification)';
    if (val === 'submitted') return 'Awaiting Final Verification';
    if (val === 'verified') return 'Verified';
    if (val === 'pending') return 'Pending Faculty Review';
    if (val === 'changes_requested') return 'Changes Requested';
    if (val === 'rejected') return 'Rejected';
    return (status || 'pending')
      .replaceAll('_', ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function formatDate(dateString) {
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

  const statusLower = (project?.status || '').toLowerCase();
  const isVerified = statusLower === 'verified';
  const isApproved = statusLower === 'approved' || statusLower === 'submitted';

  let techList = [];
  if (Array.isArray(project?.technologies)) {
    techList = project.technologies;
  } else if (typeof project?.technologies === 'string' && project.technologies.trim()) {
    techList = project.technologies
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }

  const canAnalyzeProject = Boolean(
    project &&
      user &&
      (user.role === 'admin' ||
        (user.role === 'student' && project.student_id === user.id) ||
        (user.role === 'faculty' && project.faculty_guide_id === user.id)),
  );

  async function handleRunSimilarityAnalysis() {
    if (!project?.id || analyzingSimilarity || !supabase?.proposalSimilarity?.analyzeProject) return;
    setAnalyzingSimilarity(true);
    setSimilarityError('');
    try {
      const { data, error: simErr } = await supabase.proposalSimilarity.analyzeProject(project.id);
      if (simErr) throw simErr;
      setSimilarityAnalysis({ hasCheck: true, ...data });
    } catch (err) {
      setSimilarityError(err.message || 'Unable to analyze GitHub code & features.');
    } finally {
      setAnalyzingSimilarity(false);
    }
  }

  const backTarget = user?.role === 'student' ? 'my-projects' : 'search-projects';
  const canDeleteProject = Boolean(
    project &&
      user &&
      (user.role === 'admin' ||
        (user.role === 'student' && project.student_id === user.id) ||
        (user.role === 'faculty' && project.faculty_guide_id === user.id)),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageBanner
        eyebrow="Official Project Record"
        title={project?.title || 'Project Details'}
        subtitle={
          project
            ? `${project.team_name ? `Team: ${project.team_name} · ` : ''}Submitted on ${formatDate(project.created_at)}`
            : 'Inspect project documentation, verification status, and attachments.'
        }
        image="/images/research-desk.jpg"
        badge={project ? <StatusBadge status={project.status} /> : null}
        compact
        actions={
          canDeleteProject && (
            <button
              type="button"
              onClick={() => setProjectToDelete(project)}
              className="rounded-xl border border-rose-200/60 bg-rose-50/90 px-4 py-2 text-xs font-bold text-rose-800 hover:bg-white"
            >
              Delete Project
            </button>
          )
        }
        backButton={
          <button
            type="button"
            onClick={() => navigate(backTarget)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            ← Back to {user?.role === 'student' ? 'My Projects' : 'Catalogue'}
          </button>
        }
      />

      {loading && <ProjectCardSkeleton count={1} layout="list" />}

      {error && (
        <div role="alert" className="pv-alert-error">
          {error}
        </div>
      )}

      {!loading && !error && project && (
        <div className="space-y-6">
          <WorkflowStepper status={project.status} />

          <section className="pv-card space-y-6 p-6 sm:p-8">
            {/* Verification Details */}
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-700">
                  <span className="font-bold text-slate-900">Proposal Approval: </span>
                  {isApproved || isVerified ? (
                    <span className="font-semibold text-sage-700">Approved</span>
                  ) : (
                    <span>{formatStatus(project.status)}</span>
                  )}
                </p>
                <p className="text-sm text-slate-700">
                  <span className="font-bold text-slate-900">Final Verification: </span>
                  {isVerified ? (
                    <span className="font-bold text-sage-800">Completed</span>
                  ) : isApproved ? (
                    <span className="font-semibold text-brand-700">Awaiting final verification</span>
                  ) : (
                    <span className="text-slate-500">Pending proposal approval</span>
                  )}
                </p>
              </div>

              <p className="text-sm text-slate-700">
                <span className="font-bold text-slate-900">Verified By: </span>
                {isVerified ? (
                  verifierName ? (
                    <span className="font-bold text-slate-900">{verifierName}</span>
                  ) : (
                    <span className="text-slate-600">Verification record unavailable</span>
                  )
                ) : (
                  <span className="text-slate-500">Not yet verified</span>
                )}
              </p>

              {isVerified && verificationDate && (
                <p className="text-xs text-slate-500">
                  Verification date: {formatDate(verificationDate)}
                </p>
              )}

              {isApproved && !isVerified && (
                <p className="text-xs leading-5 text-slate-500">
                  Your proposal is approved. Once your final submission is reviewed by your faculty guide, their official verification details will appear here.
                </p>
              )}
            </div>

            {project.description && (
              <div>
                <h2 className="pv-label">Description</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                  {project.description}
                </p>
              </div>
            )}

            {techList.length > 0 && (
              <div>
                <h2 className="pv-label">Technologies Used</h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {techList.map((technology, index) => (
                    <span
                      key={`${technology}-${index}`}
                      className="rounded-full border border-sage-200 bg-sage-50 px-3 py-1 text-xs font-semibold text-sage-800"
                    >
                      {technology}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(project.github_url || project.demo_url) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {project.github_url && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
                    <h2 className="pv-label">GitHub Repository</h2>
                    <a
                      href={project.github_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block break-all text-sm font-semibold text-brand-700 hover:underline"
                    >
                      {project.github_url} ↗
                    </a>
                  </div>
                )}

                {project.demo_url && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
                    <h2 className="pv-label">Live Demo</h2>
                    <a
                      href={project.demo_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block break-all text-sm font-semibold text-sage-700 hover:underline"
                    >
                      Open Project Demo ↗
                    </a>
                  </div>
                )}
              </div>
            )}

            {(project.report_path || project.demo_video_path) && !isApproved && !isVerified && (
              <p className="pv-alert-info">
                Project files remain private while this submission is under review.
              </p>
            )}

            {attachmentError && (
              <p role="alert" className="pv-alert-error">
                Project attachments could not be opened: {attachmentError}
              </p>
            )}

            {attachments.reportUrl && (
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-5">
                <h2 className="pv-label">Project Report</h2>
                <a
                  href={attachments.reportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pv-btn-secondary mt-2 text-xs"
                >
                  View or Download Report ↗
                </a>
                <p className="mt-2 text-xs text-slate-500">Secure link expires after one hour.</p>
              </div>
            )}

            {attachments.videoUrl && (
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-5">
                <h2 className="pv-label mb-3">Project Demo Video</h2>
                <video controls preload="metadata" className="max-h-[28rem] w-full rounded-xl border border-slate-200 bg-slate-900">
                  <source src={attachments.videoUrl} />
                  Your browser does not support video playback.
                </video>
                <p className="mt-2 text-xs text-slate-500">Secure link expires after one hour.</p>
              </div>
            )}

            {project.faculty_feedback && (
              <div className="rounded-2xl border border-brand-200/80 bg-brand-50/60 p-5">
                <h2 className="text-sm font-extrabold text-brand-900">
                  Faculty Feedback
                </h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {project.faculty_feedback}
                </p>
              </div>
            )}
          </section>

          <section className="pv-card p-6 sm:p-8">
            {similarityError && (
              <p role="alert" className="pv-alert-error mb-4">
                {similarityError}
              </p>
            )}
            <FeatureComparisonPanel
              analysis={similarityAnalysis}
              projectTitle={project.title}
              onAnalyze={canAnalyzeProject ? handleRunSimilarityAnalysis : null}
              analyzing={analyzingSimilarity}
            />
          </section>
        </div>
      )}
      <DeleteProjectModal
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onDeleted={() => {
          navigate(backTarget);
        }}
      />
    </div>
  );
}
