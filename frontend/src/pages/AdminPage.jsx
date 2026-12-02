import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase, isApiConfigured } from '../lib/supabase.js';
import PageBanner from '../components/PageBanner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import Modal from '../components/Modal.jsx';
import DeleteProjectModal, { PROJECTS_CHANGED_EVENT } from '../components/DeleteProjectModal.jsx';
import SimilaritySummaryLine from '../components/SimilaritySummaryLine.jsx';
import FeatureComparisonPanel from '../components/FeatureComparisonPanel.jsx';
import { SearchIcon } from '../components/Icons.jsx';

const emptyStats = {
  colleges: null,
  users: null,
  projects: null,
  pending: null,
  verified: null,
  faq: null,
};

function StatCard({ label, value, detail, barClass }) {
  return (
    <article className="pv-card pv-card-interactive p-5">
      <div className={`mb-3.5 h-1.5 w-10 rounded-full ${barClass}`} />
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
        {value ?? '—'}
      </p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </article>
  );
}

export default function AdminPage({ navigate }) {
  const { user } = useAuth();

  const [collegeName, setCollegeName] = useState('');
  const [collegeBatch, setCollegeBatch] = useState('');
  const [colleges, setColleges] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [recentProjects, setRecentProjects] = useState([]);
  const [pendingFaqs, setPendingFaqs] = useState([]);
  const [stats, setStats] = useState(emptyStats);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const [savingCollege, setSavingCollege] = useState(false);

  const [facultyName, setFacultyName] = useState('');
  const [facultyEmail, setFacultyEmail] = useState('');
  const [facultyCollegeId, setFacultyCollegeId] = useState('');
  const [savingFaculty, setSavingFaculty] = useState(false);
  const [mailStatus, setMailStatus] = useState({ smtpConfigured: false, inAppInboxEnabled: true });
  const [showSmtpSetup, setShowSmtpSetup] = useState(false);
  const [smtpForm, setSmtpForm] = useState({
    host: 'smtp.gmail.com',
    port: '587',
    user: '',
    password: '',
    from: '',
    testRecipient: '',
  });
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [smtpSetupError, setSmtpSetupError] = useState('');
  const [smtpSetupMessage, setSmtpSetupMessage] = useState('');
  const [inviteResult, setInviteResult] = useState(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [mailRecipient, setMailRecipient] = useState(null);
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [sendingMail, setSendingMail] = useState(false);
  const [mailDeliveryResult, setMailDeliveryResult] = useState(null);
  const [mailModalError, setMailModalError] = useState('');
  const [faqAnswers, setFaqAnswers] = useState({});
  const [faqActionId, setFaqActionId] = useState(null);
  const [profileActionId, setProfileActionId] = useState(null);
  const [profileToDelete, setProfileToDelete] = useState(null);
  const [deletingProfile, setDeletingProfile] = useState(false);
  const [projectActionId, setProjectActionId] = useState(null);
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [similarityByProject, setSimilarityByProject] = useState({});
  const [analyzingProjectId, setAnalyzingProjectId] = useState(null);
  const [inspectingProject, setInspectingProject] = useState(null);
  const [inspectAnalysis, setInspectAnalysis] = useState(null);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCollegeId, setSelectedCollegeId] = useState('all');
  const [directoryRole, setDirectoryRole] = useState('student');
  const [directoryStatusFilter, setDirectoryStatusFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('all');

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadDashboard = useCallback(async () => {
    if (user?.role !== 'admin') {
      setLoading(false);
      return;
    }

    if (!isApiConfigured || !supabase) {
      setConnectionError(
        'The ProjectVault API is not configured. Set VITE_API_URL when deployed or start the backend locally.'
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    setConnectionError('');

    try {
      const [
        collegesResult,
        usersCountResult,
        profilesResult,
        projectsCountResult,
        pendingCountResult,
        verifiedCountResult,
        projectsResult,
        pendingFaqCountResult,
        pendingFaqsResult,
      ] = await Promise.all([
        supabase.from('colleges').select('id, college_name, created_at').order('college_name'),
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase
          .from('profiles')
          .select('id, full_name, email, role, college_id, status, email_verified_at, created_at')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase.from('projects').select('id', { count: 'exact', head: true }),
        supabase.from('projects').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('projects').select('id', { count: 'exact', head: true }).eq('status', 'verified'),
        supabase
          .from('projects')
          .select('id, title, status, team_name, student_id, report_path, demo_video_path, demo_url, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.from('faq_questions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase
          .from('faq_questions')
          .select('id, question, created_at')
          .eq('status', 'pending')
          .order('created_at', { ascending: true })
          .limit(10),
      ]);

      const failures = [
        ['colleges', collegesResult.error],
        ['user totals', usersCountResult.error],
        ['user directory', profilesResult.error],
        ['project totals', projectsCountResult.error],
        ['pending project totals', pendingCountResult.error],
        ['verified project totals', verifiedCountResult.error],
        ['recent projects', projectsResult.error],
        ['pending FAQ total', pendingFaqCountResult.error],
        ['pending FAQ questions', pendingFaqsResult.error],
      ].filter(([, queryError]) => queryError);

      const loadedColleges = collegesResult.data || [];
      setColleges(loadedColleges);
      if (loadedColleges.length === 1) {
        setFacultyCollegeId((prev) => prev || String(loadedColleges[0].id));
      }
      setProfiles(profilesResult.data || []);
      const projectRows = projectsResult.data || [];
      setRecentProjects(projectRows);
      setPendingFaqs(pendingFaqsResult.data || []);

      if (projectRows.length > 0 && supabase.proposalSimilarity?.getSummaries) {
        const { data: summaries } = await supabase.proposalSimilarity.getSummaries(
          projectRows.map((p) => p.id),
        );
        setSimilarityByProject(summaries || {});
      } else {
        setSimilarityByProject({});
      }
      setStats({
        colleges: collegesResult.error ? null : collegesResult.data?.length ?? 0,
        users: usersCountResult.error ? null : usersCountResult.count ?? 0,
        projects: projectsCountResult.error ? null : projectsCountResult.count ?? 0,
        pending: pendingCountResult.error ? null : pendingCountResult.count ?? 0,
        verified: verifiedCountResult.error ? null : verifiedCountResult.count ?? 0,
        faq: pendingFaqCountResult.error ? null : pendingFaqCountResult.count ?? 0,
      });

      if (failures.length) {
        setConnectionError(
          failures
            .map(([resource, queryError]) => `${resource}: ${queryError.message}`)
            .join(' • ')
        );
      }

      const mailStatusRes = await supabase.admin.getMailStatus();
      if (mailStatusRes?.data) {
        setMailStatus(mailStatusRes.data);
        if (mailStatusRes.data.smtpHost || mailStatusRes.data.smtpUser) {
          setSmtpForm((prev) => ({
            ...prev,
            host: mailStatusRes.data.smtpHost || prev.host,
            port: String(mailStatusRes.data.smtpPort || prev.port),
            user: mailStatusRes.data.smtpUser || prev.user,
            from: mailStatusRes.data.smtpFrom || prev.from,
          }));
        }
      }
    } catch (loadError) {
      setConnectionError(`Database request failed: ${loadError.message || 'Check the PostgreSQL API, network, and account permissions.'}`);
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const onProjectsChanged = () => {
      void loadDashboard();
    };
    window.addEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
    return () => window.removeEventListener(PROJECTS_CHANGED_EVENT, onProjectsChanged);
  }, [loadDashboard]);

  const collegeNameById = useMemo(
    () => Object.fromEntries(colleges.map((c) => [String(c.id), c.college_name])),
    [colleges],
  );

  const collegeAndSearchFiltered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return profiles.filter((profile) => {
      if (selectedCollegeId !== 'all' && String(profile.college_id) !== String(selectedCollegeId)) {
        return false;
      }
      if (!term) return true;
      const collegeNameValue = collegeNameById[String(profile.college_id)] || '';
      return [profile.full_name, profile.email, collegeNameValue]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(term));
    });
  }, [profiles, selectedCollegeId, search, collegeNameById]);

  const studentProfiles = useMemo(
    () => collegeAndSearchFiltered.filter((profile) => profile.role === 'student'),
    [collegeAndSearchFiltered],
  );

  const facultyProfiles = useMemo(
    () => collegeAndSearchFiltered.filter((profile) => profile.role === 'faculty'),
    [collegeAndSearchFiltered],
  );

  const activeDirectoryProfiles = useMemo(() => {
    const baseList = directoryRole === 'faculty' ? facultyProfiles : studentProfiles;
    if (directoryStatusFilter === 'all') return baseList;
    return baseList.filter(
      (profile) => String(profile.status || '').toLowerCase() === directoryStatusFilter.toLowerCase(),
    );
  }, [directoryRole, studentProfiles, facultyProfiles, directoryStatusFilter]);

  const pendingFacultyCount = useMemo(
    () => facultyProfiles.filter((profile) => profile.status === 'Pending').length,
    [facultyProfiles],
  );

  async function handleCreateCollege(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    const name = collegeName.trim();
    if (!name) {
      setError('Please enter a college name.');
      return;
    }
    if (!supabase || !isApiConfigured) {
      setError('The ProjectVault API is not configured.');
      return;
    }

    setSavingCollege(true);
    try {
      const { error: insertError } = await supabase
        .from('colleges')
        .insert({ college_name: name });

      if (insertError) {
        throw new Error(
          insertError.code === '23505'
            ? 'This college already exists.'
            : insertError.message
        );
      }

      setCollegeName('');
      setMessage('College created successfully.');
      await loadDashboard();
    } catch (createError) {
      setError(createError.message || 'Could not create the college.');
    } finally {
      setSavingCollege(false);
    }
  }

  async function handleImportColleges(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    const pastedNames = collegeBatch
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter(Boolean);
    if (pastedNames.some((name) => name.length > 200)) {
      setError('College names must be 200 characters or fewer.');
      return;
    }

    const names = [...new Map(pastedNames.map((name) => [name.toLowerCase(), name])).values()];

    if (names.length === 0) {
      setError('Paste at least one college name, one per line.');
      return;
    }
    if (names.length > 100) {
      setError('Import up to 100 unique college names at a time.');
      return;
    }
    if (!supabase || !isApiConfigured) {
      setError('The ProjectVault API is not configured.');
      return;
    }

    setSavingCollege(true);
    try {
      const { data: existing, error: existingError } = await supabase
        .from('colleges')
        .select('college_name');
      if (existingError) throw existingError;

      const existingNames = new Set((existing || []).map((college) => college.college_name.trim().toLowerCase()));
      const newNames = names.filter((name) => !existingNames.has(name.toLowerCase()));
      if (newNames.length === 0) {
        setMessage('All pasted college names are already registered.');
        return;
      }

      const { error: importError } = await supabase
        .from('colleges')
        .insert(newNames.map((college_name) => ({ college_name })));
      if (importError) throw importError;

      setCollegeBatch('');
      setMessage(`${newNames.length} college${newNames.length === 1 ? '' : 's'} added; ${names.length - newNames.length} duplicate${names.length - newNames.length === 1 ? '' : 's'} skipped.`);
      await loadDashboard();
    } catch (importError) {
      setError(`Could not import colleges: ${importError.message}`);
    } finally {
      setSavingCollege(false);
    }
  }

  async function handleFaqDecision(faq, decision) {
    if (!supabase || faqActionId) return;
    setError('');
    setMessage('');

    const answer = (faqAnswers[faq.id] || '').trim();
    if (decision === 'published' && answer.length < 5) {
      setError('Write an answer of at least 5 characters before publishing.');
      return;
    }

    setFaqActionId(faq.id);
    try {
      const update = decision === 'published'
        ? {
            answer,
            status: 'published',
            answered_by: user.id,
            answered_at: new Date().toISOString(),
          }
        : {
            status: 'rejected',
            answered_by: user.id,
            answered_at: new Date().toISOString(),
          };

      const { data: updatedQuestion, error: updateError } = await supabase
        .from('faq_questions')
        .update(update)
        .eq('id', faq.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (updateError) throw updateError;
      if (!updatedQuestion) throw new Error('The question changed before it could be reviewed. Refresh and try again.');
      setMessage(decision === 'published' ? 'FAQ answer published.' : 'Question rejected.');
      setFaqAnswers((previous) => {
        const next = { ...previous };
        delete next[faq.id];
        return next;
      });
      await loadDashboard();
    } catch (actionError) {
      setError(`Could not update the FAQ: ${actionError.message}`);
    } finally {
      setFaqActionId(null);
    }
  }

  async function handleFacultyApproval(profile) {
    if (!supabase || profileActionId) return;
    setError('');
    setMessage('');
    setProfileActionId(profile.id);
    try {
      const { error: approvalError } = await supabase.admin.approveFaculty(profile.id);
      if (approvalError) throw approvalError;
      setMessage(`${profile.full_name || profile.email} is now an active faculty member.`);
      await loadDashboard();
    } catch (approvalError) {
      setError(`Could not approve faculty account: ${approvalError.message}`);
    } finally {
      setProfileActionId(null);
    }
  }

  async function handleProfileStatus(profile, status) {
    if (!supabase || profileActionId) return;
    setError('');
    setMessage('');
    setProfileActionId(profile.id);
    try {
      const { error: statusError } = await supabase.admin.setProfileStatus(profile.id, status);
      if (statusError) throw statusError;
      setMessage(`${profile.full_name || profile.email} is now ${status.toLowerCase()}.`);
      await loadDashboard();
    } catch (statusError) {
      setError(`Could not update account status: ${statusError.message}`);
    } finally {
      setProfileActionId(null);
    }
  }

  async function handleConfirmDeleteProfile() {
    if (!supabase?.admin?.deleteProfile || !profileToDelete || deletingProfile) return;
    setError('');
    setMessage('');
    setDeletingProfile(true);
    try {
      const target = profileToDelete;
      const { data, error: deleteError } = await supabase.admin.deleteProfile(target.id);
      if (deleteError) throw deleteError;

      if (inviteResult?.recipientEmail?.toLowerCase() === String(target.email || '').toLowerCase()) {
        setInviteResult(null);
      }
      setProfileToDelete(null);

      const extras = [];
      if (data?.deletedProjectsCount > 0) {
        extras.push(`${data.deletedProjectsCount} project${data.deletedProjectsCount === 1 ? '' : 's'} removed`);
      }
      if (data?.reassignedProjectsCount > 0) {
        extras.push(`${data.reassignedProjectsCount} guided project${data.reassignedProjectsCount === 1 ? '' : 's'} reassigned`);
      }
      const suffix = extras.length > 0 ? ` (${extras.join(', ')})` : '';
      setMessage(`Deleted ${target.role} account ${target.full_name || target.email}${suffix}.`);
      await loadDashboard();
    } catch (deleteErr) {
      setError(`Could not delete account: ${deleteErr.message}`);
    } finally {
      setDeletingProfile(false);
    }
  }

  async function handleProjectModeration(project, status) {
    if (!supabase || projectActionId) return;
    setError('');
    setMessage('');
    setProjectActionId(project.id);
    try {
      const { error: moderationError } = await supabase.admin.moderateProject(project.id, status);
      if (moderationError) throw moderationError;
      setMessage(`Project "${project.title}" marked ${status.replaceAll('_', ' ')}.`);
      await loadDashboard();
    } catch (moderationError) {
      setError(`Could not moderate project: ${moderationError.message}`);
    } finally {
      setProjectActionId(null);
    }
  }

  async function handleCreateFaculty(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setInviteResult(null);
    setCopiedInvite(false);

    if (!supabase || !isApiConfigured) {
      setError('The ProjectVault API is not configured.');
      return;
    }

    if (!facultyName.trim() || !facultyEmail.trim() || !facultyCollegeId) {
      setError('Enter the faculty name, email, and college.');
      return;
    }

    setSavingFaculty(true);
    try {
      const { data, error: functionError } =
        await supabase.functions.invoke('create-faculty', {
          body: {
            full_name: facultyName.trim(),
            email: facultyEmail.trim().toLowerCase(),
            college_id: Number(facultyCollegeId),
          },
        });

      if (functionError) {
        let detail = functionError.message;
        const response = functionError.context;
        if (response && typeof response.json === 'function') {
          try {
            const body = await response.json();
            if (body?.error) detail = body.error;
          } catch {
            // Keep the original function error message.
          }
        }
        throw new Error(detail || 'Could not create faculty invitation.');
      }
      if (data?.error) throw new Error(data.error);

      setInviteResult(data);
      setMessage(data?.message || 'Faculty invitation created.');
      setFacultyName('');
      setFacultyEmail('');
      setFacultyCollegeId('');
      await loadDashboard();
    } catch (inviteError) {
      setError(inviteError.message || 'Could not create faculty invitation.');
    } finally {
      setSavingFaculty(false);
    }
  }

  async function handleResendFacultyInvite(profile) {
    if (!supabase || profileActionId) return;
    setError('');
    setMessage('');
    setInviteResult(null);
    setCopiedInvite(false);
    setProfileActionId(profile.id);
    try {
      const { data, error: resendError } = await supabase.admin.resendFacultyInvite(profile.id);
      if (resendError) throw resendError;
      setInviteResult(data);
      setMessage(data?.message || `Invitation link updated for ${profile.email}.`);
      document.getElementById('invite-faculty')?.scrollIntoView({ behavior: 'smooth' });
    } catch (resendErr) {
      setError(resendErr.message || 'Could not resend faculty invitation.');
    } finally {
      setProfileActionId(null);
    }
  }

  function buildReportReminderContent(profile, project = null) {
    const projectLabel = project?.title
      ? `"${project.title}"`
      : 'your submitted project';
    return {
      subject: project?.title
        ? `Reminder: Upload Your Project Report (${project.title})`
        : 'Reminder: Upload Your Project Report',
      body: `Hello ${profile?.full_name || 'Student'},\n\nThis is a reminder regarding ${projectLabel} on ProjectVault. Your project deliverables were received, and your Project Report (PDF / DOCX) is currently pending upload.\n\nPlease sign in to ProjectVault, open My Projects, and upload your Project Report (PDF or DOCX) so your submission can complete final verification.\n\nRegards,\nProjectVault Administration`,
    };
  }

  function openMailModal(profile, prefill = null) {
    setMailRecipient(profile);
    setMailSubject(prefill?.subject || '');
    setMailBody(prefill?.body || '');
    setMailDeliveryResult(null);
    setMailModalError('');
  }

  function handleRemindProjectReport(project) {
    const student = profiles.find((p) => p.id === project.student_id);
    if (!student) {
      setError(`Could not find the student account for "${project.title}".`);
      return;
    }
    openMailModal(student, buildReportReminderContent(student, project));
  }

  async function handleSendMail(event) {
    event.preventDefault();
    if (!mailRecipient || sendingMail) return;
    setMailModalError('');
    setMailDeliveryResult(null);

    if (mailSubject.trim().length < 2 || mailBody.trim().length < 2) {
      setMailModalError('Please enter both a subject and message.');
      return;
    }

    setSendingMail(true);
    try {
      const { data, error: mailErr } = await supabase.admin.sendMail({
        recipientId: mailRecipient.id,
        subject: mailSubject.trim(),
        message: mailBody.trim(),
      });
      if (mailErr) throw mailErr;
      setMailDeliveryResult(data);
      setMessage(data?.message || `Mail delivered to ${mailRecipient.email}.`);
    } catch (err) {
      setMailModalError(err.message || 'Could not send mail.');
    } finally {
      setSendingMail(false);
    }
  }

  async function handleOpenAdminSimilarity(project) {
    setInspectingProject(project);
    setInspectAnalysis(null);
    if (!supabase?.proposalSimilarity?.getProjectAnalysis) return;
    setLoadingInspect(true);
    const { data, error: simErr } = await supabase.proposalSimilarity.getProjectAnalysis(project.id);
    if (simErr) setError(simErr.message || 'Could not load similarity analysis.');
    setInspectAnalysis(data || null);
    setLoadingInspect(false);
  }

  async function handleRunAdminSimilarity(project) {
    if (!supabase?.proposalSimilarity?.analyzeProject || analyzingProjectId) return;
    setAnalyzingProjectId(project.id);
    setError('');
    const { data, error: simErr } = await supabase.proposalSimilarity.analyzeProject(project.id);
    if (simErr) {
      setError(simErr.message || 'Unable to run similarity check.');
    } else {
      if (inspectingProject?.id === project.id) {
        setInspectAnalysis({ hasCheck: true, ...data });
      }
      const { data: summaries } = await supabase.proposalSimilarity.getSummaries([project.id]);
      if (summaries?.[project.id]) {
        setSimilarityByProject((prev) => ({ ...prev, [project.id]: summaries[project.id] }));
      }
    }
    setAnalyzingProjectId(null);
  }

  function getPrimaryInviteUrl(result) {
    if (result?.inviteToken && typeof window !== 'undefined') {
      return `${window.location.origin}/#/register?invite=${encodeURIComponent(result.inviteToken)}`;
    }
    return result?.inviteUrl || result?.mobileInviteUrl || '';
  }

  async function copyInviteUrl(url) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(false);
    }
  }

  async function handleConfigureSmtp(event) {
    event.preventDefault();
    if (!supabase?.admin?.configureSmtp || savingSmtp) return;
    setSmtpSetupError('');
    setSmtpSetupMessage('');
    setSavingSmtp(true);
    try {
      const { data, error: smtpErr } = await supabase.admin.configureSmtp({
        host: smtpForm.host.trim() || 'smtp.gmail.com',
        port: Number(smtpForm.port || 587),
        user: smtpForm.user.trim(),
        password: smtpForm.password.trim(),
        from: smtpForm.from.trim() || smtpForm.user.trim(),
        testRecipient: smtpForm.testRecipient.trim(),
      });
      if (smtpErr) throw smtpErr;
      setMailStatus((prev) => ({
        ...prev,
        smtpConfigured: true,
        smtpHost: data?.smtpHost,
        smtpPort: data?.smtpPort,
        smtpUser: data?.smtpUser,
        smtpFrom: data?.smtpFrom,
      }));
      setSmtpSetupMessage(data?.message || 'Direct SMTP email enabled.');
      setSmtpForm((prev) => ({ ...prev, password: '' }));
    } catch (err) {
      setSmtpSetupError(err.message || 'Could not verify SMTP settings.');
    } finally {
      setSavingSmtp(false);
    }
  }

  if (user?.role !== 'admin') {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageBanner
          eyebrow="Restricted Access"
          title="Administration Console"
          subtitle="Available exclusively to ProjectVault administrators."
          image="/images/study-lounge.jpg"
          compact
        />
        <section className="pv-card p-6">
          <p className="text-sm text-slate-600">Only an administrator can access this page.</p>
        </section>
      </div>
    );
  }

  const showSection = (name) => activeTab === 'all' || activeTab === name;

  return (
    <div className="space-y-6">
      <PageBanner
        eyebrow="ProjectVault · Control Center"
        title="Admin Dashboard"
        subtitle={`Welcome, ${user.full_name || user.name || 'Administrator'}. Manage institutions, accounts, project moderation, and community guidance.`}
        image="/images/study-lounge.jpg"
        actions={
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="rounded-xl border border-white/25 bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/25 disabled:opacity-60"
          >
            {loading ? 'Refreshing…' : 'Refresh Dashboard'}
          </button>
        }
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-sm">
          <span
            className={`h-2 w-2 rounded-full ${
              connectionError
                ? 'bg-sand-200'
                : loading
                  ? 'animate-pulse bg-brand-200'
                  : 'bg-sage-200'
            }`}
          />
          <span>
            {!isApiConfigured
              ? 'API setup required'
              : connectionError
                ? 'Database needs attention'
                : loading
                  ? 'Checking database…'
                  : 'Database connected'}
          </span>
        </div>
      </PageBanner>

      {connectionError && (
        <section role="alert" className="pv-alert-warn p-5">
          <h2 className="font-bold">Database connection / access issue</h2>
          <p className="mt-1 text-sm leading-6">{connectionError}</p>
          {!isApiConfigured && (
            <ol className="mt-3 list-inside list-decimal space-y-1 text-sm">
              <li>Copy <code>.env.example</code> to <code>.env.local</code> in the repository root.</li>
              <li>Set <code>VITE_API_URL</code> to the public URL of your ProjectVault API.</li>
              <li>Restart the Vite server. Never put a service-role key in the frontend.</li>
            </ol>
          )}
          {isApiConfigured && (
            <p className="mt-3 text-sm">Check that the required tables and columns match the app and that the signed-in admin has the required row-level security permissions.</p>
          )}
        </section>
      )}

      {error && <p role="alert" className="pv-alert-error">{error}</p>}
      {message && <p role="status" className="pv-alert-success">{message}</p>}

      {/* Filter Tabs */}
      <div className="pv-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap gap-1.5">
          {[
            ['all', 'All Sections'],
            ['overview', 'Overview & Projects'],
            ['accounts', 'Accounts'],
            ['faq', 'FAQ Moderation'],
            ['institutions', 'Colleges & Faculty'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                activeTab === key
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => navigate('search-projects')}
          className="text-xs font-bold text-brand-700 hover:underline"
        >
          Browse Catalogue →
        </button>
      </div>

      {/* Metrics */}
      {showSection('overview') && (
        <section>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            <StatCard label="Colleges" value={stats.colleges} detail="Registered institutions" barClass="bg-sand-500" />
            <StatCard label="Accounts" value={stats.users} detail="Student and faculty profiles" barClass="bg-brand-500" />
            <StatCard label="Projects" value={stats.projects} detail="All project records" barClass="bg-brand-600" />
            <StatCard label="Needs Review" value={stats.pending} detail="Awaiting faculty review" barClass="bg-sand-600" />
            <StatCard label="Verified" value={stats.verified} detail="Completed and verified" barClass="bg-sage-600" />
            <StatCard label="FAQ Review" value={stats.faq} detail="Questions awaiting answers" barClass="bg-rose-500" />
          </div>
        </section>
      )}

      {showSection('overview') && (
        <section className="grid gap-6 xl:grid-cols-[1.25fr_.75fr]">
          <div className="pv-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Recent Projects</h2>
                <p className="mt-0.5 text-xs text-slate-500">Latest submissions and moderation actions.</p>
              </div>
              <button type="button" onClick={() => navigate('search-projects')} className="pv-btn-secondary px-3 py-1.5 text-xs">
                Open Catalogue
              </button>
            </div>
            {loading ? (
              <p className="mt-5 text-sm text-slate-500">Loading projects…</p>
            ) : recentProjects.length === 0 ? (
              <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No recent projects to show.</p>
            ) : (
              <div className="mt-4 max-h-[34rem] divide-y divide-slate-100 overflow-y-auto pr-1">
                {recentProjects.map((project) => (
                  <div key={project.id} className="space-y-2 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => navigate('project-detail', { id: project.id })}
                        className="min-w-0 flex-1 rounded-lg p-1 text-left hover:bg-slate-50"
                      >
                        <span className="block truncate text-sm font-bold text-slate-900">{project.title}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">
                          {project.created_at ? new Date(project.created_at).toLocaleDateString() : 'Date unavailable'}
                        </span>
                      </button>
                      <div className="flex flex-wrap items-center gap-2">
                        {['pending', 'approved', 'submitted', 'changes_requested'].includes(String(project.status || '').toLowerCase()) && !project.report_path && (
                          <span className="rounded-full border border-sand-200 bg-sand-50 px-2.5 py-0.5 text-[11px] font-bold text-sand-900">
                            Report Pending
                          </span>
                        )}
                        <StatusBadge status={project.status || 'unknown'} />
                        {['pending', 'approved', 'submitted', 'changes_requested'].includes(String(project.status || '').toLowerCase())
                          && !project.report_path
                          && profiles.some((p) => p.id === project.student_id) && (
                          <button
                            type="button"
                            onClick={() => handleRemindProjectReport(project)}
                            className="pv-btn-secondary border-brand-200 bg-brand-50/70 px-2.5 py-1 text-xs text-brand-800"
                          >
                            Remind Report
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setProjectToDelete(project)}
                          className="pv-btn-muted-rose px-2.5 py-1 text-xs"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <SimilaritySummaryLine
                      summary={similarityByProject[project.id]}
                      analyzing={analyzingProjectId === project.id}
                      onInspect={() => handleOpenAdminSimilarity(project)}
                      onAnalyze={() => handleRunAdminSimilarity(project)}
                    />
                    {project.status === 'pending' && (
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          disabled={projectActionId === project.id}
                          onClick={() => handleProjectModeration(project, 'approved')}
                          className="pv-btn-sage px-3 py-1.5 text-xs"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={projectActionId === project.id}
                          onClick={() => handleProjectModeration(project, 'rejected')}
                          className="pv-btn-secondary px-3 py-1.5 text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                    {project.status === 'submitted' && (
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          disabled={projectActionId === project.id}
                          onClick={() => handleProjectModeration(project, 'verified')}
                          className="pv-btn-sage px-3 py-1.5 text-xs"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          disabled={projectActionId === project.id}
                          onClick={() => handleProjectModeration(project, 'changes_requested')}
                          className="pv-btn-secondary px-3 py-1.5 text-xs"
                        >
                          Request Changes
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pv-card p-6">
            <h2 className="text-lg font-extrabold text-slate-900">Quick Actions</h2>
            <p className="mt-0.5 text-xs text-slate-500">Jump to common administrative tools.</p>
            <div className="mt-4 grid gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('all');
                  setTimeout(() => document.getElementById('create-college')?.scrollIntoView({ behavior: 'smooth' }), 50);
                }}
                className="flex items-center justify-between rounded-xl border border-sand-200 bg-sand-50 p-4 text-left font-bold text-sand-900 hover:bg-sand-100"
              >
                <span>
                  <span className="block text-sm">Add a College</span>
                  <span className="mt-0.5 block text-xs font-medium text-sand-700">Register a participating institution</span>
                </span>
                <span aria-hidden="true">＋</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('all');
                  setTimeout(() => document.getElementById('invite-faculty')?.scrollIntoView({ behavior: 'smooth' }), 50);
                }}
                className="flex items-center justify-between rounded-xl border border-brand-200 bg-brand-50 p-4 text-left font-bold text-brand-900 hover:bg-brand-100"
              >
                <span>
                  <span className="block text-sm">Invite Faculty</span>
                  <span className="mt-0.5 block text-xs font-medium text-brand-700">Send an official invitation</span>
                </span>
                <span aria-hidden="true">＋</span>
              </button>
            </div>
            <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Registered Colleges</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{stats.colleges ?? '—'}</p>
              <p className="text-xs text-slate-500">Available for student & faculty registration</p>
            </div>
          </div>
        </section>
      )}

      {showSection('accounts') && (
        <section className="pv-card space-y-5 p-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Accounts Directory</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Select a college and switch between Student and Faculty directories to inspect emails, verification tags, and suspend/reactivate accounts.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDirectoryRole('student');
                  if (directoryStatusFilter === 'Pending') setDirectoryStatusFilter('all');
                }}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-all ${
                  directoryRole === 'student'
                    ? 'border-brand-500 bg-brand-600 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-brand-50 hover:text-brand-800'
                }`}
              >
                <span>Students</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                    directoryRole === 'student' ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  {studentProfiles.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDirectoryRole('faculty')}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-all ${
                  directoryRole === 'faculty'
                    ? 'border-brand-500 bg-brand-600 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-brand-50 hover:text-brand-800'
                }`}
              >
                <span>Faculty</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                    directoryRole === 'faculty' ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  {facultyProfiles.length}
                </span>
                {pendingFacultyCount > 0 && (
                  <span className="rounded-full bg-sand-100 px-2 py-0.5 text-[10px] font-extrabold text-sand-900">
                    {pendingFacultyCount} pending
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* College selector, search, and status tags */}
          <div className="grid gap-3 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)_auto]">
            <label>
              <span className="pv-label">Select College</span>
              <select
                aria-label="Filter accounts by college"
                value={selectedCollegeId}
                onChange={(event) => setSelectedCollegeId(event.target.value)}
                className="pv-input"
              >
                <option value="all">All Colleges ({colleges.length})</option>
                {colleges.map((college) => (
                  <option key={college.id} value={String(college.id)}>
                    {college.college_name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="pv-label">
                Search {directoryRole === 'faculty' ? 'Faculty' : 'Students'}
              </span>
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={`Search ${directoryRole === 'faculty' ? 'faculty' : 'student'} name or email`}
                  className="pv-input pl-10"
                />
              </div>
            </label>

            <div className="flex flex-col justify-end">
              <span className="pv-label">Status Filter</span>
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
                {[
                  'all',
                  'Active',
                  'Suspended',
                  ...(directoryRole === 'faculty' ? ['Pending'] : []),
                ].map((statusOption) => (
                  <button
                    key={statusOption}
                    type="button"
                    onClick={() => setDirectoryStatusFilter(statusOption)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                      directoryStatusFilter === statusOption
                        ? 'bg-white text-brand-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {statusOption === 'all' ? 'All' : statusOption}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading {directoryRole === 'faculty' ? 'faculty' : 'student'} accounts…</p>
          ) : activeDirectoryProfiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-sm text-slate-600">
              No {directoryRole === 'faculty' ? 'faculty' : 'student'} accounts found
              {selectedCollegeId !== 'all' ? ` for ${collegeNameById[selectedCollegeId] || 'the selected college'}` : ''}
              {directoryStatusFilter !== 'all' ? ` with status "${directoryStatusFilter}"` : ''}.
            </div>
          ) : (
            <>
              {/* Mobile card layout for Accounts Directory */}
              <div className="space-y-3 md:hidden">
                {activeDirectoryProfiles.map((profile) => {
                  const collegeLabel = collegeNameById[String(profile.college_id)] || (profile.college_id ? `College #${profile.college_id}` : '—');
                  return (
                    <article key={profile.id} className="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-bold text-slate-900">{profile.full_name || 'Unnamed account'}</h3>
                          {profile.email ? (
                            <a href={`mailto:${profile.email}`} className="block truncate text-xs font-medium text-brand-700 hover:underline">
                              {profile.email}
                            </a>
                          ) : null}
                          <p className="mt-1 text-xs text-slate-600">{collegeLabel}</p>
                        </div>
                        <StatusBadge status={profile.status || 'unknown'} />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            profile.email_verified_at
                              ? 'border-sage-200 bg-sage-50 text-sage-800'
                              : 'border-sand-200 bg-sand-50 text-sand-800'
                          }`}
                        >
                          {profile.email_verified_at ? 'Email verified' : 'Email unverified'}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Joined {profile.created_at ? new Date(profile.created_at).toLocaleDateString() : '—'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 border-t border-slate-200/70 pt-3">
                        <button
                          type="button"
                          onClick={() => openMailModal(profile)}
                          className="pv-btn-secondary px-3 py-1.5 text-xs"
                        >
                          Send Mail
                        </button>
                        {profile.role === 'faculty' && profile.status === 'Pending' && !profile.email_verified_at && (
                          <button
                            type="button"
                            disabled={profileActionId === profile.id}
                            onClick={() => handleResendFacultyInvite(profile)}
                            className="pv-btn-secondary border-brand-200 bg-brand-50/70 px-3 py-1.5 text-xs text-brand-800"
                          >
                            {profileActionId === profile.id ? 'Sending…' : 'Resend Invite'}
                          </button>
                        )}
                        {profile.role === 'faculty' && profile.status === 'Pending' && profile.email_verified_at ? (
                          <button
                            type="button"
                            disabled={profileActionId === profile.id}
                            onClick={() => handleFacultyApproval(profile)}
                            className="pv-btn-sage px-3 py-1.5 text-xs"
                          >
                            {profileActionId === profile.id ? 'Saving…' : 'Approve Faculty'}
                          </button>
                        ) : ['student', 'faculty'].includes(profile.role) && ['Active', 'Suspended'].includes(profile.status) ? (
                          <button
                            type="button"
                            disabled={profileActionId === profile.id}
                            onClick={() => handleProfileStatus(profile, profile.status === 'Active' ? 'Suspended' : 'Active')}
                            className={`${
                              profile.status === 'Active' ? 'pv-btn-muted-rose' : 'pv-btn-sage'
                            } px-3 py-1.5 text-xs`}
                          >
                            {profileActionId === profile.id
                              ? 'Saving…'
                              : profile.status === 'Active'
                                ? 'Suspend'
                                : 'Reactivate'}
                          </button>
                        ) : null}
                        {profile.id !== user?.id && ['student', 'faculty'].includes(profile.role) && (
                          <button
                            type="button"
                            disabled={profileActionId === profile.id || deletingProfile}
                            onClick={() => setProfileToDelete(profile)}
                            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 pr-4">{directoryRole === 'faculty' ? 'Faculty Name' : 'Student Name'}</th>
                      <th className="py-3 pr-4">Email</th>
                      <th className="py-3 pr-4">College</th>
                      <th className="py-3 pr-4">Account & Email Tags</th>
                      <th className="py-3 pr-4">Joined</th>
                      <th className="py-3">Access Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeDirectoryProfiles.map((profile) => {
                      const collegeLabel = collegeNameById[String(profile.college_id)] || (profile.college_id ? `College #${profile.college_id}` : '—');
                      return (
                        <tr key={profile.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 pr-4 font-bold text-slate-900">
                            {profile.full_name || 'Unnamed account'}
                          </td>
                          <td className="py-3.5 pr-4">
                            {profile.email ? (
                              <a
                                href={`mailto:${profile.email}`}
                                className="font-medium text-brand-700 hover:underline"
                              >
                                {profile.email}
                              </a>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3.5 pr-4 text-xs font-semibold text-slate-700">
                            {collegeLabel}
                          </td>
                          <td className="py-3.5 pr-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge status={profile.status || 'unknown'} />
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                  profile.email_verified_at
                                    ? 'border-sage-200 bg-sage-50 text-sage-800'
                                    : 'border-sand-200 bg-sand-50 text-sand-800'
                                }`}
                              >
                                {profile.email_verified_at ? 'Email verified' : 'Email unverified'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-500">
                            {profile.created_at ? new Date(profile.created_at).toLocaleDateString() : '—'}
                          </td>
                          <td className="py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openMailModal(profile)}
                                className="pv-btn-secondary whitespace-nowrap px-3 py-1.5 text-xs"
                              >
                                Send Mail
                              </button>

                              {profile.role === 'faculty' && profile.status === 'Pending' && !profile.email_verified_at && (
                                <button
                                  type="button"
                                  disabled={profileActionId === profile.id}
                                  onClick={() => handleResendFacultyInvite(profile)}
                                  className="pv-btn-secondary whitespace-nowrap border-brand-200 bg-brand-50/70 px-3 py-1.5 text-xs text-brand-800"
                                >
                                  {profileActionId === profile.id ? 'Sending…' : 'Resend Invite'}
                                </button>
                              )}

                              {profile.role === 'faculty' && profile.status === 'Pending' && profile.email_verified_at ? (
                                <button
                                  type="button"
                                  disabled={profileActionId === profile.id}
                                  onClick={() => handleFacultyApproval(profile)}
                                  className="pv-btn-sage whitespace-nowrap px-3 py-1.5 text-xs"
                                >
                                  {profileActionId === profile.id ? 'Saving…' : 'Approve Faculty'}
                                </button>
                              ) : ['student', 'faculty'].includes(profile.role) && ['Active', 'Suspended'].includes(profile.status) ? (
                                <button
                                  type="button"
                                  disabled={profileActionId === profile.id}
                                  onClick={() => handleProfileStatus(profile, profile.status === 'Active' ? 'Suspended' : 'Active')}
                                  className={`${
                                    profile.status === 'Active' ? 'pv-btn-muted-rose' : 'pv-btn-sage'
                                  } whitespace-nowrap px-3 py-1.5 text-xs`}
                                >
                                  {profileActionId === profile.id
                                    ? 'Saving…'
                                    : profile.status === 'Active'
                                      ? 'Suspend'
                                      : 'Reactivate'}
                                </button>
                              ) : null}

                              {profile.id !== user?.id && ['student', 'faculty'].includes(profile.role) && (
                                <button
                                  type="button"
                                  disabled={profileActionId === profile.id || deletingProfile}
                                  onClick={() => setProfileToDelete(profile)}
                                  className="whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {showSection('faq') && (
        <section id="faq-review" className="pv-card scroll-mt-24 p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">FAQ Moderation</h2>
              <p className="mt-0.5 text-xs text-slate-500">Answer community questions to publish them publicly, or decline them.</p>
            </div>
            <button type="button" onClick={() => navigate('faq')} className="text-xs font-bold text-brand-700 hover:underline">
              View Public FAQ →
            </button>
          </div>
          {loading ? (
            <p className="mt-5 text-sm text-slate-500">Loading questions…</p>
          ) : pendingFaqs.length === 0 ? (
            <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No questions are waiting for review.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {pendingFaqs.map((faq) => (
                <article key={faq.id} className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <p className="font-bold text-slate-900">{faq.question}</p>
                    <time className="text-xs text-slate-500">{faq.created_at ? new Date(faq.created_at).toLocaleDateString() : ''}</time>
                  </div>
                  <label className="mt-3 block">
                    <span className="pv-label">Answer to publish</span>
                    <textarea
                      rows={3}
                      maxLength={3000}
                      value={faqAnswers[faq.id] || ''}
                      onChange={(event) => setFaqAnswers((previous) => ({ ...previous, [faq.id]: event.target.value }))}
                      placeholder="Write a helpful official answer…"
                      className="pv-input bg-white"
                    />
                  </label>
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={faqActionId === faq.id}
                      onClick={() => handleFaqDecision(faq, 'rejected')}
                      className="pv-btn-secondary px-3 py-1.5 text-xs"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={faqActionId === faq.id}
                      onClick={() => handleFaqDecision(faq, 'published')}
                      className="pv-btn-primary px-4 py-1.5 text-xs"
                    >
                      {faqActionId === faq.id ? 'Saving…' : 'Answer & Publish'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {showSection('institutions') && (
        <section className="grid gap-6 lg:grid-cols-2">
          <section id="create-college" className="pv-card scroll-mt-24 p-6">
            <h2 className="text-lg font-extrabold text-slate-900">Create College</h2>
            <p className="mt-0.5 text-xs text-slate-500">College names must be unique across ProjectVault.</p>
            <form onSubmit={handleCreateCollege} className="mt-4 flex flex-col gap-3 sm:flex-row">
              <label className="min-w-0 flex-1">
                <span className="sr-only">College name</span>
                <input
                  value={collegeName}
                  onChange={(event) => setCollegeName(event.target.value)}
                  placeholder="Enter college name"
                  maxLength={200}
                  required
                  className="pv-input"
                />
              </label>
              <button type="submit" disabled={savingCollege || loading} className="pv-btn-primary">
                {savingCollege ? 'Creating…' : 'Add College'}
              </button>
            </form>
            <form onSubmit={handleImportColleges} className="mt-5 border-t border-slate-100 pt-5">
              <label className="block">
                <span className="pv-label">Batch import (up to 100 names, one per line)</span>
                <textarea
                  value={collegeBatch}
                  onChange={(event) => setCollegeBatch(event.target.value)}
                  rows={4}
                  maxLength={24000}
                  placeholder="Paste verified college names here, one per line"
                  className="pv-input"
                />
              </label>
              <button type="submit" disabled={savingCollege || loading} className="pv-btn-secondary mt-3">
                {savingCollege ? 'Adding colleges…' : 'Add College List'}
              </button>
            </form>
            <div className="mt-5 max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-100 px-3">
              {colleges.map((college) => (
                <div key={college.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-sand-100 text-xs font-bold text-sand-900">
                    {college.college_name?.charAt(0).toUpperCase() || 'C'}
                  </span>
                  <span className="min-w-0 truncate text-sm font-medium text-slate-800">{college.college_name}</span>
                </div>
              ))}
              {!loading && colleges.length === 0 && <p className="py-3 text-sm text-slate-500">No colleges have been created yet.</p>}
            </div>
          </section>

          <section id="invite-faculty" className="pv-card scroll-mt-24 p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Invite Faculty</h2>
                <p className="mt-0.5 text-xs text-slate-500">Send an institutional invitation and assign a college.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    mailStatus.smtpConfigured
                      ? 'border-sage-200 bg-sage-50 text-sage-800'
                      : 'border-brand-200 bg-brand-50 text-brand-800'
                  }`}
                >
                  {mailStatus.smtpConfigured
                    ? `SMTP Active (${mailStatus.smtpUser || 'Connected'})`
                    : 'Direct Mail Not Connected'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowSmtpSetup((prev) => !prev)}
                  className="pv-btn-secondary px-2.5 py-1 text-[11px]"
                >
                  {showSmtpSetup ? 'Hide Mail Setup' : mailStatus.smtpConfigured ? 'SMTP Settings' : 'Enable Direct Email'}
                </button>
              </div>
            </div>

            {showSmtpSetup && (
              <form
                onSubmit={handleConfigureSmtp}
                className="mt-4 space-y-3 rounded-2xl border border-brand-200/80 bg-brand-50/40 p-4 text-xs"
              >
                <div>
                  <p className="font-extrabold text-slate-900">Direct Email Setup (Gmail / SMTP)</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-slate-600">
                    To send emails directly from ProjectVault without opening Gmail manually, enter your Gmail address and a 16-character Google App Password (Google Account → Security → 2-Step Verification → App passwords).
                  </p>
                </div>

                {smtpSetupError && <p role="alert" className="pv-alert-error">{smtpSetupError}</p>}
                {smtpSetupMessage && <p role="status" className="pv-alert-success">{smtpSetupMessage}</p>}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="smtp-host" className="pv-label">SMTP Host</label>
                    <input
                      id="smtp-host"
                      required
                      value={smtpForm.host}
                      onChange={(e) => setSmtpForm((prev) => ({ ...prev, host: e.target.value }))}
                      placeholder="smtp.gmail.com"
                      className="pv-input bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="smtp-port" className="pv-label">Port</label>
                    <input
                      id="smtp-port"
                      type="number"
                      required
                      value={smtpForm.port}
                      onChange={(e) => setSmtpForm((prev) => ({ ...prev, port: e.target.value }))}
                      placeholder="587"
                      className="pv-input bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="smtp-user" className="pv-label">Gmail / SMTP Email</label>
                    <input
                      id="smtp-user"
                      type="email"
                      required
                      value={smtpForm.user}
                      onChange={(e) => setSmtpForm((prev) => ({ ...prev, user: e.target.value }))}
                      placeholder="you@gmail.com"
                      className="pv-input bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="smtp-pass" className="pv-label">App Password</label>
                    <input
                      id="smtp-pass"
                      type="password"
                      required={!mailStatus.smtpConfigured}
                      value={smtpForm.password}
                      onChange={(e) => setSmtpForm((prev) => ({ ...prev, password: e.target.value }))}
                      placeholder="16-char Google App Password"
                      className="pv-input bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="smtp-from" className="pv-label">From Name / Address</label>
                    <input
                      id="smtp-from"
                      value={smtpForm.from}
                      onChange={(e) => setSmtpForm((prev) => ({ ...prev, from: e.target.value }))}
                      placeholder="ProjectVault <you@gmail.com>"
                      className="pv-input bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="smtp-test" className="pv-label">Send Test Email To (Optional)</label>
                    <input
                      id="smtp-test"
                      type="email"
                      value={smtpForm.testRecipient}
                      onChange={(e) => setSmtpForm((prev) => ({ ...prev, testRecipient: e.target.value }))}
                      placeholder="test@gmail.com"
                      className="pv-input bg-white text-xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button type="submit" disabled={savingSmtp} className="pv-btn-primary px-4 py-2 text-xs">
                    {savingSmtp ? 'Verifying & Saving…' : 'Verify & Enable Direct Email'}
                  </button>
                </div>
              </form>
            )}

            <form onSubmit={handleCreateFaculty} className="mt-4 space-y-4">
              <div>
                <label htmlFor="faculty-name" className="pv-label">Full name</label>
                <input
                  id="faculty-name"
                  value={facultyName}
                  onChange={(event) => setFacultyName(event.target.value)}
                  maxLength={120}
                  autoComplete="name"
                  required
                  placeholder="Faculty full name"
                  className="pv-input"
                />
              </div>
              <div>
                <label htmlFor="faculty-email" className="pv-label">Email</label>
                <input
                  id="faculty-email"
                  type="email"
                  value={facultyEmail}
                  onChange={(event) => setFacultyEmail(event.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  required
                  placeholder="faculty@example.edu"
                  className="pv-input"
                />
              </div>
              <div>
                <label htmlFor="faculty-college" className="pv-label">College</label>
                <select
                  id="faculty-college"
                  value={facultyCollegeId}
                  onChange={(event) => setFacultyCollegeId(event.target.value)}
                  required
                  disabled={loading || colleges.length === 0}
                  className="pv-input disabled:bg-slate-100"
                >
                  <option value="">{loading ? 'Loading colleges…' : 'Select a college'}</option>
                  {colleges.map((college) => <option key={college.id} value={college.id}>{college.college_name}</option>)}
                </select>
              </div>
              <button
                type="submit"
                disabled={savingFaculty || loading || colleges.length === 0}
                className="pv-btn-primary w-full py-3"
              >
                {savingFaculty ? 'Sending invitation…' : 'Send Faculty Invitation'}
              </button>
            </form>

            {inviteResult && (() => {
              const primaryInviteUrl = getPrimaryInviteUrl(inviteResult);
              const hasMobileVariant = Boolean(
                inviteResult.mobileInviteUrl
                && inviteResult.mobileInviteUrl !== primaryInviteUrl,
              );
              return (
                <div className="mt-5 space-y-3 rounded-2xl border border-brand-200 bg-brand-50/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-brand-800">
                      Invitation Ready · {inviteResult.recipientEmail}
                    </p>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        inviteResult.emailSent
                          ? 'border-sage-200 bg-sage-50 text-sage-800'
                          : 'border-brand-200 bg-white text-brand-800'
                      }`}
                    >
                      {inviteResult.emailSent ? 'SMTP Email Sent ✓' : 'Link Ready · Webmail / Direct'}
                    </span>
                  </div>

                  {!inviteResult.emailSent && inviteResult.mailError && (
                    <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-800">
                      SMTP send failed: {inviteResult.mailError}
                    </p>
                  )}

                  {!inviteResult.emailSent && !inviteResult.mailError && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200/80 bg-white/80 px-3 py-2 text-xs text-slate-600">
                      <span>
                        Direct Gmail/SMTP isn&apos;t connected yet — open or copy the working invite link below, or connect Gmail once to email automatically.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSmtpSetup(true);
                          window.setTimeout(() => document.getElementById('smtp-user')?.focus(), 60);
                        }}
                        className="font-bold text-brand-700 hover:underline"
                      >
                        Enable Direct Email →
                      </button>
                    </div>
                  )}

                  {primaryInviteUrl && (
                    <div className="space-y-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          readOnly
                          value={primaryInviteUrl}
                          aria-label="Faculty invitation link"
                          onFocus={(e) => e.target.select()}
                          className="pv-input flex-1 bg-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => copyInviteUrl(primaryInviteUrl)}
                          className="pv-btn-secondary whitespace-nowrap px-3.5 py-2 text-xs"
                        >
                          {copiedInvite ? 'Copied ✓' : 'Copy Link'}
                        </button>
                        <a
                          href={primaryInviteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="pv-btn-primary whitespace-nowrap px-3.5 py-2 text-xs text-center"
                        >
                          Open Invite Link ↗
                        </a>
                      </div>

                      {hasMobileVariant && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2 text-[11px] text-slate-600">
                          <span className="truncate">
                            Same Wi-Fi mobile link: <code className="text-slate-800">{inviteResult.mobileInviteUrl}</code>
                          </span>
                          <button
                            type="button"
                            onClick={() => copyInviteUrl(inviteResult.mobileInviteUrl)}
                            className="font-bold text-brand-700 hover:underline"
                          >
                            Copy Wi-Fi Link
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {inviteResult.gmailComposeUrl && (
                      <a
                        href={inviteResult.gmailComposeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pv-btn-secondary px-3.5 py-2 text-xs"
                      >
                        Send via Gmail ↗
                      </a>
                    )}
                    {inviteResult.mailtoUrl && (
                      <a
                        href={inviteResult.mailtoUrl}
                        className="pv-btn-secondary px-3.5 py-2 text-xs"
                      >
                        Open Mail App ↗
                      </a>
                    )}
                  </div>
                </div>
              );
            })()}
          </section>
        </section>
      )}
      <DeleteProjectModal
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onDeleted={(deleted) => {
          setMessage(`Project "${deleted.title}" was deleted across all dashboards.`);
          void loadDashboard();
        }}
      />

      <Modal
        open={Boolean(inspectingProject)}
        title={inspectingProject ? `Similarity & Features · ${inspectingProject.title}` : 'Similarity & Features'}
        onClose={() => {
          setInspectingProject(null);
          setInspectAnalysis(null);
        }}
      >
        {inspectingProject && (
          <div className="space-y-4">
            {loadingInspect ? (
              <p className="text-sm text-slate-500">Loading GitHub source code &amp; feature comparison…</p>
            ) : (
              <FeatureComparisonPanel
                analysis={inspectAnalysis}
                projectTitle={inspectingProject.title}
                onAnalyze={() => handleRunAdminSimilarity(inspectingProject)}
                analyzing={analyzingProjectId === inspectingProject.id}
              />
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => {
                  const target = inspectingProject;
                  setInspectingProject(null);
                  navigate('project-detail', { id: target.id });
                }}
                className="pv-btn-secondary text-xs"
              >
                Open Full Project Details →
              </button>
              <button
                type="button"
                onClick={() => {
                  setInspectingProject(null);
                  setInspectAnalysis(null);
                }}
                className="pv-btn-primary text-xs"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(mailRecipient)}
        title={mailRecipient ? `Send Mail to ${mailRecipient.full_name || mailRecipient.email}` : 'Send Mail'}
        onClose={() => {
          if (!sendingMail) {
            setMailRecipient(null);
            setMailDeliveryResult(null);
            setMailModalError('');
          }
        }}
      >
        {mailRecipient && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
              <p className="font-bold text-slate-900">
                {mailRecipient.full_name || 'Account'} ({mailRecipient.role})
              </p>
              <p className="mt-0.5 text-slate-600">{mailRecipient.email}</p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(() => {
                const pendingReportProject = recentProjects.find(
                  (proj) => proj.student_id === mailRecipient.id
                    && !proj.report_path
                    && ['pending', 'approved', 'submitted', 'changes_requested'].includes(String(proj.status || '').toLowerCase()),
                ) || recentProjects.find((proj) => proj.student_id === mailRecipient.id) || null;
                const reportReminder = buildReportReminderContent(mailRecipient, pendingReportProject);
                return [
                  [
                    'Account Status Notice',
                    'Account Status Notice',
                    `Hello ${mailRecipient.full_name || ''},\n\nThis is an official update regarding your ProjectVault ${mailRecipient.role} account.\n\nPlease sign in to your ProjectVault dashboard to review the latest updates.\n\nRegards,\nProjectVault Administration`,
                  ],
                  [
                    'Proposal / Verification Update',
                    'Proposal / Verification Update',
                    `Hello ${mailRecipient.full_name || ''},\n\nPlease check your ProjectVault workspace for pending proposal or verification actions.\n\nRegards,\nProjectVault Administration`,
                  ],
                  [
                    'Remind Upload Project Report',
                    reportReminder.subject,
                    reportReminder.body,
                  ],
                ];
              })().map(([label, tplSubject, tplBody]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setMailSubject(tplSubject);
                    setMailBody(tplBody);
                  }}
                  className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-[11px] font-semibold text-brand-800 hover:bg-brand-100"
                >
                  Use: {label}
                </button>
              ))}
            </div>

            {mailModalError && (
              <p role="alert" className="pv-alert-error">
                {mailModalError}
              </p>
            )}

            {mailDeliveryResult && (
              <div className="space-y-3 rounded-xl border border-sage-200 bg-sage-50/70 p-4 text-xs text-sage-900">
                <p className="font-bold">{mailDeliveryResult.message}</p>
                <div className="flex flex-wrap gap-2">
                  {mailDeliveryResult.gmailComposeUrl && (
                    <a
                      href={mailDeliveryResult.gmailComposeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pv-btn-primary px-3 py-1.5 text-xs"
                    >
                      Open in Gmail ↗
                    </a>
                  )}
                  {mailDeliveryResult.mailtoUrl && (
                    <a
                      href={mailDeliveryResult.mailtoUrl}
                      className="pv-btn-secondary px-3 py-1.5 text-xs"
                    >
                      Open Mail App ↗
                    </a>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSendMail} className="space-y-3.5">
              <div>
                <label htmlFor="admin-mail-subject" className="pv-label">Subject</label>
                <input
                  id="admin-mail-subject"
                  required
                  maxLength={200}
                  value={mailSubject}
                  onChange={(event) => setMailSubject(event.target.value)}
                  placeholder="Enter email subject"
                  className="pv-input"
                />
              </div>

              <div>
                <label htmlFor="admin-mail-body" className="pv-label">Message</label>
                <textarea
                  id="admin-mail-body"
                  required
                  rows={5}
                  maxLength={5000}
                  value={mailBody}
                  onChange={(event) => setMailBody(event.target.value)}
                  placeholder="Write your message to this user..."
                  className="pv-input"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={sendingMail}
                  onClick={() => setMailRecipient(null)}
                  className="pv-btn-secondary"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={sendingMail}
                  className="pv-btn-primary"
                >
                  {sendingMail ? 'Sending…' : 'Send Mail & Deliver to Inbox'}
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>
      <Modal
        open={Boolean(profileToDelete)}
        title={profileToDelete ? `Delete ${profileToDelete.role === 'faculty' ? 'Faculty' : 'Student'} Account` : 'Delete Account'}
        onClose={() => {
          if (!deletingProfile) setProfileToDelete(null);
        }}
      >
        {profileToDelete && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 text-xs leading-5 text-rose-900">
              <p className="font-extrabold">
                Permanently delete {profileToDelete.full_name || 'this user'} ({profileToDelete.email})?
              </p>
              <p className="mt-1.5">
                {profileToDelete.role === 'faculty'
                  ? 'This will remove the faculty account, invitation tokens, reviews, and sign-in credentials. Any student projects assigned to them will be preserved and reassigned to another active faculty guide or administrator.'
                  : 'This will remove the student account, sign-in credentials, and any projects or uploaded deliverable files they submitted.'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-700 space-y-1">
              <p><span className="font-bold text-slate-900">Role:</span> {profileToDelete.role}</p>
              <p><span className="font-bold text-slate-900">Status:</span> {profileToDelete.status}</p>
              <p><span className="font-bold text-slate-900">College:</span> {collegeNameById[String(profileToDelete.college_id)] || '—'}</p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={deletingProfile}
                onClick={() => setProfileToDelete(null)}
                className="pv-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingProfile}
                onClick={handleConfirmDeleteProfile}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
              >
                {deletingProfile ? 'Deleting Account…' : 'Confirm Permanent Delete'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
