import {
  classifySimilarityBand,
  compareProposalAgainstSource,
  evaluateThreeScopeSimilarity,
} from './proposal-similarity.js';
import {
  compareCodebases,
  compareProjectFeatures,
  extractSnapshotFromExternalContent,
  extractStudentKeyFeatures,
  fetchGithubRepoSnapshot,
  normalizeGithubRepoUrl,
} from './github-analyzer.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let similaritySchemaReadyPromise = null;

export async function ensureSimilarityEnhancements(pool) {
  if (!similaritySchemaReadyPromise) {
    similaritySchemaReadyPromise = pool.query(`
      DO $$
      BEGIN
        IF to_regclass('public.project_similarity_checks') IS NOT NULL THEN
          ALTER TABLE project_similarity_checks
            ALTER COLUMN report_storage_key DROP NOT NULL;
          ALTER TABLE project_similarity_checks
            ADD COLUMN IF NOT EXISTS check_kind TEXT NOT NULL DEFAULT 'report',
            ADD COLUMN IF NOT EXISTS review_band TEXT NOT NULL DEFAULT 'clear_under_85',
            ADD COLUMN IF NOT EXISTS top_match_project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
            ADD COLUMN IF NOT EXISTS top_match_title TEXT,
            ADD COLUMN IF NOT EXISTS top_match_url TEXT,
            ADD COLUMN IF NOT EXISTS top_match_scope TEXT,
            ADD COLUMN IF NOT EXISTS code_similarity NUMERIC(5,2),
            ADD COLUMN IF NOT EXISTS report_similarity NUMERIC(5,2),
            ADD COLUMN IF NOT EXISTS analysis_json JSONB;
        END IF;

        IF to_regclass('public.project_similarity_matches') IS NOT NULL THEN
          ALTER TABLE project_similarity_matches
            DROP CONSTRAINT IF EXISTS project_similarity_matches_source_type_check;
          ALTER TABLE project_similarity_matches
            ADD CONSTRAINT project_similarity_matches_source_type_check
              CHECK (source_type IN ('college_project', 'online_reference', 'inside_college', 'outside_college', 'worldwide'));
          ALTER TABLE project_similarity_matches
            ADD COLUMN IF NOT EXISTS code_similarity NUMERIC(5,2),
            ADD COLUMN IF NOT EXISTS report_similarity NUMERIC(5,2),
            ADD COLUMN IF NOT EXISTS feature_comparison JSONB,
            ADD COLUMN IF NOT EXISTS code_comparison JSONB;
        END IF;
      END
      $$;
    `).catch((err) => {
      similaritySchemaReadyPromise = null;
      throw err;
    });
  }
  return similaritySchemaReadyPromise;
}

export function compactMatchForStorage(match) {
  if (!match) return null;
  return {
    sourceType: match.sourceType,
    origin: match.origin || null,
    isSavedReference: Boolean(match.isSavedReference),
    sourceId: match.sourceId || null,
    sourceTitle: match.sourceTitle,
    college: match.college || null,
    sourceUrl: match.sourceUrl || null,
    stars: match.stars ?? null,
    language: match.language || null,
    description: match.description || '',
    similarityPercentage: match.similarityPercentage,
    textSimilarityPercentage: match.textSimilarityPercentage ?? null,
    reportSimilarityPercentage: match.reportSimilarityPercentage ?? null,
    reviewBand: match.reviewBand || classifySimilarityBand(match.similarityPercentage),
    sharedKeywords: match.sharedKeywords || [],
    codeComparison: match.codeComparison || null,
    featureComparison: match.featureComparison || null,
    matchedExcerpt: match.matchedExcerpt || null,
  };
}

export async function saveSimilarityCheck(
  dbClient,
  projectId,
  reportPath,
  result,
  poolRef,
) {
  await ensureSimilarityEnhancements(poolRef || dbClient);

  const topMatch = result.topMatch || result.matches?.[0] || null;
  const topCodeSimilarity = topMatch?.codeComparison?.comparedWithSourceCode
    ? topMatch.codeComparison.codeSimilarityPercentage
    : (result.codeSimilarity ?? null);
  const topMatchProjectId = topMatch && UUID_REGEX.test(String(topMatch.sourceId || ''))
    && ['inside_college', 'outside_college', 'college_project'].includes(topMatch.sourceType)
    ? topMatch.sourceId
    : null;

  const overallSimilarity = Number(Number(result.overallSimilarity || 0).toFixed(2));
  const reviewBand = result.reviewBand || classifySimilarityBand(overallSimilarity);

  const analysisPayload = {
    overallSimilarity,
    reportSimilarity: result.reportSimilarity ?? null,
    codeSimilarity: topCodeSimilarity,
    submissionBlocked: Boolean(result.submissionBlocked),
    needsTeacherApproval: overallSimilarity >= 70 && overallSimilarity <= 80,
    reviewBand,
    checkKind: result.checkKind || 'proposal',
    checkedAt: new Date().toISOString(),
    proposalFeatures: result.proposalFeatures || [],
    proposalRepoAnalyzed: Boolean(result.proposalRepoAnalyzed),
    proposalRepoUrl: result.proposalRepoUrl || null,
    proposalRepoFilesCount: result.proposalRepoFilesCount || 0,
    topMatch: compactMatchForStorage(topMatch),
    scopes: result.scopes
      ? {
          insideCollege: {
            ...result.scopes.insideCollege,
            matches: (result.scopes.insideCollege?.matches || []).slice(0, 6).map(compactMatchForStorage),
          },
          outsideCollege: {
            ...result.scopes.outsideCollege,
            matches: (result.scopes.outsideCollege?.matches || []).slice(0, 6).map(compactMatchForStorage),
          },
          worldwide: {
            ...result.scopes.worldwide,
            matches: (result.scopes.worldwide?.matches || []).slice(0, 8).map(compactMatchForStorage),
          },
        }
      : null,
    matches: (result.matches || []).slice(0, 12).map(compactMatchForStorage),
  };

  const checkResult = await dbClient.query(
    `INSERT INTO project_similarity_checks (
       project_id,
       report_storage_key,
       overall_similarity,
       status,
       submission_blocked,
       check_kind,
       review_band,
       top_match_project_id,
       top_match_title,
       top_match_url,
       top_match_scope,
       code_similarity,
       report_similarity,
       analysis_json,
       checked_at
     )
     VALUES ($1, $2, $3, 'completed', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, NOW())
     RETURNING id, checked_at`,
    [
      projectId,
      reportPath || null,
      overallSimilarity,
      Boolean(result.submissionBlocked),
      analysisPayload.checkKind,
      analysisPayload.reviewBand,
      topMatchProjectId,
      topMatch?.sourceTitle || null,
      topMatch?.sourceUrl || null,
      topMatch?.sourceType || null,
      topCodeSimilarity,
      result.reportSimilarity ?? null,
      JSON.stringify(analysisPayload),
    ],
  );

  const checkId = checkResult.rows[0].id;

  for (const match of (result.matches || []).slice(0, 20)) {
    const matchProjectId = UUID_REGEX.test(String(match.sourceId || ''))
      && ['college_project', 'inside_college', 'outside_college'].includes(match.sourceType)
      ? match.sourceId
      : null;
    const matchRefId = UUID_REGEX.test(String(match.sourceId || ''))
      && (match.sourceType === 'online_reference' || match.isSavedReference)
      ? match.sourceId
      : null;
    const matchCodePct = match.codeComparison?.comparedWithSourceCode
      ? match.codeComparison.codeSimilarityPercentage
      : null;

    await dbClient.query(
      `INSERT INTO project_similarity_matches (
         check_id,
         source_type,
         source_project_id,
         external_reference_id,
         source_title,
         source_url,
         similarity_percentage,
         code_similarity,
         report_similarity,
         feature_comparison,
         code_comparison,
         matched_excerpt
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12)`,
      [
        checkId,
        match.sourceType || 'worldwide',
        matchProjectId,
        matchRefId,
        match.sourceTitle,
        match.sourceUrl || null,
        match.similarityPercentage ?? 0,
        matchCodePct,
        match.reportSimilarityPercentage ?? null,
        match.featureComparison ? JSON.stringify(match.featureComparison) : null,
        match.codeComparison ? JSON.stringify(match.codeComparison) : null,
        match.matchedExcerpt || null,
      ],
    );
  }

  return { checkId, analysisPayload };
}

async function fetchCandidateGithubSnapshots({ proposal, dbProjects, worldwideRepos }) {
  const urlsToFetch = new Map();

  const proposalRepo = normalizeGithubRepoUrl(proposal.github_url);
  if (proposalRepo) {
    urlsToFetch.set(proposalRepo, proposalRepo);
  }

  // Pick top DB projects that have GitHub URLs (prioritizing higher text relevance + recency)
  const dbWithGithub = dbProjects
    .filter((p) => normalizeGithubRepoUrl(p.github_url))
    .map((p) => {
      const quick = compareProposalAgainstSource(proposal, p);
      return { project: p, quickScore: quick.similarityPercentage, normUrl: normalizeGithubRepoUrl(p.github_url) };
    })
    .sort((a, b) => b.quickScore - a.quickScore)
    .slice(0, 8);

  for (const item of dbWithGithub) {
    if (item.normUrl && !urlsToFetch.has(item.normUrl)) {
      urlsToFetch.set(item.normUrl, item.normUrl);
    }
  }

  // Pick top 6 worldwide GitHub search results for deeper source-code inspection
  for (const repo of (worldwideRepos || []).slice(0, 6)) {
    const normUrl = normalizeGithubRepoUrl(repo.url);
    if (normUrl && !urlsToFetch.has(normUrl)) {
      urlsToFetch.set(normUrl, normUrl);
    }
  }

  const snapshotEntries = await Promise.all(
    [...urlsToFetch.values()].map(async (url) => {
      const snap = await fetchGithubRepoSnapshot(url);
      return [url, snap];
    }),
  );

  const repoSnapshotsByUrl = {};
  for (const [url, snap] of snapshotEntries) {
    if (snap) repoSnapshotsByUrl[url] = snap;
  }

  return {
    proposalRepoSnapshot: proposalRepo ? repoSnapshotsByUrl[proposalRepo] || null : null,
    repoSnapshotsByUrl,
  };
}

export async function runProposalAndGithubSimilarity({
  pool,
  proposal,
  studentCollegeId,
  referenceOwnerId,
  excludeProjectId = null,
  fetchWorldwideGithubMatches,
  persist = false,
  checkKind = 'proposal',
}) {
  const [projectsResult, externalResult, worldwideResult] = await Promise.all([
    pool.query(
      `SELECT
         p.id,
         p.title,
         p.description,
         p.features,
         p.technologies,
         p.domain,
         p.college_id,
         p.github_url,
         c.college_name
       FROM projects p
       LEFT JOIN colleges c ON c.id = p.college_id
       WHERE LOWER(TRIM(p.status)) <> 'rejected'
         AND ($1::uuid IS NULL OR p.id <> $1::uuid)
       ORDER BY p.updated_at DESC
       LIMIT 500`,
      [excludeProjectId],
    ),
    referenceOwnerId
      ? pool.query(
          `SELECT id, title, source_type, source_url, content_text
             FROM external_project_references
            WHERE owner_id = $1
            ORDER BY created_at DESC`,
          [referenceOwnerId],
        )
      : Promise.resolve({ rows: [] }),
    fetchWorldwideGithubMatches(proposal),
  ]);

  const { proposalRepoSnapshot, repoSnapshotsByUrl } = await fetchCandidateGithubSnapshots({
    proposal,
    dbProjects: projectsResult.rows,
    worldwideRepos: worldwideResult.repositories || [],
  });

  const result = evaluateThreeScopeSimilarity({
    proposal,
    studentCollegeId,
    excludeProjectId,
    dbProjects: projectsResult.rows,
    externalReferences: externalResult.rows,
    worldwideGithubProjects: worldwideResult.repositories,
    worldwideWarning: worldwideResult.warning,
    proposalRepoSnapshot,
    repoSnapshotsByUrl,
  });

  result.checkKind = checkKind;
  result.checkedAt = new Date().toISOString();
  result.codeSimilarity = result.topMatch?.codeComparison?.comparedWithSourceCode
    ? result.topMatch.codeComparison.codeSimilarityPercentage
    : null;

  if (persist && excludeProjectId) {
    await saveSimilarityCheck(pool, excludeProjectId, null, result, pool);
  }

  return {
    result,
    dbProjects: projectsResult.rows,
    externalReferences: externalResult.rows,
    proposalRepoSnapshot,
    repoSnapshotsByUrl,
  };
}

export async function runFinalSubmissionSimilarity({
  client,
  pool,
  projectId,
  ownerId,
  reportPath,
  submittedText,
  loadSimilaritySources,
  compareReportAgainstSources,
  fetchWorldwideGithubMatches,
}) {
  const { rows: projectRows } = await client.query(
    `SELECT id, title, description, features, technologies, domain, github_url, college_id
       FROM projects
      WHERE id = $1`,
    [projectId],
  );
  const currentProject = projectRows[0];
  if (!currentProject) {
    throw new Error('Project not found.');
  }

  const [sources, codeEvaluation] = await Promise.all([
    loadSimilaritySources(client, projectId, ownerId),
    runProposalAndGithubSimilarity({
      pool,
      proposal: currentProject,
      studentCollegeId: currentProject.college_id,
      referenceOwnerId: ownerId,
      excludeProjectId: projectId,
      fetchWorldwideGithubMatches,
      persist: false,
      checkKind: 'final',
    }),
  ]);

  const hasReport = Boolean(reportPath && String(submittedText || '').trim());
  const reportResult = hasReport
    ? compareReportAgainstSources(submittedText, sources)
    : { overallSimilarity: 0, matches: [] };
  const reportBySourceKey = new Map();
  for (const rMatch of reportResult.matches || []) {
    const key = String(rMatch.sourceId);
    const existing = reportBySourceKey.get(key);
    if (!existing || rMatch.similarityPercentage > existing.reportSimilarityPercentage) {
      reportBySourceKey.set(key, {
        ...rMatch,
        reportSimilarityPercentage: rMatch.similarityPercentage,
      });
    }
  }

  const dbProjectsById = new Map(codeEvaluation.dbProjects.map((p) => [String(p.id), p]));
  const extRefsById = new Map(codeEvaluation.externalReferences.map((r) => [String(r.id), r]));
  const seenSourceKeys = new Set();

  const mergedMatches = (codeEvaluation.result.matches || []).map((match) => {
    const key = String(match.sourceId || '');
    seenSourceKeys.add(key);
    const reportHit = reportBySourceKey.get(key);
    const reportPct = reportHit?.reportSimilarityPercentage ?? null;
    const combinedPct = reportPct !== null
      ? Number(Math.max(match.similarityPercentage, reportPct).toFixed(2))
      : match.similarityPercentage;
    return {
      ...match,
      reportSimilarityPercentage: reportPct,
      matchedExcerpt: reportHit?.matchedExcerpt || match.matchedExcerpt || null,
      similarityPercentage: combinedPct,
      reviewBand: classifySimilarityBand(combinedPct),
    };
  });

  // Add any report matches that weren't in the proposal matches
  for (const [key, reportHit] of reportBySourceKey.entries()) {
    if (seenSourceKeys.has(key)) continue;
    const dbProj = dbProjectsById.get(key);
    const extRef = extRefsById.get(key);
    const prevSource = dbProj || (extRef ? {
      title: extRef.title,
      sourceUrl: extRef.source_url,
      content: extRef.content_text,
    } : { title: reportHit.sourceTitle, sourceUrl: reportHit.sourceUrl });

    const prevNormUrl = normalizeGithubRepoUrl(prevSource.github_url || prevSource.sourceUrl);
    const prevSnap = (prevNormUrl && codeEvaluation.repoSnapshotsByUrl[prevNormUrl])
      || (extRef ? extractSnapshotFromExternalContent(extRef) : null);

    const rawCodeComp = compareCodebases(codeEvaluation.proposalRepoSnapshot, prevSnap);
    const featureComparison = compareProjectFeatures({
      proposalProject: currentProject,
      proposalRepoSnapshot: codeEvaluation.proposalRepoSnapshot,
      previousProject: prevSource,
      previousRepoSnapshot: prevSnap,
    });

    const pct = Number(
      Math.max(
        reportHit.reportSimilarityPercentage,
        rawCodeComp.comparedWithSourceCode ? rawCodeComp.codeSimilarityPercentage : 0,
      ).toFixed(2),
    );

    mergedMatches.push({
      sourceType: dbProj
        ? (Number(dbProj.college_id) === Number(currentProject.college_id) ? 'inside_college' : 'outside_college')
        : 'worldwide',
      origin: dbProj ? null : 'Saved Online Reference',
      isSavedReference: Boolean(extRef),
      sourceId: key,
      sourceTitle: reportHit.sourceTitle,
      college: dbProj?.college_name || null,
      sourceUrl: dbProj?.github_url || reportHit.sourceUrl || null,
      similarityPercentage: pct,
      reportSimilarityPercentage: reportHit.reportSimilarityPercentage,
      matchedExcerpt: reportHit.matchedExcerpt,
      codeComparison: {
        proposalRepoUrl: normalizeGithubRepoUrl(currentProject.github_url) || currentProject.github_url || null,
        previousRepoUrl: prevNormUrl || reportHit.sourceUrl || null,
        ...rawCodeComp,
      },
      featureComparison,
      reviewBand: classifySimilarityBand(pct),
    });
  }

  mergedMatches.sort((a, b) => b.similarityPercentage - a.similarityPercentage);

  const overallSimilarity = Number(
    Math.max(
      reportResult.overallSimilarity || 0,
      mergedMatches[0]?.similarityPercentage || 0,
    ).toFixed(2),
  );
  const submissionBlocked = overallSimilarity > 80;
  const reviewBand = classifySimilarityBand(overallSimilarity);

  const finalResult = {
    ...codeEvaluation.result,
    checkKind: hasReport ? 'final' : 'proposal',
    overallSimilarity,
    reportSimilarity: hasReport ? reportResult.overallSimilarity : null,
    codeSimilarity: mergedMatches[0]?.codeComparison?.comparedWithSourceCode
      ? mergedMatches[0].codeComparison.codeSimilarityPercentage
      : codeEvaluation.result.codeSimilarity,
    submissionBlocked,
    needsTeacherApproval: overallSimilarity >= 70 && overallSimilarity <= 80,
    reviewBand,
    topMatch: mergedMatches[0] || null,
    matches: mergedMatches,
  };

  const { checkId, analysisPayload } = await saveSimilarityCheck(
    client,
    projectId,
    reportPath || null,
    finalResult,
    pool,
  );

  return {
    checkId,
    ...finalResult,
    analysis: analysisPayload,
  };
}

export async function getSimilaritySummaries({ pool, projectIds, user }) {
  await ensureSimilarityEnhancements(pool);

  const validIds = [...new Set((projectIds || []).filter((id) => UUID_REGEX.test(String(id))))].slice(0, 100);
  if (!validIds.length) return {};

  const { rows } = await pool.query(
    `SELECT DISTINCT ON (c.project_id)
        c.project_id,
        c.overall_similarity,
        c.code_similarity,
        c.report_similarity,
        c.review_band,
        c.submission_blocked,
        c.check_kind,
        c.top_match_project_id,
        c.top_match_title,
        c.top_match_url,
        c.top_match_scope,
        c.analysis_json,
        c.checked_at,
        p.status,
        p.student_id,
        p.faculty_guide_id
       FROM project_similarity_checks c
       JOIN projects p ON p.id = c.project_id
      WHERE c.project_id = ANY($1::uuid[])
        AND (
          LOWER(p.status) IN ('approved', 'verified')
          OR $2::text = 'admin'
          OR ($3::uuid IS NOT NULL AND (p.student_id = $3::uuid OR p.faculty_guide_id = $3::uuid))
        )
      ORDER BY c.project_id, c.checked_at DESC NULLS LAST, c.created_at DESC`,
    [validIds, user?.role || 'guest', user?.id || null],
  );

  const summaryMap = {};
  for (const row of rows) {
    const analysis = row.analysis_json || {};
    const topMatch = analysis.topMatch || null;
    const fc = topMatch?.featureComparison || null;
    const overallSimilarity = Number(row.overall_similarity || 0);
    summaryMap[row.project_id] = {
      projectId: row.project_id,
      overallSimilarity,
      codeSimilarity: row.code_similarity !== null ? Number(row.code_similarity) : null,
      reportSimilarity: row.report_similarity !== null ? Number(row.report_similarity) : null,
      reviewBand: row.review_band || classifySimilarityBand(overallSimilarity),
      submissionBlocked: Boolean(row.submission_blocked),
      needsTeacherApproval: overallSimilarity >= 70 && overallSimilarity <= 80,
      checkKind: row.check_kind || 'report',
      checkedAt: row.checked_at,
      topMatchProjectId: row.top_match_project_id || null,
      topMatchTitle: row.top_match_title || topMatch?.sourceTitle || null,
      topMatchUrl: row.top_match_url || topMatch?.sourceUrl || null,
      topMatchScope: row.top_match_scope || topMatch?.sourceType || null,
      proposalFeatureCount: analysis.proposalFeatures?.length || fc?.proposalFeatures?.length || 0,
      previousFeatureCount: fc?.previousFeatures?.length || 0,
      sharedFeatureCount: fc?.sharedFeatures?.length || 0,
      newFeatureCount: fc?.proposalOnlyFeatures?.length || 0,
    };
  }

  return summaryMap;
}

export async function getProjectSimilarityDetails({ pool, projectId, user }) {
  await ensureSimilarityEnhancements(pool);

  const { rows: projectRows } = await pool.query(
    `SELECT id, title, description, features, technologies, domain, github_url,
            college_id, student_id, faculty_guide_id, status
       FROM projects
      WHERE id = $1`,
    [projectId],
  );
  const project = projectRows[0];
  if (!project) return null;

  const isPublic = ['approved', 'verified'].includes((project.status || '').toLowerCase());
  const isPermitted = isPublic
    || user?.role === 'admin'
    || (user?.id && (project.student_id === user.id || project.faculty_guide_id === user.id));
  if (!isPermitted) {
    const err = new Error('You do not have permission to view similarity details for this project.');
    err.status = 403;
    throw err;
  }

  const { rows: checkRows } = await pool.query(
    `SELECT *
       FROM project_similarity_checks
      WHERE project_id = $1
      ORDER BY checked_at DESC NULLS LAST, created_at DESC
      LIMIT 1`,
    [projectId],
  );

  const latestCheck = checkRows[0];
  if (latestCheck?.analysis_json) {
    return {
      hasCheck: true,
      checkId: latestCheck.id,
      ...latestCheck.analysis_json,
    };
  }

  // Even before a check runs, extract standalone features (student key features + GitHub repo code features if available)
  const repoSnap = project.github_url ? await fetchGithubRepoSnapshot(project.github_url).catch(() => null) : null;
  const standalone = compareProjectFeatures({
    proposalProject: project,
    proposalRepoSnapshot: repoSnap,
    previousProject: {},
    previousRepoSnapshot: null,
  });

  return {
    hasCheck: false,
    checkId: null,
    overallSimilarity: 0,
    codeSimilarity: null,
    reportSimilarity: null,
    submissionBlocked: false,
    needsTeacherApproval: false,
    reviewBand: 'clear_under_70',
    checkKind: null,
    checkedAt: null,
    proposalFeatures: standalone.proposalFeatures,
    proposalRepoAnalyzed: Boolean(repoSnap?.sampledFilesCount),
    proposalRepoUrl: normalizeGithubRepoUrl(project.github_url) || project.github_url || null,
    proposalRepoFilesCount: repoSnap?.sampledFilesCount || 0,
    topMatch: null,
    scopes: null,
    matches: [],
  };
}
