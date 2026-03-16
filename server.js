'use strict';
const http   = require('http');
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');
const url    = require('url');

const PORT      = 3001;
const DATA_FILE = path.join(__dirname, 'server', 'data.json');
const JWT_SEC   = 'resumeai_dev_secret_change_in_prod';

// ── DB ─────────────────────────────────────────────────────────────────
function load() {
  try { if (fs.existsSync(DATA_FILE)) return JSON.parse(fs.readFileSync(DATA_FILE,'utf8')); } catch {}
  return { users:[], resumes:[], analyses:[] };
}
function save(db) {
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(db,null,2));
  } catch(e){ console.error('save err',e.message); }
}
let DB = load();

// ── JWT ────────────────────────────────────────────────────────────────
function jwtSign(payload) {
  const h = Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
  const b = Buffer.from(JSON.stringify({...payload,iat:Date.now()})).toString('base64url');
  const s = crypto.createHmac('sha256',JWT_SEC).update(`${h}.${b}`).digest('base64url');
  return `${h}.${b}.${s}`;
}
function jwtVerify(token) {
  try {
    const [h,b,s] = token.split('.');
    const exp = crypto.createHmac('sha256',JWT_SEC).update(`${h}.${b}`).digest('base64url');
    if (s !== exp) return null;
    return JSON.parse(Buffer.from(b,'base64url').toString());
  } catch { return null; }
}

// ── Passwords ──────────────────────────────────────────────────────────
function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.createHmac('sha256',salt).update(pw).digest('hex');
}
function checkPw(pw, stored) {
  const [salt,hash] = stored.split(':');
  return crypto.createHmac('sha256',salt).update(pw).digest('hex') === hash;
}

// ── Auth helper ────────────────────────────────────────────────────────
function getUser(req) {
  const auth = req.headers['authorization']||'';
  if (!auth.startsWith('Bearer ')) return null;
  const p = jwtVerify(auth.slice(7));
  if (!p) return null;
  return DB.users.find(u=>u.id===p.id)||null;
}

// ── AI Engine ──────────────────────────────────────────────────────────
const SKILLS = [
  'react','vue','angular','svelte','nextjs','typescript','javascript','html','css',
  'sass','tailwind','bootstrap','redux','webpack','vite','jest','cypress','playwright',
  'nodejs','express','fastapi','flask','django','nestjs','graphql','rest','grpc','websockets',
  'microservices','python','java','golang','rust','cpp','csharp','php','ruby','swift','kotlin',
  'scala','postgresql','mysql','mongodb','redis','elasticsearch','sqlite','dynamodb','firebase',
  'prisma','typeorm','aws','gcp','azure','docker','kubernetes','terraform','ansible','jenkins',
  'github-actions','linux','bash','nginx','git','agile','scrum','jira','figma','tdd',
  'machine-learning','tensorflow','pytorch','pandas','numpy','sklearn','data-science','sql',
  'spark','kafka','react-native','flutter','ios','android','supabase','vercel','netlify',
  'nextauth','prisma','trpc','tailwindcss','shadcn','zod','pnpm','turbo','drizzle'
];

const SKILL_NAMES = {
  react:'React', nodejs:'Node.js', nextjs:'Next.js', typescript:'TypeScript',
  javascript:'JavaScript', postgresql:'PostgreSQL', mongodb:'MongoDB', graphql:'GraphQL',
  aws:'AWS', gcp:'GCP', 'github-actions':'GitHub Actions', 'machine-learning':'Machine Learning',
  'data-science':'Data Science', 'react-native':'React Native', tdd:'TDD', cpp:'C++',
  csharp:'C#', tailwindcss:'TailwindCSS', shadcn:'shadcn/ui', trpc:'tRPC',
};
function sname(s){ return SKILL_NAMES[s]||(s.charAt(0).toUpperCase()+s.slice(1)); }

function tokenize(t){ return t.toLowerCase().replace(/[^\w\s]/g,' ').split(/\s+/).filter(w=>w.length>2); }
function tfMap(toks){ const m={}; toks.forEach(t=>{m[t]=(m[t]||0)+1;}); return m; }
function cosine(a,b){
  const V=new Set([...Object.keys(a),...Object.keys(b)]);
  let dot=0,ma=0,mb=0;
  V.forEach(t=>{ const av=a[t]||0,bv=b[t]||0; dot+=av*bv; ma+=av*av; mb+=bv*bv; });
  return (ma&&mb)?dot/(Math.sqrt(ma)*Math.sqrt(mb)):0;
}
function extractSkills(text){
  const lo=text.toLowerCase();
  return [...new Set(SKILLS.filter(sk=>new RegExp('(?<![a-z0-9])'+sk.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![a-z0-9])','i').test(lo)))];
}
function analyze(rText, jText, jobTitle=''){
  const sim   = cosine(tfMap(tokenize(rText)), tfMap(tokenize(jText)));
  const rSk   = extractSkills(rText), jSk = extractSkills(jText);
  const match = jSk.filter(s=>rSk.includes(s));
  const miss  = jSk.filter(s=>!rSk.includes(s));
  const ov    = jSk.length ? match.length/jSk.length : 0;
  const raw   = sim*0.65*100 + ov*0.35*100;
  const score = Math.min(95,Math.max(28,Math.round(raw*2.8+15)));

  const r=rText.toLowerCase();
  const strengths=[];
  if(match.length>=5) strengths.push(`Strong skill alignment — ${match.length} key skills match the role`);
  if(/\d+\s*year/.test(r)||/senior|lead|principal/.test(r)) strengths.push('Demonstrated experience and career growth');
  if(/mentor|lead\s+team|managed/.test(r)) strengths.push('Leadership and team mentoring experience');
  if(/\d+%|\d+x|increased|reduced|improved/.test(r)) strengths.push('Quantified impact with measurable results');
  if(/bachelor|master|degree|b\.s|m\.s|phd/.test(r)) strengths.push('Relevant educational background');
  if(/agile|scrum|sprint/.test(r)) strengths.push('Agile/Scrum methodology experience');
  if(strengths.length<2){ strengths.push('Relevant technical background'); strengths.push('Clearly communicated experience'); }

  const weakAreas=[];
  if(miss.length>2) weakAreas.push(`${miss.length} required skills not found: ${miss.slice(0,3).map(sname).join(', ')}`);
  if(!/\d+%|\d+x/.test(r)) weakAreas.push('No quantified metrics — add numbers to show impact');
  if(score<80&&!/lead|manage|mentor/.test(r)) weakAreas.push('Leadership experience not highlighted');
  if(score<55) weakAreas.push('Low keyword alignment — may not pass ATS screening');

  const suggestions=[];
  if(miss.length>0) suggestions.push(`Add ${miss.slice(0,3).map(sname).join(', ')} to your Skills section if applicable.`);
  if(!/\d+%/.test(r)) suggestions.push('Quantify every achievement (e.g. "improved API response time by 45%").');
  suggestions.push('Rewrite your summary to mirror the exact language of this job description.');
  suggestions.push('Add a "Key Projects" section with 2–3 projects directly relevant to this role.');
  suggestions.push(score<70
    ? 'Build a side project with the missing technologies and publish on GitHub.'
    : 'Your profile is strong — invest in a tailored cover letter for this company.');

  const role=jobTitle||'this role';
  const m=match.map(sname).slice(0,3).join(', ');
  let evaluation;
  if(score>=80) evaluation=`Excellent candidate for ${role}. Strong alignment (${m}) with ${match.length} matching skills. ${miss.length?`Minor gaps (${miss.slice(0,2).map(sname).join(', ')}) can be addressed during onboarding.`:'No critical gaps detected.'}`;
  else if(score>=65) evaluation=`Good match for ${role}. Solid core alignment on ${m}. ${miss.length?`Some gaps (${miss.slice(0,2).map(sname).join(', ')}) but not necessarily blockers.`:''} Worth pursuing.`;
  else if(score>=50) evaluation=`Partial match for ${role}. Foundational skills present (${m}) but ${miss.length} notable gap(s) may affect immediate contribution.`;
  else evaluation=`Limited alignment with ${role}. Only ${match.length} required skills found. Significant upskilling would be required.`;

  return { score, matchedSkills:match.map(sname), missingSkills:miss.slice(0,10).map(sname),
           strengths:strengths.slice(0,4), weakAreas:weakAreas.slice(0,3),
           suggestions:suggestions.slice(0,5), overallEvaluation:evaluation };
}

// ── HTTP helpers ──────────────────────────────────────────────────────
function readBody(req) {
  return new Promise((res,rej)=>{
    let body='';
    req.on('data',c=>{body+=c; if(body.length>5e6)rej(new Error('Too large'));});
    req.on('end',()=>{ try{res(body?JSON.parse(body):{});}catch{rej(new Error('Invalid JSON'));} });
  });
}
const CORS = {
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'Content-Type,Authorization',
  'Access-Control-Allow-Methods':'GET,POST,DELETE,OPTIONS',
};
function json(res,status,data){
  const body=JSON.stringify(data);
  res.writeHead(status,{'Content-Type':'application/json',...CORS});
  res.end(body);
}
function uid(){ return crypto.randomUUID(); }

// ── Static file server ────────────────────────────────────────────────
const MIME = {
  '.html':'text/html','.css':'text/css','.js':'application/javascript',
  '.json':'application/json','.ico':'image/x-icon','.png':'image/png',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff',
};
function serveStatic(res, reqPath) {
  let fp = path.join(__dirname,'public', reqPath==='/'?'index.html':reqPath);
  if (!fs.existsSync(fp)||fs.statSync(fp).isDirectory()) fp = path.join(__dirname,'public','index.html');
  try {
    const content = fs.readFileSync(fp);
    res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'text/plain','Cache-Control':'no-cache'});
    res.end(content);
  } catch { res.writeHead(404); res.end('Not found'); }
}

// ── Server ────────────────────────────────────────────────────────────
http.createServer(async (req,res)=>{
  const {pathname,query} = url.parse(req.url,true);
  const m = req.method;

  if (m==='OPTIONS') { res.writeHead(204,CORS); return res.end(); }

  if (!pathname.startsWith('/api/')) return serveStatic(res, pathname);

  try {
    // Health
    if (pathname==='/api/health'&&m==='GET') return json(res,200,{ok:true,version:'2.0.0'});

    // Auth
    if (pathname==='/api/auth/register'&&m==='POST') {
      const {name,email,password} = await readBody(req);
      if (!name||!email||!password) return json(res,400,{success:false,message:'All fields required'});
      if (name.trim().length<2) return json(res,400,{success:false,message:'Name must be at least 2 characters'});
      if (password.length<6) return json(res,400,{success:false,message:'Password must be at least 6 characters'});
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res,400,{success:false,message:'Invalid email format'});
      if (DB.users.find(u=>u.email===email.toLowerCase().trim()))
        return json(res,409,{success:false,message:'Email already registered'});
      const user={id:uid(),name:name.trim(),email:email.toLowerCase().trim(),password:hashPw(password),created_at:new Date().toISOString()};
      DB.users.push(user); save(DB);
      const token=jwtSign({id:user.id,email:user.email});
      return json(res,201,{success:true,token,user:{id:user.id,name:user.name,email:user.email}});
    }

    if (pathname==='/api/auth/login'&&m==='POST') {
      const {email,password} = await readBody(req);
      if (!email||!password) return json(res,400,{success:false,message:'Email and password required'});
      const user = DB.users.find(u=>u.email===email.toLowerCase().trim());
      if (!user||!checkPw(password,user.password)) return json(res,401,{success:false,message:'Invalid email or password'});
      const token=jwtSign({id:user.id,email:user.email});
      return json(res,200,{success:true,token,user:{id:user.id,name:user.name,email:user.email}});
    }

    if (pathname==='/api/auth/me'&&m==='GET') {
      const u=getUser(req); if(!u) return json(res,401,{success:false,message:'Unauthorized'});
      return json(res,200,{success:true,user:{id:u.id,name:u.name,email:u.email,created_at:u.created_at}});
    }

    // Resumes
    if (pathname==='/api/resumes/paste'&&m==='POST') {
      const u=getUser(req); if(!u) return json(res,401,{success:false,message:'Unauthorized'});
      const {name,text} = await readBody(req);
      if (!text||text.trim().length<30) return json(res,400,{success:false,message:'Resume text too short (min 30 chars)'});
      let n=(name&&name.trim())||`Resume ${new Date().toLocaleDateString()}`;
      if (!n.match(/\.\w+$/)) n+='.txt';
      const r={id:uid(),user_id:u.id,name:n,text_content:text.slice(0,20000),
               file_size:((Buffer.byteLength(text,'utf8')/1024).toFixed(1)+' KB'),created_at:new Date().toISOString()};
      DB.resumes.push(r); save(DB);
      return json(res,201,{success:true,resume:{id:r.id,name:r.name,file_size:r.file_size,created_at:r.created_at},
                           preview:text.slice(0,400)});
    }

    if (pathname==='/api/resumes'&&m==='GET') {
      const u=getUser(req); if(!u) return json(res,401,{success:false,message:'Unauthorized'});
      const resumes=DB.resumes.filter(r=>r.user_id===u.id)
        .map(r=>({id:r.id,name:r.name,file_size:r.file_size,created_at:r.created_at,
                  analysis_count:DB.analyses.filter(a=>a.resume_id===r.id).length}))
        .sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
      return json(res,200,{success:true,resumes});
    }

    const rDel=pathname.match(/^\/api\/resumes\/([^/]+)$/);
    if (rDel&&m==='DELETE') {
      const u=getUser(req); if(!u) return json(res,401,{success:false,message:'Unauthorized'});
      const idx=DB.resumes.findIndex(r=>r.id===rDel[1]&&r.user_id===u.id);
      if (idx===-1) return json(res,404,{success:false,message:'Resume not found'});
      DB.resumes.splice(idx,1);
      DB.analyses=DB.analyses.filter(a=>a.resume_id!==rDel[1]);
      save(DB);
      return json(res,200,{success:true,message:'Resume deleted'});
    }

    // Analyses
    if (pathname==='/api/analyses'&&m==='POST') {
      const u=getUser(req); if(!u) return json(res,401,{success:false,message:'Unauthorized'});
      const {resumeId,jobTitle,company,jobDescription} = await readBody(req);
      if (!resumeId) return json(res,400,{success:false,message:'resumeId required'});
      if (!jobDescription||jobDescription.trim().length<50) return json(res,400,{success:false,message:'Job description must be at least 50 characters'});
      const resume=DB.resumes.find(r=>r.id===resumeId&&r.user_id===u.id);
      if (!resume) return json(res,404,{success:false,message:'Resume not found'});
      const result=analyze(resume.text_content,jobDescription.trim(),jobTitle||'');
      const a={id:uid(),user_id:u.id,resume_id:resumeId,
               job_title:(jobTitle||'').trim()||'Position Analysis',company:(company||'').trim(),
               job_description:jobDescription.trim(),score:result.score,
               matched_skills:result.matchedSkills,missing_skills:result.missingSkills,
               strengths:result.strengths,weak_areas:result.weakAreas,
               suggestions:result.suggestions,overall_evaluation:result.overallEvaluation,
               created_at:new Date().toISOString()};
      DB.analyses.push(a); save(DB);
      return json(res,201,{success:true,analysisId:a.id,...result});
    }

    if (pathname==='/api/analyses'&&m==='GET') {
      const u=getUser(req); if(!u) return json(res,401,{success:false,message:'Unauthorized'});
      const page=Math.max(1,parseInt(query.page||'1'));
      const limit=Math.min(50,parseInt(query.limit||'20'));
      const all=DB.analyses.filter(a=>a.user_id===u.id)
        .sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))
        .map(a=>{ const r=DB.resumes.find(r=>r.id===a.resume_id);
          return {id:a.id,job_title:a.job_title,company:a.company,score:a.score,created_at:a.created_at,resume_name:r?r.name:'Unknown'}; });
      return json(res,200,{success:true,analyses:all.slice((page-1)*limit,page*limit),total:all.length,page,limit});
    }

    const aMatch=pathname.match(/^\/api\/analyses\/([^/]+)$/);
    if (aMatch&&m==='GET') {
      const u=getUser(req); if(!u) return json(res,401,{success:false,message:'Unauthorized'});
      const a=DB.analyses.find(a=>a.id===aMatch[1]&&a.user_id===u.id);
      if (!a) return json(res,404,{success:false,message:'Analysis not found'});
      const r=DB.resumes.find(r=>r.id===a.resume_id);
      return json(res,200,{success:true,analysis:{...a,resume_name:r?r.name:'Unknown'}});
    }
    if (aMatch&&m==='DELETE') {
      const u=getUser(req); if(!u) return json(res,401,{success:false,message:'Unauthorized'});
      const idx=DB.analyses.findIndex(a=>a.id===aMatch[1]&&a.user_id===u.id);
      if (idx===-1) return json(res,404,{success:false,message:'Analysis not found'});
      DB.analyses.splice(idx,1); save(DB);
      return json(res,200,{success:true,message:'Analysis deleted'});
    }

    return json(res,404,{success:false,message:`Not found: ${m} ${pathname}`});

  } catch(err) {
    console.error('[API Error]',err.message);
    return json(res,500,{success:false,message:err.message||'Server error'});
  }

}).listen(PORT, ()=>{
  console.log('\n\x1b[32m╔════════════════════════════════════╗\x1b[0m');
  console.log('\x1b[32m║    🤖  ResumeAI  v2.0 — Running!   ║\x1b[0m');
  console.log('\x1b[32m╚════════════════════════════════════╝\x1b[0m');
  console.log(`\n   \x1b[36mOpen →\x1b[0m  http://localhost:${PORT}\n`);
  console.log('   \x1b[90mPress Ctrl+C to stop\x1b[0m\n');
});
