import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { dnsLookup, httpsAgent } from './dns-lookup.js';
import { isDatabaseConfigured, pool } from './db.js';
import { importExternalProject } from './external-projects.js';
import { extractReportText } from './report-extractor.js';
import { compareReportAgainstSources } from './report-similarity.js';
import {
  buildGithubSearchQuery,
} from './proposal-similarity.js';
import {
  getProjectSimilarityDetails,
  getSimilaritySummaries,
  runFinalSubmissionSimilarity,
  runProposalAndGithubSimilarity,
} from './similarity-service.js';

const app = express();
const port = Number(process.env.PORT || 4000);
const development = process.env.NODE_ENV !== 'production';
const appUrl = (process.env.APP_URL || (development ? 'http://127.0.0.1:5173' : '')).replace(/\/$/, '');
const neonAuthBaseUrl = process.env.NEON_AUTH_BASE_URL?.replace(/\/$/, '');
const neonAuthOrigin = neonAuthBaseUrl ? new URL(neonAuthBaseUrl).origin : null;
const neonAuthJwks = process.env.NEON_AUTH_JWKS_URL
  ? createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL), {
      [customFetch]: (url, options) => fetchExternal(url, options),
    })
  : null;
const neonFunctionUrl = process.env.NEON_FUNCTION_HELLO_BASE_URL;
const storageBucket = 'assets';
const isStorageConfigured = Boolean(
  process.env.AWS_ACCESS_KEY_ID
  && process.env.AWS_SECRET_ACCESS_KEY
  && process.env.AWS_ENDPOINT_URL_S3
  && process.env.AWS_REGION,
);
const storageClient = isStorageConfigured
  ? new S3Client({
      endpoint: process.env.AWS_ENDPOINT_URL_S3,
      region: process.env.AWS_REGION,
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
      requestHandler: new NodeHttpHandler({ httpsAgent }),
    })
  : null;
const uploadRoot = path.resolve(process.env.UPLOAD_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'uploads'));
const maxUploadBytes = 500 * 1024 * 1024;
const allowedRoles = new Set(['student', 'faculty', 'admin']);
const fileTypes = new Map([
  ['pdf', 'application/pdf'],
  ['doc', 'application/msword'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['mp4', 'video/mp4'],
  ['mov', 'video/quicktime'],
  ['webm', 'video/webm'],
  ['m4v', 'video/x-m4v'],
]);

if (!appUrl) {
  throw new Error('APP_URL is required.');
}
for (const [label, value] of [['APP_URL', appUrl]]) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid HTTP or HTTPS URL.`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${label} must be a valid HTTP or HTTPS URL without embedded credentials.`);
  }
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
    throw new Error(`${label} must use HTTPS in production.`);
  }
}

fs.mkdirSync(uploadRoot, { recursive: true });

const allowedOrigins = [...new Set([
  appUrl,
  ...(process.env.CORS_ORIGIN || (development ? 'http://127.0.0.1:5173,http://localhost:5173' : ''))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
])];

function isDevelopmentLocalOrigin(origin) {
  if (!development || !origin) return false;
  try {
    const parsed = new URL(origin);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    return false;
  } catch {
    return false;
  }
}

function getLanIpv4Addresses() {
  const interfaces = os.networkInterfaces();
  const scored = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    const lowerName = name.toLowerCase();
    const isVirtualName = /virtual|vbox|vmware|vethernet|hyper-v|wsl|docker|tap|tun|bridge/.test(lowerName);
    for (const info of entries || []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      const mac = String(info.mac || '').toLowerCase();
      const isVirtualMac = mac.startsWith('0a:00:27') || mac.startsWith('00:50:56') || mac.startsWith('00:0c:29');
      const isVirtualSubnet = info.address.startsWith('192.168.56.');
      if (isVirtualName || isVirtualMac || isVirtualSubnet) continue;

      let priority = 2;
      if (/wi-?fi|wlan|wireless/.test(lowerName)) priority = 0;
      else if (/ethernet|lan/.test(lowerName)) priority = 1;
      scored.push({ address: info.address, priority });
    }
  }
  scored.sort((a, b) => a.priority - b.priority);
  return scored.map((item) => item.address);
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'no-referrer' },
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin) || isDevelopmentLocalOrigin(origin)) {
      callback(null, true);
      return;
    }
    callback(httpError(403, 'Origin is not allowed by CORS.', 'origin_not_allowed'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  maxAge: 600,
}));
app.use('/api/neon-auth', proxyNeonAuth);
app.use(express.json({ limit: '1mb' }));
app.use('/api', (req, _res, next) => {
  if (!isDatabaseConfigured && !['/health', '/'].includes(req.path)) {
    next(httpError(503, 'Set DATABASE_URL in the root .env.local from Neon CLI or in backend/.env, then restart the API.', 'database_not_configured'));
    return;
  }
  next();
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

const schemas = {
  colleges: new Set(['id', 'college_name', 'created_at']),
  profiles: new Set(['id', 'email', 'full_name', 'role', 'college_id', 'department', 'student_faculty_id', 'batch', 'status', 'email_verified_at', 'created_at']),
  projects: new Set([
    'id', 'college_id', 'title', 'description', 'features', 'technologies', 'department',
    'year_batch', 'domain', 'team_name', 'faculty_guide_id', 'faculty_guide_name',
    'student_id', 'student_name', 'team_members', 'status', 'github_url', 'demo_url',
    'report_path', 'demo_video_path', 'faculty_feedback', 'created_at', 'updated_at',
  ]),
  project_team_members: new Set(['id', 'project_id', 'member_name', 'member_email', 'created_at']),
  project_reviews: new Set(['id', 'project_id', 'faculty_id', 'review_type', 'decision', 'comments', 'created_at', 'reviewed_at']),
  faq_questions: new Set(['id', 'user_id', 'question', 'answer', 'status', 'created_at', 'answered_at', 'answered_by']),
};

const selectGrants = {
  colleges: new Set(['public', 'authenticated']),
  projects: new Set(['public', 'authenticated']),
  faq_questions: new Set(['public', 'authenticated']),
  profiles: new Set(['authenticated']),
  project_team_members: new Set(['authenticated']),
  project_reviews: new Set(['authenticated']),
};

function normalizeSmtpPassword(host, password) {
  const raw = String(password || '').trim();
  if (!raw) return '';
  if (/gmail/i.test(String(host || ''))) {
    const compact = raw.replace(/\s+/g, '');
    if (compact.length === 16) return compact;
  }
  return raw;
}

let activeSmtpConfig = process.env.SMTP_USER?.trim() && process.env.SMTP_PASSWORD?.trim()
  ? (() => {
      const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
      const user = process.env.SMTP_USER.trim();
      return {
        host,
        port: Number(process.env.SMTP_PORT || 587),
        user,
        pass: normalizeSmtpPassword(host, process.env.SMTP_PASSWORD),
        from: (process.env.SMTP_FROM || user).trim(),
      };
    })()
  : null;

function buildMailerTransport(cfg) {
  if (!cfg?.host || !cfg?.user || !cfg?.pass) return null;
  const portNum = Number(cfg.port || 587);
  return nodemailer.createTransport({
    host: cfg.host,
    port: portNum,
    secure: portNum === 465,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: {
      user: cfg.user,
      pass: normalizeSmtpPassword(cfg.host, cfg.pass),
    },
  });
}

let activeMailer = buildMailerTransport(activeSmtpConfig);
let storedSmtpLoadPromise = null;

function getSmtpCipherKey() {
  const material = process.env.SMTP_SETTINGS_SECRET || process.env.DATABASE_URL || 'projectvault-local-smtp-key';
  return crypto.createHash('sha256').update(material).digest();
}

function encryptSmtpConfig(cfg) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getSmtpCipherKey(), iv);
  const plaintext = JSON.stringify(cfg);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  };
}

function decryptSmtpConfig(payload) {
  if (!payload?.iv || !payload?.tag || !payload?.data) return null;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getSmtpCipherKey(),
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(decrypted);
}

async function ensureAppSettingsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function persistSmtpSettingsToDb(cfg) {
  if (!isDatabaseConfigured) return;
  await ensureAppSettingsTable();
  const envelope = encryptSmtpConfig(cfg);
  await pool.query(
    `INSERT INTO app_settings (key, value_json, updated_at)
     VALUES ('smtp_config', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
       SET value_json = EXCLUDED.value_json, updated_at = NOW()`,
    [JSON.stringify(envelope)],
  );
}

async function ensureStoredSmtpLoaded() {
  if (isSmtpConfigured() || !isDatabaseConfigured) return;
  if (!storedSmtpLoadPromise) {
    storedSmtpLoadPromise = (async () => {
      try {
        await ensureAppSettingsTable();
        const { rows } = await pool.query(
          "SELECT value_json FROM app_settings WHERE key = 'smtp_config' LIMIT 1",
        );
        const restored = decryptSmtpConfig(rows[0]?.value_json);
        if (restored?.host && restored?.user && restored?.pass) {
          activeSmtpConfig = restored;
          activeMailer = buildMailerTransport(restored);
        }
      } catch (err) {
        console.warn('Could not load saved SMTP settings from database:', err.message);
      }
    })();
  }
  await storedSmtpLoadPromise;
}

function httpError(status, message, code = 'request_error') {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

const maxReportBytes = 20 * 1024 * 1024;

async function getStorageObjectBuffer(storageKey) {
  if (!storageClient) {
    throw httpError(503, 'Neon Object Storage is not configured.', 'storage_not_configured');
  }

  const response = await storageClient.send(
    new GetObjectCommand({
      Bucket: storageBucket,
      Key: storageKey,
    }),
  );

  if (response.ContentLength > maxReportBytes) {
    throw httpError(413, 'Report files must be 20 MB or smaller.');
  }

  if (!response.Body) {
    throw httpError(422, 'The uploaded report could not be downloaded.');
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of response.Body) {
    const buffer = Buffer.from(chunk);
    totalBytes += buffer.length;

    if (totalBytes > maxReportBytes) {
      throw httpError(413, 'Report files must be 20 MB or smaller.');
    }

    chunks.push(buffer);
  }

  return Buffer.concat(chunks, totalBytes);
}

async function getCollegeSimilaritySources(client, currentProjectId) {
  const { rows } = await client.query(
    `SELECT
        p.id AS project_id,
        p.title,
        pf.storage_key,
        pf.content_type
     FROM projects p
     JOIN project_files pf
       ON pf.project_id = p.id
      AND pf.storage_key = p.report_path
     WHERE p.id <> $1
       AND p.report_path IS NOT NULL
       AND pf.content_type IN (
         'application/pdf',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
       )
     ORDER BY p.updated_at DESC`,
    [currentProjectId],
  );

  return rows;
}

async function getOnlineSimilaritySources(client, ownerId) {
  const { rows } = await client.query(
    `SELECT
        id,
        title,
        source_type,
        source_url,
        content_text
     FROM external_project_references
     WHERE owner_id = $1
     ORDER BY created_at DESC`,
    [ownerId],
  );

  return rows.map((row) => ({
    sourceType: 'online_reference',
    sourceId: row.id,
    title: row.title,
    sourceUrl: row.source_url,
    contentText: row.content_text,
  }));
}

async function loadSimilaritySources(client, currentProjectId, ownerId) {
  const [collegeRows, onlineSources] = await Promise.all([
    getCollegeSimilaritySources(client, currentProjectId),
    getOnlineSimilaritySources(client, ownerId),
  ]);

  const collegeSources = [];

  for (const row of collegeRows) {
    const buffer = await getStorageObjectBuffer(row.storage_key);

    const contentText = await extractReportText(
      buffer,
      row.content_type,
    );

    collegeSources.push({
      sourceType: 'college_project',
      sourceId: row.project_id,
      title: row.title,
      sourceUrl: null,
      contentText,
    });
  }

  return [...collegeSources, ...onlineSources];
}


// Similarity check persistence handled by ./similarity-service.js


function validateWebUrl(value, label) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > 2048) throw httpError(400, `${label} must be a valid web URL.`);
  let url;
  try {
    url = new URL(value);
  } catch {
    throw httpError(400, `${label} must be a valid web URL.`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw httpError(400, `${label} must be an HTTP or HTTPS URL without embedded credentials.`);
  }
  return url.toString();
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

async function retryTransient(operation) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError;
}

function requestExternal(url, options = {}, redirectCount = 0) {
  const target = new URL(url);
  if (target.protocol !== 'https:') throw new Error('Neon service endpoints must use HTTPS.');

  return new Promise((resolve, reject) => {
    const requestHeaders = new Headers(options.headers);
    if (!requestHeaders.has('accept-encoding')) requestHeaders.set('accept-encoding', 'identity');
    const request = https.request(target, {
      method: options.method || 'GET',
      headers: Object.fromEntries(requestHeaders.entries()),
      agent: httpsAgent,
      lookup: dnsLookup,
    }, (response) => {
      const status = response.statusCode || 502;
      const location = response.headers.location;
      if ([301, 302, 303, 307, 308].includes(status) && location) {
        response.resume();
        if (redirectCount >= 5) {
          reject(new Error('Neon service endpoint redirected too many times.'));
          return;
        }
        resolve(requestExternal(new URL(location, target), options, redirectCount + 1));
        return;
      }

      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => {
        const headers = new Headers();
        for (const [name, value] of Object.entries(response.headers)) {
          if (typeof value === 'string') headers.set(name, value);
          else if (Array.isArray(value) && name !== 'set-cookie') headers.set(name, value.join(', '));
        }
        const body = [204, 205, 304].includes(status) ? null : Buffer.concat(chunks);
        resolve(new Response(body, { status, headers }));
      });
    });

    request.setTimeout(8000, () => request.destroy(new Error('Neon service request timed out.')));
    request.on('error', reject);
    request.end(options.body);
  });
}

function fetchExternal(url, options = {}) {
  return retryTransient(() => requestExternal(url, options));
}

function proxyNeonAuth(req, res) {
  if (!neonAuthBaseUrl) {
    res.status(503).json({
      error: { code: 'auth_not_configured', message: 'Neon Auth is not configured.' },
    });
    return;
  }

  const authPath = req.originalUrl.slice('/api/neon-auth'.length);
  const target = new URL(`${neonAuthBaseUrl}${authPath}`);
  const headers = { ...req.headers };
  for (const name of ['connection', 'host', 'transfer-encoding']) delete headers[name];
  if (!headers.origin || allowedOrigins.includes(headers.origin) || isDevelopmentLocalOrigin(headers.origin)) {
    headers.origin = appUrl;
    if (headers.referer) headers.referer = `${appUrl}/`;
  }
  const isPlainHttp = !req.secure && req.get('x-forwarded-proto') !== 'https';
  if (development && isPlainHttp && typeof headers.cookie === 'string') {
    headers.cookie = headers.cookie
      .replace(/(^|;\s*)__pv_secure_/g, '$1__Secure-')
      .replace(/(^|;\s*)__pv_host_/g, '$1__Host-');
  }
  const upstream = https.request(target, {
    method: req.method,
    headers,
    agent: httpsAgent,
    lookup: dnsLookup,
  }, async (response) => {
    const hopByHopHeaders = new Set([
      'connection',
      'keep-alive',
      'proxy-authenticate',
      'proxy-authorization',
      'te',
      'trailer',
      'transfer-encoding',
      'upgrade',
    ]);
    const upstreamSetCookies = Array.isArray(response.headers['set-cookie'])
      ? response.headers['set-cookie']
      : [];
    const hasJwtHeader = Boolean(response.headers['set-auth-jwt']);
    const shouldExchangeJwt = (
      !hasJwtHeader
      && (response.statusCode || 502) >= 200
      && (response.statusCode || 502) < 300
      && upstreamSetCookies.length > 0
      && !authPath.startsWith('/token')
    );

    const writeForwardHeaders = (extraJwt = null) => {
      res.statusCode = response.statusCode || 502;
      for (const [name, value] of Object.entries(response.headers)) {
        if (value === undefined || hopByHopHeaders.has(name)) continue;
        if (name.toLowerCase().startsWith('access-control-')) continue;
        if (name === 'set-cookie') {
          res.setHeader(name, upstreamSetCookies.map((cookie) => {
            let adjusted = cookie.replace(/;\s*domain=[^;]*/i, '');
            adjusted = /;\s*path=[^;]*/i.test(adjusted)
              ? adjusted.replace(/;\s*path=[^;]*/i, '; Path=/')
              : `${adjusted}; Path=/`;
            if (development && isPlainHttp) {
              adjusted = adjusted
                .replace(/^__Secure-/i, '__pv_secure_')
                .replace(/^__Host-/i, '__pv_host_')
                .replace(/;\s*secure/gi, '')
                .replace(/;\s*partitioned/gi, '')
                .replace(/;\s*samesite=none/gi, '; SameSite=Lax');
            }
            return adjusted;
          }));
        } else {
          res.setHeader(name, value);
        }
      }
      if (extraJwt && !response.headers['set-auth-jwt']) {
        res.setHeader('set-auth-jwt', extraJwt);
      }
      res.setHeader('access-control-expose-headers', 'set-auth-jwt');
    };

    if (!shouldExchangeJwt) {
      writeForwardHeaders();
      response.pipe(res);
      return;
    }

    const bodyChunks = [];
    const bodyPromise = new Promise((resolve, reject) => {
      response.on('data', (chunk) => bodyChunks.push(chunk));
      response.on('error', reject);
      response.on('end', resolve);
    });

    const tokenPromise = (async () => {
      try {
        const cookiePairs = upstreamSetCookies
          .map((cookie) => String(cookie).split(';')[0].trim())
          .filter(Boolean)
          .join('; ');
        if (!cookiePairs) return null;
        const tokenRes = await requestExternal(`${neonAuthBaseUrl}/token`, {
          method: 'GET',
          headers: {
            Cookie: cookiePairs,
            Origin: appUrl,
          },
        });
        if (!tokenRes.ok) return null;
        const tokenPayload = await tokenRes.json().catch(() => null);
        return typeof tokenPayload?.token === 'string' && tokenPayload.token.split('.').length === 3
          ? tokenPayload.token
          : null;
      } catch {
        return null;
      }
    })();

    try {
      const [, exchangedJwt] = await Promise.all([bodyPromise, tokenPromise]);
      writeForwardHeaders(exchangedJwt);
      res.end(Buffer.concat(bodyChunks));
    } catch (pipeErr) {
      if (!res.headersSent) {
        res.status(502).json({
          error: { code: 'neon_auth_unavailable', message: 'Neon Auth response stream failed.' },
        });
      } else {
        res.destroy(pipeErr);
      }
    }
  });

  upstream.setTimeout(30_000, () => upstream.destroy(new Error('Neon Auth request timed out.')));
  upstream.on('error', (error) => {
    console.error('Neon Auth proxy failed:', error.message);
    if (!res.headersSent) {
      res.status(502).json({
        error: { code: 'neon_auth_unavailable', message: 'Neon Auth could not be reached.' },
      });
    } else {
      res.destroy(error);
    }
  });
  req.on('aborted', () => upstream.destroy());
  req.pipe(upstream);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function makeOneTimeToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function safeUser(profile) {
  return {
    id: profile.id,
    email: profile.email,
    full_name: profile.full_name,
    name: profile.full_name,
    role: profile.role,
    college_id: profile.college_id,
    collegeId: profile.college_id,
    department: profile.department,
    status: profile.status,
    email_confirmed_at: profile.email_verified_at,
    confirmed_at: profile.email_verified_at,
  };
}

function isSmtpConfigured() {
  return Boolean(activeMailer && activeSmtpConfig?.from);
}

function buildComposeLinks({ to, subject, body }) {
  const cleanTo = String(to || '').trim();
  const cleanSubject = String(subject || '').trim();
  const cleanBody = String(body || '').trim();
  const mailtoUrl = `mailto:${encodeURIComponent(cleanTo)}?subject=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(cleanBody)}`;
  const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(cleanTo)}&su=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(cleanBody)}`;
  return { mailtoUrl, gmailComposeUrl };
}

let messagesTableReadyPromise = null;
async function ensureMessagesTable() {
  if (!messagesTableReadyPromise) {
    messagesTableReadyPromise = pool.query(`
      CREATE TABLE IF NOT EXISTS account_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        recipient_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
        recipient_email TEXT NOT NULL,
        sender_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
        sender_name TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        message_type TEXT NOT NULL DEFAULT 'general',
        action_url TEXT,
        email_sent BOOLEAN NOT NULL DEFAULT FALSE,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS account_messages_recipient_idx
        ON account_messages(recipient_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS account_messages_email_idx
        ON account_messages(LOWER(recipient_email), created_at DESC);
    `).catch((err) => {
      messagesTableReadyPromise = null;
      throw err;
    });
  }
  return messagesTableReadyPromise;
}

async function sendMail({ to, subject, text, html, replyTo = null }) {
  if (!isSmtpConfigured()) {
    throw httpError(503, 'Direct SMTP email is not configured yet. Set up Gmail / SMTP in Admin Dashboard or .env.local.', 'email_not_configured');
  }
  await activeMailer.sendMail({
    from: activeSmtpConfig.from || activeSmtpConfig.user,
    to,
    ...(replyTo ? { replyTo } : {}),
    subject,
    text,
    html,
  });
}

async function deliverMailAndInbox({
  recipientId = null,
  recipientEmail,
  senderId = null,
  senderName = 'ProjectVault Administrator',
  replyTo = null,
  subject,
  text,
  html,
  messageType = 'general',
  actionUrl = null,
}) {
  await ensureStoredSmtpLoaded();
  let emailSent = false;
  let mailError = null;

  const smtpConfigured = isSmtpConfigured();

  if (smtpConfigured) {
    try {
      await sendMail({ to: recipientEmail, subject, text, html, replyTo });
      emailSent = true;
    } catch (err) {
      mailError = err.message || 'SMTP email delivery failed.';
      console.error('Email delivery failed:', mailError);
    }
  }

  let savedMessage = null;
  try {
    await ensureMessagesTable();
    const { rows } = await pool.query(
      `INSERT INTO account_messages
         (recipient_id, recipient_email, sender_id, sender_name, subject, body, message_type, action_url, email_sent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, created_at`,
      [recipientId, recipientEmail.toLowerCase(), senderId, senderName, subject, text, messageType, actionUrl, emailSent],
    );
    savedMessage = rows[0] || null;
  } catch (dbErr) {
    console.error('Could not save in-app message:', dbErr.message);
  }

  const { mailtoUrl, gmailComposeUrl } = buildComposeLinks({
    to: recipientEmail,
    subject,
    body: text,
  });

  return {
    emailSent,
    smtpConfigured,
    fromEmail: activeSmtpConfig?.from || activeSmtpConfig?.user || null,
    savedInApp: Boolean(savedMessage),
    messageId: savedMessage?.id || null,
    mailError,
    mailtoUrl,
    gmailComposeUrl,
  };
}

const authOptional = asyncRoute(async (req, res, next) => {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    req.user = null;
    next();
    return;
  }
  if (!neonAuthJwks || !neonAuthOrigin) {
    throw httpError(503, 'Neon Auth is not configured for API token verification.', 'auth_not_configured');
  }
  try {
    const { payload } = await jwtVerify(token, neonAuthJwks, {
      issuer: neonAuthOrigin,
      audience: neonAuthOrigin,
    });
    if (typeof payload.sub !== 'string' || !payload.sub) {
      throw new Error('The Neon Auth token has no subject.');
    }
    req.authUserId = payload.sub;
    next();
  } catch (error) {
    if (error.status) throw error;
    throw httpError(401, 'Your Neon Auth session is invalid or expired. Sign in again.', 'invalid_token');
  }
});

const loadAuthenticatedProfile = asyncRoute(async (req, res, next) => {
  if (!req.authUserId) {
    next();
    return;
  }
  const { rows } = await pool.query(
    `SELECT id, email, full_name, role, college_id, department, status, email_verified_at
       FROM profiles
      WHERE auth_user_id = $1`,
    [req.authUserId],
  );
  const profile = rows[0];
  if (!profile || !profile.email_verified_at || profile.status !== 'Active' || !allowedRoles.has(profile.role)) {
    throw httpError(401, 'Your account is unavailable or not email-verified.', 'account_unavailable');
  }
  req.user = profile;
  next();
});

function requireAuth(req, _res, next) {
  if (!req.user) {
    next(httpError(401, 'Sign in to continue.', 'authentication_required'));
    return;
  }
  next();
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      next(httpError(403, 'You do not have permission to perform this action.', 'forbidden'));
      return;
    }
    next();
  };
}

app.get('/api/health', asyncRoute(async (req, res) => {
  const deepCheck = req.query.deep === '1' || req.query.strict === '1';
  const services = {
    postgres: 'not_configured',
    auth: neonAuthBaseUrl && neonAuthJwks ? 'configured' : 'not_configured',
    objectStorage: storageClient ? 'configured' : 'not_configured',
    function: neonFunctionUrl ? 'configured' : 'not_configured',
  };
  const errors = {};

  if (isDatabaseConfigured) {
    try {
      await retryTransient(() => pool.query('SELECT 1'));
      services.postgres = 'connected';
    } catch (error) {
      console.error('PostgreSQL health check failed:', error.message);
      services.postgres = 'unavailable';
      errors.postgres = 'The PostgreSQL connection failed.';
    }
  }
  if (deepCheck && neonAuthBaseUrl && neonAuthJwks) {
    try {
      const response = await fetchExternal(`${neonAuthBaseUrl}/get-session`, {
        headers: { Origin: appUrl },
      });
      if (!response.ok) throw new Error(`Neon Auth returned HTTP ${response.status}.`);
      services.auth = 'connected';
    } catch (error) {
      console.error('Neon Auth health check failed:', error.message);
      services.auth = 'unavailable';
      errors.auth = 'The Neon Auth endpoint is unavailable.';
    }
  }
  if (deepCheck && storageClient) {
    try {
      await storageClient.send(new ListObjectsV2Command({ Bucket: storageBucket, MaxKeys: 1 }));
      services.objectStorage = 'connected';
    } catch (error) {
      console.error('Neon Object Storage health check failed:', error.message);
      services.objectStorage = 'unavailable';
      errors.objectStorage = 'The Neon Object Storage bucket is unavailable.';
    }
  }
  if (deepCheck && neonFunctionUrl) {
    try {
      const response = await fetchExternal(neonFunctionUrl);
      if (!response.ok) throw new Error(`Function returned HTTP ${response.status}.`);
      services.function = 'connected';
    } catch (error) {
      console.error('Neon Function health check failed:', error.message);
      services.function = 'unavailable';
      errors.function = 'The Neon Function endpoint is unavailable.';
    }
  }

  const ok = isDatabaseConfigured
    ? services.postgres === 'connected' && (!deepCheck || Object.keys(errors).length === 0)
    : false;
  res.status(ok ? 200 : 503).json({ ok, services, ...(Object.keys(errors).length ? { errors } : {}) });
}));

app.post('/api/auth/pending-registration', authLimiter, asyncRoute(async (req, res) => {
  const fullName = String(req.body?.full_name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const collegeId = Number(req.body?.college_id);
  const role = String(req.body?.role || 'student');
  if (fullName.length < 2 || fullName.length > 120) throw httpError(400, 'Enter a name between 2 and 120 characters.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw httpError(400, 'Enter a valid email address.');
  if (!Number.isSafeInteger(collegeId) || collegeId < 1) throw httpError(400, 'Select a valid college.');
  if (!['student', 'faculty'].includes(role)) throw httpError(400, 'Choose student or faculty registration.');

  const college = await pool.query('SELECT id FROM colleges WHERE id = $1', [collegeId]);
  if (!college.rowCount) throw httpError(400, 'The selected college is not available.');
  const existing = await pool.query('SELECT 1 FROM profiles WHERE LOWER(email) = $1', [email]);
  if (existing.rowCount) throw httpError(409, 'An account already uses this email address.');
  await pool.query(
    `INSERT INTO pending_student_profiles (email, full_name, college_id, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE
       SET full_name = EXCLUDED.full_name, college_id = EXCLUDED.college_id,
           role = EXCLUDED.role, created_at = NOW()`,
    [email, fullName, collegeId, role],
  );
  res.status(201).json({
    message: role === 'faculty'
      ? 'Registration details saved. Verify your email; a ProjectVault administrator must approve your faculty account before access is enabled.'
      : 'Registration details saved. Verify your email to activate your student account.',
  });
}));

app.get('/api/auth/invite', authLimiter, asyncRoute(async (req, res) => {
  const token = String(req.query.token || '').trim().replace(/[>.,;)]+$/, '');
  if (token.length < 32 || token.length > 128) throw httpError(400, 'This invitation link is invalid.');
  const { rows } = await retryTransient(() => pool.query(
    `SELECT p.email, p.full_name, p.college_id, p.status, c.college_name,
            (t.expires_at > NOW()) AS not_expired
       FROM email_tokens t
       JOIN profiles p ON p.id = t.profile_id
       LEFT JOIN colleges c ON c.id = p.college_id
      WHERE t.token_hash = $1 AND t.purpose = 'invite' AND p.role = 'faculty'`,
    [sha256(token)],
  ));
  const invite = rows[0];
  if (!invite) {
    throw httpError(400, 'This invitation link has already been used or is invalid. Ask an administrator for a new invite link.');
  }
  if (invite.status === 'Active') {
    throw httpError(409, 'This faculty invitation has already been accepted. Sign in with your email and password.');
  }
  if (invite.status !== 'Pending' || !invite.not_expired) {
    throw httpError(400, 'This invitation link has expired. Ask an administrator to click Resend Invite.');
  }
  res.json({
    invite: {
      email: invite.email,
      full_name: invite.full_name,
      college_id: invite.college_id,
      college_name: invite.college_name,
    },
  });
}));

app.post('/api/auth/accept-invite', authLimiter, asyncRoute(async (req, res) => {
  const token = String(req.body?.token || '').trim().replace(/[>.,;)]+$/, '');
  if (token.length < 32 || token.length > 128) {
    throw httpError(400, 'Invalid faculty invitation token.');
  }

  const client = await retryTransient(() => pool.connect());
  try {
    await client.query('BEGIN');
    const { rows: tokenRows } = await client.query(
      `SELECT t.id AS token_id, t.expires_at > NOW() AS not_expired,
              p.id AS profile_id, p.email, p.full_name, p.role, p.college_id, p.status, p.auth_user_id
         FROM email_tokens t
         JOIN profiles p ON p.id = t.profile_id
        WHERE t.token_hash = $1 AND t.purpose = 'invite'
        FOR UPDATE OF t, p`,
      [sha256(token)],
    );

    const record = tokenRows[0];
    if (!record || record.role !== 'faculty') {
      throw httpError(400, 'This invitation link is invalid or was already used.');
    }
    if (!record.not_expired) {
      throw httpError(400, 'This invitation link has expired. Ask your administrator to resend the invitation.');
    }
    if (record.status === 'Suspended') {
      throw httpError(403, 'This account is suspended. Contact your administrator.');
    }

    const { rows: authRows } = await client.query(
      `SELECT id, email, "emailVerified"
         FROM neon_auth."user"
        WHERE LOWER(email) = LOWER($1)
        ORDER BY "createdAt" DESC
        LIMIT 1
        FOR UPDATE`,
      [record.email],
    );

    const authUser = authRows[0];
    if (!authUser) {
      throw httpError(400, 'Complete setting your password before activating this faculty invitation.');
    }

    if (!authUser.emailVerified) {
      throw httpError(
        403,
        'Verify your Gmail / email identity using the Neon Auth verification code first before activating this invitation.',
        'email_not_verified',
      );
    }

    const { rows: updatedRows } = await client.query(
      `UPDATE profiles
          SET auth_user_id = $1,
              email_verified_at = COALESCE(email_verified_at, NOW()),
              status = 'Active'
        WHERE id = $2
        RETURNING id, email, full_name, role, college_id, department, status, email_verified_at`,
      [authUser.id, record.profile_id],
    );

    await client.query(
      "DELETE FROM email_tokens WHERE profile_id = $1 AND purpose = 'invite'",
      [record.profile_id],
    );

    await client.query('COMMIT');
    res.json({ data: { accepted: true, user: safeUser(updatedRows[0]) }, error: null });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

app.post('/api/auth/profile', authLimiter, authOptional, asyncRoute(async (req, res) => {
  if (!req.authUserId) throw httpError(401, 'Sign in to complete your ProjectVault profile.');
  const { rows: authRows } = await pool.query(
    'SELECT id, email, name, "emailVerified" FROM neon_auth."user" WHERE id = $1',
    [req.authUserId],
  );
  const authUser = authRows[0];
  if (!authUser || !authUser.email || !authUser.emailVerified) {
    throw httpError(403, 'Verify your Neon Auth email before using ProjectVault.', 'email_not_verified');
  }
  const email = String(authUser.email).trim().toLowerCase();

  const existing = await pool.query(
    `SELECT id, auth_user_id, role FROM profiles
      WHERE auth_user_id = $1 OR LOWER(email) = $2
      ORDER BY (auth_user_id = $1) DESC LIMIT 1`,
    [req.authUserId, email],
  );
  let profile = existing.rows[0];
  if (profile?.auth_user_id && profile.auth_user_id !== req.authUserId) {
    throw httpError(409, 'This email is already linked to another ProjectVault account.', 'profile_link_conflict');
  }

  if (!profile) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: pendingRows } = await client.query(
        `SELECT email, full_name, college_id, role FROM pending_student_profiles
          WHERE email = $1 AND created_at > NOW() - INTERVAL '7 days'
          FOR UPDATE`,
        [email],
      );
      let registration = pendingRows[0];
      let inviteTokenId = null;
      if (!registration) {
        const { rows: inviteRows } = await client.query(
          `SELECT t.id AS token_id, p.full_name, p.college_id
             FROM email_tokens t
             JOIN profiles p ON p.id = t.profile_id
            WHERE LOWER(p.email) = $1 AND p.role = 'faculty'
              AND t.purpose = 'invite' AND t.expires_at > NOW()
            ORDER BY t.created_at DESC LIMIT 1 FOR UPDATE OF t`,
          [email],
        );
        if (!inviteRows[0]) {
          throw httpError(403, 'No student registration or faculty invitation is associated with this verified email.', 'profile_setup_required');
        }
        registration = inviteRows[0];
        inviteTokenId = registration.token_id;
      }
      const { rows: insertedRows } = await client.query(
        `INSERT INTO profiles (auth_user_id, email, full_name, role, college_id, status, email_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         RETURNING id, email, full_name, role, college_id, department, status, email_verified_at`,
        [
          req.authUserId,
          email,
          registration.full_name,
          inviteTokenId ? 'faculty' : registration.role,
          registration.college_id,
          inviteTokenId || registration.role === 'faculty' ? 'Pending' : 'Active',
        ],
      );
      profile = insertedRows[0];
      if (inviteTokenId) {
        await client.query('DELETE FROM email_tokens WHERE id = $1', [inviteTokenId]);
      } else {
        await client.query('DELETE FROM pending_student_profiles WHERE email = $1', [email]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23505') throw httpError(409, 'An account already uses this email address.');
      throw error;
    } finally {
      client.release();
    }
  } else {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let acceptedAdminInvite = false;
      if (!profile.auth_user_id && profile.role === 'faculty') {
        const invite = await client.query(
          `SELECT id FROM email_tokens
            WHERE profile_id = $1 AND purpose = 'invite' AND expires_at > NOW()
            FOR UPDATE`,
          [profile.id],
        );
        if (!invite.rowCount) {
          throw httpError(403, 'The faculty invitation has expired. Ask an administrator to send a new one.', 'invite_expired');
        }
        acceptedAdminInvite = true;
      }
      const { rows } = await client.query(
        `UPDATE profiles
            SET auth_user_id = $1,
                email_verified_at = NOW(),
                status = CASE WHEN $3 THEN 'Active' ELSE status END
          WHERE id = $2 AND (auth_user_id IS NULL OR auth_user_id = $1)
          RETURNING id, email, full_name, role, college_id, department, status, email_verified_at`,
        [req.authUserId, profile.id, acceptedAdminInvite],
      );
      profile = rows[0];
      await client.query(
        "DELETE FROM email_tokens WHERE profile_id = $1 AND purpose = 'invite'",
        [profile.id],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const facultyAwaitingApproval = profile?.role === 'faculty' && profile.status === 'Pending';
  if (!profile || (!facultyAwaitingApproval && profile.status !== 'Active') || !allowedRoles.has(profile.role)) {
    throw httpError(403, 'This ProjectVault account is not active.', 'account_unavailable');
  }
  res.json({ user: safeUser(profile) });
}));

app.get('/api/auth/me', authOptional, loadAuthenticatedProfile, requireAuth, (req, res) => {
  res.json({ user: safeUser(req.user) });
});

// Search public GitHub projects
app.get('/api/online-projects/github', async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();

    if (!query) {
      return res.status(400).json({
        error: 'Search query is required'
      });
    }

    const page = Math.max(1, Number(req.query.page) || 1);

    const githubUrl = new URL('https://api.github.com/search/repositories');
    githubUrl.searchParams.set('q', query);
    githubUrl.searchParams.set('sort', 'stars');
    githubUrl.searchParams.set('order', 'desc');
    githubUrl.searchParams.set('per_page', '12');
    githubUrl.searchParams.set('page', String(page));

    const response = await fetch(githubUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ProjectVault'
      }
    });

    if (!response.ok) {
      const errorText = await response.text();

      return res.status(response.status).json({
        error: 'GitHub search failed',
        details: errorText
      });
    }

    const data = await response.json();

    const projects = (data.items || []).map(repo => ({
      id: repo.id,
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description,
      url: repo.html_url,
      stars: repo.stargazers_count,
      language: repo.language,
      topics: repo.topics || [],
      updatedAt: repo.updated_at,
      owner: repo.owner?.login,
      avatar: repo.owner?.avatar_url
    }));

    res.json({
      total: data.total_count,
      projects
    });
  } catch (error) {
    console.error('GitHub project search error:', error);

    res.status(500).json({
      error: 'Unable to search GitHub projects'
    });
  }
});
app.get('/api/external-projects', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('student'), asyncRoute(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, title, source_type, source_url, content_text, created_at
       FROM external_project_references
      WHERE owner_id = $1
      ORDER BY created_at DESC`,
    [req.user.id],
  );
  res.json({ data: rows, error: null });
}));

app.post('/api/external-projects', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('student'), authLimiter, asyncRoute(async (req, res) => {
  const sourceUrl = req.body?.sourceUrl;
  const imported = await importExternalProject(sourceUrl);
  const { rows } = await pool.query(
    `INSERT INTO external_project_references
       (owner_id, title, source_type, source_url, content_text)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (owner_id, source_url) DO NOTHING
     RETURNING id, title, source_type, source_url, content_text, created_at`,
    [req.user.id, imported.title, imported.sourceType, imported.sourceUrl, imported.content],
  );
  if (!rows[0]) {
    throw httpError(409, 'This online project is already in your reference library.', 'external_project_exists');
  }
  res.status(201).json({ data: rows[0], error: null });
}));

app.delete('/api/external-projects/:referenceId', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('student'), asyncRoute(async (req, res) => {
  const referenceId = req.params.referenceId;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(referenceId)) {
    throw httpError(400, 'Invalid external reference.', 'invalid_external_reference');
  }
  const { rowCount } = await pool.query(
    'DELETE FROM external_project_references WHERE id = $1 AND owner_id = $2',
    [referenceId, req.user.id],
  );
  if (!rowCount) throw httpError(404, 'The external reference was not found.', 'external_project_not_found');
  res.json({ data: null, error: null });
}));

function validateColumn(table, column) {
  if (typeof column !== 'string' || !schemas[table]?.has(column)) {
    throw httpError(400, 'The requested column is not supported.', 'invalid_column');
  }
}


function appendFilter(where, values, filter, table) {
  const { column, operator, value } = filter;
  validateColumn(table, column);

  const isBigint =
    (table === 'colleges' && column === 'id') ||
    (['profiles', 'projects'].includes(table) && column === 'college_id');

  const placeholderFor = (index) =>
    isBigint ? `$${index}::bigint` : `$${index}`;

  if (operator === 'in') {
    if (!Array.isArray(value) || value.length > 200) {
      throw httpError(400, 'Invalid filter value.');
    }

    if (value.length === 0) {
      where.push('FALSE');
      return;
    }

    const placeholders = value.map((item) => {
      values.push(item);
      return placeholderFor(values.length);
    });

    if (column === 'status') {
      where.push(`LOWER(status) = ANY(ARRAY[${placeholders.join(',')}]::text[])`);
    } else {
      where.push(`${column} = ANY(ARRAY[${placeholders.join(',')}])`);
    }
    return;
  }

  if (operator === 'not_is') {
    if (value === null) {
      where.push(`${column} IS NOT NULL`);
    } else {
      values.push(value);
      where.push(`${column} IS DISTINCT FROM ${placeholderFor(values.length)}`);
    }
    return;
  }

  if (operator === 'is') {
    if (value !== null) {
      throw httpError(400, 'Only NULL checks are supported.');
    }
    where.push(`${column} IS NULL`);
    return;
  }

  if (operator !== 'eq') {
    throw httpError(400, 'The requested filter operator is not supported.');
  }

  values.push(value);
  const placeholder = placeholderFor(values.length);

  where.push(
    column === 'status'
      ? `LOWER(status) = LOWER(${placeholder})`
      : `${column} = ${placeholder}`,
  );
}


function accessWhere(table, user, values) {
  if (table === 'colleges' || table === 'projects') {
    if (table === 'colleges') return null;
    if (!user) return `LOWER(status) IN ('approved', 'verified')`;
    if (user.role === 'admin') return null;
    values.push(user.id);
    return `(LOWER(status) IN ('approved', 'verified') OR student_id = $${values.length} OR faculty_guide_id = $${values.length})`;
  }
  if (table === 'faq_questions') {
    if (user?.role === 'admin') return null;
    return `status = 'published' AND answer IS NOT NULL`;
  }
  if (!user) throw httpError(401, 'Sign in to access this resource.');
  if (user.role === 'admin') return null;
  if (table === 'profiles') {
    values.push(user.id);
    return `(id = $${values.length} OR (role = 'faculty' AND status = 'Active'))`;
  }
  if (table === 'project_team_members') {
    values.push(user.id);
    return `EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND (p.student_id = $${values.length} OR p.faculty_guide_id = $${values.length}))`;
  }
  if (table === 'project_reviews') {
    values.push(user.id);
    return `(faculty_id = $${values.length} OR EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND (p.student_id = $${values.length} OR p.faculty_guide_id = $${values.length})))`;
  }
  return 'FALSE';
}

function requireAllowedSelection(req, table, operation, body) {
  const user = req.user;
  if (operation === 'select') {
    if (!selectGrants[table]) throw httpError(403, 'Reading this resource is not allowed.');
    if (selectGrants[table].has('public')) return;
    if (!user) throw httpError(401, 'Sign in to access this resource.');
    return;
  }
  if (!user) throw httpError(401, 'Sign in to change data.');
  if (operation === 'insert' && table === 'projects') {
    if (user.role !== 'student') throw httpError(403, 'Only students can submit proposals.');
    return;
  }
  if (operation === 'insert' && table === 'project_team_members') {
    if (user.role !== 'student') throw httpError(403, 'Only students can add project team members.');
    return;
  }
  if (operation === 'insert' && table === 'project_reviews') {
    if (user.role !== 'faculty') throw httpError(403, 'Only faculty can review projects.');
    return;
  }
  if (operation === 'insert' && table === 'faq_questions') {
    if (!['student', 'faculty'].includes(user.role)) throw httpError(403, 'Only students and faculty can submit FAQ questions.');
    return;
  }
  if (operation === 'insert' && table === 'colleges' && user.role === 'admin') return;
  if (operation === 'update' && table === 'profiles') {
    if (Object.keys(body).some((column) => column !== 'full_name')) {
      throw httpError(403, 'Profile role and account status can only be changed through authorized admin actions.');
    }
    return;
  }
  if (operation === 'update' && table === 'projects' && ['faculty', 'admin'].includes(user.role)) return;
  if (operation === 'update' && table === 'faq_questions' && user.role === 'admin') return;
  throw httpError(403, 'You do not have permission to change this resource.');
}

function validateMutationBody(table, operation, body) {
  const rows = Array.isArray(body) ? body : [body];
  if (!rows.length || rows.length > 200) throw httpError(400, 'Invalid number of rows.');
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw httpError(400, 'Invalid row data.');
    for (const column of Object.keys(row)) validateColumn(table, column);
  }
  if (operation === 'update' && !rows[0]) throw httpError(400, 'No update data supplied.');
  if (operation === 'update' && rows.length !== 1) throw httpError(400, 'Updates must include exactly one data object.');
  return rows;
}

app.post('/api/data', authOptional, loadAuthenticatedProfile, asyncRoute(async (req, res) => {
  const table = req.body?.table;
  const operation = req.body?.operation;
  if (!schemas[table] || !['select', 'insert', 'update'].includes(operation)) {
    throw httpError(400, 'Unsupported data operation.', 'unsupported_operation');
  }

  const bodyRows = operation === 'insert' || operation === 'update'
    ? validateMutationBody(table, operation, req.body.values)
    : [];
  requireAllowedSelection(req, table, operation, operation === 'update' ? bodyRows[0] : bodyRows);

  const selectedColumns = req.body.columns === '*'
    ? [...schemas[table]]
    : String(req.body.columns || '').split(',').map((column) => column.trim()).filter(Boolean);
  selectedColumns.forEach((column) => validateColumn(table, column));
  if (operation === 'select') {
    const values = [];
    const where = [];
    const filters = req.body.filters ?? [];
    const requestedOrders = req.body.orders ?? [];
    if (!Array.isArray(filters) || filters.length > 100) throw httpError(400, 'Invalid query filters.');
    if (!Array.isArray(requestedOrders) || requestedOrders.length > 10) throw httpError(400, 'Invalid query ordering.');
    if (selectedColumns.length === 0) throw httpError(400, 'Select at least one column.');
    for (const filter of filters) {
      if (!filter || typeof filter !== 'object' || Array.isArray(filter)) throw httpError(400, 'Invalid query filter.');
      appendFilter(where, values, filter, table);
    }
    const policy = accessWhere(table, req.user, values);
    if (policy) where.push(policy);

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const requestedLimit = req.body.limit ?? 100;
    const requestedOffset = req.body.offset ?? 0;
    if (!Number.isInteger(requestedLimit) || requestedLimit < 0 || requestedLimit > 1000) {
      throw httpError(400, 'The requested result limit is invalid.');
    }
    if (!Number.isInteger(requestedOffset) || requestedOffset < 0 || requestedOffset > 100_000) {
      throw httpError(400, 'The requested result offset is invalid.');
    }
    const limit = requestedLimit;
    const offset = requestedOffset;
    const orders = requestedOrders.map((order) => {
      if (!order || typeof order !== 'object' || Array.isArray(order)) {
        throw httpError(400, 'Invalid sort order.');
      }
      const { column, ascending } = order;
      if (typeof ascending !== 'boolean') throw httpError(400, 'Invalid sort direction.');
      validateColumn(table, column);
      return `${column} ${ascending ? 'ASC' : 'DESC'} NULLS LAST`;
    });
    const orderSql = orders.length ? `ORDER BY ${orders.join(', ')}` : '';
    const countResult = req.body.count
      ? await pool.query(`SELECT COUNT(*)::int AS count FROM ${table} ${whereSql}`, values)
      : null;
    if (req.body.head) {
      res.json({ data: null, error: null, count: countResult?.rows[0]?.count ?? null });
      return;
    }
    let selectionSql = selectedColumns.join(', ');
    if (table === 'projects' && req.user?.role !== 'admin') {
      const privateColumns = new Set(['report_path', 'demo_video_path', 'faculty_feedback']);
      if (selectedColumns.some((column) => privateColumns.has(column))) {
        let permission;
        if (req.user) {
          values.push(req.user.id);
          permission = `(projects.student_id = $${values.length} OR projects.faculty_guide_id = $${values.length})`;
        } else {
          permission = 'FALSE';
        }
        selectionSql = selectedColumns.map((column) => privateColumns.has(column)
          ? `CASE WHEN ${permission} THEN ${column} ELSE NULL END AS ${column}`
          : column).join(', ');
      }
    }
    const result = await pool.query(
      `SELECT ${selectionSql} FROM ${table} ${whereSql} ${orderSql} LIMIT ${limit} OFFSET ${offset}`,
      values,
    );
    res.json({ data: result.rows, error: null, count: countResult?.rows[0]?.count ?? null });
    return;
  }

  if (operation === 'insert') {
    if (table === 'projects') {
      for (const row of bodyRows) {
        const allowedFields = new Set([
          'id', 'college_id', 'title', 'description', 'features', 'domain', 'technologies', 'team_name',
          'github_url', 'demo_url', 'student_id', 'faculty_guide_id', 'status',
          'faculty_feedback',
        ]);
        if (Object.keys(row).some((column) => !allowedFields.has(column))) {
          throw httpError(400, 'The proposal includes unsupported fields.');
        }
        const selectedCollegeId = Number(row.college_id || req.user.college_id);
        if (!Number.isSafeInteger(selectedCollegeId) || selectedCollegeId < 1) {
          throw httpError(400, 'Select a valid college for your project.');
        }
        const collegeExists = await pool.query('SELECT id FROM colleges WHERE id = $1', [selectedCollegeId]);
        if (!collegeExists.rowCount) {
          throw httpError(400, 'The selected college is not available.');
        }
        row.github_url = validateWebUrl(row.github_url, 'Repository link');
        row.demo_url = validateWebUrl(row.demo_url, 'Demo link');
        const guide = await pool.query(
          `SELECT id, full_name FROM profiles
            WHERE id = $1 AND role = 'faculty' AND status = 'Active'`,
          [row.faculty_guide_id],
        );
        if (!guide.rowCount) throw httpError(400, 'Choose an active faculty guide.');
        row.student_id = req.user.id;
        row.student_name = req.user.full_name;
        row.faculty_guide_name = guide.rows[0].full_name;
        row.college_id = selectedCollegeId;
        row.status = 'pending';
        row.faculty_feedback = null;
        row.report_path = null;
        row.demo_video_path = null;
        delete row.created_at;
        delete row.updated_at;
      }
    } else if (table === 'project_team_members') {
      const allowedFields = new Set(['project_id', 'member_name', 'member_email']);
      if (bodyRows.some((row) => Object.keys(row).some((column) => !allowedFields.has(column)))) {
        throw httpError(400, 'The team member entry includes unsupported fields.');
      }
      const projectIds = [...new Set(bodyRows.map((row) => row.project_id))];
      if (projectIds.some((id) => !id)) throw httpError(400, 'Each team member must belong to a project.');
      const ownedProjects = await pool.query(
        `SELECT id FROM projects
          WHERE id = ANY($1::uuid[]) AND student_id = $2 AND LOWER(status) = 'pending'`,
        [projectIds, req.user.id],
      );
      if (ownedProjects.rowCount !== projectIds.length) {
        throw httpError(403, 'You can add team members only to your own pending proposals.');
      }
    } else if (table === 'project_reviews') {
      const allowedFields = new Set(['project_id', 'faculty_id', 'review_type', 'decision', 'comments']);
      if (bodyRows.some((row) => Object.keys(row).some((column) => !allowedFields.has(column)))) {
        throw httpError(400, 'The review includes unsupported fields.');
      }
      const reviewTypes = new Set(['proposal', 'final']);
      const decisions = new Set(['approved', 'verified', 'rejected', 'changes_requested']);
      for (const row of bodyRows) {
        if (!reviewTypes.has(row.review_type) || !decisions.has(row.decision)) {
          throw httpError(400, 'Invalid project review.');
        }
        row.faculty_id = req.user.id;
        delete row.created_at;
        delete row.reviewed_at;
        const stages = row.review_type === 'proposal'
          ? ['pending']
          : ['submitted'];        
        const project = await pool.query(
          `SELECT id FROM projects
            WHERE id = $1 AND faculty_guide_id = $2 AND LOWER(status) = ANY($3::text[])`,
          [row.project_id, req.user.id, stages],
        );
        if (!project.rowCount) throw httpError(403, 'You can review only projects assigned to you in the matching review stage.');
        if (row.review_type === 'proposal' && row.decision === 'verified') {
          throw httpError(400, 'A proposal cannot be marked verified.');
        }
        if (row.review_type === 'final' && row.decision === 'approved') {
          throw httpError(400, 'A final submission cannot be marked approved.');
        }
      }
    } else if (table === 'faq_questions') {
      const allowedFields = new Set(['question', 'user_id', 'status']);
      if (bodyRows.some((row) => Object.keys(row).some((column) => !allowedFields.has(column)))) {
        throw httpError(400, 'Only the FAQ question text can be submitted.');
      }
      for (const row of bodyRows) {
        row.user_id = req.user.id;
        row.answer = null;
        row.status = 'pending';
        row.answered_at = null;
        row.answered_by = null;
      }
    } else if (table === 'colleges' && bodyRows.some((row) => Object.keys(row).some((column) => column !== 'college_name'))) {
      throw httpError(400, 'Only college names can be supplied.');
    }

    const columns = [...new Set(bodyRows.flatMap((row) => Object.keys(row)))];
    if (columns.length === 0) throw httpError(400, 'No insert data supplied.');
    const parameters = [];
    const tuples = bodyRows.map((row) => {
      const placeholders = columns.map((column) => {
        parameters.push(row[column] ?? null);
        return `$${parameters.length}`;
      });
      return `(${placeholders.join(', ')})`;
    });
    const result = await pool.query(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${tuples.join(', ')} RETURNING ${selectedColumns.length ? selectedColumns.join(', ') : 'id'}`,
      parameters,
    );
    res.json({ data: result.rows, error: null, count: result.rowCount });
    return;
  }

  const updateValues = [];
  const setSql = Object.entries(bodyRows[0]).map(([column, value]) => {
    updateValues.push(value);
    return `${column} = $${updateValues.length}`;
  });
  if (setSql.length === 0) throw httpError(400, 'No update data supplied.');

  const where = [];
  const filters = req.body.filters ?? [];
  if (!Array.isArray(filters) || filters.length > 100) throw httpError(400, 'Invalid update filters.');
  for (const filter of filters) {
    if (!filter || typeof filter !== 'object' || Array.isArray(filter)) throw httpError(400, 'Invalid update filter.');
    appendFilter(where, updateValues, filter, table);
  }
  const policy = accessWhere(table, req.user, updateValues);
  if (policy) where.push(policy);
  if (table === 'profiles') {
    updateValues.push(req.user.id);
    where.push(`id = $${updateValues.length}`);
  }
  if (!where.length) throw httpError(400, 'An update must include a restrictive filter.');

  if (table === 'projects' && ['faculty', 'admin'].includes(req.user.role)) {
    const allowedFields = new Set(['status', 'faculty_feedback', 'updated_at']);
    if (!Object.hasOwn(bodyRows[0], 'status') || Object.keys(bodyRows[0]).some((column) => !allowedFields.has(column))) {
      throw httpError(403, 'Project reviewers can update only a project decision and feedback.');
    }
    bodyRows[0].updated_at = new Date().toISOString();
    const status = bodyRows[0].status;
    const allowed = {
      approved: { current: ['pending'], review: 'proposal', decision: 'approved' },
      rejected: { current: ['pending', 'approved', 'submitted'], review: ['proposal', 'final'], decision: 'rejected' },
      changes_requested: { current: ['pending', 'approved', 'submitted'], review: ['proposal', 'final'], decision: 'changes_requested' },
      verified: { current: ['submitted'], review: 'final', decision: 'verified' },
    }[status];
    if (!allowed) throw httpError(403, 'This project transition is not permitted.');
    if (req.user.role === 'faculty') {
      const reviewTypes = Array.isArray(allowed.review) ? allowed.review : [allowed.review];
      updateValues.push(req.user.id, reviewTypes, allowed.decision);
      where.push(`EXISTS (
        SELECT 1 FROM project_reviews r
         WHERE r.project_id = projects.id AND r.faculty_id = $${updateValues.length - 2}
           AND r.review_type = ANY($${updateValues.length - 1}::text[])
           AND r.decision = $${updateValues.length}
      )`);
    }
    updateValues.push(allowed.current.map((value) => value.toLowerCase()));
    where.push(`LOWER(projects.status) = ANY($${updateValues.length}::text[])`);
    if (req.user.role === 'faculty') {
      updateValues.push(req.user.id);
      where.push(`projects.faculty_guide_id = $${updateValues.length}`);
    }
  }

  const returning = selectedColumns.length ? selectedColumns.join(', ') : 'id';
  const result = await pool.query(
    `UPDATE ${table} SET ${setSql.join(', ')} WHERE ${where.join(' AND ')} RETURNING ${returning}`,
    updateValues,
  );
  res.json({ data: result.rows, error: null, count: result.rowCount });
}));


async function fetchWorldwideGithubMatches(proposal) {
  const query = buildGithubSearchQuery(proposal);
  if (!query) return { repositories: [], warning: null };

  try {
    const githubUrl = new URL('https://api.github.com/search/repositories');
    githubUrl.searchParams.set('q', query);
    githubUrl.searchParams.set('sort', 'stars');
    githubUrl.searchParams.set('order', 'desc');
    githubUrl.searchParams.set('per_page', '15');

    const response = await fetchExternal(githubUrl.toString(), {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ProjectVault',
      },
    });

    if (!response.ok) {
      return {
        repositories: [],
        warning: `Live worldwide GitHub search returned HTTP ${response.status}. Saved GitHub/online references were still checked.`,
      };
    }

    const data = await response.json();
    const repositories = (data.items || []).map((repo) => ({
      id: repo.id,
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description,
      url: repo.html_url,
      stars: repo.stargazers_count,
      language: repo.language,
      topics: repo.topics || [],
    }));

    return { repositories, warning: null };
  } catch (err) {
    return {
      repositories: [],
      warning: `Live worldwide GitHub search unavailable (${err.message || 'network timeout'}). Saved GitHub/online references were still checked.`,
    };
  }
}

app.post(
  '/api/projects/check-proposal-similarity',
  authOptional,
  loadAuthenticatedProfile,
  requireAuth,
  requireRole('student'),
  authLimiter,
  asyncRoute(async (req, res) => {
    const {
      projectId,
      title,
      description,
      features,
      technologies,
      domain,
      github_url: githubUrl,
    } = req.body || {};

    if (!title || !description) {
      throw httpError(
        400,
        'Project title and description are required.',
      );
    }

    const proposal = {
      title: String(title).trim(),
      description: String(description).trim(),
      features: features ? String(features).trim() : '',
      technologies: Array.isArray(technologies) ? technologies : String(technologies || ''),
      domain: domain ? String(domain).trim() : '',
      github_url: githubUrl ? String(githubUrl).trim() : '',
    };

    const proposalText = [
      proposal.title,
      proposal.description,
      proposal.features,
      proposal.technologies,
      proposal.domain,
    ]
      .flat()
      .filter(Boolean)
      .join(' ');

    if (proposalText.length > 20_000) {
      throw httpError(400, 'Proposal content is too long.');
    }

    const validProjectId =
      typeof projectId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)
        ? projectId
        : null;

    let canPersistProject = false;
    if (validProjectId) {
      const owned = await pool.query(
        'SELECT 1 FROM projects WHERE id = $1 AND student_id = $2',
        [validProjectId, req.user.id],
      );
      canPersistProject = owned.rowCount > 0;
    }

    const { result } = await runProposalAndGithubSimilarity({
      pool,
      proposal,
      studentCollegeId: Number(req.body?.college_id) || req.user.college_id,
      referenceOwnerId: req.user.id,
      excludeProjectId: validProjectId,
      fetchWorldwideGithubMatches,
      persist: canPersistProject,
      checkKind: 'proposal',
    });

    res.json({
      data: result,
      error: null,
    });
  }),
);

app.get('/api/projects/similarity-summaries', authOptional, loadAuthenticatedProfile, asyncRoute(async (req, res) => {
  const rawIds = String(req.query.ids || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const summaries = await getSimilaritySummaries({
    pool,
    projectIds: rawIds,
    user: req.user,
  });
  res.json({ data: summaries, error: null });
}));

app.get('/api/projects/:projectId/similarity', authOptional, loadAuthenticatedProfile, asyncRoute(async (req, res) => {
  const projectId = String(req.params.projectId || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
    throw httpError(400, 'Invalid project id.');
  }
  const details = await getProjectSimilarityDetails({
    pool,
    projectId,
    user: req.user,
  });
  if (!details) {
    throw httpError(404, 'Project not found.');
  }
  res.json({ data: details, error: null });
}));

app.post('/api/projects/:projectId/analyze-similarity', authOptional, loadAuthenticatedProfile, requireAuth, asyncRoute(async (req, res) => {
  const projectId = String(req.params.projectId || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
    throw httpError(400, 'Invalid project id.');
  }

  const { rows } = await pool.query(
    `SELECT id, title, description, features, technologies, domain, github_url,
            report_path, college_id, student_id, faculty_guide_id, status
       FROM projects
      WHERE id = $1`,
    [projectId],
  );
  const project = rows[0];
  if (!project) {
    throw httpError(404, 'Project not found.');
  }

  const isAllowed = req.user.role === 'admin'
    || project.student_id === req.user.id
    || project.faculty_guide_id === req.user.id;
  if (!isAllowed) {
    throw httpError(403, 'Only the project student, assigned faculty guide, or an administrator can run full similarity analysis.');
  }

  const { result } = await runProposalAndGithubSimilarity({
    pool,
    proposal: project,
    studentCollegeId: project.college_id,
    referenceOwnerId: project.student_id,
    excludeProjectId: project.id,
    fetchWorldwideGithubMatches,
    persist: true,
    checkKind: project.report_path ? 'final' : 'proposal',
  });

  res.json({ data: result, error: null });
}));


app.post('/api/rpc/submit_project_final', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('student'), asyncRoute(async (req, res) => {
  const {
    p_project_id: projectId,
    p_demo_url: demoUrlInput,
    p_report_path: reportPathInput,
    p_demo_video_path: videoPathInput,
  } = req.body || {};

  if (typeof projectId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
    throw httpError(400, 'Invalid project id.');
  }

  const submittedReportPath = typeof reportPathInput === 'string' && reportPathInput.trim() ? reportPathInput.trim() : null;
  const submittedVideoPath = typeof videoPathInput === 'string' && videoPathInput.trim() ? videoPathInput.trim() : null;
  const submittedDemoUrl = typeof demoUrlInput === 'string' && demoUrlInput.trim() ? demoUrlInput.trim() : null;

  if (submittedReportPath && submittedVideoPath && submittedReportPath === submittedVideoPath) {
    throw httpError(400, 'Upload a separate report and demo video file.');
  }

  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const { rows } = await client.query(
      `SELECT id, status, title, domain, technologies, features, description, team_name,
              github_url, demo_url, report_path, demo_video_path,
              faculty_guide_id, faculty_guide_name, college_id, student_name
         FROM projects
        WHERE id = $1 AND student_id = $2
        FOR UPDATE`,
      [projectId, req.user.id],
    );

    const existingProject = rows[0];
    if (!existingProject || !['pending', 'approved', 'submitted', 'changes_requested'].includes(String(existingProject.status || '').toLowerCase())) {
      throw httpError(409, 'Project not found or not ready for deliverable submission.');
    }

    const effectiveDemoUrl = submittedDemoUrl || existingProject.demo_url || '';
    let parsedDemoUrl;
    try {
      parsedDemoUrl = new URL(String(effectiveDemoUrl));
    } catch {
      throw httpError(400, 'Enter a valid HTTP or HTTPS live demo link.');
    }
    if (!['http:', 'https:'].includes(parsedDemoUrl.protocol) || !parsedDemoUrl.hostname) {
      throw httpError(400, 'Enter a valid HTTP or HTTPS live demo link.');
    }

    const effectiveReportPath = submittedReportPath || existingProject.report_path || null;
    const effectiveVideoPath = submittedVideoPath || existingProject.demo_video_path || null;

    if (!effectiveVideoPath) {
      throw httpError(400, 'Upload your demo video before submitting this proposal.');
    }

    if (effectiveReportPath && effectiveVideoPath && effectiveReportPath === effectiveVideoPath) {
      throw httpError(400, 'Report and demo video must be separate files.');
    }

    const keysToValidate = [submittedReportPath, submittedVideoPath].filter(Boolean);
    if (keysToValidate.length > 0) {
      const fileResult = await client.query(
        `SELECT storage_key, content_type
           FROM project_files
          WHERE project_id = $1
            AND owner_id = $2
            AND storage_key = ANY($3::text[])`,
        [projectId, req.user.id, keysToValidate],
      );

      if (fileResult.rowCount !== keysToValidate.length) {
        throw httpError(400, 'Upload your deliverable files before submitting.');
      }

      if (submittedReportPath) {
        const reportFile = fileResult.rows.find((file) => file.storage_key === submittedReportPath);
        if (
          !reportFile
          || ![
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ].includes(reportFile.content_type)
        ) {
          throw httpError(400, 'The report file must be a PDF or DOCX document.');
        }
      }

      if (submittedVideoPath) {
        const videoFile = fileResult.rows.find((file) => file.storage_key === submittedVideoPath);
        if (!videoFile || !videoFile.content_type.startsWith('video/')) {
          throw httpError(400, 'The demo video file is invalid.');
        }
      }
    }

    // Extract report text if a report file is present (reports can be uploaded on initial submit or later)
    let submittedText = '';
    if (effectiveReportPath) {
      let reportContentType = 'application/pdf';
      const { rows: rfRows } = await client.query(
        `SELECT content_type FROM project_files
          WHERE project_id = $1 AND storage_key = $2 LIMIT 1`,
        [projectId, effectiveReportPath],
      );
      if (rfRows[0]?.content_type) reportContentType = rfRows[0].content_type;
      const reportBuffer = await getStorageObjectBuffer(effectiveReportPath);
      submittedText = await extractReportText(reportBuffer, reportContentType);
    }

    const similarityResult = await runFinalSubmissionSimilarity({
      client,
      pool,
      projectId,
      ownerId: req.user.id,
      reportPath: effectiveReportPath,
      submittedText,
      loadSimilaritySources,
      compareReportAgainstSources,
      fetchWorldwideGithubMatches,
    });

    const similarityCheckId = similarityResult.checkId;
    console.log('SIMILARITY CHECK:', {
      percentage: similarityResult.overallSimilarity,
      reportSimilarity: similarityResult.reportSimilarity,
      codeSimilarity: similarityResult.codeSimilarity,
      hasReport: Boolean(effectiveReportPath),
      blocked: similarityResult.submissionBlocked,
    });

    // Commit the similarity result even when submission is blocked (>80%).
    if (similarityResult.submissionBlocked) {
      await client.query('COMMIT');
      transactionOpen = false;

      const label = effectiveReportPath ? 'Combined report & GitHub code similarity' : 'GitHub source code & proposal similarity';
      throw httpError(
        409,
        `Submission blocked. ${label} is ${similarityResult.overallSimilarity}% (matched "${similarityResult.topMatch?.sourceTitle || 'existing project'}"), which exceeds the 80% limit. Review the feature comparison and refine your submission.`,
        'similarity_threshold_exceeded',
      );
    }

    // Only submit when similarity is 80% or lower (70%-80% proceeds for teacher approval & publication).
    await client.query(
      `UPDATE projects
          SET demo_url = $1,
              report_path = $2,
              demo_video_path = $3,
              status = 'submitted',
              updated_at = NOW()
        WHERE id = $4`,
      [
        parsedDemoUrl.toString(),
        effectiveReportPath,
        effectiveVideoPath,
        projectId,
      ],
    );

    const isLateDeliverableUpload = String(existingProject.status || '').toLowerCase() === 'submitted'
      && ((Boolean(submittedReportPath) && !existingProject.report_path)
        || (Boolean(submittedVideoPath) && !existingProject.demo_video_path));

    await client.query('COMMIT');
    transactionOpen = false;

    const facultyNotification = await sendProjectFacultyNotification({
      req,
      project: existingProject,
      studentUser: req.user,
      effectiveReportPath,
      effectiveVideoPath,
      demoUrl: parsedDemoUrl.toString(),
      overallSimilarity: similarityResult.overallSimilarity,
      needsTeacherApproval: similarityResult.needsTeacherApproval,
      isLateDeliverableUpload,
    });

    res.json({
      data: {
        similarityCheckId,
        hasReport: Boolean(effectiveReportPath),
        hasVideo: Boolean(effectiveVideoPath),
        overallSimilarity: similarityResult.overallSimilarity,
        reportSimilarity: similarityResult.reportSimilarity,
        codeSimilarity: similarityResult.codeSimilarity,
        reviewBand: similarityResult.reviewBand,
        needsTeacherApproval: similarityResult.needsTeacherApproval,
        submissionBlocked: false,
        topMatch: similarityResult.topMatch,
        analysis: similarityResult.analysis,
        facultyNotification,
      },
      error: null,
    });

  } catch (error) {
    if (transactionOpen) {
      await client.query('ROLLBACK');
    }

    throw error;

  } finally {
    client.release();
  }
}));

/**
 * Notify the selected faculty guide via Admin Gmail/SMTP and ProjectVault Inbox
 * whenever a proposal is submitted, updated, or manually re-notified.
 */
async function sendProjectFacultyNotification({
  req,
  project,
  studentUser = null,
  effectiveReportPath = null,
  effectiveVideoPath = null,
  demoUrl = null,
  overallSimilarity = null,
  needsTeacherApproval = false,
  isLateDeliverableUpload = false,
}) {
  if (!project?.faculty_guide_id) return null;

  try {
    await ensureStoredSmtpLoaded();
    const [{ rows: facultyRows }, { rows: adminRows }] = await Promise.all([
      pool.query(
        `SELECT p.id, p.email, p.full_name, c.college_name
           FROM profiles p
           LEFT JOIN colleges c ON c.id = $2
          WHERE p.id = $1`,
        [project.faculty_guide_id, project.college_id],
      ),
      pool.query(
        `SELECT email, full_name
           FROM profiles
          WHERE role = 'admin' AND status = 'Active'
          ORDER BY created_at ASC
          LIMIT 1`,
      ),
    ]);

    const guide = facultyRows[0];
    if (!guide?.email) return null;

    const adminAccount = adminRows[0] || null;
    const studentName = studentUser?.full_name || project.student_name || studentUser?.email || 'Student';
    const studentEmail = studentUser?.email || project.student_email || '';
    const collegeName = guide.college_name || 'your college';
    const reviewUrl = `${resolveClientOrigin(req)}/#/final-verification`;
    const simSummary = Number.isFinite(Number(overallSimilarity))
      ? `${overallSimilarity}%${needsTeacherApproval ? ' (70%–80% Teacher Approval Band)' : ''}`
      : 'Pending / Available in Final Verification';
    const reportStateLabel = effectiveReportPath
      ? 'Attached (PDF/DOCX)'
      : 'Optional / Pending later upload';
    const videoStateLabel = effectiveVideoPath
      ? 'Attached (Demo Video)'
      : 'Pending upload';
    const effectiveDemo = demoUrl || project.demo_url || '';

    const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const subject = isLateDeliverableUpload
      ? `Action Required: Updated Deliverables Ready to Verify for "${project.title}"`
      : `Action Required: Check, Approve & Verify Proposal "${project.title}"`;
    const introLine = isLateDeliverableUpload
      ? `${studentName} uploaded updated deliverable file(s) for "${project.title}". Please check and verify the updated proposal in ProjectVault.`
      : `You have been selected by ${studentName} as the Faculty Guide. You have a proposal assigned to check, approve, and verify: "${project.title}". Please review the project details, demo video, live demo link, and similarity results in ProjectVault.`;

    const techListText = Array.isArray(project.technologies) && project.technologies.length
      ? project.technologies.join(', ')
      : null;
    const featurePreview = String(project.features || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 5)
      .join(' • ');

    const adminLabel = adminAccount?.full_name
      ? `${adminAccount.full_name} (Admin)`
      : 'ProjectVault Administration';
    const fromDisplayEmail = activeSmtpConfig?.from || activeSmtpConfig?.user || adminAccount?.email || null;

    const text = [
      `Hello ${guide.full_name || 'Faculty Guide'},`,
      '',
      introLine,
      '',
      `Assigned Faculty Guide: ${guide.full_name || 'Faculty Guide'} (${guide.email})`,
      `Project Title: ${project.title}`,
      `Student: ${studentName}${studentEmail ? ` (${studentEmail})` : ''}`,
      `College: ${collegeName}`,
      project.team_name ? `Team: ${project.team_name}` : null,
      project.domain ? `Domain: ${project.domain}` : null,
      techListText ? `Technologies: ${techListText}` : null,
      featurePreview ? `Key Features: ${featurePreview}` : null,
      `Report Status: ${reportStateLabel}`,
      `Demo Video: ${videoStateLabel}`,
      `Similarity Score: ${simSummary}`,
      project.github_url ? `GitHub Repository: ${project.github_url}` : null,
      effectiveDemo ? `Live Demo Link: ${effectiveDemo}` : null,
      '',
      'Please check, verify, and approve this proposal in ProjectVault:',
      reviewUrl,
      '',
      'Regards,',
      fromDisplayEmail ? `${adminLabel} (${fromDisplayEmail})` : adminLabel,
    ].filter((line) => line !== null).join('\n');

    const html = `
      <p>Hello <strong>${esc(guide.full_name || 'Faculty Guide')}</strong>,</p>
      <p>${esc(introLine)}</p>
      <ul>
        <li><strong>Assigned Faculty Guide:</strong> ${esc(guide.full_name || 'Faculty Guide')} (${esc(guide.email)})</li>
        <li><strong>Project Title:</strong> ${esc(project.title)}</li>
        <li><strong>Student:</strong> ${esc(studentName)}${studentEmail ? ` (${esc(studentEmail)})` : ''}</li>
        <li><strong>College:</strong> ${esc(collegeName)}</li>
        ${project.team_name ? `<li><strong>Team:</strong> ${esc(project.team_name)}</li>` : ''}
        ${project.domain ? `<li><strong>Domain:</strong> ${esc(project.domain)}</li>` : ''}
        ${techListText ? `<li><strong>Technologies:</strong> ${esc(techListText)}</li>` : ''}
        ${featurePreview ? `<li><strong>Key Features:</strong> ${esc(featurePreview)}</li>` : ''}
        <li><strong>Report Status:</strong> ${esc(reportStateLabel)}</li>
        <li><strong>Demo Video:</strong> ${esc(videoStateLabel)}</li>
        <li><strong>Similarity Score:</strong> ${esc(simSummary)}</li>
        ${project.github_url ? `<li><strong>GitHub:</strong> <a href="${esc(project.github_url)}">${esc(project.github_url)}</a></li>` : ''}
        ${effectiveDemo ? `<li><strong>Live Demo:</strong> <a href="${esc(effectiveDemo)}">${esc(effectiveDemo)}</a></li>` : ''}
      </ul>
      <p><a href="${esc(reviewUrl)}"><strong>Check, Verify &amp; Approve Proposal in ProjectVault</strong></a></p>
      <p style="color:#475569;font-size:12px;">Sent via ${esc(adminLabel)}${fromDisplayEmail ? ` (${esc(fromDisplayEmail)})` : ''}</p>
    `.trim();

    const delivery = await deliverMailAndInbox({
      recipientId: guide.id,
      recipientEmail: guide.email,
      senderId: studentUser?.id || req.user?.id || null,
      senderName: `${adminLabel} · ${studentName}`,
      replyTo: studentEmail || null,
      subject,
      text,
      html,
      messageType: 'submission_notice',
      actionUrl: reviewUrl,
    });

    return {
      recipientName: guide.full_name || 'Faculty Guide',
      recipientEmail: guide.email,
      fromEmail: delivery.fromEmail || fromDisplayEmail,
      ...delivery,
    };
  } catch (notifyErr) {
    console.warn('Could not notify assigned faculty guide:', notifyErr.message);
    return null;
  }
}

app.post('/api/projects/:projectId/notify-faculty', authOptional, loadAuthenticatedProfile, requireAuth, asyncRoute(async (req, res) => {
  const { projectId } = req.params;
  if (!isUuid(projectId)) {
    throw httpError(400, 'Invalid project id.');
  }

  const { rows: projectRows } = await pool.query(
    `SELECT p.*, s.full_name AS student_name, s.email AS student_email
       FROM projects p
       LEFT JOIN profiles s ON s.id = p.student_id
      WHERE p.id = $1`,
    [projectId],
  );
  const project = projectRows[0];
  if (!project) {
    throw httpError(404, 'Project not found.');
  }

  const isAllowed = project.student_id === req.user.id
    || project.faculty_guide_id === req.user.id
    || (req.user.role === 'admin' && String(project.college_id) === String(req.user.college_id));
  if (!isAllowed) {
    throw httpError(403, 'You do not have permission to send a faculty notification for this project.');
  }
  if (!project.faculty_guide_id) {
    throw httpError(400, 'No faculty guide is assigned to this project yet.');
  }

  const { rows: simRows } = await pool.query(
    `SELECT overall_similarity, review_band
       FROM project_similarity_checks
      WHERE project_id = $1
      ORDER BY created_at DESC
      LIMIT 1`,
    [projectId],
  );
  const latestSim = simRows[0] || null;
  const overallSimilarity = latestSim ? Number(latestSim.overall_similarity) : null;
  const needsTeacherApproval = latestSim
    ? (latestSim.review_band === 'teacher_approval' || (overallSimilarity >= 70 && overallSimilarity <= 80))
    : false;

  const notification = await sendProjectFacultyNotification({
    req,
    project,
    studentUser: {
      id: project.student_id,
      full_name: project.student_name,
      email: project.student_email,
    },
    effectiveReportPath: project.report_path,
    effectiveVideoPath: project.demo_video_path,
    demoUrl: project.demo_url,
    overallSimilarity,
    needsTeacherApproval,
    isLateDeliverableUpload: false,
  });

  if (!notification) {
    throw httpError(500, 'Could not find assigned faculty guide email to send notification.');
  }

  res.json({ data: notification, error: null });
}));


const diskStorage = multer.diskStorage({
  destination(_req, _file, callback) {
    callback(null, uploadRoot);
  },
  filename(_req, _file, callback) {
    callback(null, crypto.randomUUID());
  },
});
const upload = multer({
  storage: diskStorage,
  limits: { fileSize: maxUploadBytes, files: 1 },
});

app.post('/api/files/upload/:projectId', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('student'), upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) throw httpError(400, 'Choose a file to upload.');
  if (!storageClient) {
    fs.rmSync(req.file.path, { force: true });
    throw httpError(503, 'Neon Object Storage is not configured.', 'storage_not_configured');
  }
  const projectId = req.params.projectId;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
    fs.rmSync(req.file.path, { force: true });
    throw httpError(400, 'Invalid project id.');
  }
  const extension = path.extname(req.file.originalname).slice(1).toLowerCase();
  const expectedType = fileTypes.get(extension);
  const mimeType = req.file.mimetype;
  let storageKey;
  let objectUploaded = false;
  try {
    if (!expectedType || mimeType !== expectedType) throw httpError(400, 'Unsupported file format.');
    const projectResult = await pool.query(
      `SELECT id FROM projects WHERE id = $1 AND student_id = $2
        AND LOWER(status) IN ('pending', 'approved', 'submitted', 'changes_requested')`,
      [projectId, req.user.id],
    );
    if (!projectResult.rowCount) {
      throw httpError(403, 'You can upload files only to your active project submission.');
    }

    storageKey = `${req.user.id}/${projectId}/${crypto.randomUUID()}`;
    await storageClient.send(new PutObjectCommand({
      Bucket: storageBucket,
      Key: storageKey,
      Body: fs.createReadStream(req.file.path),
      ContentLength: req.file.size,
      ContentType: expectedType,
    }));
    objectUploaded = true;
    await pool.query(
      `INSERT INTO project_files (storage_key, project_id, owner_id, original_name, content_type, byte_size)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [storageKey, projectId, req.user.id, path.basename(req.file.originalname), expectedType, req.file.size],
    );
    res.status(201).json({ data: { path: storageKey }, error: null });
  } catch (error) {
    if (objectUploaded) {
      try {
        await storageClient.send(new DeleteObjectCommand({ Bucket: storageBucket, Key: storageKey }));
      } catch (cleanupError) {
        console.error('Failed to remove an orphaned Neon Object Storage upload:', cleanupError.message);
      }
    }
    throw error;
  } finally {
    fs.rmSync(req.file.path, { force: true });
  }
}));

app.post('/api/files/signed-url', authOptional, loadAuthenticatedProfile, requireAuth, asyncRoute(async (req, res) => {
  const storageKey = String(req.body?.path || '');
  const { rows } = await pool.query(
    `SELECT f.storage_key, f.project_id, f.owner_id, f.original_name, f.content_type,
            p.student_id, p.faculty_guide_id
       FROM project_files f JOIN projects p ON p.id = f.project_id
      WHERE f.storage_key = $1`,
    [storageKey],
  );
  const file = rows[0];
  if (!file) throw httpError(404, 'File not found.');
  const permitted = req.user.role === 'admin'
    || file.owner_id === req.user.id
    || file.student_id === req.user.id
    || file.faculty_guide_id === req.user.id;
  if (!permitted) throw httpError(403, 'You are not allowed to view this file.');
  if (!storageClient) throw httpError(503, 'Neon Object Storage is not configured.', 'storage_not_configured');
  const safeFileName = path.basename(file.original_name).replace(/["\\\r\n]/g, '');
  const url = await getSignedUrl(
    storageClient,
    new GetObjectCommand({
      Bucket: storageBucket,
      Key: storageKey,
      ResponseContentType: file.content_type,
      ResponseContentDisposition: `inline; filename="${safeFileName}"`,
    }),
    { expiresIn: 3600 },
  );
  res.json({ data: { signedUrl: url }, error: null });
}));

app.post('/api/files/remove', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('student'), asyncRoute(async (req, res) => {
  const keys = Array.isArray(req.body?.paths) ? req.body.paths.slice(0, 10) : [];
  if (!keys.every((key) => typeof key === 'string')) throw httpError(400, 'Invalid file list.');
  if (!storageClient) throw httpError(503, 'Neon Object Storage is not configured.', 'storage_not_configured');
  const { rows } = await pool.query(
    'SELECT storage_key FROM project_files WHERE owner_id = $1 AND storage_key = ANY($2::text[])',
    [req.user.id, keys],
  );
  for (const row of rows) {
    await storageClient.send(new DeleteObjectCommand({ Bucket: storageBucket, Key: row.storage_key }));
  }
  await pool.query(
    'DELETE FROM project_files WHERE owner_id = $1 AND storage_key = ANY($2::text[])',
    [req.user.id, rows.map((row) => row.storage_key)],
  );
  res.json({ data: null, error: null });
}));

app.post('/api/admin/faculty/:profileId/approve', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
  const profileId = req.params.profileId;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId)) {
    throw httpError(400, 'Invalid profile id.');
  }
  const { rows } = await pool.query(
    `UPDATE profiles
        SET status = 'Active'
      WHERE id = $1 AND role = 'faculty' AND status = 'Pending'
        AND auth_user_id IS NOT NULL AND email_verified_at IS NOT NULL
      RETURNING id, email, full_name, role, college_id, department, status, email_verified_at`,
    [profileId],
  );
  if (!rows[0]) {
    throw httpError(409, 'Only a verified faculty account awaiting approval can be approved.', 'faculty_not_pending');
  }
  res.json({ user: safeUser(rows[0]) });
}));

app.patch('/api/admin/profiles/:profileId/status', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
  const profileId = req.params.profileId;
  const status = req.body?.status;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId)) {
    throw httpError(400, 'Invalid profile id.');
  }
  if (!['Active', 'Suspended'].includes(status)) {
    throw httpError(400, 'Choose Active or Suspended for account management.');
  }
  const { rows } = await pool.query(
    `UPDATE profiles
        SET status = $2
      WHERE id = $1 AND role IN ('student', 'faculty')
        AND status IN ('Active', 'Suspended')
        AND ($2 <> 'Active' OR (auth_user_id IS NOT NULL AND email_verified_at IS NOT NULL))
      RETURNING id, email, full_name, role, college_id, department, status, email_verified_at`,
    [profileId, status],
  );
  if (!rows[0]) throw httpError(404, 'No eligible student or approved faculty account was found.');
  res.json({ user: safeUser(rows[0]) });
}));

async function cleanupStorageKeys(storageKeys = [], contextLabel = 'deletion') {
  if (!storageClient || !Array.isArray(storageKeys) || storageKeys.length === 0) return;
  for (const key of storageKeys) {
    try {
      await storageClient.send(new DeleteObjectCommand({ Bucket: storageBucket, Key: key }));
    } catch (cleanupError) {
      console.warn(`Could not remove storage file during ${contextLabel}:`, cleanupError.message);
    }
  }
}

app.delete('/api/admin/profiles/:profileId', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
  const profileId = req.params.profileId;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId)) {
    throw httpError(400, 'Invalid profile id.');
  }
  if (profileId === req.user.id) {
    throw httpError(400, 'You cannot delete the currently signed-in administrator account.');
  }

  const client = await pool.connect();
  let transactionOpen = false;
  let targetProfile = null;
  let deletedProjectsCount = 0;
  let reassignedProjectsCount = 0;
  let storageKeys = [];

  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const { rows: profileRows } = await client.query(
      `SELECT id, email, full_name, role, college_id, auth_user_id
         FROM profiles
        WHERE id = $1
        FOR UPDATE`,
      [profileId],
    );
    targetProfile = profileRows[0];
    if (!targetProfile) {
      throw httpError(404, 'Account not found.');
    }
    if (!['student', 'faculty'].includes(targetProfile.role)) {
      throw httpError(403, 'Only student and faculty accounts can be deleted.');
    }

    // Remove student-owned projects and collect their uploaded deliverable keys
    const { rows: ownedProjects } = await client.query(
      `SELECT id, report_path, demo_video_path
         FROM projects
        WHERE student_id = $1
        FOR UPDATE`,
      [profileId],
    );
    if (ownedProjects.length > 0) {
      const ownedProjectIds = ownedProjects.map((row) => row.id);
      const { rows: fileRows } = await client.query(
        'SELECT storage_key FROM project_files WHERE project_id = ANY($1::uuid[])',
        [ownedProjectIds],
      );
      storageKeys = [...new Set([
        ...fileRows.map((row) => row.storage_key),
        ...ownedProjects.map((row) => row.report_path),
        ...ownedProjects.map((row) => row.demo_video_path),
      ].filter(Boolean))];

      const delProjRes = await client.query(
        'DELETE FROM projects WHERE student_id = $1',
        [profileId],
      );
      deletedProjectsCount = delProjRes.rowCount || 0;
    }

    // Collect any remaining files owned by this profile directly
    const { rows: remainingFileRows } = await client.query(
      'SELECT storage_key FROM project_files WHERE owner_id = $1',
      [profileId],
    );
    storageKeys = [...new Set([
      ...storageKeys,
      ...remainingFileRows.map((row) => row.storage_key),
    ].filter(Boolean))];

    // Preserve student projects guided by a deleted faculty member by reassigning their guide
    const { rows: guidedProjects } = await client.query(
      `SELECT id
         FROM projects
        WHERE faculty_guide_id = $1
        FOR UPDATE`,
      [profileId],
    );
    if (guidedProjects.length > 0) {
      const { rows: replacementRows } = await client.query(
        `SELECT id, full_name
           FROM profiles
          WHERE id <> $1 AND role = 'faculty' AND status = 'Active'
          ORDER BY (college_id = $2) DESC, created_at ASC
          LIMIT 1`,
        [profileId, targetProfile.college_id],
      );
      const replacementGuide = replacementRows[0] || { id: req.user.id, full_name: req.user.full_name };
      const reassignRes = await client.query(
        `UPDATE projects
            SET faculty_guide_id = $1,
                faculty_guide_name = $2,
                updated_at = NOW()
          WHERE faculty_guide_id = $3`,
        [replacementGuide.id, replacementGuide.full_name || 'Faculty Guide', profileId],
      );
      reassignedProjectsCount = reassignRes.rowCount || 0;
    }

    await client.query('DELETE FROM project_reviews WHERE faculty_id = $1', [profileId]);
    await client.query('UPDATE faq_questions SET answered_by = NULL WHERE answered_by = $1', [profileId]);
    await client.query('DELETE FROM pending_student_profiles WHERE LOWER(email) = LOWER($1)', [targetProfile.email]);
    await client.query('DELETE FROM profiles WHERE id = $1', [profileId]);

    await client.query('SAVEPOINT remove_neon_auth_user');
    try {
      if (targetProfile.auth_user_id) {
        await client.query(
          'DELETE FROM neon_auth."user" WHERE id = $1 OR LOWER(email) = LOWER($2)',
          [targetProfile.auth_user_id, targetProfile.email],
        );
      } else {
        await client.query(
          'DELETE FROM neon_auth."user" WHERE LOWER(email) = LOWER($1)',
          [targetProfile.email],
        );
      }
      await client.query('RELEASE SAVEPOINT remove_neon_auth_user');
    } catch (authCleanupErr) {
      await client.query('ROLLBACK TO SAVEPOINT remove_neon_auth_user');
      console.warn('Could not remove Neon Auth user during account deletion:', authCleanupErr.message);
    }

    await client.query('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) {
      await client.query('ROLLBACK');
    }
    throw error;
  } finally {
    client.release();
  }

  await cleanupStorageKeys(storageKeys, 'account deletion');

  res.json({
    data: {
      id: targetProfile.id,
      email: targetProfile.email,
      full_name: targetProfile.full_name,
      role: targetProfile.role,
      deleted: true,
      deletedProjectsCount,
      reassignedProjectsCount,
    },
    error: null,
  });
}));

app.delete('/api/projects/:projectId', authOptional, loadAuthenticatedProfile, requireAuth, asyncRoute(async (req, res) => {
  const projectId = req.params.projectId;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
    throw httpError(400, 'Invalid project id.');
  }

  const client = await pool.connect();
  let transactionOpen = false;
  let deletedProject = null;
  let storageKeys = [];

  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const { rows: projectRows } = await client.query(
      `SELECT id, title, student_id, faculty_guide_id, report_path, demo_video_path
         FROM projects
        WHERE id = $1
        FOR UPDATE`,
      [projectId],
    );

    const project = projectRows[0];
    if (!project) {
      throw httpError(404, 'Project not found.');
    }

    const canDelete = req.user.role === 'admin'
      || (req.user.role === 'student' && project.student_id === req.user.id)
      || (req.user.role === 'faculty' && project.faculty_guide_id === req.user.id);

    if (!canDelete) {
      throw httpError(403, 'You do not have permission to delete this project.');
    }

    const { rows: fileRows } = await client.query(
      'SELECT storage_key FROM project_files WHERE project_id = $1',
      [projectId],
    );

    storageKeys = [...new Set([
      ...fileRows.map((row) => row.storage_key),
      project.report_path,
      project.demo_video_path,
    ].filter(Boolean))];

    const { rows: deletedRows } = await client.query(
      'DELETE FROM projects WHERE id = $1 RETURNING id, title',
      [projectId],
    );
    deletedProject = deletedRows[0];

    await client.query('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) {
      await client.query('ROLLBACK');
    }
    throw error;
  } finally {
    client.release();
  }

  await cleanupStorageKeys(storageKeys, 'project deletion');

  res.json({ data: { id: deletedProject.id, title: deletedProject.title, deleted: true }, error: null });
}));

app.patch('/api/admin/projects/:projectId/moderate', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
  const projectId = req.params.projectId;
  const status = req.body?.status;
  const feedback = String(req.body?.faculty_feedback || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
    throw httpError(400, 'Invalid project id.');
  }
  if (feedback.length > 3000) throw httpError(400, 'Review feedback must be 3000 characters or fewer.');
  const transitions = {
    approved: ['pending'],
    rejected: ['pending', 'approved', 'submitted', 'changes_requested'],
    changes_requested: ['pending', 'approved', 'submitted'],
    verified: ['submitted'],
  };
  if (!transitions[status]) throw httpError(400, 'Choose an allowed project moderation decision.');
  const { rows } = await pool.query(
    `UPDATE projects
        SET status = $2, faculty_feedback = NULLIF($3, ''), updated_at = NOW()
      WHERE id = $1 AND LOWER(status) = ANY($4::text[])
      RETURNING id, title, status, faculty_feedback, updated_at`,
    [projectId, status, feedback, transitions[status]],
  );
  if (!rows[0]) throw httpError(409, 'The project is missing or no longer in a state for this decision.');
  res.json({ project: rows[0] });
}));

function resolveClientOrigin(req) {
  const configuredAppUrl = (process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (configuredAppUrl && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(configuredAppUrl)) {
    return configuredAppUrl;
  }
  const candidates = [req.get('origin')];
  const referer = req.get('referer');
  if (referer) {
    try {
      candidates.push(new URL(referer).origin);
    } catch {
      // Ignore malformed referer
    }
  }
  for (const candidate of candidates) {
    if (candidate && (allowedOrigins.includes(candidate) || isDevelopmentLocalOrigin(candidate))) {
      return candidate.replace(/\/$/, '');
    }
  }
  return appUrl;
}

function resolveInviteUrls(req, token) {
  const baseOrigin = resolveClientOrigin(req);
  const encoded = encodeURIComponent(token);
  const inviteUrl = `${baseOrigin}/#/register?invite=${encoded}`;
  let mobileInviteUrl = inviteUrl;

  if (development) {
    try {
      const parsed = new URL(baseOrigin);
      if (['127.0.0.1', 'localhost'].includes(parsed.hostname.toLowerCase())) {
        const lanIp = getLanIpv4Addresses()[0];
        if (lanIp) {
          const portSuffix = parsed.port ? `:${parsed.port}` : '';
          mobileInviteUrl = `${parsed.protocol}//${lanIp}${portSuffix}/#/register?invite=${encoded}`;
        }
      }
    } catch {
      // Keep default inviteUrl
    }
  }

  return {
    inviteUrl,
    mobileInviteUrl,
    preferredShareUrl: inviteUrl,
  };
}

function buildFacultyInviteContent({ fullName, collegeName, inviteUrl, mobileInviteUrl, adminName, isReminder }) {
  const safeName = String(fullName || 'Faculty Member').trim();
  const safeCollege = String(collegeName || 'your college').trim();
  const safeAdmin = String(adminName || 'ProjectVault Administrator').trim();
  const lanNote = mobileInviteUrl && mobileInviteUrl !== inviteUrl
    ? `\n\nSame Wi-Fi / Mobile link (if opening on another device on the same open local network):\n${mobileInviteUrl}`
    : '';
  const subject = isReminder
    ? 'Your ProjectVault Faculty Invitation (Reminder)'
    : 'Your ProjectVault Faculty Invitation';
  const lead = isReminder
    ? `Here is your updated invitation link for ${safeCollege} on ProjectVault (valid for 7 days):`
    : `You have been invited to join ${safeCollege} on ProjectVault as a Faculty Guide (valid for 7 days).`;
  const text = `Hello ${safeName},\n\n${lead}\n\nAccept your invitation and set up your faculty account here:\n${inviteUrl}${lanNote}\n\nRegards,\n${safeAdmin}`;
  const html = `<p>Hello <strong>${safeName.replace(/</g, '&lt;')}</strong>,</p><p>${lead.replace(/</g, '&lt;')}</p><p><a href="${inviteUrl}">Accept Faculty Invitation</a></p>`;
  return { subject, text, html };
}

app.get('/api/admin/mail-status', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
  await ensureStoredSmtpLoaded();
  const lanIps = development ? getLanIpv4Addresses() : [];
  const baseOrigin = resolveClientOrigin(req);
  let portSuffix = ':5173';
  try {
    const parsed = new URL(baseOrigin);
    portSuffix = parsed.port ? `:${parsed.port}` : '';
  } catch {
    portSuffix = ':5173';
  }
  res.json({
    data: {
      smtpConfigured: isSmtpConfigured(),
      smtpHost: activeSmtpConfig?.host || '',
      smtpPort: activeSmtpConfig?.port || 587,
      smtpUser: activeSmtpConfig?.user || '',
      smtpFrom: activeSmtpConfig?.from || '',
      inAppInboxEnabled: true,
      lanUrls: lanIps.map((ip) => `http://${ip}${portSuffix}`),
    },
    error: null,
  });
}));

function persistSmtpEnvLocal({ host, port, user, pass, from }) {
  const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env.local');
  const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const updates = new Map([
    ['SMTP_HOST', host],
    ['SMTP_PORT', String(port)],
    ['SMTP_USER', user],
    ['SMTP_PASSWORD', pass],
    ['SMTP_FROM', from],
  ]);
  const lines = existing ? existing.split(/\r?\n/) : [];
  const seen = new Set();
  const nextLines = lines.map((line) => {
    const eq = line.indexOf('=');
    if (eq > 0 && !line.trimStart().startsWith('#')) {
      const key = line.slice(0, eq).trim();
      if (updates.has(key)) {
        seen.add(key);
        return `${key}=${updates.get(key)}`;
      }
    }
    return line;
  });
  for (const [key, value] of updates.entries()) {
    if (!seen.has(key)) {
      if (nextLines.length && nextLines[nextLines.length - 1] !== '') nextLines.push('');
      nextLines.push(`${key}=${value}`);
    }
  }
  fs.writeFileSync(envPath, `${nextLines.join('\n').replace(/\n+$/, '')}\n`, 'utf8');
}

app.post('/api/admin/smtp-config', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
  const host = String(req.body?.host || 'smtp.gmail.com').trim();
  const portNum = Number(req.body?.port || 587);
  const userEmail = String(req.body?.user || '').trim();
  const submittedPassword = normalizeSmtpPassword(host, req.body?.password);
  const password = submittedPassword || activeSmtpConfig?.pass || normalizeSmtpPassword(host, process.env.SMTP_PASSWORD) || '';
  const fromAddress = String(req.body?.from || userEmail).trim();
  const testRecipient = String(req.body?.testRecipient || '').trim();

  if (!host || !userEmail || !password) {
    throw httpError(400, 'Enter SMTP host, email address, and SMTP / Gmail App Password.');
  }
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw httpError(400, 'Enter a valid SMTP port (e.g. 587 or 465).');
  }

  const nextConfig = { host, port: portNum, user: userEmail, pass: password, from: fromAddress };
  const candidateMailer = buildMailerTransport(nextConfig);
  try {
    await candidateMailer.verify();
  } catch (verifyErr) {
    throw httpError(422, `SMTP login failed: ${verifyErr.message || 'Check host, port, and App Password.'}`);
  }

  if (testRecipient) {
    await candidateMailer.sendMail({
      from: fromAddress,
      to: testRecipient,
      subject: 'ProjectVault Direct Email Test Successful',
      text: 'Your ProjectVault SMTP configuration is active and ready to send faculty invitations and student notices directly.',
    });
  }

  activeSmtpConfig = nextConfig;
  activeMailer = candidateMailer;
  process.env.SMTP_HOST = host;
  process.env.SMTP_PORT = String(portNum);
  process.env.SMTP_USER = userEmail;
  process.env.SMTP_PASSWORD = password;
  process.env.SMTP_FROM = fromAddress;

  try {
    await persistSmtpSettingsToDb(nextConfig);
  } catch (dbErr) {
    console.warn('Could not persist SMTP settings to PostgreSQL:', dbErr.message);
  }

  if (development) {
    try {
      persistSmtpEnvLocal(nextConfig);
    } catch (fsErr) {
      console.warn('Could not persist SMTP settings to .env.local:', fsErr.message);
    }
  }

  res.json({
    data: {
      smtpConfigured: true,
      smtpHost: host,
      smtpPort: portNum,
      smtpUser: userEmail,
      smtpFrom: fromAddress,
      message: testRecipient
        ? `SMTP connected and a verification email was sent to ${testRecipient}.`
        : 'SMTP connected and enabled for direct email delivery.',
    },
    error: null,
  });
}));

app.post('/api/admin/faculty', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), authLimiter, asyncRoute(async (req, res) => {
  const fullName = String(req.body?.full_name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const collegeId = Number(req.body?.college_id);
  if (fullName.length < 2 || fullName.length > 120) throw httpError(400, 'Enter a valid faculty name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Enter a valid email address.');
  if (!Number.isSafeInteger(collegeId) || collegeId < 1) throw httpError(400, 'Select a college.');
  const college = await pool.query('SELECT id, college_name FROM colleges WHERE id = $1', [collegeId]);
  if (!college.rowCount) throw httpError(400, 'The selected college does not exist.');

  const client = await pool.connect();
  let profile;
  let token;
  let refreshedPending = false;
  try {
    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT id, email, role, status, auth_user_id
         FROM profiles
        WHERE LOWER(email) = $1
        FOR UPDATE`,
      [email],
    );

    if (existingRes.rows[0]) {
      const existing = existingRes.rows[0];
      if (existing.role === 'faculty' && existing.status === 'Pending' && !existing.auth_user_id) {
        const { rows: updatedRows } = await client.query(
          `UPDATE profiles
              SET full_name = $1, college_id = $2
            WHERE id = $3
            RETURNING id, email, full_name`,
          [fullName, collegeId, existing.id],
        );
        profile = updatedRows[0];
        await client.query(
          "DELETE FROM email_tokens WHERE profile_id = $1 AND purpose = 'invite' AND expires_at <= NOW()",
          [profile.id],
        );
        refreshedPending = true;
      } else {
        throw httpError(409, 'An account already uses this email address.');
      }
    } else {
      const { rows } = await client.query(
        `INSERT INTO profiles (email, full_name, role, college_id, status)
         VALUES ($1, $2, 'faculty', $3, 'Pending')
         RETURNING id, email, full_name`,
        [email, fullName, collegeId],
      );
      profile = rows[0];
    }

    token = makeOneTimeToken();
    await client.query(
      `INSERT INTO email_tokens (profile_id, token_hash, purpose, expires_at)
       VALUES ($1, $2, 'invite', NOW() + INTERVAL '7 days')`,
      [profile.id, sha256(token)],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') throw httpError(409, 'An account already uses this email address.');
    throw error;
  } finally {
    client.release();
  }

  const { inviteUrl, mobileInviteUrl, preferredShareUrl } = resolveInviteUrls(req, token);
  const collegeName = college.rows[0].college_name;
  const { subject, text, html } = buildFacultyInviteContent({
    fullName,
    collegeName,
    inviteUrl: preferredShareUrl,
    mobileInviteUrl,
    adminName: req.user.full_name,
    isReminder: false,
  });

  const delivery = await deliverMailAndInbox({
    recipientId: profile.id,
    recipientEmail: profile.email,
    senderId: req.user.id,
    senderName: req.user.full_name || 'ProjectVault Administrator',
    subject,
    text,
    html,
    messageType: 'faculty_invite',
    actionUrl: preferredShareUrl,
  });

  res.status(201).json({
    data: {
      message: delivery.emailSent
        ? `Invitation email sent to ${profile.email}.`
        : `Invitation created for ${profile.email}. Share or open the invite link below.`,
      refreshedPending,
      inviteToken: token,
      inviteUrl,
      mobileInviteUrl,
      recipientEmail: profile.email,
      ...delivery,
    },
    error: null,
  });
}));

app.post('/api/admin/faculty/:profileId/resend-invite', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), authLimiter, asyncRoute(async (req, res) => {
  const profileId = req.params.profileId;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId)) {
    throw httpError(400, 'Invalid profile id.');
  }

  const client = await retryTransient(() => pool.connect());
  let profile;
  let token;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT p.id, p.email, p.full_name, p.role, p.status, p.auth_user_id, c.college_name
         FROM profiles p
         LEFT JOIN colleges c ON c.id = p.college_id
        WHERE p.id = $1
        FOR UPDATE OF p`,
      [profileId],
    );
    profile = rows[0];
    if (!profile || profile.role !== 'faculty' || profile.status !== 'Pending' || profile.auth_user_id) {
      throw httpError(409, 'Only an invited faculty account awaiting registration can receive a new invite link.');
    }

    await client.query(
      "DELETE FROM email_tokens WHERE profile_id = $1 AND purpose = 'invite' AND expires_at <= NOW()",
      [profile.id],
    );
    token = makeOneTimeToken();
    await client.query(
      `INSERT INTO email_tokens (profile_id, token_hash, purpose, expires_at)
       VALUES ($1, $2, 'invite', NOW() + INTERVAL '7 days')`,
      [profile.id, sha256(token)],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const { inviteUrl, mobileInviteUrl, preferredShareUrl } = resolveInviteUrls(req, token);
  const { subject, text, html } = buildFacultyInviteContent({
    fullName: profile.full_name,
    collegeName: profile.college_name,
    inviteUrl: preferredShareUrl,
    mobileInviteUrl,
    adminName: req.user.full_name,
    isReminder: true,
  });

  const delivery = await deliverMailAndInbox({
    recipientId: profile.id,
    recipientEmail: profile.email,
    senderId: req.user.id,
    senderName: req.user.full_name || 'ProjectVault Administrator',
    subject,
    text,
    html,
    messageType: 'faculty_invite',
    actionUrl: preferredShareUrl,
  });

  res.json({
    data: {
      message: delivery.emailSent
        ? `Updated invitation email sent to ${profile.email}.`
        : `Updated invitation link generated for ${profile.email}.`,
      inviteToken: token,
      inviteUrl,
      mobileInviteUrl,
      recipientEmail: profile.email,
      ...delivery,
    },
    error: null,
  });
}));

app.post('/api/admin/send-mail', authOptional, loadAuthenticatedProfile, requireAuth, requireRole('admin'), authLimiter, asyncRoute(async (req, res) => {
  const recipientId = req.body?.recipientId ? String(req.body.recipientId).trim() : null;
  const subject = String(req.body?.subject || '').trim();
  const bodyText = String(req.body?.message || '').trim();

  if (!recipientId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recipientId)) {
    throw httpError(400, 'Select a valid student or faculty recipient.');
  }
  if (subject.length < 2 || subject.length > 200) {
    throw httpError(400, 'Enter a subject between 2 and 200 characters.');
  }
  if (bodyText.length < 2 || bodyText.length > 5000) {
    throw httpError(400, 'Enter a message between 2 and 5000 characters.');
  }

  const { rows } = await pool.query(
    'SELECT id, email, full_name, role FROM profiles WHERE id = $1',
    [recipientId],
  );
  const recipient = rows[0];
  if (!recipient || !recipient.email) {
    throw httpError(404, 'Recipient account not found.');
  }

  const escapedBody = bodyText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br />');
  const html = `<p>Hello <strong>${(recipient.full_name || 'User').replace(/</g, '&lt;')}</strong>,</p><p>${escapedBody}</p><hr /><p style="font-size:12px;color:#666;">Sent via ProjectVault by ${(req.user.full_name || 'Administrator').replace(/</g, '&lt;')}</p>`;

  const delivery = await deliverMailAndInbox({
    recipientId: recipient.id,
    recipientEmail: recipient.email,
    senderId: req.user.id,
    senderName: req.user.full_name || 'ProjectVault Administrator',
    subject,
    text: bodyText,
    html,
    messageType: 'admin_notice',
  });

  res.status(201).json({
    data: {
      message: delivery.emailSent
        ? `Email sent to ${recipient.email} and delivered to their ProjectVault Inbox.`
        : `Delivered to ${recipient.full_name || recipient.email}'s ProjectVault Inbox. You can also send via Gmail or Mail app below.`,
      recipientEmail: recipient.email,
      recipientName: recipient.full_name,
      recipientRole: recipient.role,
      ...delivery,
    },
    error: null,
  });
}));

app.get('/api/messages', authOptional, loadAuthenticatedProfile, requireAuth, asyncRoute(async (req, res) => {
  await ensureMessagesTable();
  const { rows } = await pool.query(
    `SELECT id, recipient_id, recipient_email, sender_name, subject, body, message_type, action_url, email_sent, is_read, created_at
       FROM account_messages
      WHERE recipient_id = $1 OR LOWER(recipient_email) = LOWER($2)
      ORDER BY created_at DESC
      LIMIT 50`,
    [req.user.id, req.user.email],
  );
  const unreadCount = rows.filter((row) => !row.is_read).length;
  res.json({ data: { messages: rows, unreadCount }, error: null });
}));

app.patch('/api/messages/:messageId/read', authOptional, loadAuthenticatedProfile, requireAuth, asyncRoute(async (req, res) => {
  const messageId = req.params.messageId;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(messageId)) {
    throw httpError(400, 'Invalid message id.');
  }
  await ensureMessagesTable();
  const { rows } = await pool.query(
    `UPDATE account_messages
        SET is_read = TRUE
      WHERE id = $1 AND (recipient_id = $2 OR LOWER(recipient_email) = LOWER($3))
      RETURNING id, is_read`,
    [messageId, req.user.id, req.user.email],
  );
  if (!rows[0]) throw httpError(404, 'Message not found.');
  res.json({ data: rows[0], error: null });
}));

app.patch('/api/messages/read-all', authOptional, loadAuthenticatedProfile, requireAuth, asyncRoute(async (req, res) => {
  await ensureMessagesTable();
  await pool.query(
    `UPDATE account_messages
        SET is_read = TRUE
      WHERE is_read = FALSE AND (recipient_id = $1 OR LOWER(recipient_email) = LOWER($2))`,
    [req.user.id, req.user.email],
  );
  res.json({ data: { ok: true }, error: null });
}));

app.get('/api/functions/hello', asyncRoute(async (_req, res) => {
  if (!neonFunctionUrl) throw httpError(503, 'Neon Functions is not configured.', 'function_not_configured');
  const response = await fetchExternal(neonFunctionUrl);
  if (!response.ok) throw httpError(502, `Neon Function returned HTTP ${response.status}.`, 'function_request_failed');
  res.json({ data: { message: await response.text() }, error: null });
}));

app.get('/api', (_req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'API route not found.' } });
});

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
      error: {
        code: error.code,
        message: error.code === 'LIMIT_FILE_SIZE' ? 'Files must be 500 MB or smaller.' : 'Invalid upload.',
      },
    });
    return;
  }
  if (['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', '28P01', '3D000'].includes(error.code)) {
    console.error('PostgreSQL connection error:', error.code);
    res.status(503).json({
      error: {
        code: 'database_unavailable',
        message: 'The PostgreSQL database is unreachable or rejected the connection. Check DATABASE_URL and the database status.',
      },
    });
    return;
  }
  const status = Number(error.status || 500);
  if (status >= 500) console.error('API error:', error);
  res.status(status).json({
    error: {
      code: error.code || 'request_failed',
      message: status >= 500 && status !== 503 ? 'The server could not complete this request.' : error.message,
    },
  });
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

app.listen(port, '0.0.0.0', () => {
  if (dnsLookup) console.log('Backend DNS_SERVERS override is active.');
  console.log(`ProjectVault PostgreSQL API listening on 0.0.0.0:${port}`);
});
