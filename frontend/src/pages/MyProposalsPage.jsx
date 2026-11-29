import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import PageBanner from '../components/PageBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import DeleteProjectModal, { PROJECTS_CHANGED_EVENT } from '../components/DeleteProjectModal.jsx';

export default function MyProposalsPage({ navigate }) {
  const { user } = useAuth();
  const [proposals, setProposals] = useState([]);
  const [feedback, setFeedback] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [projectToDelete, setProjectToDelete] = useState(null);

  const loadProposals = useCallback(async () => {
    if (!user?.id || user.role !== 'faculty' || !supabase) {
      setProposals([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    const { data, error: queryError } = await supabase
      .from('projects')
      .select('id, title, description, technologies, github_url, student_id, faculty_guide_id, status, created_at')
      .eq('faculty_guide_id', user.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (queryError) {
      setError(queryError.message);
      setProposals([]);
    } else {
      setProposals(data || []);
    }

    setLoading(false);
  }, [user?.id, user?.role]);

  useEffect(() => {
    void loadProposals();
  }, [loadProposals]);

  useEffect(() => {
    const onProjectsChanged = () => {
      void loadProposals();
    };
    window.addEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
    return () => window.removeEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
  }, [loadProposals]);

  async function reviewProposal(project, decision) {
    if (!supabase || !user?.id) return;

    setError('');
    setMessage('');

    const comments = (feedback[project.id] || '').trim();

    if (decision === 'changes_requested' && !comments) {
      setError('Please explain what changes the student needs to make.');
      return;
    }

    setSavingId(project.id);

    try {
      const { error: reviewError } = await supabase
        .from('project_reviews')
        .insert({
          project_id: project.id,
          faculty_id: user.id,
          review_type: 'proposal',
          decision,
          comments: comments || null,
        });

      if (reviewError) throw reviewError;

      const statusByDecision = {
        approved: 'approved',
        rejected: 'rejected',
        changes_requested: 'changes_requested',
      };

      const { data: updatedProject, error: updateError } = await supabase
        .from('projects')
        .update({
          status: statusByDecision[decision],
          faculty_feedback: comments || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', project.id)
        .eq('faculty_guide_id', user.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (updateError) {
        throw new Error(
          'The review was recorded, but the project status could not be updated: ' +
          updateError.message
        );
      }

      if (!updatedProject) {
        throw new Error(
          'The review was recorded, but the project status was not updated. Refresh and check the project.'
        );
      }

      const labels = {
        approved: 'Proposal approved.',
        rejected: 'Proposal rejected.',
        changes_requested: 'Changes requested from the student.',
      };

      setMessage(labels[decision]);
      setProposals((current) => current.filter((item) => item.id !== project.id));
    } catch (err) {
      setError(err.message || 'Could not save the review.');
    } finally {
      setSavingId(null);
    }
  }

  if (user?.role !== 'faculty') {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageBanner
          eyebrow="Faculty Review"
          title="Proposal Reviews"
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
        eyebrow="Faculty Review Queue"
        title="Proposal Reviews"
        subtitle="Evaluate new student project proposals assigned to you, share structured feedback, and record your official decision."
        image="/images/collaboration-studio.jpg"
        actions={
          <button
            type="button"
            onClick={loadProposals}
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
      ) : proposals.length === 0 ? (
        <div className="pv-card p-10 text-center">
          <h2 className="text-xl font-extrabold text-slate-900">No proposals assigned right now</h2>
          <p className="mt-2 text-sm text-slate-600">
            New proposals assigned to you will appear here as students submit them.
          </p>
          <button type="button" onClick={loadProposals} className="pv-btn-primary mt-5">
            Check Again
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {proposals.map((project, index) => (
            <article
              key={project.id}
              className="pv-card animate-fade-up space-y-4 p-6"
              style={{ animationDelay: `${Math.min(index, 6) * 55}ms` }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">{project.title}</h2>
                  <p className="mt-1 text-xs text-slate-500">Student ID: {project.student_id}</p>
                </div>
                <StatusBadge status="pending" />
              </div>

              <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
                {project.description}
              </p>

              {Array.isArray(project.technologies) && project.technologies.length > 0 && (
                <div>
                  <p className="pv-label">Technologies</p>
                  <div className="flex flex-wrap gap-1.5">
                    {project.technologies.map((technology) => (
                      <span
                        key={technology}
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
                  <span className="font-semibold text-slate-700">GitHub: </span>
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

              <div className="border-t border-slate-100 pt-4">
                <label htmlFor={`feedback-${project.id}`} className="pv-label">
                  Feedback for Student
                </label>
                <textarea
                  id={`feedback-${project.id}`}
                  value={feedback[project.id] || ''}
                  onChange={(event) =>
                    setFeedback((current) => ({
                      ...current,
                      [project.id]: event.target.value,
                    }))
                  }
                  rows={3}
                  maxLength={3000}
                  placeholder="Write constructive feedback or explain requested changes..."
                  className="pv-input"
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={savingId !== null}
                  onClick={() => reviewProposal(project, 'approved')}
                  className="pv-btn-sage"
                >
                  {savingId === project.id ? 'Saving...' : 'Approve Proposal'}
                </button>

                <button
                  type="button"
                  disabled={savingId !== null}
                  onClick={() => reviewProposal(project, 'changes_requested')}
                  className="pv-btn-sand"
                >
                  Request Changes
                </button>

                <button
                  type="button"
                  disabled={savingId !== null}
                  onClick={() => reviewProposal(project, 'rejected')}
                  className="pv-btn-muted-rose"
                >
                  Decline Proposal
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
          setProposals((current) => current.filter((item) => item.id !== deleted.id));
          setMessage(`Project "${deleted.title}" was deleted across all dashboards.`);
        }}
      />

      <button type="button" onClick={() => navigate('dashboard')} className="pv-btn-secondary">
        ← Back to Dashboard
      </button>
    </div>
  );
}
