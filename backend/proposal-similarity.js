const SHINGLE_SIZE = 5;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into',
  'using', 'use', 'used', 'are', 'was', 'were', 'will', 'can',
  'its', 'our', 'their', 'your', 'has', 'have', 'had', 'not',
  'but', 'all', 'any', 'each', 'more', 'than', 'project', 'system',
  'application', 'app', 'based', 'which', 'who', 'how', 'what', 'when',
  'where', 'why', 'to', 'of', 'in', 'on', 'by', 'or', 'as', 'at', 'is',
  'be', 'it', 'an', 'a', 'problem', 'statement', 'proposed', 'solution',
  'key', 'features', 'domain', 'build', 'built', 'develop', 'developed',
  'platform', 'tool', 'software', 'web', 'online', 'student', 'students',
  'file', 'source', 'code', 'readme', 'const', 'let', 'var', 'import',
  'export', 'default', 'function', 'return', 'true', 'false', 'null',
]);

export function normalizeWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9+#.\s]/g, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^[.]+|[.]+$/g, ''))
    .filter(Boolean);
}

export function extractSignificantTokens(text) {
  const words = normalizeWords(text);
  const tokens = new Set();

  for (const word of words) {
    if (word.length < 2) continue;
    if (STOP_WORDS.has(word)) continue;
    tokens.add(word);
  }

  return tokens;
}

export function getProposalShingles(value) {
  const words = String(value || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const shingles = new Set();
  for (let i = 0; i <= words.length - SHINGLE_SIZE; i += 1) {
    shingles.add(words.slice(i, i + SHINGLE_SIZE).join(' '));
  }
  return shingles;
}

function jaccardOverlap(setA, setB) {
  if (!setA.size || !setB.size) return { score: 0, shared: [] };
  const shared = [];
  for (const item of setA) {
    if (setB.has(item)) shared.push(item);
  }
  const unionSize = new Set([...setA, ...setB]).size;
  return {
    score: unionSize ? (shared.length / unionSize) * 100 : 0,
    shared,
  };
}

function containmentOverlap(targetSet, sourceSet) {
  if (!targetSet.size || !sourceSet.size) return { score: 0, shared: [] };
  const shared = [];
  for (const item of targetSet) {
    if (sourceSet.has(item)) shared.push(item);
  }
  return {
    score: (shared.length / targetSet.size) * 100,
    shared,
  };
}

/**
 * Splits imported GitHub content into README/prose and source code so
 * thousands of code identifiers do not dilute README keyword matching.
 */
function extractComparableSourceText(source) {
  const raw = source.content || [
    source.title,
    source.description,
    source.features,
    ...(Array.isArray(source.technologies) ? source.technologies : [source.technologies]),
    source.domain,
  ]
    .filter(Boolean)
    .join(' ');

  const sourceCodeIndex = raw.indexOf('SOURCE CODE:');
  if (sourceCodeIndex === -1) {
    return { primaryText: raw, fullText: raw };
  }

  const readmePart = raw.slice(0, sourceCodeIndex).replace(/^PROJECT README:\s*/i, '').trim();
  const primaryText = readmePart.length >= 20 ? `${source.title || ''} ${readmePart}` : raw.slice(0, 12_000);
  return { primaryText, fullText: raw };
}

export function compareProposalAgainstSource(proposal, source) {
  const proposalText = [
    proposal.title,
    proposal.description,
    proposal.features,
    ...(Array.isArray(proposal.technologies) ? proposal.technologies : [proposal.technologies]),
    proposal.domain,
  ]
    .filter(Boolean)
    .join(' ');

  const { primaryText, fullText } = extractComparableSourceText(source);

  // 1. Exact 5-word phrase shingles
  const submittedShingles = getProposalShingles(proposalText);
  const sourceShingles = getProposalShingles(fullText);
  let shingleScore = 0;
  if (submittedShingles.size > 0 && sourceShingles.size > 0) {
    let matchedShingles = 0;
    for (const shingle of submittedShingles) {
      if (sourceShingles.has(shingle)) matchedShingles += 1;
    }
    shingleScore = (matchedShingles / submittedShingles.size) * 100;
  }

  // 2. Title keyword overlap (using repo/project title)
  const proposalTitleTokens = extractSignificantTokens(proposal.title);
  const sourceTitleTokens = extractSignificantTokens(String(source.title || '').replace(/[-_/]+/g, ' '));
  const titleJaccard = jaccardOverlap(proposalTitleTokens, sourceTitleTokens);
  const titleContain = containmentOverlap(proposalTitleTokens, sourceTitleTokens);
  const titleScore = Math.max(titleJaccard.score, titleContain.score * 0.75);

  // 3. Significant token overlap against primary prose/README and full source
  const proposalTokens = extractSignificantTokens(proposalText);
  const primarySourceTokens = extractSignificantTokens(primaryText);
  const fullSourceTokens = extractSignificantTokens(fullText);

  const primaryJaccard = jaccardOverlap(proposalTokens, primarySourceTokens);
  const fullContain = containmentOverlap(proposalTokens, fullSourceTokens);

  // 4. Technology overlap
  const proposalTech = new Set(
    (Array.isArray(proposal.technologies) ? proposal.technologies : String(proposal.technologies || '').split(','))
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
  const sourceTech = new Set(
    (Array.isArray(source.technologies) ? source.technologies : String(source.technologies || '').split(','))
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
  const techOverlap = jaccardOverlap(proposalTech, sourceTech);

  // Hybrid score: avoids punishing large GitHub repositories while keeping exact copy detection at 90-100%
  const semanticScore =
    primaryJaccard.score * 0.35 +
    fullContain.score * 0.35 +
    titleScore * 0.2 +
    techOverlap.score * 0.1;

  const combined = Math.max(
    shingleScore,
    shingleScore * 0.35 + semanticScore * 0.85,
  );

  const similarityPercentage = Number(Math.min(100, combined).toFixed(2));
  const sharedKeywords = [
    ...new Set([
      ...titleJaccard.shared,
      ...primaryJaccard.shared,
      ...fullContain.shared,
      ...techOverlap.shared,
    ]),
  ].slice(0, 8);

  return {
    similarityPercentage,
    sharedKeywords,
  };
}

export function normalizeGithubRepoPath(urlString) {
  if (!urlString) return '';
  try {
    const parsed = new URL(String(urlString).trim());
    if (!parsed.hostname.toLowerCase().includes('github.com')) return '';
    return parsed.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '').toLowerCase();
  } catch {
    return '';
  }
}

export function buildGithubSearchQuery(proposal) {
  const titleTokens = [...extractSignificantTokens(proposal.title)].slice(0, 5);
  const techTokens = (Array.isArray(proposal.technologies)
    ? proposal.technologies
    : String(proposal.technologies || '').split(','))
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 2);

  const domainTokens = [...extractSignificantTokens(proposal.domain)].slice(0, 2);
  const combined = [...new Set([...titleTokens, ...domainTokens, ...techTokens])].slice(0, 6);
  return combined.join(' ').trim();
}

function formatScopeSummary(key, label, description, checkedCount, matches, extra = {}) {
  const sorted = [...matches].sort((a, b) => b.similarityPercentage - a.similarityPercentage);
  return {
    key,
    label,
    description,
    checkedCount,
    highestSimilarity: sorted[0]?.similarityPercentage || 0,
    ...extra,
    matches: sorted,
  };
}

export function evaluateThreeScopeSimilarity({
  proposal,
  studentCollegeId,
  excludeProjectId = null,
  dbProjects = [],
  externalReferences = [],
  worldwideGithubProjects = [],
  worldwideWarning = null,
}) {
  const ownRepoPath = normalizeGithubRepoPath(proposal.github_url);
  const insideSources = [];
  const outsideSources = [];

  for (const project of dbProjects) {
    if (excludeProjectId && String(project.id) === String(excludeProjectId)) {
      continue;
    }

    const isInside = Number(project.college_id) === Number(studentCollegeId);
    const entry = {
      sourceType: isInside ? 'inside_college' : 'outside_college',
      sourceId: project.id,
      title: project.title,
      college: project.college_name || null,
      sourceUrl: project.github_url || null,
      technologies: project.technologies || [],
      content: [
        project.title,
        project.description,
        project.features,
        ...(Array.isArray(project.technologies) ? project.technologies : [project.technologies]),
        project.domain,
      ]
        .filter(Boolean)
        .join(' '),
    };

    if (isInside) insideSources.push(entry);
    else outsideSources.push(entry);
  }

  const worldwideSources = [];
  const seenUrls = new Set();

  // Always check every explicitly saved online/GitHub reference
  for (const ref of externalReferences) {
    if (ref.source_url) seenUrls.add(ref.source_url.toLowerCase());
    worldwideSources.push({
      sourceType: 'worldwide',
      origin: ref.source_type === 'github' ? 'GitHub Online Reference' : 'Saved Online Reference',
      isSavedReference: true,
      sourceId: ref.id,
      title: ref.title,
      college: null,
      sourceUrl: ref.source_url || null,
      stars: null,
      language: null,
      content: `${ref.title || ''}\n${ref.content_text || ''}`.trim(),
    });
  }

  for (const repo of worldwideGithubProjects) {
    const repoPath = normalizeGithubRepoPath(repo.url);
    if (ownRepoPath && repoPath === ownRepoPath) continue;
    if (repo.url && seenUrls.has(repo.url.toLowerCase())) continue;

    worldwideSources.push({
      sourceType: 'worldwide',
      origin: 'GitHub Worldwide',
      isSavedReference: false,
      sourceId: String(repo.id || repo.url),
      title: repo.fullName || repo.name,
      college: null,
      sourceUrl: repo.url || null,
      stars: repo.stars ?? null,
      language: repo.language || null,
      technologies: [repo.language, ...(repo.topics || [])].filter(Boolean),
      description: repo.description || '',
      content: [
        repo.name,
        repo.fullName,
        repo.description,
        repo.language,
        ...(repo.topics || []),
      ]
        .filter(Boolean)
        .join(' '),
    });
  }

  const scoreSource = (source) => {
    const { similarityPercentage, sharedKeywords } = compareProposalAgainstSource(proposal, source);
    return {
      sourceType: source.sourceType,
      origin: source.origin || null,
      isSavedReference: Boolean(source.isSavedReference),
      sourceId: source.sourceId,
      sourceTitle: source.title,
      college: source.college,
      sourceUrl: source.sourceUrl,
      stars: source.stars ?? null,
      language: source.language || null,
      description: source.description || '',
      sharedKeywords,
      similarityPercentage,
    };
  };

  const insideMatches = insideSources.map(scoreSource).filter((m) => m.similarityPercentage >= 10);
  const outsideMatches = outsideSources.map(scoreSource).filter((m) => m.similarityPercentage >= 10);

  const scoredWorldwide = worldwideSources.map(scoreSource);
  // Show all explicitly saved online/GitHub references (even below 10%) plus >=10% live GitHub hits
  const worldwideMatches = scoredWorldwide.filter(
    (m) => m.isSavedReference || m.similarityPercentage >= 10,
  );

  const scopes = {
    insideCollege: formatScopeSummary(
      'inside_college',
      'Inside College Projects',
      'Projects registered within your own college',
      insideSources.length,
      insideMatches,
    ),
    outsideCollege: formatScopeSummary(
      'outside_college',
      'Outside College Projects',
      'Projects from other participating colleges in ProjectVault',
      outsideSources.length,
      outsideMatches,
    ),
    worldwide: formatScopeSummary(
      'worldwide',
      'Worldwide Projects',
      'Saved GitHub/online references & global GitHub repositories',
      worldwideSources.length,
      worldwideMatches,
      {
        warning: worldwideWarning || null,
        savedReferencesChecked: externalReferences.length,
        liveGithubChecked: worldwideSources.length - externalReferences.length,
      },
    ),
  };

  const allMatches = [...insideMatches, ...outsideMatches, ...worldwideMatches].sort(
    (a, b) => b.similarityPercentage - a.similarityPercentage,
  );
  const overallSimilarity = allMatches[0]?.similarityPercentage || 0;

  return {
    overallSimilarity,
    submissionBlocked: overallSimilarity > 90,
    scopes,
    matches: allMatches,
  };
}
