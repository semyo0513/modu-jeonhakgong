/**
 * 구버전 웹앱(전학공 레벨업 ver5) 기록을 새 구조로 옮겨 data/seed.json 을 만든다.
 *   node tools/make-seed.mjs
 *
 * [읽는 것]  이전판/구버전_자료.json  구버전 시트에서 읽은 값(실명 포함, 깃허브에 올리지 않음)
 *            이전판/가명표.json       실명과 가명 대조표(없으면 새로 만든다. 깃허브에 올리지 않음)
 * [출처]    일정·신청·출석·참관록·아이디어·댓글·배점·등급 → 구버전 시트
 *            날짜별 전체 인원·외부 인원·9월 이후 활동·분과 활동·설문 → 2026 나눔중심학교 성과 발표
 *            성과 지표·2027 예정 수업 → 2027 AI 교육 선도학교 운영 계획서
 * [원칙]    기록에 없는 값은 비워 둔다. 출석 표시가 없는 신청은 출석으로 바꾸지 않는다.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { createRequire } from 'node:module';
const Logic = createRequire(import.meta.url)('../js/logic.js');
const at = p => new URL('../' + encodeURI(p), import.meta.url);
const old = JSON.parse(readFileSync(at('이전판/구버전_자료.json'), 'utf8'));
const tab = (name, col = 'A1') => old[Object.keys(old).filter(k => k.startsWith(`'${name}'!${col}`)).sort((a, b) => old[b].flat().length - old[a].flat().length)[0]];
const body = name => tab(name).slice(1);
const need = (c, m) => { if (!c) throw Error(m); };

/* ── 교원: 시험용 계정을 빼고 가명으로 바꾼다 ──────────────── */
const real = tab('교사명단', 'A2').filter(r => !['test', '참관'].includes(r[1])).map(r => ({ name: r[1].trim(), subject: (r[2] || '').replace(/\s*\(대표\)/, '').replace('기술가정', '기술·가정') }));
const given = '하늘 바다 가람 나래 다온 라온 마루 보람 새벽 아람 초롱 한별 누리 도담 이든 슬기 소담 은솔 푸름 해솔 미르 여울 단비 아라 한울 새론 다솜 가온 보슬 하람 나린 윤슬 두리 달래 산들 우람 찬솔 솔잎 이슬 별하 샛별 꽃님 시내 예솔 잔디 하얀 버들 큰솔 늘봄 참빛 다래'.split(' ');
const family = '김이박최정강조윤장임한오서신권황안송류홍'.split('');
const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const mapFile = at('이전판/가명표.json');
if (!existsSync(mapFile)) {
  const g = mix(given); need(g.length >= real.length, '가명이 모자람');
  writeFileSync(mapFile, JSON.stringify(Object.fromEntries(real.map((t, i) => [t.name, family[randomInt(family.length)] + g[i]])), null, 1));
}
const alias = JSON.parse(readFileSync(mapFile, 'utf8'));
need(real.every(t => alias[t.name]) && new Set(Object.values(alias)).size === real.length && !real.some(t => Object.values(alias).some(a => a === t.name || a.slice(1) === t.name.slice(1))), '가명표 확인 필요');
const ADMIN = '운영 담당자';
const who = n => n === '관리자' ? ADMIN : alias[n] || need(0, '명단에 없는 이름');
const mask = s => real.reduce((t, r) => t.split(r.name).join(alias[r.name]), String(s || '')).replace(/https?:\/\/\S+/g, '(링크 생략)').replace(/"[^"]+"\s*수록/g, '문학 수업 글 수록 (글 제목 생략)').trim();
const stamp = s => { const m = s.match(/(\d{4})-(\d\d)-(\d\d) (\d+):(\d\d):(\d\d)/); return new Date(Date.UTC(m[1], m[2] - 1, m[3], m[4] - 9, m[5], m[6])).toISOString(); };
const day = s => s.slice(0, 10) + 'T00:00:00.000Z'; // 신청은 날짜까지만 옮긴다

/* ── 일정 ──────────────────────────────────────────────── */
const groups = [
  ['G1', '호랑이 선생님', '🐯', '게이미피케이션+에듀테크 연구회', '게이미피케이션, ‘팀3’ 협력 보드게임, 장애 인식개선 학습지', '패들렛 과정중심평가 실습, 웨일스페이스·투닝·챗GPT 활용'],
  ['G2', '퀴즈로 푸는 수업', '❓', '퀴즈앤, 아이톡톡 풀리수학 등', '퀴즈앤, 아이톡톡 풀리수학 등 학생 참여형 형성평가 도구', '라포라포 활용 숨겨진 QR코드 방탈출 게이미피케이션 수업'],
  ['G3', '노션으로 여는 수업', '📒', '노션 등 에듀테크로 푸는 수업/업무경감', '노션 기반 수업계획서·교무수첩 관리로 업무 경감 사례 공유', '마크다운 한 문서로 수업 PPT와 활동지 동시 제작, 담임 반복업무 자동화'],
  ['G4', '아이에답(AIEDAP)', '🤖', 'AI 융합 교육 연구', 'AI 융합교육, Distant Reading, 바이브코딩·MCP 개념', '바이브코딩 프롬프톤, AI Studio·Antigravity로 과정중심 글쓰기 챗봇 웹앱 제작']
].map(([id, name, icon, theme, explore, deepen]) => ({ id, name, icon, theme, explore, deepen }));

// 성과 발표의 날짜별 공식 집계: [활동 이름, 교내, 외부]
const DAY = {
  '2026-03-13': ['분과형 연구회 출범', 50, 0], '2026-04-09': ['제1회 수업나눔의 날', 45, 0], '2026-05-08': ['제2회 수업나눔의 날', 50, 9],
  '2026-06-12': ['분과형 연구회 심화', 49, 0], '2026-07-10': ['경남GPT 연계 운영', 49, 0], '2026-09-11': ['제3회 수업나눔의 날', 49, 25],
  '2026-10-30': ['교과군 FEED100', 46, 0], '2026-11-13': ['FEED-forward AI 특강', 47, 0], '2026-12-04': ['연구동아리 시즌2', 51, 0]
};
const base = (id, date, kind, x) => ({ id, kind, eventTitle: DAY[date][0], subject: '전 교과', date, period: '', capacity: 0, topic: '', desc: '', teacherName: '', coreQuestion: '', verify: '', aiLight: '', external: 0, dayCount: DAY[date][1], dayOuter: DAY[date][2], status: '마감', planFileName: '', planFileUrl: '', createdByAdmin: true, createdAt: date + 'T00:00:00.000Z', ...x });
// 구버전 일정 번호 → 성과 발표에 적힌 수업 소재와 설명
const TOPIC = {
  5: ['자체 웹앱 ‘읽기 트래커’ 독서 신호등', '자체 제작 웹앱으로 독서 이해 상태를 실시간 시각화하고 메타인지 피드백'],
  6: ['방탈출·QR 퀴즈 게임 기반 학습'], 7: ['텍스트마이닝으로 분석하는 문학', '아이북·워드클라우드·텍스트마이닝으로 문학을 데이터 기반으로 해석'],
  8: ['학생 주도 청소년체조 플래시몹'], 9: ['이모티콘 사자성어 · Padlet 마인드맵'], 10: ['Kahoot 실시간 이해도 시각화'], 11: ['생활 속 불편함에서 출발한 발명']
};
const dateOf = s => { if (/^\d{4}-/.test(s)) return s; const d = new Date(s + ' 2026 UTC'); need(!isNaN(d), '날짜 ' + s); return d.toISOString().slice(0, 10); };
const subjOf = n => real.find(t => t.name === n).subject;
const fromOld = body('수업나눔일정').map(r => {
  const n = +r[0], date = dateOf(r[2]), x = { period: r[3].replace('교시교시', '교시'), teacherName: who(r[4]), capacity: +r[6], createdAt: stamp(r[9]) };
  const g = groups.find(g => r[1].replace(/\s/g, '').includes(g.name.replace(/\s/g, '')));
  if (g) return base('S' + n, date, '전학공', { ...x, topic: g.name, desc: `${g.name}: ${r[5].replace(/^\([^)]*\)\s*/, '')} (${/3,6월/.test(r[1]) ? '3·6월' : '7·10월'} 동아리)` });
  const m = r[5].match(/^([^(]+)\((.+)\)$/), more = r[5].startsWith('체육관') ? '체육관, 1학년 6반. 등록 주제: 건강활동-청소년체조' : m ? `${m[1]}. 등록 주제: ${m[2]}` : r[5];
  return base('S' + n, date, '수업나눔', { ...x, subject: subjOf(r[4]), topic: TOPIC[n][0], desc: (TOPIC[n][1] ? TOPIC[n][1] + '\n' : '') + more });
});
// 구버전 시트에 없고 성과 발표에만 있는 활동. 수업자와 신청자는 기록이 없어 비워 둔다.
const extra = [
  base('E1', '2026-03-13', '전학공', { topic: '분과형 연구회 출범', desc: '전 교원이 4개 주제 분과 가운데 하나를 자율 선택' }),
  ...[['영어', 'Reading Aloud 협력 지문 분석'], ['국어', 'AI 피드백 Snorkl 근거 중심 시 해석', '3학년. AI 피드백으로 개별 해석의 근거를 시각화하고 다양한 관점을 비교 감상'], ['사회', 'AI 경제기자와 함께 보는 환율', '3학년. AI와 대화하며 환율을 탐구하고, AI 정보의 신뢰도를 비판적으로 성찰'],
    ['과학', 'Stellarium 은하와 우주 탐구'], ['수학', '디지털 퀴즈 · 삼각비와 원'], ['수학', 'Desmos로 정비례 그래프 발견', '1학년. 그래프를 직접 관찰·조작하며 수학적 원리를 스스로 발견']]
    .map(([subject, topic, desc = ''], i) => base('E' + (i + 2), '2026-09-11', '수업나눔', { subject, topic, desc, period: '7교시' })),
  base('E8', '2026-10-30', '전학공', { topic: '교과군 FEED100', desc: '학부모 공개수업 성찰, 교과별 AI·디지털 연구' }),
  base('E9', '2026-11-13', '전학공', { topic: 'FEED-forward AI 특강', desc: '외부 전문가 특강 ‘아이(AI) 미래를 여는 교육’ 1·2부' }),
  base('E10', '2026-12-04', '전학공', { topic: '연구동아리 시즌2', desc: '11개 부서·학년부 성찰, 차년도 과제 도출' })
];
const schedules = [...fromOld, ...extra].sort((a, b) => a.date.localeCompare(b.date));

/* ── 신청·출석 (같은 사람이 같은 일정에 두 번 있으면 한 번만) ─────── */
const seen = new Set(), dup = [], applications = [];
body('참관신청').forEach(r => {
  const k = r[1] + '|' + r[2]; if (seen.has(k)) return dup.push(r[0]); seen.add(k);
  need(fromOld.some(s => s.id === 'S' + r[1]), '없는 일정 ' + r[1]);
  applications.push({ id: 'A' + (applications.length + 1), scheduleId: 'S' + r[1], teacherName: who(r[2]), appliedAt: day(r[3]), attended: r[5] === '출석' });
});

/* ── 분과: 가장 최근 동아리 신청(7월) → 없으면 출석한 6월 동아리 → 없으면 비움 ── */
const gid = {}; fromOld.filter(s => s.kind === '전학공').forEach(s => gid[s.id] = groups.find(g => g.name === s.topic).id);
const groupOf = n => {
  const lead = [...fromOld].reverse().find(s => gid[s.id] && s.teacherName === n), mine = applications.filter(a => a.teacherName === n && gid[a.scheduleId]);
  const a = mine.find(a => +a.scheduleId.slice(1) >= 12) || mine.find(a => a.attended);
  return lead ? gid[lead.id] : a ? gid[a.scheduleId] : '';
};
// 한 명뿐인 교과는 누구인지 드러나므로 '기타 교과'로 묶는다
const cnt = {}; real.forEach(t => cnt[t.subject] = (cnt[t.subject] || 0) + 1);
const teachers = real.map(t => ({ name: who(t.name), subject: !t.subject ? '' : cnt[t.subject] === 1 ? '기타 교과' : t.subject, groupId: groupOf(who(t.name)), status: '승인' })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));

/* ── 참관록·공유마당 (첨부 파일과 링크는 옮기지 않는다) ─────────── */
const reports = body('참관록').map(r => ({ id: 'R' + r[0], scheduleId: 'S' + r[1], teacherName: who(r[2]), title: mask(r[3]), content: mask(r[4]), understand: '', encourage: '', challenge: '', fileName: '', fileUrl: '', createdAt: stamp(r[7]) }));
const ideas = body('수업아이디어').map(r => ({ id: 'D' + r[0], teacherName: who(r[3]), title: mask(r[1]), content: mask(r[2]), tags: mask(r[4]), fileName: '', fileUrl: '', createdAt: stamp(r[9]) }));
const comments = body('댓글').map(r => ({ id: 'M' + r[0], ideaId: 'D' + r[1], teacherName: who(r[2]), content: mask(r[3]), createdAt: stamp(r[4]) }));
// 글보다 먼저 눌린 좋아요는 지워진 옛 글의 것이라 뺀다
const likes = body('좋아요').filter(r => stamp(r[2]) >= ideas.find(d => d.id === 'D' + r[0]).createdAt).map((r, i) => ({ id: 'L' + (i + 1), ideaId: 'D' + r[0], teacherName: who(r[1]), createdAt: stamp(r[2]) }));

/* ── 배점·등급 ─────────────────────────────────────────── */
const P = Object.fromEntries(tab('설정').slice(1).map(r => [r[0], +r[1]]));
const settings = [
  ['수업나눔점수', P['수업나눔점수'], '수업을 열고 나눌 때'], ['참관신청점수', 5, '수업 참관을 신청할 때'], ['참관출석점수', 0, '수업 참관 출석이 확인될 때'], ['전학공출석점수', 5, '분과·연수 모임에 출석할 때'],
  ['참관록점수', P['참관록점수'], '참관록을 쓸 때'], ['아이디어점수', P['아이디어등록점수'], '공유마당에 아이디어를 나눌 때'], ['댓글점수', P['댓글점수'], '댓글을 쓸 때']
].map(([key, score, desc]) => ({ key, score, desc }));
const levels = body('레벨등급').map(r => ({ level: +r[0], name: r[1], icon: r[3], minScore: +r[2], color: r[4], desc: r[5] }));

/* ── 성과 지표·설문·2027 예정 수업 ───────────────────────── */
const goals = [
  ['성과지표', '교원 연수·연구', '전 교원 연수 4회 (회당 1~2교시)', '2시간 연수 4회, 회당 참여율 80% 이상', '등록부·이수 현황', ''],
  ['성과지표', '우주항공 융합 수업', '2026 데이터 프로젝트 4종', '8개 교과 수업·평가안 8종', '수업안·평가 결과물', 'plans'],
  ['성과지표', '공개수업', '13개', '15개', '지도안·참관록', 'classes'],
  ['성과지표', '외부 참관 교원', '34명', '40명', '참관 신청·등록부', 'outer'],
  ['성과지표', '학생 AI·디지털 소양', '데이터 활용 사후 4.10점 (5점 척도)', '전 학년 사후 평균 4.0점 이상', '동일 문항 사전·사후', ''],
  ['성과지표', '질문 효능감', '학생 자체 진단 2.88점', '사후 3.5점 이상', '동일 문항 사전·사후', ''],
  ['설문', '사후협의회 만족', '100', '', '5점 76.2%, 4점 23.8%', ''],
  ['설문', '참관 인원 적절', '85.7', '', '4~6개 교실 동시 공개 (18/21명)', ''],
  ['설문', '교실별 소그룹 협의 유지', '85.7', '', '18/21명', ''],
  ['설문', '현행 시간 운영 지지', '61.9', '', '7교시 나눔 + 8교시 협의 (13/21명)', ''],
  // 예정수업: label=교과, base=수업, target=핵심 질문, check=검증 활동
  ['예정수업', '국어', '하늘에서 본 상평의 변화를 설명하고 개선을 제안하는 글쓰기', '상평의 변화를 누구에게 어떻게 전할까?', 'AI가 제시한 근거의 출처 교차 확인', ''],
  ['예정수업', '수학', '위성의 고도·시간 그래프 해석, 삼각비로 높이와 거리 구하기', '위성은 왜 이 높이에 있을까?', 'AI 풀이와 직접 계산한 값 비교', ''],
  ['예정수업', '사회', '상평산단의 변화와 지역 우주항공 산업을 다루는 기사 쓰기', '우주항공 산업은 상평의 일자리를 바꿀까?', '통계와 보도를 함께 놓고 사실 확인', ''],
  ['예정수업', '과학', '별 관측과 위성영상으로 지표면의 변화 읽기', '위성에서 본 땅은 왜 색이 다를까?', '모형 위성 측정값과 AI 설명 비교', ''],
  ['예정수업', '영어', '우주 탐사 지문을 읽고 영어 소개 카드 만들기', '우주 탐사를 세계 친구에게 어떻게 소개할까?', 'AI 번역의 어색한 표현 찾아 고치기', ''],
  ['예정수업', '기술·가정', '우주 생활의 불편을 해결하는 발명 아이디어 설계', '우주에서는 무엇이 가장 불편할까?', 'AI 제안의 실현 가능성과 안전성 점검', ''],
  ['예정수업', '한문', '별자리와 절기에 담긴 한자 어휘 탐구', '옛사람은 별에 왜 이런 이름을 붙였을까?', 'AI 뜻풀이와 자전 비교', ''],
  ['예정수업', '체육', '우주인의 체력 훈련을 응용한 모둠 운동 설계', '우주에서는 왜 근육이 약해질까?', 'AI 운동 계획이 우리 몸에 맞는지 점검', '']
].map(([type, label, b, target, check, auto], i) => ({ id: 'K' + (i + 1), type, label, base: b, target, check, auto }));

/* ── 묶고 검산 ─────────────────────────────────────────── */
const seed = { version: '2026-12-30.2', inst: { code: 'DEMO', name: '삼현여자중학교' }, demo: { teacher: reports[0].teacherName, admin: ADMIN }, teachers, groups, schedules, applications, reports, ideas, likes, comments, settings, levels, goals };
const js = JSON.stringify(seed), y = Logic.yearStats(seed, 2026);
need(y.rows.map(r => r.total).join() === '50,45,59,49,49,74,46,47,51', '활동별 인원 ' + y.rows.map(r => r.total));
need(y.total === 470 && y.classes === 13 && y.outer === 34 && y.subjects.length === 8, '합계 ' + JSON.stringify([y.total, y.classes, y.outer, y.subjects]));
need(settings.every(s => Number.isInteger(s.score)) && levels.every(l => Number.isInteger(l.minScore)), '배점·등급');
need(teachers.length === 51 && applications.length + dup.length === body('참관신청').length, '행 수');
real.forEach(t => need(!js.includes(t.name), '실명이 남아 있음'));
need(!/https?:|@/.test(js), '링크나 메일이 남아 있음');
writeFileSync(at('data/seed.json'), js);
const rank = Logic.scores(seed), lv = {}; rank.forEach(r => lv[r.level.cur.name] = (lv[r.level.cur.name] || 0) + 1);
console.log({ size: js.length, 일정: schedules.length, 신청: applications.length, 중복제외: dup, 출석: applications.filter(a => a.attended).length, 참관록: reports.length, 아이디어: ideas.length, 댓글: comments.length, 좋아요: likes.length, 분과: groups.map(g => g.name + teachers.filter(t => t.groupId === g.id).length), 분과없음: teachers.filter(t => !t.groupId).length, lv, top: rank.slice(0, 6).map(r => r.total) });
console.log(ideas, comments.map(c => c.content), schedules.filter(s => s.id[0] === 'S').map(s => [s.id, s.date, s.subject, s.topic, s.desc]));
