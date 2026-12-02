import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import {
  DEMO_VIDEO_MAX_BYTES,
  REPORT_MAX_BYTES,
  removeSubmissionFiles,
  uploadSubmissionFiles,
} from '../lib/projectFiles.js';
import PageBanner from '../components/PageBanner.jsx';

export default function SubmitProposalPage({ setDraftProposal, navigate }) {
  const { user } = useAuth();

  const [colleges, setColleges] = useState([]);
  const [loadingColleges, setLoadingColleges] = useState(true);
  const [faculty, setFaculty] = useState([]);
  const [loadingFaculty, setLoadingFaculty] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitPhase, setSubmitPhase] = useState('');
  const [videoProgress, setVideoProgress] = useState(0);
  const [error, setError] = useState('');

  const [reportFile, setReportFile] = useState(null);
  const [videoFile, setVideoFile] = useState(null);

  const [form, setForm] = useState({
    title: '',
    collegeId: '',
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
    async function loadCollegesAndFaculty() {
      if (!user?.id || !supabase) {
        setError('The ProjectVault API is unavailable or you are not logged in.');
        setLoadingColleges(false);
        setLoadingFaculty(false);
        return;
      }

      try {
        const [collegesRes, facultyRes] = await Promise.all([
          supabase.from('colleges').select('id, college_name').order('college_name'),
          supabase
            .from('profiles')
            .select('id, full_name, college_id')
            .eq('role', 'faculty')
            .eq('status', 'Active')
            .order('full_name'),
        ]);

        if (collegesRes.error) throw collegesRes.error;
        if (facultyRes.error) throw facultyRes.error;

        const collegeRows = collegesRes.data || [];
        const facultyRows = facultyRes.data || [];
        setColleges(collegeRows);
        setFaculty(facultyRows);

        const defaultCollegeId = collegeRows.some((c) => String(c.id) === String(user.collegeId))
          ? String(user.collegeId)
          : collegeRows[0]
            ? String(collegeRows[0].id)
            : '';

        setForm((previous) => ({
          ...previous,
          collegeId: previous.collegeId || defaultCollegeId,
          guideId: previous.guideId || '',
        }));
      } catch (err) {
        setError(`Could not load colleges or faculty: ${err.message}`);
      } finally {
        setLoadingColleges(false);
        setLoadingFaculty(false);
      }
    }

    loadCollegesAndFaculty();
  }, [user?.id, user?.collegeId]);

  if (!user || user.role !== 'student') {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageBanner
          eyebrow="Project Submission"
          title="Submit Complete Project"
          subtitle="Available exclusively for student accounts."
          image="/images/collaboration-studio.jpg"
          compact
        />
        <div className="pv-alert-warn">
          <h3 className="font-bold">Student Access Only</h3>
          <p className="mt-1 text-sm">Only students can submit projects.</p>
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
      setError('Please fill out all required project fields.');
      return;
    }

    if (!form.repo.trim()) {
      setError('GitHub Repository URL is required.');
      return;
    }

    if (
      !/^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(form.repo.trim())
    ) {
      setError('Enter a valid public GitHub repository URL.');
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

    if (!form.demoUrl.trim()) {
      setError('Live Demo Link is required for single-step submission.');
      return;
    }

    try {
      const demoUrl = new URL(form.demoUrl.trim());
      if (!['http:', 'https:'].includes(demoUrl.protocol)) {
        throw new Error();
      }
    } catch {
      setError('Enter a valid live demo link starting with http:// or https://.');
      return;
    }

    if (reportFile) {
      const reportExt = reportFile.name.split('.').pop()?.toLowerCase();
      if (!['pdf', 'docx'].includes(reportExt || '')) {
        setError('Project Report must be a .pdf or .docx file.');
        return;
      }
      if (reportFile.size > REPORT_MAX_BYTES) {
        setError('The project report must be 20 MB or smaller.');
        return;
      }
    }

    if (videoFile) {
      const videoExt = videoFile.name.split('.').pop()?.toLowerCase();
      if (!['mp4', 'mov', 'webm', 'm4v'].includes(videoExt || '')) {
        setError('Demo Video must be MP4, MOV, WEBM, or M4V.');
        return;
      }
      if (videoFile.size > DEMO_VIDEO_MAX_BYTES) {
        setError('The demo video must be 500 MB or smaller.');
        return;
      }
    }

    if (!supabase || !user.collegeId) {
      setError('The ProjectVault API is unavailable. Check your environment settings.');
      return;
    }

    setSaving(true);
    setVideoProgress(0);
    setSubmitPhase('Saving project details…');

    let createdProjectId = null;
    let uploadedPaths = [];

    try {
      const selectedCollege = colleges.find((c) => String(c.id) === String(form.collegeId));
      const effectiveCollegeId = Number(form.collegeId || user.collegeId);
      if (!selectedCollege || !effectiveCollegeId) {
        throw new Error('Please select a college from the list.');
      }

      const selectedFaculty = faculty.find((member) => member.id === form.guideId);
      if (!selectedFaculty) {
        throw new Error('Please select an active faculty guide.');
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
          college_id: effectiveCollegeId,
          title: form.title.trim(),
          description,
          features: form.features.trim(),
          domain: form.domain,
          technologies,
          team_name: form.teamName.trim(),
          github_url: form.repo.trim(),
          demo_url: form.demoUrl.trim(),
          student_id: user.id,
          faculty_guide_id: selectedFaculty.id,
          status: 'pending',
          faculty_feedback: null,
        })
        .select()
        .single();

      if (projectError) throw projectError;
      createdProjectId = project.id;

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
          throw new Error(`Project saved, but teammates could not be saved: ${teamError.message}`);
        }
      }

      if (reportFile || videoFile) {
        setSubmitPhase(
          reportFile && videoFile
            ? 'Uploading project report & demo video…'
            : reportFile
              ? 'Uploading project report…'
              : 'Uploading demo video…',
        );
      }
      const uploads = await uploadSubmissionFiles({
        userId: user.id,
        projectId: project.id,
        reportFile: reportFile || null,
        videoFile: videoFile || null,
        onVideoProgress: setVideoProgress,
      });
      uploadedPaths = uploads.uploadedPaths;

      setSubmitPhase(
        reportFile
          ? 'Checking PDF report, GitHub source code & 3-scope similarity…'
          : 'Checking GitHub source code & 3-scope similarity…',
      );
      const { data: finalData, error: submitError } = await supabase.rpc('submit_project_final', {
        p_project_id: project.id,
        p_demo_url: form.demoUrl.trim(),
        p_report_path: uploads.reportPath || null,
        p_demo_video_path: uploads.videoPath || null,
      });

      if (submitError) {
        throw submitError;
      }

      const draft = {
        ...form,
        team: teammates,
        teamName: form.teamName.trim(),
        studentName: user.name,
        studentId: user.id,
        collegeId: effectiveCollegeId,
        college: selectedCollege.college_name || user.college,
        projectId: project.id,
        facultyName: selectedFaculty.full_name,
        submittedInOneStep: true,
        finalSubmissionData: finalData || null,
        submittedStatus: 'submitted',
      };

      setDraftProposal(draft);
      navigate('similar');
    } catch (err) {
      // Clean up temporary uploads & incomplete pending project so user can revise & retry cleanly
      if (uploadedPaths.length > 0) {
        try {
          await removeSubmissionFiles(uploadedPaths);
        } catch {
          // Best-effort cleanup
        }
      }
      if (createdProjectId) {
        try {
          await supabase.projects.delete(createdProjectId);
        } catch {
          // Best-effort cleanup
        }
      }
      setError(err.message || 'Could not complete project submission.');
    } finally {
      setSaving(false);
      setSubmitPhase('');
    }
  }

  const requiredFields = [
    form.title,
    form.collegeId,
    form.guideId,
    form.problem,
    form.solution,
    form.features,
    form.tech,
    form.repo,
    form.demoUrl,
    form.teamName,
    form.team,
  ];
  const filledCount = requiredFields.filter((val) => String(val || '').trim().length > 0).length;
  const progressPct = Math.round((filledCount / requiredFields.length) * 100);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageBanner
        eyebrow="Single-Step Submission · Report & Demo Video Optional"
        title="Submit Project & Deployed Link"
        subtitle="Upload your proposal details, GitHub code link, and deployed live demo link right away. Both Project Report (PDF/DOCX) and Demo Video are optional right now and can be uploaded later from My Projects."
        image="/images/collaboration-studio.jpg"
        compact
      >
        <div className="rounded-xl border border-white/20 bg-white/10 p-3 backdrop-blur-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-white">
            <span>Submission Completion</span>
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

          <div>
            <label htmlFor="proposal-college" className="pv-label">
              College ({colleges.length} available) *
            </label>
            <select
              id="proposal-college"
              name="collegeId"
              value={form.collegeId}
              onChange={(event) => {
                const nextCollegeId = event.target.value;
                const matchingFaculty = faculty.filter((m) => String(m.college_id) === String(nextCollegeId));
                setForm((previous) => ({
                  ...previous,
                  collegeId: nextCollegeId,
                  guideId: matchingFaculty.some((m) => m.id === previous.guideId) ? previous.guideId : '',
                }));
              }}
              required
              disabled={loadingColleges || colleges.length === 0}
              className="pv-input"
            >
              <option value="">
                {loadingColleges ? 'Loading colleges...' : 'Select college'}
              </option>
              {colleges.map((college) => (
                <option key={college.id} value={String(college.id)}>
                  {college.college_name}
                </option>
              ))}
            </select>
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
                {(faculty.filter((m) => String(m.college_id) === String(form.collegeId)).length > 0
                  ? faculty.filter((m) => String(m.college_id) === String(form.collegeId))
                  : faculty
                ).map((member) => (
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
              placeholder="List one feature per line so ProjectVault can compare features cleanly with previous projects..."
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
            3. GitHub Source, Deliverables & Team (All-in-One)
          </h2>

          <div>
            <label htmlFor="proposal-repo" className="pv-label">GitHub Repository URL *</label>
            <input
              id="proposal-repo"
              name="repo"
              type="url"
              required
              value={form.repo}
              onChange={updateField}
              className="pv-input"
              placeholder="https://github.com/username/repository"
            />
            <p className="mt-1 text-xs text-slate-500">
              Used for live source-code &amp; feature comparison against college and worldwide GitHub projects.
            </p>
          </div>

          <section className="space-y-4 rounded-2xl border border-brand-200/80 bg-brand-50/40 p-4 sm:p-5">
            <div>
              <p className="text-sm font-extrabold text-slate-900">
                Deployed Live Link *, Demo Video (Optional) &amp; Project Report (Optional)
              </p>
              <p className="mt-0.5 text-xs leading-5 text-slate-600">
                Your Deployed Live Link is required now. Both <strong>Project Report (PDF/DOCX)</strong> and <strong>Demo Video</strong> are optional during initial submission and can be uploaded later from <strong>My Projects</strong> whenever ready. Submissions above 80% similarity (including GitHub source code) are automatically blocked.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label htmlFor="proposal-report-file" className="pv-label">
                  Project Report (Optional)
                </label>
                <input
                  id="proposal-report-file"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(event) => setReportFile(event.target.files?.[0] || null)}
                  className="pv-input bg-white p-2 text-xs"
                />
                <p className="mt-1 truncate text-xs text-slate-500">
                  {reportFile
                    ? `${reportFile.name} · ${(reportFile.size / (1024 * 1024)).toFixed(2)} MB`
                    : 'Optional now (upload later) · PDF/DOCX max 20 MB'}
                </p>
              </div>

              <div>
                <label htmlFor="proposal-video-file" className="pv-label">
                  Demo Video (Optional)
                </label>
                <input
                  id="proposal-video-file"
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v"
                  onChange={(event) => setVideoFile(event.target.files?.[0] || null)}
                  className="pv-input bg-white p-2 text-xs"
                />
                <p className="mt-1 truncate text-xs text-slate-500">
                  {videoFile
                    ? `${videoFile.name} · ${(videoFile.size / (1024 * 1024)).toFixed(1)} MB`
                    : 'Optional now (upload later) · max 500 MB'}
                </p>
              </div>

              <div>
                <label htmlFor="demoUrl" className="pv-label">
                  Live Demo Link *
                </label>
                <input
                  id="demoUrl"
                  name="demoUrl"
                  type="url"
                  required
                  value={form.demoUrl || ''}
                  onChange={updateField}
                  placeholder="https://your-demo.example"
                  className="pv-input bg-white"
                />
                <p className="mt-1 text-xs text-slate-500">Deployed app or walkthrough URL</p>
              </div>
            </div>

            {saving && (
              <div className="rounded-xl border border-brand-200 bg-white p-3" aria-live="polite">
                <div className="flex justify-between text-xs font-bold text-slate-700">
                  <span>{submitPhase || 'Submitting project…'}</span>
                  {videoProgress > 0 && <span>{videoProgress}%</span>}
                </div>
                {videoProgress > 0 && (
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all duration-300"
                      style={{ width: `${videoProgress}%` }}
                    />
                  </div>
                )}
              </div>
            )}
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
                required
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
            disabled={saving}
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
            {saving
              ? (submitPhase || 'Uploading & Checking Similarity...')
              : reportFile && videoFile
                ? 'Submit Project, Report & Video →'
                : reportFile
                  ? 'Submit Project & Report →'
                  : videoFile
                    ? 'Submit Project & Demo Video →'
                    : 'Submit Project & Live Demo Link →'}
          </button>
        </div>
      </form>
    </div>
  );
}
