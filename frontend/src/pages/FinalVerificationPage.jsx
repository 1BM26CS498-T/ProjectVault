import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import PageBanner from '../components/PageBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import DeleteProjectModal, { PROJECTS_CHANGED_EVENT } from '../components/DeleteProjectModal.jsx';

export default function FinalVerificationPage({ navigate }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [comments, setComments] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [projectToDelete, setProjectToDelete] = useState(null);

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
      .select('id, title, description, technologies, github_url, student_id, faculty_guide_id, status, faculty_feedback, updated_at')
      .eq('faculty_guide_id', user.id)
      .in('status', ['submitted', 'Submitted'])
      .order('updated_at', { ascending: false });

    if (queryError) {
      setError(queryError.message);
      setProjects([]);
    } else {
      setProjects(data || []);
    }

    setLoading(false);
  }, [user?.id, user?.role]);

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
                  <span className="font-semibold text-slate-700">Final Repository: </span>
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

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate('project-detail', { id: project.id })}
                  className="pv-btn-secondary text-xs"
                >
                  Inspect Full Project & Attachments →
                </button>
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
                  {savingId === project.id ? 'Saving...' : 'Verify Project'}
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
