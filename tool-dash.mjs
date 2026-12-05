// [관리부 작업계획 614] 도구 대시보드 — 깔아 둔 스킬 · 플러그인 · MCP를 사람이 보고 찾아 프롬프트를 복사해 쓰는 화면. PC 앱과 모바일 앱이 이 한 벌을 쓴다. //
// 따르는 설계: 관리부 bp-도구 — 제2조(화면 차례 · 폰은 아래 판 · 어두운 모드) · 제3조(입체 지도 · 관리 숫자 넷 · 최근 쓴 도구) · //
//   제4조(찾기 · 보기 · 갈래 칩 · 실림 칩 · 차례) · 제5조(카드 · 상세 패널 · 복사 · /이름 붙이기) · 제6조(즐겨찾기 · 상태 · 메모 · 복사 횟수). //
// 자료: 안내서(관리부 docs/도구안내.json — AI가 쓴다)와 최종도구표시(answer-file.mjs). 표시는 app.mjs가 답 파일로 지어 관리부 docs/답/에 보낸다. //
// 이 파일은 그리기와 누름 받기만 한다 — 읽기 · 보내기는 넘겨받은 도움(도움.자료 · 도움.찍기)이 한다. //
import { 막기 } from './assembly-view.mjs';

const 갈래색 = { '규칙·관리': '#7c3aed', '앱·화면': '#2563eb', '코드·개발': '#0891b2', '문서·자료': '#16a34a', '웹·브라우저': '#ca8a04', '영상·미디어': '#dc2626', 'SNS·마케팅': '#db2777', '안내 없음': '#9ca3af' };
const 갈래차례 = Object.keys(갈래색);
const 보기들 = ['전체', '즐겨찾기', '사용 중', '점검 필요', '보관', '메모 있음'];
const 실림들 = ['늘 보임', '부를 때만', '꺼 둠'];
const 차례들 = { 갈래: '갈래 순', 이름: '이름 순', 복사: '많이 복사한 순', 최근: '최근 쓴 순' };
const 상태들 = ['사용 중', '점검 필요', '보관'];
const 색 = (갈래) => 갈래색[갈래] || '#9ca3af';
const 날 = (iso) => (iso ? String(iso).slice(0, 10) : '');
// 부를 때만 실리는 스킬과 꺼 둔 플러그인 스킬은 AI가 스스로 꺼내지 않아 「/이름」을 앞에 붙여 복사한다(bp-도구 제5조) //
const 붙인글 = (t, 글) => ((t.실림 === '부를 때만' || t.실림 === '꺼 둠') && t.종류 !== 'MCP' ? `/${t.이름} ${글}` : 글);

export function 도구판만들기(칸, 도움) {
  const 상태 = { 보기: '전체', 갈래: '', 실림: '', 찾기: '', 차례: '갈래', 고른: null };
  let 자료 = null;   // { 안내, 표시, 저장글 } | { 까닭 } //
  let 메모때 = null;
  const 표 = (이름) => (자료.표시[이름] || { 즐겨찾기: false, 상태: '', 메모: '', 복사수: 0, 마지막복사: '' });
  const 도구들 = () => 자료.안내.도구 || [];
  const 찾음 = (t) => (t ? 도구들().find((x) => x.이름 === t) : null);

  function 걸러() {
    const 낱말 = 상태.찾기.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const 목록 = 도구들().filter((t) => {
      const p = 표(t.이름);
      if (상태.보기 === '즐겨찾기' && !p.즐겨찾기) return false;
      if (상태.보기 === '메모 있음' && !p.메모) return false;
      if (상태들.includes(상태.보기) && p.상태 !== 상태.보기) return false;
      if (상태.갈래 && t.갈래 !== 상태.갈래) return false;
      if (상태.실림 && t.실림 !== 상태.실림) return false;
      if (!낱말.length) return true;
      const 글 = [t.한글이름, t.이름, t.설명, t.요약, ...(t.부르는말 || []), t.기본프롬프트, ...(t.상황별 || []).flatMap((s) => [s.상황, s.프롬프트]), p.메모].join(' ').toLowerCase();
      return 낱말.every((w) => 글.includes(w));
    });
    const 비교 = {
      갈래: (a, b) => 갈래차례.indexOf(a.갈래) - 갈래차례.indexOf(b.갈래) || (a.한글이름 || a.이름).localeCompare(b.한글이름 || b.이름, 'ko'),
      이름: (a, b) => (a.한글이름 || a.이름).localeCompare(b.한글이름 || b.이름, 'ko'),
      복사: (a, b) => 표(b.이름).복사수 - 표(a.이름).복사수 || (b.수 || 0) - (a.수 || 0),
      최근: (a, b) => String(표(b.이름).마지막복사 || b.마지막 || '').localeCompare(String(표(a.이름).마지막복사 || a.마지막 || '')),
    }[상태.차례];
    return 목록.sort(비교);
  }

  // ── 한눈에: 입체 지도 · 관리 숫자 · 최근 쓴 도구 ── //
  function 지도글() {
    const 무리 = 갈래차례.map((g) => ({ g, 들: 도구들().filter((t) => t.갈래 === g) })).filter((x) => x.들.length);
    // 가장 높은 탑이 칸 안에 들게 층 사이를 줄인다 — 높이는 도구 수에 비례한다 //
    const 층간 = Math.min(4, 85 / Math.max(1, ...무리.map((x) => x.들.length)));
    const 흐림 = (g) => (상태.갈래 && 상태.갈래 !== g ? ' 흐림' : '');
    const 탑 = 무리.map(({ g, 들 }) => {
      const 층 = 들.map((_, i) => `<i style="transform:translateZ(${(i * 층간).toFixed(1)}px)"></i>`).join('');
      const 미리 = 들.slice(0, 4).map((t) => t.한글이름 || t.이름).join(' · ') + (들.length > 4 ? ` 외 ${들.length - 4}개` : '');
      return `<button type="button" class="탑${상태.갈래 === g ? ' 고름' : ''}${흐림(g)}" data-탑="${막기(g)}" data-미리="${막기(미리)}" style="--색:${색(g)}" aria-label="${막기(g)} ${들.length}개">${층}</button>`;
    }).join('');
    // 탑 아래 이름표 — 지도 글씨는 기울어 읽히지 않아, 갈래 이름과 수는 바로 선 글로 탑과 같은 차례 · 같은 색으로 둔다 //
    const 이름표 = 무리.map(({ g, 들 }) => `<button type="button" class="지도이름${흐림(g)}" data-탑="${막기(g)}" data-미리="${막기(들.slice(0, 4).map((t) => t.한글이름 || t.이름).join(' · ') + (들.length > 4 ? ` 외 ${들.length - 4}개` : ''))}"><i style="background:${색(g)}"></i>${막기(g)} <b>${들.length}</b></button>`).join('');
    return `<div class="도구지도" data-지도><p class="도구지도뜻">갈래마다 탑 하나 · 높이는 그 갈래의 도구 수 — 탑에 올리면 든 도구가 보이고, 누르면 그 갈래만 남는다</p>`
      + `<div class="도구지도판">${탑}</div><div class="도구지도말" hidden></div><div class="지도이름들">${이름표}</div></div>`;
  }
  function 숫자글() {
    const 표들 = 도구들().map((t) => 표(t.이름));
    const n = (f) => 표들.filter(f).length;
    const 복사 = 표들.reduce((s, p) => s + p.복사수, 0);
    const 칸 = (보기, 큰, 이름, 덧) => `<button type="button" class="도구숫자${상태.보기 === 보기 ? ' 고름' : ''}" data-보기="${보기}"><b>${큰}</b><span>${이름}</span><small>${덧}</small></button>`;
    return `<div class="도구숫자들">${칸('전체', 도구들().length, '등록', '안내서에 든 도구')}${칸('즐겨찾기', n((p) => p.즐겨찾기), '즐겨찾기', '★ 단 도구')}`
      + `${칸('사용 중', n((p) => p.상태 === '사용 중'), '사용 중', `복사 ${복사}번`)}${칸('점검 필요', n((p) => p.상태 === '점검 필요'), '점검 필요', `보관 ${n((p) => p.상태 === '보관')}개`)}</div>`;
  }
  function 최근글() {
    const 들 = 도구들().filter((t) => 표(t.이름).복사수).sort((a, b) => String(표(b.이름).마지막복사).localeCompare(String(표(a.이름).마지막복사))).slice(0, 6);
    if (!들.length) return '<div class="도구최근"><h4>최근 쓴 도구</h4><p class="도구흐림">아직 복사한 도구가 없다 — 프롬프트를 복사하면 여기에 선다</p></div>';
    return `<div class="도구최근"><h4>최근 쓴 도구</h4>${들.map((t) => `<button type="button" class="도구최근줄" data-고름="${막기(t.이름)}"><i style="background:${색(t.갈래)}"></i>${막기(t.한글이름 || t.이름)}<small>${표(t.이름).복사수}번 · ${날(표(t.이름).마지막복사)}</small></button>`).join('')}</div>`;
  }

  // ── 찾기 줄 · 카드 · 상세 패널 ── //
  function 거르개글() {
    const 수 = (f) => 도구들().filter(f).length;
    const 칩 = (속, 값, 고름, 글) => `<button type="button" class="도구칩${고름 ? ' 고름' : ''}" data-${속}="${막기(값)}">${글}</button>`;
    return `<div class="도구거르개">
<input type="search" class="도구찾기" data-찾기 placeholder="하고 싶은 일로 찾기 — 예: 유튜브 대본 · PDF 합치기 · 화면 디자인" value="${막기(상태.찾기)}">
<div class="도구칩줄">${보기들.map((v) => 칩('보기', v, 상태.보기 === v, v)).join('')}</div>
<div class="도구칩줄">${갈래차례.filter((g) => 수((t) => t.갈래 === g)).map((g) => 칩('갈래', g, 상태.갈래 === g, `<i style="background:${색(g)}"></i>${막기(g)} ${수((t) => t.갈래 === g)}`)).join('')}</div>
<div class="도구칩줄">${실림들.map((v) => 칩('실림', v, 상태.실림 === v, `${v} ${수((t) => t.실림 === v)}`)).join('')}
<select class="도구차례" data-차례>${Object.entries(차례들).map(([k, v]) => `<option value="${k}"${상태.차례 === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div></div>`;
  }
  function 카드글(t) {
    const p = 표(t.이름);
    return `<article class="도구카드${p.상태 === '보관' ? ' 보관' : ''}${상태.고른 === t.이름 ? ' 고름' : ''}" data-고름="${막기(t.이름)}" tabindex="0">
<div class="도구카드머리"><i style="background:${색(t.갈래)}"></i><span>${막기(t.갈래)}</span><button type="button" class="도구별${p.즐겨찾기 ? ' 켬' : ''}" data-별="${막기(t.이름)}" aria-label="즐겨찾기">${p.즐겨찾기 ? '★' : '☆'}</button></div>
<h5>${막기(t.한글이름 || t.이름)}</h5><code>${막기(t.이름)}</code>
<p>${막기(t.요약 || t.설명)}</p>
<div class="도구딱지들">${p.상태 ? `<span class="도구딱지 상태">${막기(p.상태)}</span>` : ''}${t.결과물형식 ? `<span class="도구딱지">${막기(t.결과물형식)}</span>` : ''}<span class="도구딱지">${막기(t.실림)}</span>${p.메모 ? '<span class="도구딱지">📝</span>' : ''}${p.복사수 ? `<span class="도구딱지">복사 ${p.복사수}</span>` : ''}<span class="도구딱지 흐림">30일 ${t.수 || 0}세션</span></div></article>`;
  }
  function 복사단추(글, 이름) { return `<button type="button" class="도구복사" data-복사="${막기(글)}" data-복사도구="${막기(이름)}">복사</button>`; }
  function 패널글() {
    const t = 찾음(상태.고른);
    if (!t) return '<div class="도구패널 빈"><p class="도구흐림">카드를 누르면 여기에 쓰는 법과 프롬프트가 펼쳐진다</p></div>';
    const p = 표(t.이름);
    const 칸 = (이름, 몸) => (몸 ? `<section><h6>${이름}</h6>${몸}</section>` : '');
    const 기본 = t.기본프롬프트 ? 붙인글(t, t.기본프롬프트) : '';
    return `<div class="도구패널"><button type="button" class="도구패널닫기" data-닫기패널 aria-label="닫기">✕</button>
<div class="도구카드머리"><i style="background:${색(t.갈래)}"></i><span>${막기(t.갈래)}</span>${t.결과물형식 ? `<span class="도구딱지">${막기(t.결과물형식)}</span>` : ''}</div>
<h4>${막기(t.한글이름 || t.이름)}</h4><code>${막기(t.이름)}</code><span class="도구흐림"> · ${막기(t.종류)}${t.플러그인 ? ' · ' + 막기(t.플러그인) : ''}</span>
<div class="도구관리"><button type="button" class="도구별${p.즐겨찾기 ? ' 켬' : ''}" data-별="${막기(t.이름)}">${p.즐겨찾기 ? '★ 즐겨찾기' : '☆ 즐겨찾기'}</button>${상태들.map((s) => `<button type="button" class="도구칩${p.상태 === s ? ' 고름' : ''}" data-상태값="${s}" data-상태도구="${막기(t.이름)}">${s}</button>`).join('')}
<span class="도구흐림">${막기(t.실림)} · 30일 ${t.수 || 0}세션${t.마지막 ? ' · 마지막 ' + 날(t.마지막) : ''} · 복사 ${p.복사수}번</span></div>
${칸('한 줄 요약', t.요약 ? `<p><b>${막기(t.요약)}</b></p><p>${막기(t.설명)}</p>` : `<p>${막기(t.설명)}</p>`)}
${칸('기본 프롬프트', 기본 ? `<pre>${막기(기본)}</pre>${복사단추(기본, t.이름)}` : '')}
${칸('부르는 말', (t.부르는말 || []).length ? `<p>${t.부르는말.map((w) => `<code>${막기(w)}</code>`).join(' ')}</p>` : '')}
${칸('준비물과 결과물', t.준비물 || t.나오는것 ? `<p>준비물: ${막기(t.준비물 || '없음')}</p><p>나오는 것: ${막기(t.나오는것 || '')}</p>` : '')}
${칸('부속 파일', t.부속파일수 ? `<p>SKILL.md 말고 ${t.부속파일수}개</p>` : '')}
${칸('상황별 프롬프트', (t.상황별 || []).map((s) => `<div class="도구상황"><b>${막기(s.상황)}</b><pre>${막기(붙인글(t, s.프롬프트))}</pre>${복사단추(붙인글(t, s.프롬프트), t.이름)}</div>`).join(''))}
${칸('사용 팁', (t.팁 || []).length ? `<ul>${t.팁.map((x) => `<li>${막기(x)}</li>`).join('')}</ul>` : '')}
${칸('함께 쓰면 좋은 도구', (t.함께 || []).filter(찾음).map((n) => `<button type="button" class="도구칩" data-고름="${막기(n)}">${막기(찾음(n).한글이름 || n)}</button>`).join(''))}
<section><h6>내 메모</h6><textarea class="도구메모" data-메모="${막기(t.이름)}" rows="3" placeholder="이 도구에 대해 적어 둘 것 — 쓰면 바로 저장된다">${막기(p.메모)}</textarea></section></div>`;
  }

  function 그리기() {
    if (!자료) { 칸.innerHTML = '<p class="도구흐림">도구 안내서를 읽는 중…</p>'; return; }
    if (자료.까닭) { 칸.innerHTML = `<p class="오류">${막기(자료.까닭)}</p>`; return; }
    const 갱 = 자료.안내.갱신 || {};
    const 갱신글 = ['더함', '바뀜', '뺌'].filter((k) => (갱[k] || []).length).map((k) => `${k === '더함' ? '새로 든 도구' : k === '바뀜' ? '바뀐 도구' : '빠진 도구'} ${갱[k].length} — ${갱[k].slice(0, 6).map(막기).join(' · ')}${갱[k].length > 6 ? ' …' : ''}`);
    const 목록 = 걸러();
    const 찾던 = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-찾기]');
    const 끝 = 찾던 ? document.activeElement.selectionEnd : 0;
    칸.innerHTML = `<div class="도구판머리"><strong>도구 대시보드</strong><span class="도구흐림">${막기(자료.저장글)} · 안내서 ${날(자료.안내.만든때)}</span><button type="button" class="작은단추" data-닫기판>닫기</button></div>
${갱신글.length ? `<div class="도구갱신">지난 갱신 — ${갱신글.join(' / ')}</div>` : ''}
<div class="도구한눈">${지도글()}<div class="도구한눈옆">${숫자글()}${최근글()}</div></div>
${거르개글()}
<div class="도구찾은수">${목록.length}개</div>
<div class="도구몸"><div class="도구카드들">${목록.map(카드글).join('') || '<p class="도구흐림">맞는 도구가 없다</p>'}</div><aside class="도구패널자리${상태.고른 ? ' 열림' : ''}">${패널글()}</aside></div>
<div class="도구갱신법"><h4>안내서를 새로 고치는 법</h4><p>도구를 새로 깔거나 지운 뒤 대화창에 <code>도구 대시보드 갱신</code>이라고 말한다. AI가 새로 든 · 바뀐 · 빠진 도구만 다시 읽어 안내서를 고치고, 단 표시(즐겨찾기 · 상태 · 메모 · 복사 횟수)를 한 파일로 접는다.</p></div>`;
    if (찾던) { const i = 칸.querySelector('[data-찾기]'); i.focus(); i.setSelectionRange(끝, 끝); }
  }

  async function 복사하기(글) {
    try { await navigator.clipboard.writeText(글); return true; }
    catch (e) {
      도움.기록('클립보드 쓰기가 막혀 옛 방식으로 복사한다 — ' + e.message);
      const t = document.createElement('textarea'); t.value = 글; document.body.appendChild(t); t.select();
      const 됨 = document.execCommand('copy'); t.remove(); return 됨;
    }
  }

  칸.addEventListener('click', async (e) => {
    const 찾 = (s) => e.target.closest && e.target.closest(s);
    let b;
    if ((b = 찾('[data-닫기판]'))) { 도움.닫기(); return; }
    if ((b = 찾('[data-닫기패널]'))) { 상태.고른 = null; 그리기(); return; }
    if ((b = 찾('[data-복사]'))) {
      const 됨 = await 복사하기(b.dataset.복사);
      if (!됨) { b.textContent = '복사 못 함'; 도움.기록('ERROR 프롬프트를 복사하지 못했다'); return; }
      도움.찍기({ 안: b.dataset.복사도구, 무엇: '복사', 줄: new Date().toISOString() });
      그리기();
      const 새 = [...칸.querySelectorAll('[data-복사]')].find((x) => x.dataset.복사 === b.dataset.복사);
      if (새) { 새.textContent = '복사됨'; 새.classList.add('됨'); setTimeout(() => { 새.textContent = '복사'; 새.classList.remove('됨'); }, 1500); }
      return;
    }
    if ((b = 찾('[data-별]'))) { 도움.찍기({ 안: b.dataset.별, 무엇: '즐겨찾기', 답: 표(b.dataset.별).즐겨찾기 ? '끔' : '켬' }); 그리기(); return; }
    if ((b = 찾('[data-상태값]'))) { const 이름 = b.dataset.상태도구; 도움.찍기({ 안: 이름, 무엇: '상태', 답: 표(이름).상태 === b.dataset.상태값 ? '거둠' : b.dataset.상태값 }); 그리기(); return; }
    if ((b = 찾('[data-보기]'))) { 상태.보기 = b.dataset.보기; 그리기(); return; }
    if ((b = 찾('[data-갈래]'))) { 상태.갈래 = 상태.갈래 === b.dataset.갈래 ? '' : b.dataset.갈래; 그리기(); return; }
    if ((b = 찾('[data-탑]'))) { 상태.갈래 = 상태.갈래 === b.dataset.탑 ? '' : b.dataset.탑; 그리기(); return; }
    if ((b = 찾('[data-실림]'))) { 상태.실림 = 상태.실림 === b.dataset.실림 ? '' : b.dataset.실림; 그리기(); return; }
    if ((b = 찾('[data-고름]'))) { 상태.고른 = b.dataset.고름; 그리기(); const 패널 = 칸.querySelector('.도구패널'); if (패널) 패널.scrollTop = 0; }
  });
  칸.addEventListener('input', (e) => {
    if (e.target.matches('[data-찾기]')) { 상태.찾기 = e.target.value; 그리기(); return; }
    if (e.target.matches('[data-메모]')) {
      const 이름 = e.target.dataset.메모, 글 = e.target.value;
      clearTimeout(메모때);
      메모때 = setTimeout(() => { if (표(이름).메모 !== 글) 도움.찍기({ 안: 이름, 무엇: '메모', 글 }); }, 1200);
    }
  });
  칸.addEventListener('change', (e) => { if (e.target.matches('[data-차례]')) { 상태.차례 = e.target.value; 그리기(); } });
  // 입체 지도 — 마우스를 따라 기울고, 탑 위에 올리면 이름 넷과 「외 N개」를 띄운다 //
  칸.addEventListener('pointermove', (e) => {
    const 지도 = e.target.closest && e.target.closest('[data-지도]');
    if (!지도) return;
    const r = 지도.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    지도.style.setProperty('--rz', `${-35 + x * 30}deg`); 지도.style.setProperty('--rx', `${58 - y * 16}deg`);
    const 탑 = e.target.closest('[data-탑]'), 말 = 지도.querySelector('.도구지도말');
    if (탑) { 말.hidden = false; 말.textContent = `${탑.dataset.탑} — ${탑.dataset.미리}`; } else 말.hidden = true;
  });
  칸.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.도구카드')) { 상태.고른 = e.target.dataset.고름; 그리기(); } });

  return {
    // 자료를 새로 받아 그린다 — 도움.자료()가 { 안내, 표시, 저장글 } 또는 { 까닭 }을 돌려준다 //
    다시: () => { 자료 = 도움.자료(); if (자료.안내 && 상태.고른 && !찾음(상태.고른)) 상태.고른 = null; 그리기(); },
  };
}
