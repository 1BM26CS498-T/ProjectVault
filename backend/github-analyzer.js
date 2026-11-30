import https from 'node:https';
import { dnsLookup, httpsAgent } from './dns-lookup.js';

const CACHE_TTL_MS = 15 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_TREE_FILES = 22;
const MAX_TOTAL_CODE_BYTES = 260_000;
const CODE_SHINGLE_SIZE = 5;

const repoCache = new Map();

const CODE_STOP_WORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'import', 'from', 'export', 'default',
  'class', 'extends', 'new', 'this', 'super', 'async', 'await', 'try', 'catch', 'finally',
  'throw', 'true', 'false', 'null', 'undefined', 'void', 'typeof', 'instanceof', 'delete',
  'if', 'else', 'switch', 'case', 'break', 'continue', 'for', 'while', 'do', 'of', 'in',
  'public', 'private', 'protected', 'static', 'final', 'interface', 'implements', 'package',
  'def', 'self', 'none', 'elif', 'pass', 'lambda', 'with', 'yield', 'global', 'nonlocal',
  'print', 'console', 'log', 'error', 'warn', 'info', 'length', 'size', 'push', 'map',
  'filter', 'reduce', 'forEach', 'slice', 'split', 'join', 'trim', 'replace', 'includes',
  'indexOf', 'find', 'some', 'every', 'keys', 'values', 'entries', 'object', 'array',
  'string', 'number', 'boolean', 'promise', 'res', 'req', 'err', 'data', 'item', 'items',
  'index', 'idx', 'val', 'value', 'result', 'response', 'status', 'json', 'text', 'props',
  'state', 'set', 'get', 'div', 'span', 'button', 'input', 'form', 'label', 'section',
  'article', 'header', 'footer', 'main', 'nav', 'title', 'name', 'type', 'className',
  'style', 'src', 'href', 'alt', 'key', 'id', 'onClick', 'onChange', 'onSubmit', 'target',
  'react', 'useState', 'useEffect', 'useCallback', 'useMemo', 'express', 'app', 'router',
]);

const FEATURE_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'using', 'use', 'used',
  'are', 'was', 'were', 'will', 'can', 'its', 'our', 'their', 'your', 'has', 'have',
  'not', 'but', 'all', 'any', 'each', 'more', 'than', 'project', 'system', 'application',
  'app', 'based', 'which', 'to', 'of', 'in', 'on', 'by', 'or', 'as', 'at', 'is', 'be',
  'it', 'an', 'a', 'feature', 'features', 'module', 'support', 'provides', 'provide',
  'allows', 'allow', 'users', 'user',
]);

const ALLOWED_CODE_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.py', '.java', '.c', '.cpp', '.h', '.hpp',
  '.php', '.html', '.css', '.scss',
  '.sql', '.json', '.yml', '.yaml',
  '.cs', '.go', '.rs', '.rb', '.vue', '.svelte',
]);

const IGNORED_DIRS = new Set([
  'node_modules', 'vendor', 'dist', 'build', 'coverage', '.git', '.next', '.nuxt',
  'target', '__pycache__', '.venv', 'venv', 'env', '.idea', '.vscode',
]);

const GENERIC_FILENAMES = new Set([
  'index', 'app', 'main', 'server', 'client', 'styles', 'style', 'package', 'package-lock',
  'tsconfig', 'vite.config', 'readme', 'license', 'utils', 'helpers', 'config', 'constants',
]);

const CAPABILITY_RULES = [
  {
    key: 'auth_rbac',
    label: 'User Authentication & Role-Based Access Control',
    pattern: /(login|signin|signup|register|jwt|oauth|session|auth|role|permission|password|bcrypt|passport)/i,
  },
  {
    key: 'admin_console',
    label: 'Admin Governance & Management Dashboard',
    pattern: /(admin|moderate|moderation|suspend|reactivate|college|institution|directory)/i,
  },
  {
    key: 'review_workflow',
    label: 'Multi-Stage Review & Approval Workflow',
    pattern: /(approve|approval|reject|changes_requested|verify|verification|review|workflow)/i,
  },
  {
    key: 'similarity_check',
    label: 'Similarity / Plagiarism Analysis Engine',
    pattern: /(similarity|plagiarism|shingle|jaccard|cosine|originality|compare|comparison)/i,
  },
  {
    key: 'file_upload_storage',
    label: 'Document Upload & Cloud Object Storage',
    pattern: /(multer|s3client|putobject|getobject|presigner|upload|storage|cloudinary|bucket)/i,
  },
  {
    key: 'pdf_doc_parsing',
    label: 'PDF / Document Text Extraction',
    pattern: /(pdfjs|pdf-parse|mammoth|docx|extracttext|pdftotext)/i,
  },
  {
    key: 'search_discovery',
    label: 'Search, Filtering & Catalogue Discovery',
    pattern: /(search|filter|sortby|query|catalogue|catalog|discover|browse)/i,
  },
  {
    key: 'analytics_charts',
    label: 'Analytics, Metrics & Data Visualization',
    pattern: /(analytics|metrics|chart|recharts|chart\.js|dashboard|statistics|kpi|summary)/i,
  },
  {
    key: 'email_notifications',
    label: 'Email Delivery, Invitations & Notifications Inbox',
    pattern: /(nodemailer|smtp|sendgrid|resend|mailto|inbox|notification|alert|email_token|invite)/i,
  },
  {
    key: 'realtime_chat',
    label: 'Real-Time Messaging / Live Updates',
    pattern: /(socket\.io|websocket|realtime|sse|eventsource|chat|message)/i,
  },
  {
    key: 'ai_ml',
    label: 'AI / Machine Learning Inference & Vision',
    pattern: /(tensorflow|pytorch|sklearn|scikit|opencv|cv2|face_recognition|yolo|openai|gemini|llm|embedding|predict|model)/i,
  },
  {
    key: 'database_sql',
    label: 'Database Schema, Queries & Persistence',
    pattern: /(postgresql|postgres|mongoose|prisma|sequelize|typeorm|sqlite|mysql|create table|pool\.query)/i,
  },
  {
    key: 'rest_api',
    label: 'REST API Backend & Server Endpoints',
    pattern: /(app\.(get|post|put|patch|delete)|router\.(get|post|put|patch|delete)|@app\.route|fastapi|express\()/i,
  },
  {
    key: 'export_reports',
    label: 'Report / CSV / PDF Export Generation',
    pattern: /(csv|xlsx|export|download|generatepdf|report)/i,
  },
  {
    key: 'media_video',
    label: 'Video / Multimedia Streaming & Playback',
    pattern: /(<video|video\/mp4|ffmpeg|media|stream|demo_video)/i,
  },
  {
    key: 'payments',
    label: 'Online Payment & Billing Integration',
    pattern: /(stripe|razorpay|paypal|checkout|invoice|payment)/i,
  },
  {
    key: 'iot_hardware',
    label: 'IoT Sensor & Hardware Telemetry Integration',
    pattern: /(mqtt|arduino|esp32|raspberry|sensor|telemetry|gpio)/i,
  },
  {
    key: 'blockchain',
    label: 'Blockchain / Smart Contract Verification',
    pattern: /(solidity|ethers|web3|metamask|smart contract|blockchain|hardhat)/i,
  },
];

export function normalizeGithubRepoUrl(urlString) {
  if (!urlString) return '';
  try {
    const parsed = new URL(String(urlString).trim());
    if (!parsed.hostname.toLowerCase().includes('github.com')) return '';
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return '';
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return '';
    return `https://github.com/${owner}/${repo}`;
  } catch {
    return '';
  }
}

export function extractStudentKeyFeatures(project = {}) {
  const candidates = [];

  if (Array.isArray(project.features)) {
    candidates.push(...project.features.map((item) => String(item || '')));
  } else if (typeof project.features === 'string' && project.features.trim()) {
    candidates.push(project.features);
  }

  const description = String(project.description || '');
  const keyFeatureMatch = description.match(/Key Features:\s*([\s\S]*?)(?:\n\n[A-Z][A-Za-z\s]+:|$)/i);
  if (keyFeatureMatch && keyFeatureMatch[1]) {
    candidates.push(keyFeatureMatch[1]);
  }

  const items = [];
  const seen = new Set();

  for (const block of candidates) {
    const rawLines = String(block || '')
      .split(/\r?\n|;|•|\|/)
      .flatMap((line) => {
        const cleaned = line.trim();
        if (!cleaned) return [];
        // If student typed a comma-separated list on one line without periods, split by comma.
        if (cleaned.includes(',') && !cleaned.includes('.') && cleaned.split(',').length >= 2) {
          return cleaned.split(',');
        }
        return [cleaned];
      });

    for (const rawLine of rawLines) {
      const cleaned = rawLine
        .replace(/^[-*•\d.)\]]+\s*/, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length < 3 || cleaned.length > 160) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        label: cleaned,
        source: 'student',
        category: 'Student Key Feature',
      });
    }
  }

  return items.slice(0, 20);
}

export function parseReadmeFeatures(readmeText = '') {
  const text = String(readmeText || '');
  if (!text.trim()) return [];

  const items = [];
  const seen = new Set();
  const lines = text.split(/\r?\n/);
  let inFeatureSection = false;

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,4}\s+(.+)/);
    if (headingMatch) {
      const heading = headingMatch[1].replace(/[#*`]/g, '').trim();
      inFeatureSection = /(feature|capabilit|highlight|module|functionality|what it does|key points)/i.test(heading);
      continue;
    }

    if (inFeatureSection) {
      const bulletMatch = line.match(/^\s*(?:[-*+•]|\d+[.)])\s+(.+)/);
      if (bulletMatch) {
        const cleaned = bulletMatch[1]
          .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
          .replace(/[*_`~]/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleaned.length >= 4 && cleaned.length <= 160) {
          const key = cleaned.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            items.push({
              label: cleaned,
              source: 'github_readme',
              category: 'GitHub README Feature',
            });
          }
        }
      }
    }
  }

  return items.slice(0, 15);
}

export function tokenizeCode(text = '') {
  const rawMatches = String(text || '')
    // Split camelCase and snake_case so identifiers match conceptually
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_/.-]+/g, ' ')
    .toLowerCase()
    .match(/[a-z0-9]{3,}/g) || [];

  const tokens = [];
  for (const word of rawMatches) {
    if (CODE_STOP_WORDS.has(word)) continue;
    if (/^\d+$/.test(word)) continue;
    tokens.push(word);
  }
  return tokens;
}

export function buildTokenShingles(tokenList, size = CODE_SHINGLE_SIZE) {
  const shingles = new Set();
  for (let i = 0; i <= tokenList.length - size; i += 1) {
    shingles.add(tokenList.slice(i, i + size).join(' '));
  }
  return shingles;
}

export function extractCodeFeaturesAndStats(files = []) {
  const tokenSet = new Set();
  const orderedTokens = [];
  const fileBasenames = new Set();
  const dependencies = new Set();
  const codeFeatures = [];
  const seenCapabilities = new Set();
  const discoveredRoutes = new Set();
  const discoveredPages = new Set();

  const combinedTextParts = [];

  for (const file of files) {
    const filePath = String(file.path || '');
    const content = String(file.content || '');
    if (!filePath && !content) continue;

    combinedTextParts.push(`// ${filePath}\n${content}`);

    const baseWithExt = filePath.split('/').pop() || '';
    const baseName = baseWithExt.replace(/\.[^.]+$/, '').toLowerCase();
    if (baseName && baseName.length >= 3 && !GENERIC_FILENAMES.has(baseName)) {
      fileBasenames.add(baseName);
    }

    // Detect UI/page modules from file path
    const pageMatch = filePath.match(/(?:^|\/)(?:pages|views|screens|routes|controllers)\/([A-Za-z0-9_-]+)\./i);
    if (pageMatch && pageMatch[1]) {
      const readablePage = pageMatch[1]
        .replace(/(Page|View|Screen|Controller|Route|Routes)$/i, '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[-_]+/g, ' ')
        .trim();
      if (readablePage.length >= 3) {
        discoveredPages.add(readablePage);
      }
    }

    // Parse package.json dependencies
    if (baseWithExt.toLowerCase() === 'package.json') {
      try {
        const pkg = JSON.parse(content);
        const allDeps = {
          ...(pkg.dependencies || {}),
          ...(pkg.devDependencies || {}),
        };
        for (const dep of Object.keys(allDeps)) {
          dependencies.add(dep.toLowerCase());
        }
      } catch {
        // Ignore malformed package.json
      }
    }

    // Parse requirements.txt packages
    if (baseWithExt.toLowerCase() === 'requirements.txt') {
      for (const line of content.split(/\r?\n/)) {
        const clean = line.split(/[#=<>~!\[]/)[0].trim().toLowerCase();
        if (clean.length >= 2) dependencies.add(clean);
      }
    }

    // Detect backend API route endpoints
    const routeMatches = content.matchAll(/(?:app|router)\.(?:get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/gi);
    for (const match of routeMatches) {
      if (match[1] && match[1].startsWith('/')) {
        discoveredRoutes.add(match[1].split('/').slice(0, 4).join('/'));
      }
    }

    const fileTokens = tokenizeCode(`${filePath} ${content}`);
    for (const tok of fileTokens) {
      tokenSet.add(tok);
      if (orderedTokens.length < 15_000) {
        orderedTokens.push(tok);
      }
    }
  }

  const combinedCorpus = combinedTextParts.join('\n');

  for (const rule of CAPABILITY_RULES) {
    if (rule.pattern.test(combinedCorpus) || [...dependencies].some((dep) => rule.pattern.test(dep))) {
      seenCapabilities.add(rule.key);
      codeFeatures.push({
        key: rule.key,
        label: rule.label,
        source: 'github_code',
        category: 'Code Capability',
      });
    }
  }

  if (discoveredPages.size > 0) {
    const pagesPreview = [...discoveredPages].slice(0, 6).join(', ');
    codeFeatures.push({
      key: 'ui_pages',
      label: `UI Views & Modules (${pagesPreview})`,
      source: 'github_code',
      category: 'Code Module',
    });
  }

  if (discoveredRoutes.size > 0) {
    const routesPreview = [...discoveredRoutes].slice(0, 5).join(', ');
    codeFeatures.push({
      key: 'api_endpoints',
      label: `API Endpoints (${routesPreview})`,
      source: 'github_code',
      category: 'Backend API',
    });
  }

  return {
    codeFeatures: codeFeatures.slice(0, 20),
    codeTokens: tokenSet,
    codeShingles: buildTokenShingles(orderedTokens, CODE_SHINGLE_SIZE),
    fileBasenames,
    dependencies,
    discoveredPages: [...discoveredPages].slice(0, 12),
    discoveredRoutes: [...discoveredRoutes].slice(0, 12),
    capabilityKeys: seenCapabilities,
  };
}

function setOverlap(setA, setB) {
  if (!setA?.size || !setB?.size) return { jaccard: 0, containment: 0, shared: [] };
  const shared = [];
  for (const item of setA) {
    if (setB.has(item)) shared.push(item);
  }
  const unionSize = new Set([...setA, ...setB]).size;
  return {
    jaccard: unionSize ? (shared.length / unionSize) * 100 : 0,
    containment: (shared.length / setA.size) * 100,
    shared,
  };
}

export function compareCodebases(snapshotA, snapshotB) {
  if (!snapshotA || !snapshotB || !snapshotA.codeTokens?.size || !snapshotB.codeTokens?.size) {
    return {
      comparedWithSourceCode: false,
      codeSimilarityPercentage: null,
      sharedDependencies: [],
      sharedFilePatterns: [],
      sharedCodeTokens: [],
    };
  }

  const shingleOverlap = setOverlap(snapshotA.codeShingles, snapshotB.codeShingles);
  const shingleScore = Math.max(shingleOverlap.jaccard, shingleOverlap.containment * 0.9);

  const tokenOverlap = setOverlap(snapshotA.codeTokens, snapshotB.codeTokens);
  const tokenScore = Math.max(tokenOverlap.jaccard, tokenOverlap.containment * 0.8);

  const fileOverlap = setOverlap(snapshotA.fileBasenames, snapshotB.fileBasenames);
  const depOverlap = setOverlap(snapshotA.dependencies, snapshotB.dependencies);
  const structureScore = (fileOverlap.jaccard * 0.65) + (depOverlap.jaccard * 0.35);

  const combined = Math.max(
    shingleScore,
    shingleScore * 0.45 + tokenScore * 0.40 + structureScore * 0.15,
  );

  return {
    comparedWithSourceCode: true,
    codeSimilarityPercentage: Number(Math.min(100, combined).toFixed(2)),
    sharedDependencies: depOverlap.shared.slice(0, 10),
    sharedFilePatterns: fileOverlap.shared.slice(0, 10),
    sharedCodeTokens: tokenOverlap.shared.slice(0, 12),
  };
}

function featureTokens(label) {
  const words = String(label || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !FEATURE_STOP_WORDS.has(w));
  return new Set(words);
}

function featureMatchScore(featA, featB) {
  if (featA.key && featB.key && !['ui_pages', 'api_endpoints'].includes(featA.key) && featA.key === featB.key) {
    return 100;
  }
  const tokensA = featureTokens(featA.label);
  const tokensB = featureTokens(featB.label);
  if (!tokensA.size || !tokensB.size) return 0;

  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared += 1;
  }
  const minSize = Math.min(tokensA.size, tokensB.size);
  const unionSize = new Set([...tokensA, ...tokensB]).size;
  const containment = minSize ? (shared / minSize) * 100 : 0;
  const jaccard = unionSize ? (shared / unionSize) * 100 : 0;
  return Math.max(jaccard, containment * 0.85);
}

function mergeDistinctFeatures(...featureLists) {
  const merged = [];
  for (const list of featureLists) {
    for (const item of list || []) {
      if (!item?.label) continue;
      const duplicate = merged.some((existing) => featureMatchScore(existing, item) >= 75);
      if (!duplicate) {
        merged.push(item);
      }
    }
  }
  return merged.slice(0, 22);
}

export function compareProjectFeatures({
  proposalProject = {},
  proposalRepoSnapshot = null,
  previousProject = {},
  previousRepoSnapshot = null,
}) {
  const proposalStudentFeatures = extractStudentKeyFeatures(proposalProject);
  const proposalReadmeFeatures = proposalRepoSnapshot?.readmeFeatures || [];
  const proposalCodeFeatures = proposalRepoSnapshot?.codeFeatures || [];

  const previousStudentFeatures = extractStudentKeyFeatures(previousProject);
  const previousReadmeFeatures = previousRepoSnapshot?.readmeFeatures || [];
  const previousCodeFeatures = previousRepoSnapshot?.codeFeatures || [];

  const proposalFeatures = mergeDistinctFeatures(
    proposalStudentFeatures,
    proposalCodeFeatures,
    proposalReadmeFeatures,
  );
  const previousFeatures = mergeDistinctFeatures(
    previousStudentFeatures,
    previousCodeFeatures,
    previousReadmeFeatures,
  );

  const sharedFeatures = [];
  const proposalOnlyFeatures = [];
  const matchedPreviousIndexes = new Set();

  for (const propFeat of proposalFeatures) {
    let bestScore = 0;
    let bestPrevIdx = -1;

    previousFeatures.forEach((prevFeat, idx) => {
      const score = featureMatchScore(propFeat, prevFeat);
      if (score > bestScore) {
        bestScore = score;
        bestPrevIdx = idx;
      }
    });

    if (bestScore >= 42 && bestPrevIdx !== -1) {
      matchedPreviousIndexes.add(bestPrevIdx);
      sharedFeatures.push({
        proposalFeature: propFeat.label,
        previousFeature: previousFeatures[bestPrevIdx].label,
        source: propFeat.source,
        similarity: Number(bestScore.toFixed(0)),
      });
    } else {
      proposalOnlyFeatures.push({
        label: propFeat.label,
        source: propFeat.source,
        category: propFeat.category || 'Feature',
      });
    }
  }

  const previousOnlyFeatures = previousFeatures
    .filter((_, idx) => !matchedPreviousIndexes.has(idx))
    .map((feat) => ({
      label: feat.label,
      source: feat.source,
      category: feat.category || 'Feature',
    }));

  return {
    proposalFeatures: proposalFeatures.map(({ label, source, category }) => ({ label, source, category })),
    previousFeatures: previousFeatures.map(({ label, source, category }) => ({ label, source, category })),
    sharedFeatures,
    proposalOnlyFeatures,
    previousOnlyFeatures,
  };
}

function githubRequest(urlString, accept = 'application/vnd.github+json') {
  const target = new URL(urlString);
  const headers = {
    Accept: accept,
    'User-Agent': 'ProjectVault-CodeCompare/1.0',
  };
  if (process.env.GITHUB_TOKEN && target.hostname.toLowerCase() === 'api.github.com') {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  return new Promise((resolve, reject) => {
    const req = https.request(
      target,
      {
        method: 'GET',
        headers,
        agent: httpsAgent,
        lookup: dnsLookup,
        timeout: 7000,
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, target);
          if (nextUrl.protocol === 'https:' && ['api.github.com', 'raw.githubusercontent.com', 'github.com'].includes(nextUrl.hostname.toLowerCase())) {
            resolve(githubRequest(nextUrl.toString(), accept));
            return;
          }
        }
        const chunks = [];
        let bytes = 0;
        res.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes <= 512_000) chunks.push(chunk);
        });
        res.on('end', () => resolve({
          status: res.statusCode || 500,
          body: Buffer.concat(chunks),
        }));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('GitHub request timed out')));
    req.on('error', reject);
    req.end();
  });
}

function scoreFilePriority(filePath) {
  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() || '';
  if (base === 'package.json' || base === 'requirements.txt' || base === 'pyproject.toml') return 0;
  if (/(^|\/)(server|app|main|routes|router|api)\./.test(lower)) return 1;
  if (/(^|\/)(routes|controllers|services|models|pages|views|components|src)\//.test(lower)) return 2;
  if (base.includes('readme')) return 4;
  return 3;
}

export async function fetchGithubRepoSnapshot(repoUrl) {
  const normalizedUrl = normalizeGithubRepoUrl(repoUrl);
  if (!normalizedUrl) return null;

  const cached = repoCache.get(normalizedUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const parsed = new URL(normalizedUrl);
    const [owner, repoName] = parsed.pathname.split('/').filter(Boolean);
    const apiBase = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;

    const repoRes = await githubRequest(apiBase);
    if (repoRes.status !== 200) {
      repoCache.set(normalizedUrl, { value: null, expiresAt: Date.now() + NEGATIVE_CACHE_TTL_MS });
      return null;
    }
    const repoMeta = JSON.parse(repoRes.body.toString('utf8'));
    const branch = repoMeta.default_branch || 'main';

    const [treeRes, readmeRes] = await Promise.all([
      githubRequest(`${apiBase}/git/trees/${encodeURIComponent(branch)}?recursive=1`).catch(() => null),
      githubRequest(`${apiBase}/readme`).catch(() => null),
    ]);

    let readmeText = '';
    if (readmeRes && readmeRes.status === 200) {
      try {
        const readmeJson = JSON.parse(readmeRes.body.toString('utf8'));
        if (readmeJson.encoding === 'base64' && readmeJson.content) {
          readmeText = Buffer.from(readmeJson.content.replace(/\s/g, ''), 'base64').toString('utf8').slice(0, 40_000);
        }
      } catch {
        // Optional README
      }
    }

    let selectedFiles = [];
    if (treeRes && treeRes.status === 200) {
      try {
        const treeJson = JSON.parse(treeRes.body.toString('utf8'));
        if (Array.isArray(treeJson.tree)) {
          selectedFiles = treeJson.tree
            .filter((entry) => {
              if (entry.type !== 'blob' || !entry.path || !entry.size || entry.size > 70_000) return false;
              const parts = entry.path.split('/');
              if (parts.some((p) => IGNORED_DIRS.has(p))) return false;
              const fname = parts[parts.length - 1].toLowerCase();
              if (fname.endsWith('.min.js') || fname.endsWith('.min.css') || fname.includes('lock')) return false;
              const ext = fname.includes('.') ? `.${fname.split('.').pop()}` : '';
              return ALLOWED_CODE_EXTENSIONS.has(ext);
            })
            .sort((a, b) => scoreFilePriority(a.path) - scoreFilePriority(b.path))
            .slice(0, MAX_TREE_FILES);
        }
      } catch {
        // Ignore tree parse error
      }
    }

    const fetchedFiles = [];
    let totalBytes = 0;

    // Fetch raw files in small batches of 5
    for (let i = 0; i < selectedFiles.length; i += 5) {
      if (totalBytes >= MAX_TOTAL_CODE_BYTES) break;
      const batch = selectedFiles.slice(i, i + 5);
      const results = await Promise.all(
        batch.map(async (file) => {
          const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/${encodeURIComponent(branch)}/${file.path
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`;
          try {
            const fileRes = await githubRequest(rawUrl, 'text/plain');
            if (fileRes.status !== 200) return null;
            const content = fileRes.body.toString('utf8');
            if (!content || content.includes('\u0000')) return null;
            return { path: file.path, content: content.slice(0, 45_000) };
          } catch {
            return null;
          }
        }),
      );
      for (const item of results) {
        if (!item) continue;
        if (totalBytes >= MAX_TOTAL_CODE_BYTES) break;
        fetchedFiles.push(item);
        totalBytes += Buffer.byteLength(item.content, 'utf8');
      }
    }

    const codeStats = extractCodeFeaturesAndStats(fetchedFiles);
    const readmeFeatures = parseReadmeFeatures(readmeText);

    const snapshot = {
      repoUrl: normalizedUrl,
      fullName: repoMeta.full_name || `${owner}/${repoName}`,
      description: repoMeta.description || '',
      language: repoMeta.language || null,
      topics: Array.isArray(repoMeta.topics) ? repoMeta.topics : [],
      stars: repoMeta.stargazers_count ?? null,
      branch,
      readmeText,
      readmeFeatures,
      sampledFilesCount: fetchedFiles.length,
      filePaths: fetchedFiles.map((f) => f.path).slice(0, 30),
      ...codeStats,
      analyzedAt: new Date().toISOString(),
    };

    repoCache.set(normalizedUrl, { value: snapshot, expiresAt: Date.now() + CACHE_TTL_MS });
    return snapshot;
  } catch {
    repoCache.set(normalizedUrl, { value: null, expiresAt: Date.now() + NEGATIVE_CACHE_TTL_MS });
    return null;
  }
}

export function extractSnapshotFromExternalContent(ref) {
  if (!ref?.content_text) return null;
  const raw = String(ref.content_text);
  const sourceIdx = raw.indexOf('SOURCE CODE:');
  const readmePart = sourceIdx === -1 ? raw : raw.slice(0, sourceIdx).replace(/^PROJECT README:\s*/i, '').trim();
  const codePart = sourceIdx === -1 ? '' : raw.slice(sourceIdx + 'SOURCE CODE:'.length);

  const files = [];
  if (codePart) {
    const fileSections = codePart.split(/\n\/\/ FILE:\s+/);
    for (const section of fileSections) {
      const trimmed = section.trim();
      if (!trimmed) continue;
      const firstNewline = trimmed.indexOf('\n');
      if (firstNewline === -1) {
        files.push({ path: trimmed, content: '' });
      } else {
        files.push({
          path: trimmed.slice(0, firstNewline).trim(),
          content: trimmed.slice(firstNewline + 1),
        });
      }
    }
  }

  const readmeFeatures = parseReadmeFeatures(readmePart);
  const codeStats = extractCodeFeaturesAndStats(files);

  return {
    repoUrl: normalizeGithubRepoUrl(ref.source_url) || ref.source_url || null,
    fullName: ref.title,
    readmeText: readmePart,
    readmeFeatures,
    sampledFilesCount: files.length,
    ...codeStats,
  };
}
