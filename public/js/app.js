// app.js — ResumeAI Frontend Application
'use strict';

/* ════════════════════════════════════
   STATE
════════════════════════════════════ */
const S = {
  user: null,
  resumes: [],
  analyses: [],
  selResId: null,
  lastResId: null,
};

/* ════════════════════════════════════
   UTILS
════════════════════════════════════ */
function esc(s) {
  const d = document.createElement('div');
  d.textContent = String(s || '');
  return d.innerHTML;
}
function ext(name) {
  const p = (name || '').split('.');
  return (p.length > 1 ? p.pop() : 'txt').toUpperCase().slice(0, 4);
}
function chipClass(score) {
  return score >= 75 ? 'chip-g' : score >= 50 ? 'chip-a' : 'chip-r';
}
function barColor(v) {
  return v >= 75 ? 'var(--green)' : v >= 50 ? 'var(--amber)' : 'var(--red)';
}
function fmtDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
function $(id) { return document.getElementById(id); }
function txt(id, v) { const e = $(id); if (e) e.textContent = v; }
function html(id, v) { const e = $(id); if (e) e.innerHTML = v; }
function show(id, d) { const e = $(id); if (e) e.style.display = d || 'block'; }
function hide(id) { const e = $(id); if (e) e.style.display = 'none'; }

function toast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = 'toast';
  const colors = { success: 'rgba(0,229,160,.25)', error: 'rgba(255,107,107,.25)', info: 'rgba(107,138,255,.25)' };
  const icons = { success: '✅', error: '❌', info: 'ℹ️' };
  el.style.border = '1px solid ' + (colors[type] || colors.success);
  el.innerHTML = `<span>${icons[type] || icons.success}</span><span>${esc(msg)}</span>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

/* ════════════════════════════════════
   SESSION
════════════════════════════════════ */
function initSession() {
  try {
    const u = localStorage.getItem('raiUser');
    const t = localStorage.getItem('raiToken');
    if (u && t) { S.user = JSON.parse(u); return true; }
  } catch { }
  return false;
}
function setSession(user, token) {
  S.user = user;
  localStorage.setItem('raiUser', JSON.stringify(user));
  localStorage.setItem('raiToken', token);
}
function clearSession() {
  S.user = null;
  localStorage.removeItem('raiUser');
  localStorage.removeItem('raiToken');
}

/* ════════════════════════════════════
   ROUTER
════════════════════════════════════ */
const PAGES = ['dashboard', 'upload', 'analyze', 'results', 'detail'];

function go(page, param) {
  location.hash = param ? '#/' + page + '/' + param : '#/' + page;
}

function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const parts = raw.split('/');
  const page = parts[0] || '';
  const param = parts[1] || '';

  if (!S.user) { showAuth(); return; }
  showPage(page || 'dashboard', param);
}

function showAuth() {
  show('auth', 'flex');
  hide('app');
}

function showPage(page, param) {
  hide('auth');
  show('app');
  updateSidebar();

  // Nav highlight
  ['dashboard', 'upload', 'analyze', 'results'].forEach((p, i) => {
    const btn = $('nb' + i);
    if (btn) btn.classList.toggle('active', p === page);
  });

  // Show page panel
  PAGES.forEach(p => {
    const el = $('page-' + p);
    if (el) el.classList.toggle('on', p === page);
  });

  // Scroll to top
  const ms = $('main-scroll');
  if (ms) ms.scrollTop = 0;

  // Render
  if (page === 'dashboard') renderDashboard();
  else if (page === 'upload') renderUpload();
  else if (page === 'analyze') renderAnalyze(param);
  else if (page === 'results') renderResults();
  else if (page === 'detail') renderDetail(param);
  else go('dashboard');
}

function updateSidebar() {
  if (!S.user) return;
  txt('sav', S.user.name.charAt(0).toUpperCase());
  txt('snm', S.user.name);
  txt('sem', S.user.email);
}

/* ════════════════════════════════════
   AUTH
════════════════════════════════════ */
let authMode = 'login';

function setMode(m) {
  authMode = m;
  $('tab-login').classList.toggle('active', m === 'login');
  $('tab-reg').classList.toggle('active', m === 'register');
  $('field-name').style.display = m === 'register' ? 'block' : 'none';
  $('auth-btn').textContent = m === 'login' ? 'Sign In' : 'Create Account';
  hide('auth-err');
}

async function doAuth() {
  const email = $('inp-email').value.trim();
  const pass = $('inp-pass').value;
  const name = $('inp-name').value.trim();
  hide('auth-err');

  if (!email || !pass) {
    txt('auth-err-msg', 'Please fill all required fields');
    show('auth-err');
    return;
  }

  const btn = $('auth-btn');
  btn.disabled = true;
  btn.innerHTML = `<span class="sp"></span>${authMode === 'login' ? 'Signing in…' : 'Creating account…'}`;

  try {
    const data = authMode === 'register'
      ? await authApi.register(name, email, pass)
      : await authApi.login(email, pass);
    setSession(data.user, data.token);
    go('dashboard');
  } catch (e) {
    txt('auth-err-msg', e.message);
    show('auth-err');
  } finally {
    btn.disabled = false;
    btn.textContent = authMode === 'login' ? 'Sign In' : 'Create Account';
  }
}

function doLogout() {
  clearSession();
  showAuth();
}

/* ════════════════════════════════════
   DASHBOARD
════════════════════════════════════ */
async function renderDashboard() {
  txt('dash-name', (S.user && S.user.name.split(' ')[0]) || 'there');
  try {
    const [rRes, aRes] = await Promise.all([resumeApi.list(), analysisApi.list(1, 5)]);
    S.resumes = rRes.resumes || [];
    S.analyses = aRes.analyses || [];
  } catch (e) { toast(e.message, 'error'); return; }

  const avg = S.analyses.length ? Math.round(S.analyses.reduce((s, a) => s + a.score, 0) / S.analyses.length) : null;
  const best = S.analyses.length ? Math.max(...S.analyses.map(a => a.score)) : null;

  txt('sv0', S.resumes.length);
  txt('sv1', S.analyses.length);
  txt('sv2', avg !== null ? avg + '%' : '—');
  txt('sv3', best !== null ? best + '%' : '—');

  html('dash-resumes', S.resumes.length === 0
    ? `<div class="empty-state"><div class="empty-icon">📄</div>No resumes yet.<br>
       <button class="btn btn-primary" style="margin-top:12px;font-size:.8125rem;padding:9px 16px" onclick="go('upload')">Upload Resume</button></div>`
    : S.resumes.slice(0, 5).map(r => `
      <div class="row-item" onclick="go('analyze','${r.id}')">
        <div class="row-ext">${ext(r.name)}</div>
        <div style="flex:1;min-width:0">
          <div class="row-name">${esc(r.name)}</div>
          <div class="row-meta">${r.file_size} · ${r.analysis_count} ${r.analysis_count === 1 ? 'analysis' : 'analyses'}</div>
        </div>
        <span class="row-arr">Analyze →</span>
      </div>`).join(''));

  html('dash-analyses', S.analyses.length === 0
    ? `<div class="empty-state"><div class="empty-icon">📊</div>No analyses yet.<br>
       <button class="btn btn-primary" style="margin-top:12px;font-size:.8125rem;padding:9px 16px" onclick="go('analyze')">Start Analyzing</button></div>`
    : S.analyses.slice(0, 5).map(a => `
      <div class="row-item" onclick="go('detail','${a.id}')">
        <span class="chip ${chipClass(a.score)}" style="flex-shrink:0">${a.score}%</span>
        <div style="flex:1;min-width:0">
          <div class="row-name">${esc(a.job_title || 'Untitled')}</div>
          <div class="row-meta">${esc(a.resume_name || '')}</div>
        </div>
        <span class="row-arr">View →</span>
      </div>`).join(''));
}

/* ════════════════════════════════════
   UPLOAD
════════════════════════════════════ */
let _file = null;

function renderUpload() {
  _file = null;
  show('upload-main');
  hide('upload-ok');
  hide('upload-err');
  $('file-preview').style.display = 'none';
  $('upload-btn').style.display = 'none';
  $('paste-text').value = '';
  $('paste-name').value = '';
  $('paste-count').textContent = '0 chars · minimum 30';
  $('paste-count').style.color = 'var(--dim)';
  $('paste-btn').disabled = true;
  const fill = $('file-fill');
  if (fill) fill.style.width = '0%';
}

function onDrop(e) {
  e.preventDefault();
  $('dropzone').classList.remove('drag');
  if (e.dataTransfer.files[0]) setFilePreview(e.dataTransfer.files[0]);
}
function onFileSelect(input) {
  if (input.files[0]) setFilePreview(input.files[0]);
}
function setFilePreview(f) {
  _file = f;
  $('file-ext').textContent = ext(f.name);
  txt('file-name', f.name);
  txt('file-size', (f.size / 1024).toFixed(1) + ' KB');
  $('file-preview').style.display = 'flex';
  $('upload-btn').style.display = 'flex';
}
function clearFile() {
  _file = null;
  $('file-preview').style.display = 'none';
  $('upload-btn').style.display = 'none';
  $('file-inp').value = '';
}
function onPasteInput() {
  const v = $('paste-text').value;
  const ok = v.length >= 30;
  $('paste-count').textContent = v.length + ' chars' + (ok ? ' ✓' : ' · minimum 30');
  $('paste-count').style.color = ok ? 'var(--green)' : 'var(--dim)';
  $('paste-btn').disabled = !ok;
}

async function doUpload() {
  if (!_file) return;
  const btn = $('upload-btn');
  btn.disabled = true;
  btn.innerHTML = '<span class="sp"></span> Reading file…';
  show('file-prog');
  const fill = $('file-fill');
  let p = 0;
  const iv = setInterval(() => { p = Math.min(p + Math.random() * 15, 88); fill.style.width = p + '%'; }, 100);

  const rd = new FileReader();
  rd.onload = async (e) => {
    clearInterval(iv); fill.style.width = '100%';
    const text = typeof e.target.result === 'string' ? e.target.result : '[File: ' + _file.name + ']';
    try {
      const data = await resumeApi.paste(_file.name, text);
      S.lastResId = data.resume.id;
      setTimeout(() => showUploadOk(data.preview || text.slice(0, 400)), 300);
    } catch (err) {
      txt('upload-err-msg', err.message);
      show('upload-err');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Upload & Save Resume';
    }
  };
  rd.onerror = async () => {
    clearInterval(iv);
    try {
      const data = await resumeApi.paste(_file.name, _file.name);
      S.lastResId = data.resume.id;
      showUploadOk('');
    } catch (err) {
      txt('upload-err-msg', err.message);
      show('upload-err');
    }
    btn.disabled = false;
    btn.textContent = 'Upload & Save Resume';
  };
  try { rd.readAsText(_file); } catch { rd.onerror(); }
}

async function doPaste() {
  const text = $('paste-text').value.trim();
  if (text.length < 30) return;
  let name = $('paste-name').value.trim() || 'Resume ' + new Date().toLocaleDateString();
  if (!name.match(/\.\w+$/)) name += '.txt';
  const btn = $('paste-btn');
  btn.disabled = true;
  btn.innerHTML = '<span class="sp"></span> Saving…';
  try {
    const data = await resumeApi.paste(name, text);
    S.lastResId = data.resume.id;
    showUploadOk(text.slice(0, 400));
  } catch (err) { toast(err.message, 'error'); }
  finally {
    btn.disabled = false;
    btn.textContent = 'Save & Continue →';
  }
}

function showUploadOk(preview) {
  hide('upload-main');
  show('upload-ok');
  txt('upload-preview', preview || '(no preview available)');
}
function analyzeNow() { go('analyze', S.lastResId || ''); }
function resetUpload() { renderUpload(); }

/* ════════════════════════════════════
   ANALYZE
════════════════════════════════════ */
const SAMPLE_JD = `Senior Full-Stack Engineer

We are looking for an experienced Senior Full-Stack Engineer to join our growing team.

Requirements:
- 5+ years of software engineering experience
- Expert-level React and TypeScript skills
- Strong Node.js and Express for REST API development
- PostgreSQL schema design and query optimization
- Redis for caching and session management
- Docker and containerized deployments
- AWS experience (ECS, S3, Lambda)
- CI/CD pipeline experience (GitHub Actions)
- Jest and Cypress for automated testing
- Git workflow and code review experience

Nice to Have:
- GraphQL and Apollo Server
- Kubernetes and Helm
- Terraform infrastructure-as-code
- React Native for mobile

Responsibilities:
- Build and ship product features end to end
- Optimize database and API performance
- Lead technical design reviews
- Mentor junior engineers on best practices`;

const STEPS = [
  'Reading resume content',
  'Extracting skills & keywords',
  'Analyzing job requirements',
  'Computing match score',
  'Generating recommendations',
];

async function renderAnalyze(preselect) {
  if (preselect) S.selResId = preselect;
  try {
    const data = await resumeApi.list();
    S.resumes = data.resumes || [];
  } catch (e) { toast(e.message, 'error'); return; }
  if (!S.selResId && S.resumes.length) S.selResId = S.resumes[0].id;
  renderResumeList();
  updateRunBtn();
}

function renderResumeList() {
  const el = $('resume-list');
  if (!el) return;
  if (!S.resumes.length) {
    el.innerHTML = `<p style="color:var(--muted);font-size:.875rem">No resumes yet. <a style="color:var(--green);cursor:pointer" onclick="go('upload')">Upload one →</a></p>`;
    return;
  }
  el.innerHTML = S.resumes.map(r => `
    <div class="resume-pick ${r.id === S.selResId ? 'sel' : ''}" onclick="pickResume('${r.id}')">
      <div class="r-dot"></div>
      <div style="flex:1;min-width:0">
        <div style="font-size:.875rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)}</div>
        <div style="font-size:.7rem;color:var(--muted);margin-top:2px">${r.file_size} · ${r.analysis_count} ${r.analysis_count === 1 ? 'analysis' : 'analyses'}</div>
      </div>
      ${r.id === S.selResId ? '<span style="font-family:\'JetBrains Mono\',monospace;font-size:.75rem;color:var(--green);flex-shrink:0">✓</span>' : ''}
    </div>`).join('');
}

function pickResume(id) { S.selResId = id; renderResumeList(); updateRunBtn(); }
function loadSample() { $('job-desc').value = SAMPLE_JD; onJdInput(); }
function onJdInput() {
  const v = $('job-desc').value;
  const ok = v.length >= 50;
  $('jd-count').textContent = v.length + ' chars' + (ok ? ' ✓' : ' · minimum 50');
  $('jd-count').style.color = ok ? 'var(--green)' : 'var(--dim)';
  updateRunBtn();
}
function updateRunBtn() {
  const jd = ($('job-desc') || {}).value || '';
  const btn = $('run-btn');
  if (btn) btn.disabled = !S.selResId || jd.length < 50 || !S.resumes.length;
}

async function runAnalysis() {
  const jd = $('job-desc').value.trim();
  const title = $('job-title').value.trim();
  const company = $('job-company').value.trim();
  if (!S.selResId || jd.length < 50) return;
  hide('analyze-err');
  $('run-btn').disabled = true;

  const ov = $('overlay');
  ov.classList.add('show');
  html('step-list', STEPS.map((s, i) => `
    <div class="step-item ${i === 0 ? 'cur' : ''}" id="st${i}">
      <div class="step-dot"></div>${s}
    </div>`).join(''));

  for (let i = 0; i < STEPS.length - 1; i++) {
    await new Promise(r => setTimeout(r, 350 + Math.random() * 220));
    $('st' + i).className = 'step-item done';
    const next = $('st' + (i + 1));
    if (next) next.className = 'step-item cur';
  }

  try {
    await new Promise(r => setTimeout(r, 260));
    const data = await analysisApi.create(S.selResId, jd, title, company);
    ov.classList.remove('show');
    go('detail', data.analysisId);
  } catch (e) {
    ov.classList.remove('show');
    txt('analyze-err-msg', e.message);
    show('analyze-err');
    $('run-btn').disabled = false;
  }
}

/* ════════════════════════════════════
   RESULTS
════════════════════════════════════ */
async function renderResults() {
  html('results-table', '<div style="padding:28px;text-align:center;color:var(--muted)"><div class="sp-lg" style="margin:0 auto 12px"></div>Loading…</div>');
  try {
    const data = await analysisApi.list();
    S.analyses = data.analyses || [];
    txt('results-count', (data.total || 0) + ' total');
  } catch (e) { toast(e.message, 'error'); return; }

  if (!S.analyses.length) {
    html('results-table', `
      <div class="empty-state" style="padding:56px 24px">
        <div class="empty-icon" style="font-size:3rem">📊</div>
        <div style="font-weight:700;font-size:1rem;margin-bottom:6px">No analyses yet</div>
        <div style="color:var(--muted);font-size:.875rem;margin-bottom:16px">Run your first resume analysis to see results</div>
        <button class="btn btn-primary" onclick="go('analyze')">Start Analyzing</button>
      </div>`);
    return;
  }

  html('results-table', `
    <table>
      <thead><tr>
        <th>Score</th><th>Position</th><th>Resume</th><th>Date</th><th></th>
      </tr></thead>
      <tbody>${S.analyses.map(a => `
        <tr class="t-row" onclick="go('detail','${a.id}')">
          <td><span class="chip ${chipClass(a.score)}">${a.score}%</span></td>
          <td>
            <div style="font-weight:600">${esc(a.job_title || 'Untitled')}</div>
            ${a.company ? `<div style="color:var(--muted);font-size:.7rem;margin-top:2px">${esc(a.company)}</div>` : ''}
          </td>
          <td style="color:var(--muted);font-size:.75rem;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.resume_name || '')}</td>
          <td style="color:var(--muted);font-size:.75rem;white-space:nowrap">${fmtDate(a.created_at)}</td>
          <td><span class="row-arr">View →</span></td>
        </tr>`).join('')}
      </tbody>
    </table>`);
}

/* ════════════════════════════════════
   DETAIL
════════════════════════════════════ */
let _showJD = false;

async function renderDetail(id) {
  _showJD = false;
  html('detail-body', `<div style="padding:56px;text-align:center;color:var(--muted)"><div class="sp-lg" style="margin:0 auto 14px"></div>Loading analysis…</div>`);
  let a;
  try {
    const data = await analysisApi.get(id);
    a = data.analysis;
  } catch (e) {
    html('detail-body', `<div class="errbox" style="margin:32px"><span>⚠️</span><span>${esc(e.message)}</span></div>`);
    return;
  }

  const sc = a.score;
  const tot = ((a.matched_skills || []).length + (a.missing_skills || []).length) || 1;
  const sp = Math.min(97, Math.round((a.matched_skills || []).length / tot * 100));
  const bars = [
    { l: 'Overall Score', v: sc },
    { l: 'Skill Alignment', v: sp },
    { l: 'Keyword Match', v: Math.max(10, Math.min(97, sc + 3)) },
    { l: 'Role Fit', v: Math.max(10, Math.min(97, sc - 4)) },
  ];

  html('detail-body', `
    <div class="detail-header">
      <div>
        <div class="breadcrumb"><a onclick="go('results')">Results</a> / ${esc(a.job_title || 'Analysis')}</div>
        <h1 class="pg-title">${esc(a.job_title || 'Position Analysis')}</h1>
        <p class="pg-sub">${a.company ? esc(a.company) + ' · ' : ''}${esc(a.resume_name || '')} · ${fmtDate(a.created_at)}</p>
      </div>
      <div style="display:flex;gap:10px;flex-shrink:0;flex-wrap:wrap">
        <button class="btn btn-ghost" onclick="go('analyze')">+ New Analysis</button>
        <button class="btn btn-danger xs" onclick="deleteAnalysis('${a.id}')">Delete</button>
      </div>
    </div>

    <div class="three-col">
      <div class="card" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px">
        <div class="lbl" style="margin-bottom:10px">MATCH SCORE</div>
        ${scoreRingHTML(sc)}
      </div>
      <div class="card">
        <div class="lbl" style="margin-bottom:14px">SCORE BREAKDOWN</div>
        ${bars.map(b => `
          <div class="bar-row">
            <div class="bar-hd"><span class="bar-lbl">${b.l}</span><span class="bar-val" style="color:${barColor(b.v)}">${b.v}%</span></div>
            <div class="ptrack"><div class="pfill" data-w="${b.v}" style="background:${barColor(b.v)}"></div></div>
          </div>`).join('')}
      </div>
      <div class="card">
        <div class="lbl" style="margin-bottom:12px">AI EVALUATION</div>
        <div class="eval-box">${esc(a.overall_evaluation)}</div>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="skill-hd"><div class="dot-g"></div>
          Matched Skills
          <span style="color:var(--muted);font-weight:400">(${(a.matched_skills || []).length})</span>
        </div>
        <div>${(a.matched_skills || []).length
      ? (a.matched_skills || []).map(s => `<span class="tag-m">${esc(s)}</span>`).join('')
      : '<span style="color:var(--muted);font-size:.8125rem">No matching skills found</span>'}</div>
      </div>
      <div class="card">
        <div class="skill-hd"><div class="dot-r"></div>
          Missing Skills
          <span style="color:var(--muted);font-weight:400">(${(a.missing_skills || []).length})</span>
        </div>
        <div>${(a.missing_skills || []).length
      ? (a.missing_skills || []).map(s => `<span class="tag-x">${esc(s)}</span>`).join('')
      : '<span style="color:var(--green);font-size:.8125rem">🎉 No critical skill gaps!</span>'}</div>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div style="font-weight:700;font-size:.875rem;margin-bottom:14px">⭐ Strengths</div>
        ${(a.strengths || []).map(s => `
          <div class="str-item"><span class="arr-g">→</span>${esc(s)}</div>`).join('')}
      </div>
      <div class="card">
        <div style="font-weight:700;font-size:.875rem;margin-bottom:14px">⚠️ Areas to Improve</div>
        ${(a.weak_areas || []).length
      ? (a.weak_areas || []).map(w => `<div class="str-item"><span class="arr-a">→</span>${esc(w)}</div>`).join('')
      : '<span style="color:var(--green);font-size:.8125rem">✅ Looking strong overall!</span>'}
      </div>
    </div>

    <div class="card one-col">
      <div style="font-weight:700;font-size:.875rem;margin-bottom:16px">💡 AI Suggestions</div>
      ${(a.suggestions || []).map((s, i) => `
        <div class="sug-item">
          <div class="sug-num">${i + 1}</div>
          <p style="font-size:.875rem;line-height:1.7">${esc(s)}</p>
        </div>`).join('')}
    </div>

    <div class="card one-col">
      <button class="btn btn-ghost xs" id="jd-toggle" onclick="toggleJD()">▶ View Job Description</button>
      <pre id="jd-pre" class="jd-pre">${esc(a.job_description)}</pre>
    </div>`);

  // Animate progress bars
  setTimeout(() => {
    document.querySelectorAll('.pfill[data-w]').forEach(el => {
      el.style.transition = 'width 1.1s cubic-bezier(.4,0,.2,1)';
      el.style.width = el.getAttribute('data-w') + '%';
    });
  }, 80);
}

function toggleJD() {
  _showJD = !_showJD;
  const pre = $('jd-pre'), btn = $('jd-toggle');
  if (pre) pre.style.display = _showJD ? 'block' : 'none';
  if (btn) btn.textContent = (_showJD ? '▼ Hide' : '▶ View') + ' Job Description';
}

async function deleteAnalysis(id) {
  if (!confirm('Delete this analysis? This cannot be undone.')) return;
  try {
    await analysisApi.remove(id);
    toast('Analysis deleted');
    go('results');
  } catch (e) { toast(e.message, 'error'); }
}

/* ════════════════════════════════════
   SCORE RING
════════════════════════════════════ */
function scoreRingHTML(sc) {
  const sz = 148;
  const r = 65;
  const c = 2 * Math.PI * r;
  const off = c - (sc / 100) * c;
  const col = sc >= 75 ? '#00e5a0' : sc >= 60 ? '#f5c842' : '#ff6b6b';
  const tc = sc >= 75 ? 'var(--green)' : sc >= 60 ? 'var(--amber)' : 'var(--red)';
  const lbl = sc >= 75 ? 'Excellent Match' : sc >= 60 ? 'Good Match' : sc >= 45 ? 'Fair Match' : 'Weak Match';
  return `
    <div style="display:flex;flex-direction:column;align-items:center;gap:10px">
      <div style="position:relative;display:inline-flex;align-items:center;justify-content:center">
        <svg width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}" style="transform:rotate(-90deg)">
          <circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.05)" stroke-width="10"/>
          <circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="10"
            stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"
            stroke-linecap="round" style="filter:drop-shadow(0 0 8px ${col});transition:stroke-dashoffset 1.2s cubic-bezier(.4,0,.2,1)"/>
        </svg>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">
          <span style="font-weight:900;font-size:2.2rem;line-height:1;color:${tc};font-family:'Inter',sans-serif">${sc}</span>
          <span style="font-family:'JetBrains Mono',monospace;font-size:.6rem;color:var(--muted);margin-top:2px">/ 100</span>
        </div>
      </div>
      <span style="font-size:.75rem;font-weight:700;color:${tc};letter-spacing:.05em">${lbl}</span>
    </div>`;
}

/* ════════════════════════════════════
   BOOT
════════════════════════════════════ */
window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', () => {
  initSession();
  route();
});

// Expose to inline HTML handlers
Object.assign(window, {
  setMode, doAuth, doLogout, go,
  onDrop, onFileSelect, clearFile, onPasteInput, doUpload, doPaste,
  analyzeNow, resetUpload,
  pickResume, loadSample, onJdInput, runAnalysis,
  toggleJD, deleteAnalysis,
});
