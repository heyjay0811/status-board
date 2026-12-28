// 클라우드로 열기 셈 — 관리부의 클라우드 세션 설정(docs/클라우드세션.json)과 곳의 저장소로 Claude 새 클라우드 세션 화면의 주소를 짓는다. //
// 따르는 설계: 관리부 설계 bp-부서프로젝트목록 제999조(시험 중인 설계) — [관리부 작업계획 629]. //
//   고르는 저장소 = 그 곳의 저장소 + 함께 고를 저장소(그 곳의 저장소가 맨 앞, 겹치면 한 번). //
//   환경 · 저장소 주인 · 함께 고를 저장소는 이 코드에 적지 않는다 — 이 저장소는 공개라 관리부(비공개)의 설정 파일에서 읽는다. //
// 주소 꼴은 둘이다 — 둘 다 세션 화면을 미리 채울 뿐 세션을 시작하지는 않는다. //
//   브라우저(PC 앱): Claude Code 공식 문서 「Pre-fill sessions」(code.claude.com/docs/en/web-quickstart) — //
//     `environment`는 환경 이름이나 번호, `repositories`는 `주인/저장소`를 쉼표로 이은 것이고 값마다 URL 인코딩한다. //
//   휴대폰의 Claude 앱(모바일 앱): 공식 문서 「Start a session from a link」(code.claude.com/docs/en/mobile) — //
//     `https://claude.ai/code/new`에 `repo`(저장소 하나, `주인/저장소`)를 싣는다. //
//     저장소 여럿을 실은 브라우저용 주소를 앱이 받으면 저장소가 하나도 골라지지 않았다(2026-12-29 사용자 폰). //
//     그래서 그 곳의 저장소 하나와 환경만 고르게 한다 — 다른 저장소는 그 세션에서 필요할 때 붙인다(사용자가 정함, 2026-12-29). //
//     `environment`는 앱 문서에 없다 — 앱이 없어 브라우저로 넘어갈 때 브라우저가 읽으라고 싣는다. //
// 브라우저와 node에서 함께 돈다(시험: `node cloud-link.test.mjs`). //
export const 클라우드설정경로 = 'docs/클라우드세션.json';
const 새세션주소 = 'https://claude.ai/code';
const 앱새세션주소 = 'https://claude.ai/code/new';
// GitHub의 주인 · 저장소 이름에 올 수 있는 글자 — 그 밖의 글자가 든 값은 주소에 싣지 않는다 //
const 이름꼴 = /^[A-Za-z0-9._-]+$/;
// 쓰는 기기 규칙 제2조 ② — 비밀 저장소는 키가 있어야 하는 세션에서만 사용자가 손으로 고른다 //
const 비밀저장소 = 'secrets';

// 설정 글(JSON) → { 주인, 환경, 함께 } 또는 { 까닭 }. 던지지 않는다 — 화면이 까닭을 그대로 보인다. //
export function 클라우드설정읽기(글) {
  if (typeof 글 !== 'string' || !글.trim()) return { 까닭: `클라우드 세션 설정(관리부 ${클라우드설정경로})을 아직 못 읽었다` };
  let 값;
  try { 값 = JSON.parse(글); } catch (e) { return { 까닭: `클라우드 세션 설정이 JSON으로 안 읽힌다 — ${e.message}` }; }
  if (!값 || typeof 값 !== 'object' || Array.isArray(값)) return { 까닭: '클라우드 세션 설정이 칸 묶음({ … })이 아니다' };
  const 주인 = 값.주인, 환경 = 값.환경, 함께 = 값.함께고를저장소;
  if (typeof 주인 !== 'string' || !이름꼴.test(주인)) return { 까닭: '클라우드 세션 설정의 「주인」 칸이 비었거나 GitHub 이름 꼴이 아니다' };
  if (typeof 환경 !== 'string' || !환경.trim()) return { 까닭: '클라우드 세션 설정의 「환경」 칸이 비었다' };
  if (!Array.isArray(함께) || !함께.length) return { 까닭: '클라우드 세션 설정의 「함께고를저장소」 칸이 비었다' };
  const 틀린 = 함께.find((x) => typeof x !== 'string' || !이름꼴.test(x));
  if (틀린 !== undefined) return { 까닭: `클라우드 세션 설정의 「함께고를저장소」에 저장소 이름 꼴이 아닌 값이 있다 — ${JSON.stringify(틀린)}` };
  if (함께.includes(비밀저장소)) return { 까닭: `클라우드 세션 설정의 「함께고를저장소」에 비밀 저장소(${비밀저장소})가 있다 — 비밀 저장소는 적지 않는다` };
  return { 주인, 환경: 환경.trim(), 함께: [...함께] };
}

// 설정과 그 곳의 저장소 → { 주소, 저장소들 } 또는 { 까닭 } //
export function 클라우드주소(설정, 저장소) {
  if (!설정 || 설정.까닭) return { 까닭: (설정 && 설정.까닭) || '클라우드 세션 설정이 없다' };
  if (typeof 저장소 !== 'string' || !이름꼴.test(저장소)) return { 까닭: `이 곳의 저장소 이름이 GitHub 이름 꼴이 아니다 — ${JSON.stringify(저장소)}` };
  if (저장소 === 비밀저장소) return { 까닭: `비밀 저장소(${비밀저장소})는 이 링크로 열지 않는다` };
  const 저장소들 = [저장소, ...설정.함께.filter((x) => x !== 저장소)].filter((x, i, 줄) => 줄.indexOf(x) === i);
  const 주소 = `${새세션주소}?environment=${encodeURIComponent(설정.환경)}`
    + `&repositories=${encodeURIComponent(저장소들.map((x) => `${설정.주인}/${x}`).join(','))}`;
  return { 주소, 저장소들 };
}

// 설정과 그 곳의 저장소 → 휴대폰의 Claude 앱이 받는 주소. { 주소, 저장소들: [그 곳] } 또는 { 까닭 } //
//   `repo`의 `주인/저장소`는 문서 본보기대로 빗금을 그대로 둔다(이름꼴이 주소에 안전한 글자만 받는다). //
export function 클라우드폰주소(설정, 저장소) {
  const 온 = 클라우드주소(설정, 저장소);
  if (온.까닭) return 온;
  const 주소 = `${앱새세션주소}?repo=${설정.주인}/${저장소}&environment=${encodeURIComponent(설정.환경)}`;
  return { 주소, 저장소들: [저장소] };
}
