import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import PageBanner from '../components/PageBanner.jsx';

export default function EditProjectPage({ id, navigate }) {
  const { user } = useAuth();

  const [project] = useState({
    id: id || 'j1',
    title: 'Campus Lost & Found Portal',
    dept: 'Computer Science',
    batch: '2023–24',
    domain: 'Web Development',
    guideName: 'Prof. Arun Nair',
    tech: 'React, Node.js, MongoDB',
    features: 'Item reporting, keyword matching, email alerts',
    desc: 'Web portal where students report lost items and staff log found items.',
  });

  const [form, setForm] = useState(project);
  const [savedNotice, setSavedNotice] = useState('');

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageBanner
        eyebrow="Project Record"
        title="Edit Project Record"
        subtitle="Update your project metadata while preserving official faculty guide assignments."
        image="/images/portal-backdrop.jpg"
        compact
      />

      <div className="pv-card p-6 sm:p-8">
        {savedNotice && (
          <p role="status" className="pv-alert-success mb-4">
            {savedNotice}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSavedNotice('Project record updated successfully.');
            window.setTimeout(() => navigate('my-projects'), 900);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="edit-title" className="pv-label">Project Title</label>
            <input
              id="edit-title"
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="pv-input"
            />
          </div>

          <div>
            <label htmlFor="edit-guide" className="pv-label">Faculty Guide (Read-Only)</label>
            <input
              id="edit-guide"
              type="text"
              value={user?.role === 'faculty' ? user.name : form.guideName}
              readOnly
              disabled
              className="pv-input cursor-not-allowed bg-slate-100 text-slate-600"
            />
            <span className="mt-1 block text-xs text-slate-500">
              The assigned faculty guide cannot be changed during record updates.
            </span>
          </div>

          <div>
            <label htmlFor="edit-tech" className="pv-label">Technologies Used</label>
            <input
              id="edit-tech"
              type="text"
              value={form.tech}
              onChange={(e) => setForm({ ...form, tech: e.target.value })}
              className="pv-input"
            />
          </div>

          <div>
            <label htmlFor="edit-features" className="pv-label">Key Features</label>
            <textarea
              id="edit-features"
              value={form.features}
              onChange={(e) => setForm({ ...form, features: e.target.value })}
              rows={3}
              className="pv-input"
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => navigate('my-projects')}
              className="pv-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="pv-btn-primary">
              Save Record Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
