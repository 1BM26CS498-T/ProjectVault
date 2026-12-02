import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { removeSubmissionFiles, uploadSubmissionFiles } from '../lib/projectFiles.js';
import PageBanner from '../components/PageBanner.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import FeatureComparisonPanel from '../components/FeatureComparisonPanel.jsx';
import { CheckBadgeIcon, FolderIcon, GlobeIcon, ShieldIcon } from '../components/Icons.jsx';

const SCOPE_META = [
  {
    stateKey: 'insideCollege',
    typeKey: 'inside_college',
    title: 'Inside College Projects',
    subtitle: 'Projects submitted inside your own college',
    Icon: FolderIcon,
  },
  {
    stateKey: 'outsideCollege',
    typeKey: 'outside_college',
    title: 'Outside College Projects',
    subtitle: 'Projects from other participating colleges',
    Icon: ShieldIcon,
  },
  {
    stateKey: 'worldwide',
    typeKey: 'worldwide',
    title: 'Worldwide Projects',
    subtitle: 'Global GitHub repositories & online references',
    Icon: GlobeIcon,
  },
];

function scoreTone(score) {
  if (score > 80) {
    return {
      pill: 'border-rose-200 bg-rose-50 text-rose-800',
      bar: 'bg-rose-500',
    };
  }
  if (score >= 70) {
    return {
      pill: 'border-sand-200 bg-sand-50 text-sand-800',
      bar: 'bg-sand-500',
    };
  }
  if (score >= 10) {
    return {
      pill: 'border-brand-200 bg-brand-50 text-brand-800',
      bar: 'bg-brand-600',
    };
  }
  return {
    pill: 'border-sage-200 bg-sage-50 text-sage-800',
    bar: 'bg-sage-600',
  };
}

function scopeBadgeLabel(match) {
  if (match.sourceType === 'inside_college') return 'Inside Your College';
  if (match.sourceType === 'outside_college') {
    return match.college ? `Other College · ${match.college}` : 'Outside College';
  }
  return match.origin ? `Worldwide · ${match.origin}` : 'Worldwide Project';
}

export default function SimilarCheckPage({ draftProposal, setDraftProposal, navigate }) {
  const { user } = useAuth();
  const [externalProjects, setExternalProjects] = useState([]);
  const [externalUrl, setExternalUrl] = useState('');
  const [externalError, setExternalError] = useState('');
  const [savingExternal, setSavingExternal] = useState(false);
  const [loadingRefs, setLoadingRefs] = useState(true);

  const [confirmed, setConfirmed] = useState(false);
  const [results, setResults] = useState([]);
  const [analysisData, setAnalysisData] = useState(null);
  const [scopes, setScopes] = useState(null);
  const [overallSimilarity, setOverallSimilarity] = useState(0);
  const [submissionBlocked, setSubmissionBlocked] = useState(false);
  const [activeScopeFilter, setActiveScopeFilter] = useState('all');

  const [checkingSimilarity, setCheckingSimilarity] = useState(false);
  const [similarityError, setSimilarityError] = useState('');
  const [similarityChecked, setSimilarityChecked] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState('');
  const [videoProgress, setVideoProgress] = useState(0);
  const [submitError, setSubmitError] = useState('');
  const [submittedResult, setSubmittedResult] = useState(() => draftProposal?.finalSubmissionData || null);
  const [notifyingFaculty, setNotifyingFaculty] = useState(false);
  const [notifyFeedback, setNotifyFeedback] = useState('');

  const isSubmitted = Boolean(submittedResult || draftProposal?.submittedStatus === 'submitted');

  const loadExternalReferences = useCallback(async () => {
    setLoadingRefs(true);
    if (!supabase) {
      setLoadingRefs(false);
      return;
    }

    const externalResult = await supabase.externalProjects.list();
    if (externalResult.error) {
      setExternalError(`Saved online references could not be loaded: ${externalResult.error.message}`);
      setExternalProjects([]);
    } else {
      setExternalProjects(externalResult.data || []);
    }
    setLoadingRefs(false);
  }, []);

  const checkProposalSimilarity = useCallback(async () => {
    if (!draftProposal || !supabase) return;

    setCheckingSimilarity(true);
    setSimilarityError('');
    setSimilarityChecked(false);
    setConfirmed(false);

    try {
      const proposal = {
        projectId: draftProposal.projectId,
        college_id: draftProposal.collegeId,
        title: draftProposal.title,
        description: [draftProposal.problem, draftProposal.solution].filter(Boolean).join(' '),
        features: draftProposal.features,
        technologies: (draftProposal.tech || '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        domain: draftProposal.domain,
        github_url: draftProposal.github_url || draftProposal.githubUrl || draftProposal.repo || '',
      };

      const { data, error: simError } = await supabase.proposalSimilarity.check(proposal);
      if (simError) throw simError;

      setAnalysisData(data || null);
      setScopes(data?.scopes || null);
      setOverallSimilarity(data?.overallSimilarity ?? 0);
      setSubmissionBlocked(Boolean(data?.submissionBlocked));
      setResults(
        (data?.matches || []).map((match, index) => ({
          id: `${match.sourceType}-${match.sourceId || match.sourceUrl || match.sourceTitle}-${index}`,
          title: match.sourceTitle,
          score: match.similarityPercentage,
          textScore: match.textSimilarityPercentage ?? null,
          sourceType: match.sourceType,
          origin: match.origin,
          source_url: match.sourceUrl,
          college: match.college,
          stars: match.stars,
          language: match.language,
          description: match.description,
          sharedKeywords: match.sharedKeywords || [],
          codeComparison: match.codeComparison || null,
          featureComparison: match.featureComparison || null,
        }))
      );
      setSimilarityChecked(true);
    } catch (err) {
      setSimilarityError(err.message || 'Unable to run the three-scope similarity check.');
    } finally {
      setCheckingSimilarity(false);
    }
  }, [draftProposal]);

  useEffect(() => {
    void loadExternalReferences();
  }, [loadExternalReferences]);

  useEffect(() => {
    if (!draftProposal) return;

    const precomputed = draftProposal?.finalSubmissionData?.analysis;
    if (draftProposal.submittedInOneStep && precomputed) {
      setAnalysisData(precomputed);
      setScopes(precomputed.scopes || null);
      setOverallSimilarity(precomputed.overallSimilarity ?? 0);
      setSubmissionBlocked(Boolean(precomputed.submissionBlocked));
      setResults(
        (precomputed.matches || []).map((match, index) => ({
          id: `${match.sourceType}-${match.sourceId || match.sourceUrl || match.sourceTitle}-${index}`,
          title: match.sourceTitle,
          score: match.similarityPercentage,
          textScore: match.textSimilarityPercentage ?? null,
          sourceType: match.sourceType,
          origin: match.origin,
          source_url: match.sourceUrl,
          college: match.college,
          stars: match.stars,
          language: match.language,
          description: match.description,
          sharedKeywords: match.sharedKeywords || [],
          codeComparison: match.codeComparison || null,
          featureComparison: match.featureComparison || null,
        })),
      );
      setSimilarityChecked(true);
      setConfirmed(true);
      return;
    }

    void checkProposalSimilarity();
  }, [draftProposal, checkProposalSimilarity]);

  async function handleFinalSubmitProject() {
    if (!draftProposal || !supabase || !user?.id || submitting || isSubmitted) return;
    if (!draftProposal.videoFile) {
      setSubmitError('Demo Video is required for every proposal. Go back to Edit Proposal and select a demo video.');
      return;
    }
    setSubmitError('');
    setNotifyFeedback('');
    setSubmitting(true);
    setVideoProgress(0);
    setSubmitPhase('Saving project details…');

    let createdProjectId = null;
    let uploadedPaths = [];

    try {
      const description = [
        `Domain: ${draftProposal.domain}`,
        `Problem Statement:\n${String(draftProposal.problem || '').trim()}`,
        `Proposed Solution:\n${String(draftProposal.solution || '').trim()}`,
        `Key Features:\n${String(draftProposal.features || '').trim()}`,
      ].join('\n\n');

      const technologies = (draftProposal.tech || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

      const teammates = Array.isArray(draftProposal.teammates)
        ? draftProposal.teammates
        : String(draftProposal.team || '')
            .split(',')
            .map((name) => name.trim())
            .filter(Boolean);

      const projectId = crypto.randomUUID();
      const { data: project, error: projectError } = await supabase
        .from('projects')
        .insert({
          id: projectId,
          college_id: Number(draftProposal.collegeId || user.collegeId),
          title: String(draftProposal.title || '').trim(),
          description,
          features: String(draftProposal.features || '').trim(),
          domain: draftProposal.domain,
          technologies,
          team_name: String(draftProposal.teamName || '').trim(),
          github_url: (draftProposal.github_url || draftProposal.repo || '').trim(),
          demo_url: String(draftProposal.demoUrl || '').trim(),
          student_id: user.id,
          faculty_guide_id: draftProposal.guideId,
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

      const reportFile = draftProposal.reportFile || null;
      const videoFile = draftProposal.videoFile || null;

      if (reportFile || videoFile) {
        setSubmitPhase(
          reportFile && videoFile
            ? 'Uploading optional project report & demo video…'
            : reportFile
              ? 'Uploading project report…'
              : 'Uploading demo video…',
        );
      }

      const uploads = await uploadSubmissionFiles({
        userId: user.id,
        projectId: project.id,
        reportFile,
        videoFile,
        onVideoProgress: setVideoProgress,
      });
      uploadedPaths = uploads.uploadedPaths;

      setSubmitPhase('Submitting project & notifying assigned faculty…');
      const { data: finalData, error: submitErr } = await supabase.rpc('submit_project_final', {
        p_project_id: project.id,
        p_demo_url: String(draftProposal.demoUrl || '').trim(),
        p_report_path: uploads.reportPath || null,
        p_demo_video_path: uploads.videoPath || null,
      });
      if (submitErr) throw submitErr;

      setSubmittedResult(finalData);
      if (finalData?.analysis) {
        setAnalysisData(finalData.analysis);
        setScopes(finalData.analysis.scopes || scopes);
        setOverallSimilarity(finalData.overallSimilarity ?? overallSimilarity);
      }
      setDraftProposal?.((prev) => (prev ? {
        ...prev,
        projectId: project.id,
        submittedInOneStep: true,
        submittedStatus: 'submitted',
        finalSubmissionData: finalData,
      } : prev));
    } catch (err) {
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
      setSubmitError(err.message || 'Could not submit your project.');
    } finally {
      setSubmitting(false);
      setSubmitPhase('');
    }
  }

  async function handleNotifyFacultyNow() {
    const projectId = draftProposal?.projectId;
    if (!projectId || !supabase?.projects?.notifyFaculty || notifyingFaculty) return;
    setNotifyingFaculty(true);
    setNotifyFeedback('');
    try {
      const { data: refreshedNotify, error: notifyErr } = await supabase.projects.notifyFaculty(projectId);
      if (notifyErr) throw notifyErr;
      setSubmittedResult((prev) => ({
        ...(prev || {}),
        facultyNotification: refreshedNotify,
      }));
      setDraftProposal?.((prev) => (prev ? {
        ...prev,
        finalSubmissionData: {
          ...(prev.finalSubmissionData || {}),
          facultyNotification: refreshedNotify,
        },
      } : prev));
      setNotifyFeedback(
        refreshedNotify?.emailSent
          ? `Email sent via Admin Gmail/SMTP to ${refreshedNotify.recipientName} (${refreshedNotify.recipientEmail}) and delivered to their ProjectVault Inbox.`
          : `Delivered to ${refreshedNotify?.recipientName || 'Faculty Guide'}'s ProjectVault Inbox. Use Notify via Gmail or Open Mail App below if direct SMTP is not yet enabled.`,
      );
    } catch (err) {
      setNotifyFeedback(err.message || 'Could not re-send faculty notification.');
    } finally {
      setNotifyingFaculty(false);
    }
  }

  async function addExternalProject(event) {
    event.preventDefault();
    setExternalError('');
    setSavingExternal(true);
    try {
      const { data, error: addError } = await supabase.externalProjects.add(externalUrl.trim());
      if (addError) throw addError;
      setExternalProjects((current) => [data, ...current]);
      setExternalUrl('');
      await checkProposalSimilarity();
    } catch (addError) {
      setExternalError(addError.message || 'The online project could not be saved.');
    } finally {
      setSavingExternal(false);
    }
  }

  async function removeExternalProject(referenceId) {
    setExternalError('');
    const { error: removeError } = await supabase.externalProjects.remove(referenceId);
    if (removeError) {
      setExternalError(removeError.message || 'The online project could not be removed.');
      return;
    }
    setExternalProjects((current) => current.filter((project) => project.id !== referenceId));
    await checkProposalSimilarity();
  }

  const filteredMatches = useMemo(() => {
    if (activeScopeFilter === 'all') return results;
    return results.filter((item) => item.sourceType === activeScopeFilter);
  }, [results, activeScopeFilter]);

  if (!draftProposal) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageBanner
          eyebrow="Step 2 · 3-Scope Similarity Check"
          title="Three-Level Similarity Checker"
          subtitle="Compare your proposal inside your college, outside your college (other colleges), and worldwide."
          image="/images/research-desk.jpg"
          compact
        />
        <section className="pv-card p-8 text-center">
          <h2 className="text-xl font-extrabold text-slate-900">No Proposal Draft Found</h2>
          <p className="mt-2 text-sm text-slate-600">
            Create a project proposal first so ProjectVault can run all three similarity checks.
          </p>
          <button type="button" onClick={() => navigate('propose')} className="pv-btn-primary mt-5">
            Create Proposal
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageBanner
        eyebrow="Step 2 · Three-Scope Originality Check"
        title="Inside College, Outside College & Worldwide Check"
        subtitle="Your proposal is checked across three distinct scopes: within your own college, across other participating colleges, and across worldwide GitHub & online projects."
        image="/images/research-desk.jpg"
        compact
        actions={
          <button
            type="button"
            onClick={checkProposalSimilarity}
            disabled={checkingSimilarity}
            className="rounded-xl bg-sage-100 px-4 py-2.5 text-sm font-bold text-slate-900 shadow-sm hover:bg-white disabled:opacity-60"
          >
            {checkingSimilarity ? 'Checking All 3 Scopes…' : 'Re-run All 3 Checks'}
          </button>
        }
      />

      {/* Draft Summary */}
      <div className="pv-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="pv-label">Active Proposal Draft</p>
            <h2 className="text-xl font-extrabold text-slate-900">{draftProposal.title}</h2>
          </div>
          {similarityChecked && (
            <span className={`rounded-full border px-3.5 py-1 text-xs font-bold ${scoreTone(overallSimilarity).pill}`}>
              Peak Similarity: {overallSimilarity}%
            </span>
          )}
        </div>
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">
          {[
            draftProposal.problem && `Problem: ${draftProposal.problem}`,
            draftProposal.solution && `Solution: ${draftProposal.solution}`,
            draftProposal.features && `Features: ${draftProposal.features}`,
            draftProposal.tech && `Technologies: ${draftProposal.tech}`,
          ]
            .filter(Boolean)
            .join('\n\n')}
        </p>
      </div>

      {/* Three Similarity Check Scope Cards */}
      <section aria-label="Three similarity check scopes" className="grid gap-4 md:grid-cols-3">
        {SCOPE_META.map((meta, index) => {
          const scopeData = scopes?.[meta.stateKey];
          const highest = scopeData?.highestSimilarity ?? 0;
          const tone = scoreTone(highest);
          const IconComp = meta.Icon;
          const isSelected = activeScopeFilter === meta.typeKey;

          return (
            <button
              key={meta.typeKey}
              type="button"
              onClick={() => setActiveScopeFilter(isSelected ? 'all' : meta.typeKey)}
              className={`pv-card pv-card-interactive animate-fade-up flex flex-col p-5 text-left transition-all ${
                isSelected ? 'border-brand-400 ring-2 ring-brand-200/70' : ''
              }`}
              style={{ animationDelay: `${index * 65}ms` }}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
                  <IconComp className="h-5 w-5" />
                </span>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${tone.pill}`}>
                  {checkingSimilarity ? 'Checking…' : `${highest}% max`}
                </span>
              </div>

              <h3 className="mt-4 text-base font-extrabold text-slate-900">{meta.title}</h3>
              <p className="mt-1 text-xs leading-5 text-slate-500">{meta.subtitle}</p>

              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${tone.bar}`}
                  style={{ width: `${checkingSimilarity ? 35 : Math.min(100, highest)}%` }}
                />
              </div>

              <div className="mt-3 flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>
                  {scopeData
                    ? scopeData.checkedCount === 0
                      ? '0 available right now'
                      : `${scopeData.checkedCount} checked`
                    : 'Pending check'}
                </span>
                <span>
                  {scopeData ? `${scopeData.matches?.length || 0} match${(scopeData.matches?.length || 0) === 1 ? '' : 'es'}` : '—'}
                </span>
              </div>

              {meta.typeKey === 'outside_college' && scopeData && scopeData.checkedCount === 0 && (
                <p className="mt-2 text-[11px] leading-4 text-slate-500">
                  No other colleges have submitted projects in ProjectVault yet.
                </p>
              )}

              {scopeData?.warning && (
                <p className="mt-2 text-[11px] leading-4 text-sand-800">{scopeData.warning}</p>
              )}
            </button>
          );
        })}
      </section>

      {/* Similarity Results */}
      <section className="pv-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Similarity Matches</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Click any scope tab below or card above to filter results by Inside College, Outside College, or Worldwide.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {[
              ['all', `All (${results.length})`],
              ['inside_college', `Inside College (${scopes?.insideCollege?.matches?.length || 0})`],
              ['outside_college', `Outside College (${scopes?.outsideCollege?.matches?.length || 0})`],
              ['worldwide', `Worldwide (${scopes?.worldwide?.matches?.length || 0})`],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveScopeFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                  activeScopeFilter === key
                    ? 'bg-white text-brand-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {similarityError && (
          <div role="alert" className="pv-alert-error mt-4 flex flex-wrap items-center justify-between gap-3">
            <span>{similarityError}</span>
            <button type="button" onClick={checkProposalSimilarity} className="pv-btn-secondary px-3 py-1.5 text-xs">
              Retry Check
            </button>
          </div>
        )}

        {checkingSimilarity && (
          <div className="mt-5">
            <ProjectCardSkeleton count={2} layout="list" />
          </div>
        )}

        {!checkingSimilarity && !similarityError && similarityChecked && filteredMatches.length === 0 && (
          <div className="pv-alert-success mt-5 flex items-center gap-3 p-4">
            <CheckBadgeIcon className="h-5 w-5 shrink-0 text-sage-700" />
            <div>
              <p className="font-bold">
                {activeScopeFilter === 'outside_college' && scopes?.outsideCollege?.checkedCount === 0
                  ? 'No outside-college projects available yet'
                  : 'No significant similarity found in this view'}
              </p>
              <p className="mt-0.5 text-xs">
                {activeScopeFilter === 'outside_college' && scopes?.outsideCollege?.checkedCount === 0
                  ? 'Outside-college similarity check ran, and 0 projects from other colleges exist in ProjectVault right now.'
                  : activeScopeFilter === 'all'
                    ? 'Your proposal scored below threshold across Inside College, Outside College, and Worldwide projects.'
                    : 'No matches were detected in the selected scope.'}
              </p>
            </div>
          </div>
        )}

        {!checkingSimilarity && !similarityError && filteredMatches.length > 0 && (
          <div className="mt-5 space-y-4">
            {filteredMatches.map((project, index) => {
              const tone = scoreTone(project.score);
              return (
                <article
                  key={project.id}
                  className="animate-fade-up rounded-2xl border border-slate-200/90 bg-slate-50/60 p-5"
                  style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="inline-block rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                        {scopeBadgeLabel(project)}
                      </span>
                      <h3 className="mt-2 text-base font-extrabold text-slate-900">{project.title}</h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {typeof project.stars === 'number' && (
                        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600">
                          ★ {project.stars.toLocaleString()}
                        </span>
                      )}
                      {project.codeComparison?.comparedWithSourceCode && (
                        <span className="rounded-full border border-sage-200 bg-sage-50 px-2.5 py-1 text-xs font-bold text-sage-800">
                          GitHub Code: {project.codeComparison.codeSimilarityPercentage}%
                        </span>
                      )}
                      <span className={`rounded-full border px-3 py-1 text-xs font-bold ${tone.pill}`}>
                        {project.score}% similarity
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${tone.bar}`}
                      style={{ width: `${Math.min(100, project.score)}%` }}
                    />
                  </div>

                  {project.description && (
                    <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">
                      {project.description}
                    </p>
                  )}

                  {project.featureComparison && (
                    <div className="mt-3 grid gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3.5 text-xs sm:grid-cols-2">
                      <div>
                        <p className="font-extrabold text-sage-800">
                          New Features Here ({project.featureComparison.proposalOnlyFeatures?.length || 0})
                        </p>
                        <p className="mt-1 line-clamp-2 text-slate-600">
                          {project.featureComparison.proposalOnlyFeatures?.length > 0
                            ? project.featureComparison.proposalOnlyFeatures.map((f) => f.label).join(' · ')
                            : 'None beyond previous project'}
                        </p>
                      </div>
                      <div>
                        <p className="font-extrabold text-slate-700">
                          Previous Project Features ({project.featureComparison.previousFeatures?.length || 0})
                        </p>
                        <p className="mt-1 line-clamp-2 text-slate-600">
                          {project.featureComparison.previousFeatures?.length > 0
                            ? project.featureComparison.previousFeatures.map((f) => f.label).join(' · ')
                            : 'No structured features extracted'}
                        </p>
                      </div>
                    </div>
                  )}

                  {project.sharedKeywords?.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Shared keywords:
                      </span>
                      {project.sharedKeywords.map((kw) => (
                        <span
                          key={kw}
                          className="rounded-full border border-brand-200/80 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                  )}

                  {project.source_url && (
                    <a
                      href={project.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-block text-xs font-bold text-brand-700 hover:underline"
                    >
                      Open Source Repository / Page ↗
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Full Side-by-Side GitHub Code & Feature Comparison */}
      {!checkingSimilarity && !similarityError && similarityChecked && analysisData && (
        <section className="pv-card p-6">
          <FeatureComparisonPanel
            analysis={analysisData}
            projectTitle={draftProposal.title}
            onAnalyze={checkProposalSimilarity}
            analyzing={checkingSimilarity}
          />
        </section>
      )}

      {/* Optional Custom Worldwide Reference Library */}
      <section className="pv-card p-6">
        <h2 className="text-lg font-extrabold text-slate-900">Additional Worldwide Web / GitHub References</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          Along with automatic live GitHub worldwide search, you can save specific public websites, GitHub repositories, or PDF/Markdown documentation URLs to include in your worldwide check.
        </p>

        <form onSubmit={addExternalProject} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="flex-1">
            <span className="sr-only">Public website or GitHub URL</span>
            <input
              type="url"
              required
              value={externalUrl}
              onChange={(event) => setExternalUrl(event.target.value)}
              placeholder="https://github.com/owner/repository or https://example.com"
              className="pv-input"
            />
          </label>
          <button
            type="submit"
            disabled={savingExternal || checkingSimilarity}
            className="pv-btn-secondary"
          >
            {savingExternal ? 'Saving…' : 'Add & Re-check'}
          </button>
        </form>

        {externalError && (
          <p role="alert" className="pv-alert-error mt-3">
            {externalError}
          </p>
        )}

        {!loadingRefs && externalProjects.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/50 px-4">
            {externalProjects.map((project) => {
              const matchedRef = results.find(
                (item) =>
                  item.sourceType === 'worldwide' &&
                  item.source_url &&
                  project.source_url &&
                  item.source_url.toLowerCase() === project.source_url.toLowerCase(),
              );
              return (
                <li key={project.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-800">{project.title}</p>
                      {similarityChecked && matchedRef && (
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${scoreTone(matchedRef.score).pill}`}>
                          Checked · {matchedRef.score}% similarity
                        </span>
                      )}
                    </div>
                    <a
                      href={project.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-xs text-brand-700 hover:underline"
                    >
                      {project.source_url}
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeExternalProject(project.id)}
                    className="pv-btn-secondary px-3 py-1.5 text-xs"
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Confirmation & Submit */}
      <section className="pv-card border-sand-200 bg-sand-50/70 p-6">
        {isSubmitted && !submissionBlocked && (() => {
          const activeFinal = submittedResult || draftProposal?.finalSubmissionData;
          const notify = activeFinal?.facultyNotification;
          return (
            <div className="pv-alert-success mb-4 space-y-3">
              <div>
                <p className="font-bold">
                  {activeFinal?.hasReport
                    ? 'Project, Demo Video, Report PDF/DOCX & Live Demo Submitted ✓'
                    : 'Project, Demo Video & Live Demo Submitted ✓ (Optional Report Can Be Uploaded Later)'}
                </p>
                <p className="mt-1 text-sm">
                  Your submission has been assigned directly to your selected faculty guide ({draftProposal.facultyName || notify?.recipientName || 'Faculty Guide'}) to check, approve, and verify.
                  {!activeFinal?.hasReport
                    && ' Whenever your optional PDF/DOCX report is ready, upload it anytime from My Projects.'}
                </p>
              </div>
              {notify && (
                <div className="space-y-2 rounded-xl border border-sage-200/80 bg-white/90 px-3.5 py-3 text-xs text-slate-700">
                  {notify.emailSent ? (
                    <p className="font-semibold text-sage-800">
                      Automatic email sent {notify.fromEmail ? `from ${notify.fromEmail} ` : ''}to {notify.recipientName} ({notify.recipientEmail}) and delivered to their ProjectVault Inbox ✓
                    </p>
                  ) : (
                    <p className="font-semibold text-slate-800">
                      Delivered to {notify.recipientName} ({notify.recipientEmail})&apos;s ProjectVault Inbox ✓
                      {!notify.smtpConfigured && ' · Configure Admin Gmail App Password in Admin Dashboard for zero-click automatic SMTP delivery.'}
                      {notify.mailError && ` (${notify.mailError})`}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {draftProposal?.projectId && (
                      <button
                        type="button"
                        disabled={notifyingFaculty}
                        onClick={handleNotifyFacultyNow}
                        className="pv-btn-secondary px-3 py-1.5 text-xs"
                      >
                        {notifyingFaculty ? 'Sending…' : 'Send / Resend Faculty Email & Inbox'}
                      </button>
                    )}
                    {notify.gmailComposeUrl && (
                      <a
                        href={notify.gmailComposeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-800 hover:bg-brand-100"
                      >
                        Notify via Gmail ↗
                      </a>
                    )}
                    {notify.mailtoUrl && (
                      <a
                        href={notify.mailtoUrl}
                        className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        Open Mail App ↗
                      </a>
                    )}
                  </div>

                  {notifyFeedback && (
                    <p className="text-[11px] font-medium text-brand-800">{notifyFeedback}</p>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {submitError && (
          <div role="alert" className="pv-alert-error mb-4">
            {submitError}
          </div>
        )}

        {submitting && (
          <div className="mb-4 rounded-xl border border-brand-200 bg-white p-3.5" aria-live="polite">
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

        {submissionBlocked && (
          <div className="pv-alert-error mb-4">
            <p className="font-bold">Submission Blocked (&gt;80%)</p>
            <p className="mt-1 text-sm">
              The highest similarity across the three checks is {overallSimilarity}%, which exceeds the permitted 80% limit. Please refine your proposal and GitHub features before continuing.
            </p>
          </div>
        )}

        {!submissionBlocked && overallSimilarity >= 70 && (
          <div className="pv-alert-warn mb-4">
            <p className="font-bold">70%–80% Similarity Warning · Needs Teacher Approval</p>
            <p className="mt-1 text-sm">
              Peak similarity is {overallSimilarity}%. Because it is 80% or below, your submission is forwarded to your faculty guide for approval and publication after reviewing the feature differences above.
            </p>
          </div>
        )}

        <p className="text-sm leading-6 text-sand-900">
          Similarity percentages reflect overlapping PDF/DOCX report text, GitHub source code, technologies, and key features across Inside College, Outside College, and Worldwide sources.
        </p>

        {!isSubmitted && (
          <label className="mt-4 flex items-start gap-3 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={submitting}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300"
            />
            <span>
              I have reviewed the Inside College, Outside College, and Worldwide similarity results and am ready to submit to {draftProposal.facultyName || 'my faculty guide'}.
            </span>
          </label>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          {!isSubmitted ? (
            <>
              <button
                type="button"
                disabled={
                  submitting ||
                  !confirmed ||
                  !similarityChecked ||
                  checkingSimilarity ||
                  submissionBlocked ||
                  !!similarityError
                }
                onClick={handleFinalSubmitProject}
                className="pv-btn-primary"
              >
                {submitting
                  ? (submitPhase || 'Submitting Project…')
                  : `Submit Proposal to ${draftProposal.facultyName || 'Faculty'} →`}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => navigate('propose')}
                className="pv-btn-secondary"
              >
                ← Edit Submission
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="pv-btn-primary"
              >
                Continue to Dashboard
              </button>
              <button
                type="button"
                onClick={() => navigate('my-projects')}
                className="pv-btn-secondary"
              >
                View My Projects
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
