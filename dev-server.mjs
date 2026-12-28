// 상황판 시험 서버 — 이 PC에서만(127.0.0.1) 돌며, 화면 파일을 보여 주고 GitHub API와 같은 모양으로 문서를 읽고 쓴다. //
//
// 무엇을 하나: 진짜 저장소의 `docs/` 문서만 임시 폴더로 복사해 그 사본을 GitHub처럼 내준다. 화면에서 답을 찍어 //
//   보아도 진짜 문서는 바뀌지 않는다. 쓰기는 GitHub처럼 sha(파일 지문)가 맞을 때만 받는다 — 옛 글 위에 쓰면 409. //
// 쓰는 법: `node dev-server.mjs` → 브라우저로 http://127.0.0.1:8787/?api=/api 를 연다. 열쇠는 아무 영문 글자나 넣는다. //
//   「wrong」으로 시작하는 열쇠를 넣으면 읽기는 되고 쓰기만 401로 막힌다 — 못 적었을 때의 화면을 잰다. //
//   `SB_HIDE=yessoft`면 그 저장소를 열쇠가 못 보는 것처럼 404로, `SB_SCREEN_FAIL=bill-parse.mjs`면 그 화면 코드 파일을 404로 준다. //
//   `SB_READ_FAIL=작업-448`처럼 주면 경로에 그 조각이 든 파일은 목록에는 있고 읽기만 500이다 — 못 읽었을 때의 화면을 잰다. //
//   `SB_LIST_FAIL=knowledge`면 그 저장소의 커밋 묻기와 파일 목록이 500이다 — 파일 목록을 못 확인한 곳의 화면을 잰다. //
//   사본 폴더(시작할 때 찍는 경로)에 파일을 만들거나 지우면 GitHub에 커밋해 올린 것처럼 저장소 커밋 번호가 바뀐다. //
//   [관리부 작업 464] 파일 지문(sha) 없는 PUT은 새 파일 만들기다(없으면 201 · 같은 이름이 있으면 422). 돌리는 중에 //
//   `/__시험?쓰기지연=ms&쓰기끊기=1&응답잃기=1`로 쓰기를 늦추거나 끊거나 응답을 잃게 한다(아래 「시험 갈래」). //
//   [관리부 작업 472] 최종 판 흉내 — GitHub Pages가 올리기를 끝낸 status-board 커밋 묻기(actions/runs)에 시험 갈래의 `판`을 준다. //
//   `/__시험?판=<아무 글자>`로 최종 판을 바꿔 끼우고, `판못받음=1`이면 그 묻기를 500으로 실패시킨다(인터넷이 끊긴 것 흉내). //
//   처음 값은 `SB_PAN`(없으면 dev0000)이다. [관리부 작업 473] 그 판의 커밋 시각도 head_commit.timestamp로 주고, `판시각=<ISO>`로 바꿔 끼운다. //
// 한계: 저장소 여덟 곳의 docs 문서 몇백 개까지만 생각했다 · 바꿀 때: 시험할 문서가 수천 개가 되면 필요한 파일만 복사한다. //
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, mkdtempSync, copyFileSync } from 'node:fs';
import { join, dirname, extname, relative, sep } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const 여기 = dirname(fileURLToPath(import.meta.url));
const 관리부 = process.env.SB_MANAGEMENT || join(여기, '..', 'management');
// 쓰기를 일부러 늦춘다(밀리초) — 진짜 GitHub이 커밋에 2~3초 걸리는 것을 흉내 내어, 찍자마자 벗어나는 경우를 잰다 //
// [관리부 작업 464] 시험 갈래 — 돌리는 중에 `GET /__시험?쓰기지연=ms&쓰기끊기=1&응답잃기=1`로 바꾼다(빈 값이나 0이면 끈다). //
//   쓰기끊기 — 쓰기(PUT)를 받지 않고 연결을 끊는다(그물이 끊긴 것 흉내). 응답잃기 — 파일은 만들고 응답 없이 연결을 끊는다(응답을 잃은 것 흉내). //
// [관리부 작업 473] 판시각 — 최종 판의 커밋 시각(UTC ISO). 처음 값은 `SB_PAN_TIME`(없으면 서버를 켠 때)이고, `/__시험?판=…`로 판만 바꾸면 그때로 바뀐다 //
const 갈래 = { 쓰기지연: Number(process.env.SB_WRITE_DELAY_MS || 0), 쓰기끊기: false, 응답잃기: false, 판: process.env.SB_PAN || 'dev0000', 판시각: process.env.SB_PAN_TIME || new Date().toISOString(), 판못받음: false };
const 포트 = Number(process.env.PORT || 8787);

// 저장소 이름 → 진짜 폴더. 관리부 · 관리부 아래 부서 둘 · projects 아래 프로젝트. //
function 진짜저장소들() {
  const 표 = { management: 관리부 };
  for (const 부서 of ['knowledge', 'yessoft']) if (existsSync(join(관리부, 부서, '.git'))) 표[부서] = join(관리부, 부서);
  const 프 = join(관리부, 'projects');
  if (existsSync(프)) for (const 이름 of readdirSync(프)) if (existsSync(join(프, 이름, '.git'))) 표[이름] = join(프, 이름);
  return 표;
}

// 사본 만들기 — docs/ 바로 아래 .md, 작업계획 파일(docs/작업/*.md — bp-작업계획의 「상황판은 작업계획 제목을 누르면 그 작업계획의 작업계획 파일을 펼치고, 진행 현황은 글 그대로 보이되 옛 지시 줄은 눌러 그 보고를 펼친다」), `.claude` 폴더가 있다는 표시만 옮긴다. //
const 뿌리 = mkdtempSync(join(tmpdir(), 'sb-dev-'));
const 저장소들 = 진짜저장소들();
for (const [이름, 폴더] of Object.entries(저장소들)) {
  const 사본 = join(뿌리, 이름);
  mkdirSync(join(사본, 'docs'), { recursive: true });
  const docs = join(폴더, 'docs');
  // [관리부 작업계획 614] 도구 안내서 · 접어 둔 도구 표시(docs/도구안내.json · docs/도구표시.json — bp-도구)도 옮긴다 //
  // [관리부 작업계획 629] 클라우드 세션 설정(docs/클라우드세션.json — bp-부서프로젝트목록 제999조)도 옮긴다 //
  if (existsSync(docs)) for (const f of readdirSync(docs)) if (f.endsWith('.md') || f === '도구안내.json' || f === '도구표시.json' || f === '클라우드세션.json') copyFileSync(join(docs, f), join(사본, 'docs', f));
  const 작업폴더 = join(docs, '작업');
  if (existsSync(작업폴더)) {
    mkdirSync(join(사본, 'docs', '작업'), { recursive: true });
    for (const f of readdirSync(작업폴더)) if (f.endsWith('.md')) copyFileSync(join(작업폴더, f), join(사본, 'docs', '작업', f));
  }
  // [관리부 작업 464] 답 파일 자리(docs/답/*.json) — 진짜 저장소에 있으면 함께 옮긴다 //
  const 답 = join(docs, '답');
  if (existsSync(답)) {
    mkdirSync(join(사본, 'docs', '답'), { recursive: true });
    for (const f of readdirSync(답)) if (f.endsWith('.json')) copyFileSync(join(답, f), join(사본, 'docs', '답', f));
  }
  // 규칙 파일(rulebook/*.md — bp-규칙지도) — 진짜 저장소에 있으면 함께 옮긴다 //
  const 규칙 = join(폴더, 'rulebook');
  if (existsSync(규칙)) {
    mkdirSync(join(사본, 'rulebook'), { recursive: true });
    for (const f of readdirSync(규칙)) if (f.endsWith('.md')) copyFileSync(join(규칙, f), join(사본, 'rulebook', f));
  }
  if (existsSync(join(폴더, '.claude'))) { mkdirSync(join(사본, '.claude'), { recursive: true }); writeFileSync(join(사본, '.claude', 'settings.json'), '{}'); }
}
// 규칙 지도가 읽는 글(bp-규칙지도) — 전역 설정과 회사 안내 저장소는 곳이 아니라 규칙 파일만 옮긴다 //
const 사본두기 = (저장소, 경로, 원본) => { if (!existsSync(원본)) return; const 곳 = join(뿌리, 저장소, 경로); mkdirSync(dirname(곳), { recursive: true }); copyFileSync(원본, 곳); };
const 전역 = join(homedir(), '.claude');
사본두기('management', 'CLAUDE.md', join(관리부, 'CLAUDE.md'));
사본두기('yessoftbook', 'CLAUDE.md', join(dirname(관리부), 'CLAUDE.md'));
사본두기('claude-config', 'CLAUDE.md', join(전역, 'CLAUDE.md'));
for (const d of readdirSync(join(전역, 'skills'))) 사본두기('claude-config', `skills/${d}/SKILL.md`, join(전역, 'skills', d, 'SKILL.md'));
for (const f of readdirSync(join(전역, 'agents'), { recursive: true })) if (String(f).endsWith('.md')) 사본두기('claude-config', `agents/${String(f).replaceAll('\\', '/')}`, join(전역, 'agents', String(f)));
for (const f of readdirSync(join(전역, 'output-styles'))) if (f.endsWith('.md')) 사본두기('claude-config', `output-styles/${f}`, join(전역, 'output-styles', f));
console.log(`[시험 서버] 사본을 만들었다 — ${Object.keys(저장소들).length}곳 → ${뿌리}`);

const 지문 = (글) => createHash('sha1').update(글).digest('hex');
const 모든파일 = (폴더) => readdirSync(폴더, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? 모든파일(join(폴더, d.name)) : [join(폴더, d.name)]);
const 종류표 = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };

// 문서 읽기를 일부러 늦춘다(밀리초) — 화면이 기기에 둔 글로 먼저 그리는지 잰다(bp-백엔드의 「상황판은 원본에서 그때그때 읽은 문서로 화면을 그린다」) //
const 읽기지연 = Number(process.env.SB_READ_DELAY_MS || 0);
// 일부러 못 읽게 할 파일 — 경로에 이 조각(쉼표로 여럿)이 든 파일은 파일 목록에는 두고 읽기(GET)만 500을 돌려준다. //
//   파일 목록에 있는데 못 읽을 때 화면이 무엇을 못 읽었는지 알리는지 잰다(bp-작업계획의 「상황판은 작업계획 제목을 누르면 그 작업계획의 작업계획 파일을 펼치고, 진행 현황은 글 그대로 보이되 옛 지시 줄은 눌러 그 보고를 펼친다」 · bp-백엔드). //
const 못읽을것 = String(process.env.SB_READ_FAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
// 열쇠가 못 보는 저장소 흉내 — 이 이름(쉼표로 여럿)의 저장소는 저장소 목록에서 빠지고 파일 목록·파일 읽기가 404다(bp-부서프로젝트목록 · bp-백엔드). //
const 숨길저장소 = String(process.env.SB_HIDE || '').split(',').map((s) => s.trim()).filter(Boolean);
// [관리부 작업 457] 파일 목록을 못 읽게 할 저장소 — 이 이름(쉼표로 여럿)의 저장소는 저장소 목록에는 있고 커밋 묻기·파일 목록만 500이다 //
const 목록못읽을곳 = String(process.env.SB_LIST_FAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
// 못 읽게 할 화면 코드 파일 — 이 이름(쉼표로 여럿)의 화면 파일은 404다. 화면 모듈을 못 불러올 때 알리는지 잰다. //
const 못줄화면 = String(process.env.SB_SCREEN_FAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
const 서버 = createServer((요청, 응답) => {
  const u = new URL(요청.url, 'http://127.0.0.1');
  const 경로 = decodeURIComponent(u.pathname);
  if (읽기지연 && 요청.method === 'GET' && 경로.startsWith('/api/') && !요청.늦췄음) {
    요청.늦췄음 = true; setTimeout(() => 서버.emit('request', 요청, 응답), 읽기지연); return;
  }
  const 답 = (상태, 값) => { 응답.writeHead(상태, { 'Content-Type': 'application/json; charset=utf-8' }); 응답.end(JSON.stringify(값)); };
  if (경로 === '/__시험') {
    if (u.searchParams.has('판') && !u.searchParams.has('판시각')) 갈래.판시각 = new Date().toISOString();
    for (const k of ['쓰기지연', '쓰기끊기', '응답잃기', '판', '판시각', '판못받음']) if (u.searchParams.has(k)) { const v = u.searchParams.get(k); 갈래[k] = k === '쓰기지연' ? Number(v || 0) : (k === '판' || k === '판시각') ? v : v === '1'; }
    console.log(`[시험 서버] 시험 갈래 — ${JSON.stringify(갈래)}`);
    return 답(200, { ...갈래, 뿌리 });
  }
  try {
    if (!경로.startsWith('/api/')) {   // 화면 파일 — 이 저장소 폴더 안만 내준다 //
      const 파일 = join(여기, 경로 === '/' ? 'index.html' : 경로);
      if (못줄화면.some((이름) => 경로.endsWith('/' + 이름))) { console.log(`[시험 서버] 화면 파일을 일부러 안 준다(404) — ${경로}`); 응답.writeHead(404); 응답.end('없다'); return; }
      if (relative(여기, 파일).startsWith('..') || !existsSync(파일) || statSync(파일).isDirectory()) { 응답.writeHead(404); 응답.end('없다'); return; }
      응답.writeHead(200, { 'Content-Type': 종류표[extname(파일)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      응답.end(readFileSync(파일)); return;
    }
    const api = 경로.slice(4);
    // [관리부 작업 472] 최종 판 흉내 — Pages가 올리기를 끝낸 status-board 커밋(github.mjs Pages판()) //
    if (/^\/repos\/[^/]+\/status-board\/actions\/runs$/.test(api)) {
      if (갈래.판못받음) { console.log('[시험 서버] 시험 갈래 — 최종 판 묻기를 일부러 실패시킨다(500)'); return 답(500, { message: '시험 서버가 일부러 못 받게 한 최종 판' }); }
      console.log(`[시험 서버] 최종 판 묻기 — ${갈래.판}`);
      // [관리부 작업 473] — 판의 커밋 시각도 GitHub처럼 head_commit.timestamp(UTC)로 준다(머리 줄 「판 MM-DD HH:mm」) //
      return 답(200, { total_count: 1, workflow_runs: [{ name: 'pages build and deployment', status: 'completed', conclusion: 'success', head_sha: 갈래.판, head_commit: { id: 갈래.판, timestamp: 갈래.판시각 } }] });
    }
    if (api === '/user/repos') return 답(200, Object.keys(저장소들).filter((name) => !숨길저장소.includes(name)).map((name) => ({ name })));
    const 숨김 = 숨길저장소.find((name) => api.startsWith(`/repos/heyjay0811/${name}/`));
    if (숨김) { console.log(`[시험 서버] 열쇠가 못 보는 저장소 흉내(404) — ${숨김}`); return 답(404, { message: 'Not Found' }); }
    let m;
    // [관리부 작업 457] 파일 목록을 일부러 못 읽게 할 저장소 — 저장소 커밋 묻기와 파일 목록이 500이다(bp-백엔드 시험) //
    if ((m = api.match(/^\/repos\/[^/]+\/([^/]+)\/(git\/trees\/|commits$)/)) && 목록못읽을곳.includes(m[1]) && (m[2] !== 'commits' || !u.searchParams.get('path'))) {
      console.log(`[시험 서버] 일부러 파일 목록을 못 읽게 했다(500) — ${m[1]}`);
      return 답(500, { message: '시험 서버가 일부러 못 읽게 한 파일 목록' });
    }
    // 아무 커밋의 파일 목록이든 지금 사본의 목록을 준다 — 사본에는 커밋 이력이 없다 //
    if ((m = api.match(/^\/repos\/[^/]+\/([^/]+)\/git\/trees\/[^/]+$/))) {
      const 폴더 = join(뿌리, m[1]);
      if (!existsSync(폴더)) return 답(404, { message: 'Not Found' });
      console.log(`[시험 서버] 파일 목록(git/trees) — ${m[1]}`);
      return 답(200, { truncated: false, tree: 모든파일(폴더).map((f) => ({ path: relative(폴더, f).split(sep).join('/'), type: 'blob' })) });
    }
    if ((m = api.match(/^\/repos\/[^/]+\/([^/]+)\/commits$/))) {
      // 경로 없이 물으면 저장소의 마지막 커밋 — 사본의 파일 경로·크기·고친 때로 지은 지문을 커밋 번호로 준다. 파일이 생기거나 지워지거나 고쳐지면 바뀐다 //
      if (!u.searchParams.get('path')) {
        const 폴더 = join(뿌리, m[1]);
        if (!existsSync(폴더)) return 답(404, { message: 'Not Found' });
        const 파일들 = 모든파일(폴더).map((f) => { const s = statSync(f); return [relative(폴더, f), s.size, s.mtimeMs]; }).sort();
        console.log(`[시험 서버] 저장소 커밋 묻기 — ${m[1]}`);
        return 답(200, [{ sha: 지문(JSON.stringify(파일들)), commit: { committer: { date: new Date(Math.max(0, ...파일들.map((x) => x[2]))).toISOString() } } }]);
      }
      const 파일 = join(뿌리, m[1], u.searchParams.get('path') || '');
      return 답(200, existsSync(파일) ? [{ commit: { committer: { date: statSync(파일).mtime.toISOString() } } }] : []);
    }
    if ((m = api.match(/^\/repos\/[^/]+\/([^/]+)\/contents\/(.+)$/))) {
      const 파일 = join(뿌리, m[1], m[2]);
      if (relative(join(뿌리, m[1]), 파일).startsWith('..')) return 답(400, { message: '경로가 이상하다' });
      if (요청.method === 'GET') {
        if (!existsSync(파일)) return 답(404, { message: 'Not Found' });
        if (못읽을것.some((조각) => `${m[1]}/${m[2]}`.includes(조각))) {
          console.log(`[시험 서버] 일부러 못 읽게 했다(500) — ${m[1]}/${m[2]}`);
          return 답(500, { message: '시험 서버가 일부러 못 읽게 한 파일' });
        }
        const 글 = readFileSync(파일);
        // 진짜 GitHub처럼 지문(ETag)을 붙이고, 「이 지문과 같으면 보내지 마라」면 304만 보낸다(bp-백엔드의 「상황판은 원본에서 그때그때 읽은 문서로 화면을 그린다」) //
        const etag = `"${지문(글)}"`;
        if (요청.headers['if-none-match'] === etag) { 응답.writeHead(304, { ETag: etag }); 응답.end(); return; }
        응답.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ETag: etag });
        응답.end(JSON.stringify({ type: 'file', content: 글.toString('base64'), sha: 지문(글) }));
        return;
      }
      if (요청.method === 'PUT') {
        // 쓰기만 막히는 열쇠 — 열쇠가 「wrong」으로 시작하면 쓰기(PUT)에만 401을 돌려준다(bp-답찍기의 「상황판은 찍은 답을 그 안이 있는 규칙안목록 파일이나 설계실 파일에 바로 한 번 적고, 못 적으면 멈춘다」 시험). //
        //   이 서버는 어떤 열쇠든 읽기를 받아 주고, 진짜 GitHub에서 열쇠를 틀리면 읽기부터 막혀 찍을 화면이 안 서기 때문이다. //
        // ★표지는 영문이다 — 브라우저와 Node의 fetch는 요청 머리(Authorization)에 한글이 들면 요청을 보내지 않고 던진다. //
        if (/^Bearer wrong/.test(요청.headers.authorization || '')) {
          요청.resume();
          console.log(`[시험 서버] 쓰기 거절(401, 쓰기만 막히는 열쇠) — ${m[1]}/${m[2]}`);
          return setTimeout(() => 답(401, { message: 'Bad credentials' }), 갈래.쓰기지연);
        }
        if (갈래.쓰기끊기) { console.log(`[시험 서버] 시험 갈래 — 쓰기를 받지 않고 연결을 끊는다: ${m[1]}/${m[2]}`); 요청.socket.destroy(); return; }
        if (!existsSync(join(뿌리, m[1]))) { 요청.resume(); return 답(404, { message: 'Not Found' }); }
        let 몸 = ''; 요청.on('data', (c) => { 몸 += c; });
        요청.on('end', () => setTimeout(() => {
          try {
            const 값 = JSON.parse(몸);
            const 새글 = Buffer.from(값.content, 'base64');
            const 커밋답 = () => ({ content: { sha: 지문(새글) }, commit: { sha: 지문(새글), committer: { date: new Date().toISOString() } } });
            // [관리부 작업 464] 파일 지문(sha) 없는 PUT은 새 파일 만들기다 — 진짜 GitHub처럼 없으면 만들고 201, 같은 이름이 있으면 422(고치지 않는다) //
            if (값.sha === undefined) {
              if (existsSync(파일)) { console.log(`[시험 서버] 같은 이름이 이미 있다(422) — ${m[1]}/${m[2]}`); return 답(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' }); }
              mkdirSync(dirname(파일), { recursive: true });
              writeFileSync(파일, 새글);
              console.log(`[시험 서버] 새 파일 커밋 — ${m[1]}/${m[2]}: ${값.message}`);
              if (갈래.응답잃기) { console.log('[시험 서버] 시험 갈래 — 응답 없이 연결을 끊는다'); 응답.socket.destroy(); return; }
              return 답(201, 커밋답());
            }
            if (!existsSync(파일) || 지문(readFileSync(파일)) !== 값.sha) return 답(409, { message: 'sha does not match' });
            writeFileSync(파일, 새글);
            console.log(`[시험 서버] 커밋 — ${m[1]}/${m[2]}: ${값.message}`);
            // 진짜 GitHub처럼 새 파일 지문과 커밋 시각을 돌려준다 — 화면이 이 값으로 다시 읽지 않고 그린다 //
            답(200, 커밋답());
          } catch (e) { console.error(`[시험 서버] ERROR 쓰기 실패: ${e.message}`); 답(500, { message: e.message }); }
        }, 갈래.쓰기지연));
        return;
      }
    }
    답(404, { message: '시험 서버가 모르는 요청' });
  } catch (e) {
    console.error(`[시험 서버] ERROR ${요청.method} ${경로}: ${e.message}`);
    답(500, { message: e.message });
  }
});
서버.listen(포트, '127.0.0.1', () => console.log(`[시험 서버] SUCCESS http://127.0.0.1:${포트}/?api=/api`));
