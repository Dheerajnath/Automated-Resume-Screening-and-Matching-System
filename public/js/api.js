// api.js — ResumeAI API Service Layer
// Works in two modes:
//   1. SERVER MODE  — app is served by Node.js (http://localhost:*)
//   2. OFFLINE MODE — index.html opened directly (file:// protocol)
//      → All data stored in localStorage; AI analysis done in-browser.
'use strict';

/* ═══════════════════════════════════════════════════════════════
   DETECT MODE
═══════════════════════════════════════════════════════════════ */
const IS_FILE = location.protocol === 'file:';

/* ═══════════════════════════════════════════════════════════════
   SERVER MODE — fetch-based API client
═══════════════════════════════════════════════════════════════ */
const BASE = '/api';

function getToken() { return localStorage.getItem('raiToken') || ''; }

async function req(method, endpoint, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = 'Bearer ' + token;

  const res = await fetch(BASE + endpoint, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();

  if (res.status === 401) {
    localStorage.removeItem('raiToken');
    localStorage.removeItem('raiUser');
    location.hash = '';
    throw new Error('Session expired — please sign in again');
  }
  if (!res.ok) throw new Error(data.message || 'Request failed (HTTP ' + res.status + ')');
  return data;
}

/* ═══════════════════════════════════════════════════════════════
   OFFLINE MODE — localStorage-based backend + in-browser AI
═══════════════════════════════════════════════════════════════ */

// Tiny ID generator
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Mini DB backed by localStorage
const DB_KEY = 'resumeai_offline_db';
function dbLoad() {
  try { return JSON.parse(localStorage.getItem(DB_KEY)) || { users: [], resumes: [], analyses: [] }; }
  catch { return { users: [], resumes: [], analyses: [] }; }
}
function dbSave(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

// --------------- Offline AI engine (mirrors server.js) ---------------
const SKILLS = [
  'react', 'vue', 'angular', 'svelte', 'nextjs', 'typescript', 'javascript', 'html', 'css',
  'sass', 'tailwind', 'bootstrap', 'redux', 'webpack', 'vite', 'jest', 'cypress', 'playwright',
  'nodejs', 'express', 'fastapi', 'flask', 'django', 'nestjs', 'graphql', 'rest', 'grpc', 'websockets',
  'microservices', 'python', 'java', 'golang', 'rust', 'cpp', 'csharp', 'php', 'ruby', 'swift', 'kotlin',
  'scala', 'postgresql', 'mysql', 'mongodb', 'redis', 'elasticsearch', 'sqlite', 'dynamodb', 'firebase',
  'prisma', 'typeorm', 'aws', 'gcp', 'azure', 'docker', 'kubernetes', 'terraform', 'ansible', 'jenkins',
  'github-actions', 'linux', 'bash', 'nginx', 'git', 'agile', 'scrum', 'jira', 'figma', 'tdd',
  'machine-learning', 'tensorflow', 'pytorch', 'pandas', 'numpy', 'sklearn', 'data-science', 'sql',
  'spark', 'kafka', 'react-native', 'flutter', 'ios', 'android', 'supabase', 'vercel', 'netlify',
  'nextauth', 'trpc', 'tailwindcss', 'shadcn', 'zod', 'pnpm', 'turbo', 'drizzle',
];
const SKILL_NAMES = {
  react: 'React', nodejs: 'Node.js', nextjs: 'Next.js', typescript: 'TypeScript',
  javascript: 'JavaScript', postgresql: 'PostgreSQL', mongodb: 'MongoDB', graphql: 'GraphQL',
  aws: 'AWS', gcp: 'GCP', 'github-actions': 'GitHub Actions', 'machine-learning': 'Machine Learning',
  'data-science': 'Data Science', 'react-native': 'React Native', tdd: 'TDD', cpp: 'C++',
  csharp: 'C#', tailwindcss: 'TailwindCSS', shadcn: 'shadcn/ui', trpc: 'tRPC',
};
function sname(s) { return SKILL_NAMES[s] || (s.charAt(0).toUpperCase() + s.slice(1)); }

function tokenize(t) { return t.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(w => w.length > 2); }
function tfMap(toks) { const m = {}; toks.forEach(t => { m[t] = (m[t] || 0) + 1; }); return m; }
function cosine(a, b) {
  const V = new Set([...Object.keys(a), ...Object.keys(b)]);
  let dot = 0, ma = 0, mb = 0;
  V.forEach(t => { const av = a[t] || 0, bv = b[t] || 0; dot += av * bv; ma += av * av; mb += bv * bv; });
  return (ma && mb) ? dot / (Math.sqrt(ma) * Math.sqrt(mb)) : 0;
}
function extractSkills(text) {
  const lo = text.toLowerCase();
  return [...new Set(SKILLS.filter(sk => new RegExp('(?<![a-z0-9])' + sk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])', 'i').test(lo)))];
}
function offlineAnalyze(rText, jText, jobTitle = '') {
  const sim = cosine(tfMap(tokenize(rText)), tfMap(tokenize(jText)));
  const rSk = extractSkills(rText), jSk = extractSkills(jText);
  const match = jSk.filter(s => rSk.includes(s));
  const miss = jSk.filter(s => !rSk.includes(s));
  const ov = jSk.length ? match.length / jSk.length : 0;
  const raw = sim * 0.65 * 100 + ov * 0.35 * 100;
  const score = Math.min(95, Math.max(28, Math.round(raw * 2.8 + 15)));

  const r = rText.toLowerCase();
  const strengths = [];
  if (match.length >= 5) strengths.push(`Strong skill alignment — ${match.length} key skills match the role`);
  if (/\d+\s*year/.test(r) || /senior|lead|principal/.test(r)) strengths.push('Demonstrated experience and career growth');
  if (/mentor|lead\s+team|managed/.test(r)) strengths.push('Leadership and team mentoring experience');
  if (/\d+%|\d+x|increased|reduced|improved/.test(r)) strengths.push('Quantified impact with measurable results');
  if (/bachelor|master|degree|b\.s|m\.s|phd/.test(r)) strengths.push('Relevant educational background');
  if (/agile|scrum|sprint/.test(r)) strengths.push('Agile/Scrum methodology experience');
  if (strengths.length < 2) { strengths.push('Relevant technical background'); strengths.push('Clearly communicated experience'); }

  const weakAreas = [];
  if (miss.length > 2) weakAreas.push(`${miss.length} required skills not found: ${miss.slice(0, 3).map(sname).join(', ')}`);
  if (!/\d+%|\d+x/.test(r)) weakAreas.push('No quantified metrics — add numbers to show impact');
  if (score < 80 && !/lead|manage|mentor/.test(r)) weakAreas.push('Leadership experience not highlighted');
  if (score < 55) weakAreas.push('Low keyword alignment — may not pass ATS screening');

  const suggestions = [];
  if (miss.length > 0) suggestions.push(`Add ${miss.slice(0, 3).map(sname).join(', ')} to your Skills section if applicable.`);
  if (!/\d+%/.test(r)) suggestions.push('Quantify every achievement (e.g. "improved API response time by 45%").');
  suggestions.push('Rewrite your summary to mirror the exact language of this job description.');
  suggestions.push('Add a "Key Projects" section with 2–3 projects directly relevant to this role.');
  suggestions.push(score < 70
    ? 'Build a side project with the missing technologies and publish on GitHub.'
    : 'Your profile is strong — invest in a tailored cover letter for this company.');

  const role = jobTitle || 'this role';
  const m = match.map(sname).slice(0, 3).join(', ');
  let evaluation;
  if (score >= 80) evaluation = `Excellent candidate for ${role}. Strong alignment (${m}) with ${match.length} matching skills. ${miss.length ? `Minor gaps (${miss.slice(0, 2).map(sname).join(', ')}) can be addressed during onboarding.` : 'No critical gaps detected.'}`;
  else if (score >= 65) evaluation = `Good match for ${role}. Solid core alignment on ${m}. ${miss.length ? `Some gaps (${miss.slice(0, 2).map(sname).join(', ')}) but not necessarily blockers.` : ''} Worth pursuing.`;
  else if (score >= 50) evaluation = `Partial match for ${role}. Foundational skills present (${m}) but ${miss.length} notable gap(s) may affect immediate contribution.`;
  else evaluation = `Limited alignment with ${role}. Only ${match.length} required skills found. Significant upskilling would be required.`;

  return {
    score,
    matchedSkills: match.map(sname),
    missingSkills: miss.slice(0, 10).map(sname),
    strengths: strengths.slice(0, 4),
    weakAreas: weakAreas.slice(0, 3),
    suggestions: suggestions.slice(0, 5),
    overallEvaluation: evaluation,
  };
}

// Simple SHA-256-ish password hashing using Web Crypto (async)
async function hashPw(pw) {
  const enc = new TextEncoder();
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', enc.encode(salt + pw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(pw));
  const hash = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
  return salt + ':' + hash;
}
async function checkPw(pw, stored) {
  const [salt] = stored.split(':');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(salt + pw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(pw));
  const hash = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
  return (salt + ':' + hash) === stored;
}

// --------------- Offline API implementations ---------------
const offlineAuth = {
  async register(name, email, password) {
    if (!name || !email || !password) throw new Error('All fields required');
    if (name.trim().length < 2) throw new Error('Name must be at least 2 characters');
    if (password.length < 6) throw new Error('Password must be at least 6 characters');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid email format');
    const db = dbLoad();
    if (db.users.find(u => u.email === email.toLowerCase().trim())) throw new Error('Email already registered');
    const user = { id: uid(), name: name.trim(), email: email.toLowerCase().trim(), password: await hashPw(password), created_at: new Date().toISOString() };
    db.users.push(user); dbSave(db);
    const token = btoa(JSON.stringify({ id: user.id, email: user.email }));
    return { success: true, token, user: { id: user.id, name: user.name, email: user.email } };
  },
  async login(email, password) {
    if (!email || !password) throw new Error('Email and password required');
    const db = dbLoad();
    const user = db.users.find(u => u.email === email.toLowerCase().trim());
    if (!user) throw new Error('Invalid email or password');
    const ok = await checkPw(password, user.password);
    if (!ok) throw new Error('Invalid email or password');
    const token = btoa(JSON.stringify({ id: user.id, email: user.email }));
    return { success: true, token, user: { id: user.id, name: user.name, email: user.email } };
  },
};

function offlineGetUser() {
  try {
    const t = localStorage.getItem('raiToken') || '';
    const p = JSON.parse(atob(t));
    const db = dbLoad();
    return db.users.find(u => u.id === p.id) || null;
  } catch { return null; }
}

const offlineResumeApi = {
  async paste(name, text) {
    const u = offlineGetUser(); if (!u) throw new Error('Not logged in');
    if (!text || text.trim().length < 30) throw new Error('Resume text too short (min 30 chars)');
    let n = (name && name.trim()) || `Resume ${new Date().toLocaleDateString()}`;
    if (!n.match(/\.\w+$/)) n += '.txt';
    const db = dbLoad();
    const r = { id: uid(), user_id: u.id, name: n, text_content: text.slice(0, 20000), file_size: (new Blob([text]).size / 1024).toFixed(1) + ' KB', created_at: new Date().toISOString() };
    db.resumes.push(r); dbSave(db);
    return { success: true, resume: { id: r.id, name: r.name, file_size: r.file_size, created_at: r.created_at }, preview: text.slice(0, 400) };
  },
  async list() {
    const u = offlineGetUser(); if (!u) throw new Error('Not logged in');
    const db = dbLoad();
    const resumes = db.resumes.filter(r => r.user_id === u.id)
      .map(r => ({ id: r.id, name: r.name, file_size: r.file_size, created_at: r.created_at, analysis_count: db.analyses.filter(a => a.resume_id === r.id).length }))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return { success: true, resumes };
  },
  async remove(id) {
    const u = offlineGetUser(); if (!u) throw new Error('Not logged in');
    const db = dbLoad();
    const idx = db.resumes.findIndex(r => r.id === id && r.user_id === u.id);
    if (idx === -1) throw new Error('Resume not found');
    db.resumes.splice(idx, 1);
    db.analyses = db.analyses.filter(a => a.resume_id !== id);
    dbSave(db);
    return { success: true, message: 'Resume deleted' };
  },
};

const offlineAnalysisApi = {
  async create(resumeId, jobDescription, jobTitle, company) {
    const u = offlineGetUser(); if (!u) throw new Error('Not logged in');
    if (!resumeId) throw new Error('resumeId required');
    if (!jobDescription || jobDescription.trim().length < 50) throw new Error('Job description must be at least 50 characters');
    const db = dbLoad();
    const resume = db.resumes.find(r => r.id === resumeId && r.user_id === u.id);
    if (!resume) throw new Error('Resume not found');
    const result = offlineAnalyze(resume.text_content, jobDescription.trim(), jobTitle || '');
    const a = {
      id: uid(), user_id: u.id, resume_id: resumeId,
      job_title: (jobTitle || '').trim() || 'Position Analysis', company: (company || '').trim(),
      job_description: jobDescription.trim(), score: result.score,
      matched_skills: result.matchedSkills, missing_skills: result.missingSkills,
      strengths: result.strengths, weak_areas: result.weakAreas,
      suggestions: result.suggestions, overall_evaluation: result.overallEvaluation,
      created_at: new Date().toISOString(),
    };
    db.analyses.push(a); dbSave(db);
    return { success: true, analysisId: a.id, ...result };
  },
  async list(page = 1, limit = 50) {
    const u = offlineGetUser(); if (!u) throw new Error('Not logged in');
    const db = dbLoad();
    const all = db.analyses.filter(a => a.user_id === u.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(a => { const r = db.resumes.find(r => r.id === a.resume_id); return { id: a.id, job_title: a.job_title, company: a.company, score: a.score, created_at: a.created_at, resume_name: r ? r.name : 'Unknown' }; });
    return { success: true, analyses: all.slice((page - 1) * limit, page * limit), total: all.length, page, limit };
  },
  async get(id) {
    const u = offlineGetUser(); if (!u) throw new Error('Not logged in');
    const db = dbLoad();
    const a = db.analyses.find(a => a.id === id && a.user_id === u.id);
    if (!a) throw new Error('Analysis not found');
    const r = db.resumes.find(r => r.id === a.resume_id);
    return { success: true, analysis: { ...a, resume_name: r ? r.name : 'Unknown' } };
  },
  async remove(id) {
    const u = offlineGetUser(); if (!u) throw new Error('Not logged in');
    const db = dbLoad();
    const idx = db.analyses.findIndex(a => a.id === id && a.user_id === u.id);
    if (idx === -1) throw new Error('Analysis not found');
    db.analyses.splice(idx, 1); dbSave(db);
    return { success: true, message: 'Analysis deleted' };
  },
};

/* ═══════════════════════════════════════════════════════════════
   PUBLIC API — automatically picks server or offline mode
═══════════════════════════════════════════════════════════════ */
const authApi = IS_FILE ? {
  register: (name, email, password) => offlineAuth.register(name, email, password),
  login: (email, password) => offlineAuth.login(email, password),
  me: () => Promise.resolve({ success: true, user: offlineGetUser() }),
} : {
  register: (name, email, password) => req('POST', '/auth/register', { name, email, password }),
  login: (email, password) => req('POST', '/auth/login', { email, password }),
  me: () => req('GET', '/auth/me'),
};

const resumeApi = IS_FILE ? {
  paste: (name, text) => offlineResumeApi.paste(name, text),
  list: () => offlineResumeApi.list(),
  remove: (id) => offlineResumeApi.remove(id),
} : {
  paste: (name, text) => req('POST', '/resumes/paste', { name, text }),
  list: () => req('GET', '/resumes'),
  remove: (id) => req('DELETE', '/resumes/' + id),
};

const analysisApi = IS_FILE ? {
  create: (resumeId, jobDescription, jobTitle, company) => offlineAnalysisApi.create(resumeId, jobDescription, jobTitle, company),
  list: (page = 1, limit = 50) => offlineAnalysisApi.list(page, limit),
  get: (id) => offlineAnalysisApi.get(id),
  remove: (id) => offlineAnalysisApi.remove(id),
} : {
  create: (resumeId, jobDescription, jobTitle, company) => req('POST', '/analyses', { resumeId, jobDescription, jobTitle, company }),
  list: (page = 1, limit = 50) => req('GET', '/analyses?page=' + page + '&limit=' + limit),
  get: (id) => req('GET', '/analyses/' + id),
  remove: (id) => req('DELETE', '/analyses/' + id),
};
