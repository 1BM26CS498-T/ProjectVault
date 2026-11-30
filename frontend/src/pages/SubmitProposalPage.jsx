import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import PageBanner from '../components/PageBanner.jsx';

export default function SubmitProposalPage({ setDraftProposal, navigate }) {
  const { user } = useAuth();

  const [faculty, setFaculty] = useState([]);
  const [loadingFaculty, setLoadingFaculty] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    title: '',
    problem: '',
    solution: '',
    features: '',
    tech: '',
    domain: 'Web Development',
    repo: '',
    demoUrl: '',
    teamName: '',
    team: '',
    guideId: '',
  });

  useEffect(() => {
    async function loadFaculty() {
      if (!user?.id || !supabase) {
        setError('The ProjectVault API is unavailable or you are not logged in.');
        setLoadingFaculty(false);
        return;
      }

      try {
        const { data, error: profileError } = await supabase
          .from('profiles')
          .select('id, full_name, college_id')
          .eq('role', 'faculty')
          .eq('college_id', user.collegeId);

        if (profileError) throw profileError;

        setFaculty(data || []);

        if (data?.length) {
          setForm((previous) => ({
            ...previous,
            guideId: previous.guideId || data[0].id,
          }));
        }
      } catch (err) {
        setError(`Could not load faculty: ${err.message}`);
      } finally {
        setLoadingFaculty(false);
      }
    }

    loadFaculty();
  }, [user?.id, user?.collegeId]);

  if (!user || user.role !== 'student') {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageBanner
          eyebrow="Proposals"
          title="Submit Project Proposal"
          subtitle="Available exclusively for student accounts."
          image="/images/collaboration-studio.jpg"
          compact
        />
        <div className="pv-alert-warn">
          <h3 className="font-bold">Student Access Only</h3>
          <p className="mt-1 text-sm">Only students can submit project proposals.</p>
        </div>
      </div>
    );
  }

  function updateField(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (
      !form.title.trim() ||
      !form.problem.trim() ||
      !form.solution.trim() ||
      !form.features.trim() ||
      !form.tech.trim() ||
      !form.teamName.trim()
    ) {
      setError('Please fill out all required fields.');
      return;
    }

    if (!form.repo.trim()) {
      setError('GitHub Repository URL is required.');
      return;
    }

    if (
      !/^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(form.repo.trim())
    ) {
      setError('Enter a valid GitHub repository URL.');
      return;
    }

    const teammates = form.team
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);

    if (teammates.length === 0) {
      setError('Please enter at least one teammate.');
      return;
    }

    if (!form.guideId) {
      setError('Please select a faculty guide.');
      return;
    }

    if (form.demoUrl.trim()) {
      try {
        const demoUrl = new URL(form.demoUrl.trim());
        if (!['http:', 'https:'].includes(demoUrl.protocol)) {
          throw new Error();
        }
      } catch {
        setError('Enter a valid demo link starting with https://.');
        return;
      }
    }

    if (!supabase || !user.collegeId) {
      setError('The ProjectVault API is unavailable. Check your environment settings.');
      return;
    }

    setSaving(true);

    try {
      const selectedFaculty = faculty.find((member) => member.id === form.guideId);

      if (!selectedFaculty) {
        throw new Error('Please select a valid faculty member from your college.');
      }

      const description = [
        `Domain: ${form.domain}`,
        `Problem Statement:\n${form.problem.trim()}`,
        `Proposed Solution:\n${form.solution.trim()}`,
        `Key Features:\n${form.features.trim()}`,
      ].join('\n\n');

      const technologies = form.tech
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

      const projectId = crypto.randomUUID();
      const { data: project, error: projectError } = await supabase
        .from('projects')
        .insert({
          id: projectId,
          college_id: user.collegeId,
          title: form.title.trim(),
          description,
          features: form.features.trim(),
          domain: form.domain,
          technologies,
          team_name: form.teamName.trim(),
          github_url: form.repo.trim(),
          demo_url: form.demoUrl.trim() || null,
          student_id: user.id,
          faculty_guide_id: selectedFaculty.id,
          status: 'pending',
          faculty_feedback: null,
        })
        .select()
        .single();

      if (projectError) throw projectError;

      if (teammates.length > 0) {
        const teamRows = teammates.map((memberName) => ({
          project_id: project.id,
          member_name: memberName,
          member_email: '',
        }));

        const { error: teamError } = await supabase
          .from('project_team_members')
          .insert(teamRows);

        if (teamError) {
          throw new Error(
            `Project saved, but teammates could not be saved: ${teamError.message}`
          );
        }
      }

      const draft = {
        ...form,
        team: teammates,
        teamName: form.teamName.trim(),
        studentName: user.name,
        studentId: user.id,
        college: user.college,
        projectId: project.id,
        facultyName: selectedFaculty.full_name,
      };

      setDraftProposal(draft);
      navigate('similar');
    } catch (err) {
      setError(err.message || 'Could not save the proposal.');
    } finally {
      setSaving(false);
    }
  }

  const requiredFields = [
    form.title,
    form.guideId,
    form.problem,
    form.solution,
    form.features,
    form.tech,
    form.repo,
    form.teamName,
    form.team,
  ];
  const filledCount = requiredFields.filter((val) => String(val || '').trim().length > 0).length;
  const progressPct = Math.round((filledCount / requiredFields.length) * 100);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageBanner
        eyebrow="Step 1 · Proposal Registration"
        title="Submit Project Proposal"
        subtitle="Present your problem statement, technical architecture, and team to a faculty guide in your college."
        image="/images/collaboration-studio.jpg"
        compact
      >
        <div className="rounded-xl border border-white/20 bg-white/10 p-3 backdrop-blur-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-white">
            <span>Proposal Completion</span>
            <span>{progressPct}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-sage-200 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </PageBanner>

      {error && (
        <div role="alert" className="pv-alert-error">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="pv-card space-y-6 p-6 sm:p-8">
        <div className="space-y-4">
          <h2 className="border-b border-slate-100 pb-2 text-base font-extrabold text-slate-900">
            1. Core Idea & Mentorship
          </h2>

          <div>
            <label htmlFor="proposal-title" className="pv-label">Project Title *</label>
            <input
              id="proposal-title"
              name="title"
              value={form.title}
              onChange={updateField}
              required
              className="pv-input"
              placeholder="Enter a clear, descriptive project title"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="proposal-guide" className="pv-label">Faculty Guide *</label>
              <select
                id="proposal-guide"
                name="guideId"
                value={form.guideId}
                onChange={updateField}
                required
                disabled={loadingFaculty || faculty.length === 0}
                className="pv-input"
              >
                <option value="">
                  {loadingFaculty ? 'Loading faculty...' : 'Select faculty'}
                </option>
                {faculty.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name}
                  </option>
                ))}
              </select>
              {!loadingFaculty && faculty.length === 0 && (
                <p className="mt-1 text-xs text-sand-700">
                  No faculty found for your college.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="proposal-domain" className="pv-label">Domain</label>
              <select
                id="proposal-domain"
                name="domain"
                value={form.domain}
                onChange={updateField}
                className="pv-input"
              >
                <option>Web Development</option>
                <option>Mobile Development</option>
                <option>Machine Learning</option>
                <option>Data Science</option>
                <option>IoT</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="border-b border-slate-100 pb-2 text-base font-extrabold text-slate-900">
            2. Scope & Architecture
          </h2>

          <div>
            <label htmlFor="proposal-problem" className="pv-label">Problem Statement *</label>
            <textarea
              id="proposal-problem"
              name="problem"
              value={form.problem}
              onChange={updateField}
              required
              rows={3}
              className="pv-input"
              placeholder="Describe the challenge or gap your project addresses..."
            />
          </div>

          <div>
            <label htmlFor="proposal-solution" className="pv-label">Proposed Solution *</label>
            <textarea
              id="proposal-solution"
              name="solution"
              value={form.solution}
              onChange={updateField}
              required
              rows={3}
              className="pv-input"
              placeholder="Outline your technical approach and expected outcomes..."
            />
          </div>

          <div>
            <label htmlFor="proposal-features" className="pv-label">Key Features *</label>
            <textarea
              id="proposal-features"
              name="features"
              value={form.features}
              onChange={updateField}
              required
              rows={3}
              className="pv-input"
              placeholder="List the core capabilities and user workflows..."
            />
          </div>

          <div>
            <label htmlFor="proposal-tech" className="pv-label">Technologies (comma-separated) *</label>
            <input
              id="proposal-tech"
              name="tech"
              value={form.tech}
              onChange={updateField}
              required
              className="pv-input"
              placeholder="React, Node.js, PostgreSQL"
            />
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="border-b border-slate-100 pb-2 text-base font-extrabold text-slate-900">
            3. Repository, Prototype & Team
          </h2>

          <div>
            <label htmlFor="proposal-repo" className="pv-label">GitHub Repository URL *</label>
            <input
              id="proposal-repo"
              name="repo"
              type="url"
              value={form.repo}
              onChange={updateField}
              className="pv-input"
              placeholder="https://github.com/username/repository"
            />
          </div>

          <section className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5">
            <p className="text-sm font-bold text-slate-900">Prototype Demo (Optional)</p>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              If you have an early prototype, share its link here. Final reports and demo videos are uploaded after proposal approval.
            </p>
            <div className="mt-3">
              <label htmlFor="demoUrl" className="pv-label">Live demo link</label>
              <input
                id="demoUrl"
                name="demoUrl"
                type="url"
                value={form.demoUrl || ''}
                onChange={(event) => setForm((previous) => ({ ...previous, demoUrl: event.target.value }))}
                placeholder="https://your-demo.example"
                className="pv-input bg-white"
              />
            </div>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="proposal-team-name" className="pv-label">Team Name *</label>
              <input
                id="proposal-team-name"
                name="teamName"
                value={form.teamName}
                onChange={updateField}
                required
                maxLength={100}
                className="pv-input"
                placeholder="e.g. The Innovators"
              />
            </div>

            <div>
              <label htmlFor="proposal-team" className="pv-label">Teammates (comma-separated) *</label>
              <input
                id="proposal-team"
                name="team"
                value={form.team}
                onChange={updateField}
                className="pv-input"
                placeholder="Student One, Student Two"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="pv-btn-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || loadingFaculty || faculty.length === 0}
            className="pv-btn-primary"
          >
            {saving ? 'Saving...' : 'Save & Check Similar Projects →'}
          </button>
        </div>
      </form>
    </div>
  );
}
