import { useState } from 'react';
import Modal from './Modal.jsx';
import StatusBadge from './StatusBadge.jsx';
import { supabase } from '../lib/supabase.js';

export const PROJECTS_CHANGED_EVENT = 'projectvault:projects-changed';

export function notifyProjectsChanged(deletedId) {
  window.dispatchEvent(
    new CustomEvent(PROJECTS_CHANGED_EVENT, { detail: { deletedId } }),
  );
}

export default function DeleteProjectModal({ project, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  async function handleConfirmDelete() {
    if (!project?.id || deleting) return;
    setDeleting(true);
    setError('');

    try {
      if (!supabase?.projects?.delete) {
        throw new Error('Project deletion API is unavailable.');
      }

      const { error: deleteError } = await supabase.projects.delete(project.id);
      if (deleteError) throw deleteError;

      notifyProjectsChanged(project.id);
      onDeleted?.(project);
      onClose?.();
    } catch (err) {
      setError(err.message || 'Unable to delete project.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Modal
      open={Boolean(project)}
      title="Delete Project"
      onClose={() => {
        if (!deleting) {
          setError('');
          onClose?.();
        }
      }}
    >
      {project && (
        <div className="space-y-4">
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
            <p className="text-sm font-bold text-rose-900">
              Permanently delete this project?
            </p>
            <p className="mt-1 text-xs leading-5 text-rose-800">
              This removes the project from Student, Faculty, Admin, and Catalogue dashboards along with its reviews, team members, and uploaded files. This action cannot be undone.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-slate-900">{project.title}</p>
              {project.status && <StatusBadge status={project.status} />}
            </div>
            {project.team_name && (
              <p className="mt-1 text-xs text-slate-500">Team: {project.team_name}</p>
            )}
          </div>

          {error && (
            <p role="alert" className="pv-alert-error">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={deleting}
              onClick={() => {
                setError('');
                onClose?.();
              }}
              className="pv-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="pv-btn-muted-rose"
            >
              {deleting ? 'Deleting…' : 'Delete Permanently'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
