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
  const [notifyingId, setNotifyingId] = useState(null);
  const [notifyByProject, setNotifyByProject] = useState({});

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
        .select('id, title, description, technologies, github_url, demo_url, team_name, report_path, demo_video_path, faculty_guide_id, status, faculty_feedback, created_at, updated_at')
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

    const statusLower = (project.status || 'pending').toLowerCase();
    const form = uploadForms[project.id] || {};
    const effectiveDemoUrl = (form.demoUrl ?? project.demo_url ?? '').trim();

    if (!effectiveDemoUrl) {
      setUploadError('Enter your deployed / live demo link before submitting.');
      return;
    }
    if (!project.demo_video_path && !form.videoFile) {
      setUploadError('Upload your Demo Video (MP4, MOV, or WEBM) before submitting.');
      return;
    }
    if (
      statusLower === 'submitted'
      && !form.reportFile
      && !form.videoFile
      && effectiveDemoUrl === (project.demo_url || '').trim()
    ) {
      setUploadError('Choose a Project Report (PDF/DOCX), a Demo Video, or update your live demo link before uploading.');
      return;
    }
    if (form.reportFile) {
      const ext = form.reportFile.name.split('.').pop()?.toLowerCase();
      if (!['pdf', 'docx'].includes(ext || '')) {
        setUploadError('Project Report must be a .pdf or .docx file.');
        return;
      }
      if (form.reportFile.size > REPORT_MAX_BYTES) {
        setUploadError('The project report must be 20 MB or smaller.');
        return;
      }
    }
    if (form.videoFile) {
      const videoExt = form.videoFile.name.split('.').pop()?.toLowerCase();
      if (!['mp4', 'mov', 'webm', 'm4v'].includes(videoExt || '')) {
        setUploadError('Demo Video must be MP4, MOV, WEBM, or M4V.');
        return;
      }
      if (form.videoFile.size > DEMO_VIDEO_MAX_BYTES) {
        setUploadError('The demo video must be 500 MB or smaller.');
        return;
      }
    }

    try {
      const demoUrl = new URL(effectiveDemoUrl);
      if (!['http:', 'https:'].includes(demoUrl.protocol)) throw new Error();
    } catch {
      setUploadError('Enter a valid demo link starting with https:// or http://.');
      return;
    }

    setUploadingId(project.id);
    setVideoProgress(0);

    let uploadedPaths = [];
    try {
      const uploads = await uploadSubmissionFiles({
        userId: user.id,
        projectId: project.id,
        reportFile: form.reportFile || null,
        videoFile: form.videoFile || null,
        onVideoProgress: setVideoProgress,
      });
      uploadedPaths = uploads.uploadedPaths;

      let finalSubmissionData = null;
      try {
        const { data: rpcData, error: submitError } = await supabase.rpc('submit_project_final', {
          p_project_id: project.id,
          p_demo_url: effectiveDemoUrl,
          p_report_path: uploads.reportPath || null,
          p_demo_video_path: uploads.videoPath || null,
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
            demo_url: effectiveDemoUrl,
            report_path: uploads.reportPath || item.report_path,
            demo_video_path: uploads.videoPath || item.demo_video_path,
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
        : ` Combined similarity: ${simPct}%.`;
      const notify = finalSubmissionData?.facultyNotification;
      if (notify) {
        setNotifyByProject((prev) => ({ ...prev, [project.id]: notify }));
      }
      const mailStatusNote = notify?.emailSent
        ? ` Automatic email sent to ${notify.recipientName} (${notify.recipientEmail}).`
        : notify?.recipientName
          ? ` Delivered to ${notify.recipientName}'s ProjectVault Inbox (use Gmail / Mail links below if needed).`
          : '';
      setUploadMessage(
        uploads.reportPath && !uploads.videoPath
          ? `Project report uploaded and verified.${teacherNote}${mailStatusNote}`
          : `Project deliverables submitted for faculty verification.${teacherNote}${mailStatusNote}`,
      );
    } catch (submitError) {
      setUploadError(submitError.message || 'Could not submit the final project files.');
    } finally {
      setUploadingId(null);
    }
  }

  async function handleNotifyFaculty(project) {
    if (!supabase?.projects?.notifyFaculty || notifyingId) return;
    setUploadError('');
    setUploadMessage('');
    setNotifyingId(project.id);
    try {
      const { data: notify, error: notifyError } = await supabase.projects.notifyFaculty(project.id);
      if (notifyError) throw notifyError;
      setNotifyByProject((prev) => ({ ...prev, [project.id]: notify }));
      setUploadMessage(
        notify?.emailSent
          ? `Verification email sent ${notify.fromEmail ? `from ${notify.fromEmail} ` : ''}to ${notify.recipientName} (${notify.recipientEmail}) and saved to their ProjectVault Inbox.`
          : `Notification delivered to ${notify?.recipientName || 'Faculty Guide'}'s ProjectVault Inbox. You can also use Notify via Gmail or Open Mail App on the project card.`,
      );
    } catch (err) {
      setUploadError(err.message || 'Could not notify the assigned faculty guide.');
    } finally {
      setNotifyingId(null);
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
                  <div className={statusLower === 'submitted' && !project.report_path ? 'pv-alert-warn' : 'pv-alert-info'}>
                    <p className="font-semibold">
                      {statusLower === 'submitted'
                        ? project.report_path && project.demo_video_path
                          ? 'Complete project package submitted (report, demo video & live demo link). Awaiting faculty verification.'
                          : !project.report_path && !project.demo_video_path
                            ? 'Project & live demo link submitted. Report and Demo Video are optional right now and can be uploaded below whenever ready.'
                            : !project.report_path
                              ? 'Project & demo link submitted. Your Project Report (PDF/DOCX) can be uploaded below whenever ready.'
                              : 'Project report & live demo link submitted. You can also upload an optional Demo Video below if needed.'
                        : 'Proposal approved! Submit your live demo link (and optional report / demo video now or later) for faculty verification.'}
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

                {['pending', 'approved', 'submitted', 'changes_requested'].includes(statusLower) && (
                  <form
                    onSubmit={(event) => submitFinalProject(event, project)}
                    className="rounded-2xl border border-brand-200/80 bg-brand-50/40 p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-extrabold text-slate-900">
                        {statusLower === 'submitted'
                          ? 'Upload / Update Deliverables & Optional Report'
                          : statusLower === 'changes_requested'
                            ? 'Upload Updated Deliverables'
                            : 'Submit Live Demo Link, Demo Video * & Optional Report'}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            project.report_path
                              ? 'border-sage-200 bg-sage-50 text-sage-800'
                              : 'border-sand-200 bg-sand-50 text-sand-900'
                          }`}
                        >
                          {project.report_path ? 'Report Attached ✓' : 'Report Optional / Pending'}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            project.demo_video_path
                              ? 'border-sage-200 bg-sage-50 text-sage-800'
                              : 'border-rose-200 bg-rose-50 text-rose-800'
                          }`}
                        >
                          {project.demo_video_path ? 'Demo Video Attached ✓' : 'Demo Video Required *'}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                      Demo Video (MP4/MOV/WEBM, max 500 MB) and Live Demo Link are required. Project Report (PDF/DOCX, max 20 MB) is optional and can be uploaded whenever ready.
                    </p>

                    <div className="mt-4 grid gap-4 md:grid-cols-3">
                      <div>
                        <label htmlFor={`report-${project.id}`} className="pv-label">
                          {project.report_path ? 'Replace Report (Optional)' : 'Project Report (Optional)'}
                        </label>
                        <input
                          id={`report-${project.id}`}
                          type="file"
                          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          onChange={(event) => updateUploadForm(project.id, 'reportFile', event.target.files?.[0] || null)}
                          className="pv-input bg-white p-2 text-xs"
                        />
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {uploadForms[project.id]?.reportFile?.name || (project.report_path ? 'Already uploaded ✓ · select to replace' : 'Optional · PDF/DOCX max 20 MB')}
                        </p>
                      </div>

                      <div>
                        <label htmlFor={`video-${project.id}`} className="pv-label">
                          {project.demo_video_path ? 'Replace Demo Video (Optional)' : 'Demo Video *'}
                        </label>
                        <input
                          id={`video-${project.id}`}
                          type="file"
                          required={!project.demo_video_path}
                          accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v"
                          onChange={(event) => updateUploadForm(project.id, 'videoFile', event.target.files?.[0] || null)}
                          className="pv-input bg-white p-2 text-xs"
                        />
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {uploadForms[project.id]?.videoFile
                            ? `${uploadForms[project.id].videoFile.name} · ${(uploadForms[project.id].videoFile.size / (1024 * 1024)).toFixed(1)} MB`
                            : project.demo_video_path
                              ? 'Demo video already uploaded ✓'
                              : 'Required · MP4/MOV/WEBM max 500 MB'}
                        </p>
                      </div>

                      <div>
                        <label htmlFor={`demo-${project.id}`} className="pv-label">
                          Live Demo Link *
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
                          <span>{uploadForms[project.id]?.videoFile ? 'Uploading deliverables' : 'Uploading project report…'}</span>
                          {uploadForms[project.id]?.videoFile && <span>{videoProgress}%</span>}
                        </div>
                        {uploadForms[project.id]?.videoFile && (
                          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-brand-600 transition-all duration-300"
                              style={{ width: `${videoProgress}%` }}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={uploadingId !== null}
                      className="pv-btn-primary mt-4"
                    >
                      {uploadingId === project.id
                        ? 'Uploading…'
                        : statusLower === 'submitted'
                          ? 'Upload Deliverables & Verify Similarity'
                          : 'Submit for Faculty Verification'}
                    </button>
                  </form>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setProjectToDelete(project)}
                      className="pv-btn-muted-rose px-3.5 py-1.5 text-xs"
                    >
                      Delete Project
                    </button>
                    {project.faculty_guide_id && (
                      <button
                        type="button"
                        disabled={notifyingId === project.id}
                        onClick={() => handleNotifyFaculty(project)}
                        className="pv-btn-secondary px-3.5 py-1.5 text-xs"
                      >
                        {notifyingId === project.id ? 'Notifying Faculty…' : 'Notify Faculty (Mail & Inbox)'}
                      </button>
                    )}
                    {notifyByProject[project.id]?.gmailComposeUrl && (
                      <a
                        href={notifyByProject[project.id].gmailComposeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-800 hover:bg-brand-100"
                      >
                        Notify via Gmail ↗
                      </a>
                    )}
                    {notifyByProject[project.id]?.mailtoUrl && (
                      <a
                        href={notifyByProject[project.id].mailtoUrl}
                        className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        Open Mail App ↗
                      </a>
                    )}
                  </div>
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
