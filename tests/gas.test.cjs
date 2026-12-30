/** 구글 시트·드라이브를 흉내 내어 gas/*.gs 를 검사한다:  node tests/gas.test.cjs */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), zlib = require('zlib'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '../gas', f), 'utf8');
class Range {
  constructor(s, r, c, n, m) { Object.assign(this, { s, r, c, n, m }); }
  getDisplayValues() { return this.getValues().map(r => r.map(String)); }
  getValues() { return Array.from({ length: this.n }, (_, i) => Array.from({ length: this.m }, (_, j) => (this.s.d[this.r - 1 + i] || [])[this.c - 1 + j] ?? '')); }
  setValues(v) {
    assert.equal(v.length, this.n); if (this.r + this.n - 1 > this.s.maxR || this.c + this.m - 1 > this.s.maxC) throw Error('범위를 벗어남');
    v.forEach((row, i) => { assert.equal(row.length, this.m); const t = this.s.d[this.r - 1 + i] ||= []; row.forEach((x, j) => { if (typeof x === 'string') { if (x[0] === '=') throw Error('수식 주입'); if (x[0] === "'") x = x.slice(1); } t[this.c - 1 + j] = x; }); }); return this;
  }
  clearContent() { for (let i = 0; i < this.n; i++) this.s.d[this.r - 1 + i] = []; return this; }
}
['setFontWeight', 'setBackground', 'setFontColor', 'setNumberFormat'].forEach(k => Range.prototype[k] = function () { return this; });
class Sheet {
  constructor(d = []) { this.d = d; this.maxR = 1000; this.maxC = 26; }
  getDataRange() { return new Range(this, 1, 1, this.getLastRow(), this.getLastColumn()); }
  getLastRow() { let n = this.d.length; while (n && !(this.d[n - 1] || []).some(x => x !== '' && x !== undefined)) n--; return n; }
  getLastColumn() { return Math.max(0, ...this.d.map(r => (r || []).length)); }
  getMaxRows() { return this.maxR; } getMaxColumns() { return this.maxC; }
  insertRowsAfter(_, n) { this.maxR += n; } insertColumnsAfter(_, n) { this.maxC += n; }
  getRange(r, c, n = 1, m = 1) { return new Range(this, r, c, n, m); }
  deleteRow(n) { this.d.splice(n - 1, 1); } appendRow(r) { this.d[this.getLastRow()] = r; } setFrozenRows() { }
}
// 옛 앱이 만든 시트(평문 암호)에서 시작한다
const sheets = {
  institutions: new Sheet([['code', 'name', 'email', 'pw', 'createdAt'], ['OLD', '옛중학교', 'boss@test.kr', 'oldpass1', '']]),
  teachers: new Sheet([['instCode', 'name', 'subject', 'email', 'pw', 'isAdmin', 'isInstAdmin', 'createdAt'], ['OLD', '가교사', '국어', 'a@test.kr', 'plainpw1', false, false, '']]),
  ideas: new Sheet([['id', 'instCode', 'teacherName', 'title', 'content', 'tags', 'fileName', 'fileUrl', 'likesCount', 'createdAt'], ['IDEA_1', 'OLD', '가교사', '옛 글', '내용', '', '', '', 0, '2026-11-17T00:33:47.937Z']])
};
// 구버전 시트(가짜 이름). 일정 15개의 나눔교사는 T1~T4
const oldSheets = {}, sharing = { now: 'ANYONE_WITH_LINK' }, pad = n => Array(n).fill('');
oldSheets['교사명단'] = new Sheet([pad(11), ['1', 'test', '', '', 'x'], ['2', '하나갑', '국어', 'h1@test.kr', 'long-enough-1', ...pad(5), '2026-03-04 15:26:11'], ['3', '두리을', '기술가정 (대표)', 'h2@test.kr', 1234], ['4', '세나병', '수학', '', ''], ['5', '네모정', '영어', 'h4@test.kr', 'a'.repeat(64)], ['6', '참관', '', '', 'x']]);
oldSheets['수업나눔일정'] = new Sheet([pad(10), ...Array.from({ length: 15 }, (_, i) => [String(i + 1), '', '', '', ['하나갑', '두리을', '세나병', '네모정'][i % 4]])]);
oldSheets['참관신청'] = new Sheet([pad(6), ['1', '5', '두리을', '2026-04-03 8:31:54', '신청완료', ''], ['2', '1', '두리을', '2026-03-11 8:31:54', '신청완료', '출석'], ['3', '5', '두리을', '2026-04-03 8:31:54', '신청완료', ''], ['4', '5', '없는이', '2026-04-03 8:31:54', '', '']]);
oldSheets['참관록'] = new Sheet([pad(8), ['1', '2', '두리을', '후기', '본문', '', '', '2026-04-03 9:19:59']]);
oldSheets['수업아이디어'] = new Sheet([pad(10), ['1', '글', 'https://a.kr', '관리자', '', '', '', '0', '0', '2026-03-10 20:19:31']]);
oldSheets['댓글'] = new Sheet([pad(5), ['1', '1', '하나갑', '댓글', '2026-03-10 20:22:32']]);
oldSheets['좋아요'] = new Sheet([pad(3), ['1', '두리을', '2026-03-09 14:45:57'], ['1', '하나갑', '2026-03-10 20:21:47']]);
const props = {}, cache = {}, blob = (d) => ({ getBytes: () => Buffer.from(d), getDataAsString: () => Buffer.from(d).toString('utf8'), raw: Buffer.from(d) });
const g = {
  console: { error() { g.errs.push([...arguments].join(' ')); } }, errs: [],
  SpreadsheetApp: { openById: () => ({ getSheetByName: n => oldSheets[n] || null }), getActiveSpreadsheet: () => ({ getId: () => 'NEW', getSheetByName: n => sheets[n] || null, insertSheet: n => sheets[n] = new Sheet() }), flush() { } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { assert(v.length < 1e5); cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() { } }) },
  ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ t, setMimeType() { return this; } }) },
  DriveApp: { Access: { PRIVATE: 'PRIVATE' }, Permission: {}, getFileById: () => ({ getSharingAccess: () => sharing.now }), getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => ({ createFile: () => ({ getUrl: () => 'https://drive.google.com/file/d/x', setSharing() { } }) }) },
  Utilities: {
    Charset: { UTF_8: 1 }, DigestAlgorithm: { SHA_256: 1 }, getUuid: () => crypto.randomUUID(), newBlob: blob,
    base64Encode: b => Buffer.from(b).toString('base64'), base64Decode: s => Buffer.from(s, 'base64'),
    base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'), base64DecodeWebSafe: s => Buffer.from(s, 'base64url'),
    gzip: b => { const z = zlib.gzipSync(b.raw); return { getBytes: () => z }; }, ungzip: b => blob(zlib.gunzipSync(b.raw)),
    computeDigest: (_, s) => crypto.createHash('sha256').update(s).digest(), computeHmacSha256Signature: (s, k) => crypto.createHmac('sha256', k).update(s).digest(),
    formatDate: (d, _, f) => { const s = new Date(+d + 9 * 36e5).toISOString(); return f === 'yyyy-MM-dd' ? s.slice(0, 10) : s.replace(/\D/g, '').slice(0, 14); }
  }
};
vm.createContext(g);
const run = () => { ['Logic.gs', 'Seed.gs', 'Code.gs', 'Migrate.gs'].forEach(f => vm.runInContext(read(f), g)); };
run();
const post = (action, payload, token) => { vm.runInContext('sheetMemo_={}', g); return JSON.parse(g.doPost({ postData: { contents: JSON.stringify({ action, payload, token }) } }).t); };
const get = action => { vm.runInContext('sheetMemo_={}', g); return JSON.parse(g.doGet({ parameter: { action } }).t); };
let n = 0; const ok = (name, c) => { n++; assert(c, name); }, no = (name, r, re) => ok(name + ': ' + r.msg, r.ok === false && (!re || re.test(r.msg)));

ok('ping', get('ping').ok);
let d = get('demo'); ok('시연 데이터 자동 생성', d.ok && d.state.teachers.length === 51 && d.state.inst.name === '삼현여자중학교');
const L = require('../js/logic.js'), y = L.yearStats(d.state, 2026);
ok('시트를 거친 뒤에도 합계 유지', y.total === 470 && y.classes === 13 && y.outer === 34);
ok('시트를 거친 점수 = 원본 점수', JSON.stringify(L.scores(d.state)) === JSON.stringify(L.scores(require('../data/seed.json'))));
ok('날짜별 전체 인원', y.rows.map(r => r.total).join() === '50,45,59,49,49,74,46,47,51');
{ // 출석 표시가 없는 신청은 출석이 되지 않고, 전체 인원이 없는 학교는 개인별 출석으로 센다
  const st = d.state, a4 = st.applications.filter(a => a.scheduleId === 'S5');
  ok('4월 신청은 출석 아님', a4.length === 17 && a4.every(a => a.attended === false)); ok('출석 45건', st.applications.filter(a => a.attended).length === 45);
  const bare = { ...st, schedules: st.schedules.map(s => ({ ...s, dayCount: 0, dayOuter: 0 })) }; ok('개인별 출석 집계', L.yearStats(bare, 2026).rows.find(r => r.date === '2026-06-12').total === 45);
  ok('지어낸 값 없음', st.schedules.every(s => !s.coreQuestion && !s.verify && !s.aiLight && !s.planFileUrl) && st.ideas.length === 3 && st.reports.length === 1);
}
ok('캐시에서 읽어도 같음', JSON.stringify(get('demo')) === JSON.stringify(d));
ok('공개 응답에 암호·메일 없음', !/"pw"|"email":"\S/.test(JSON.stringify(d)));
ok('옛 자료 보존', sheets.ideas.d.some(r => r[0] === 'IDEA_1') && sheets.teachers.d.some(r => r[1] === '가교사'));
ok('기관 목록에 시연 기관·메일 없음', JSON.stringify(get('institutions').institutions) === '[{"code":"OLD","name":"옛중학교"}]');
no('GET으로 저장 시도', get('addIdea')); no('GET으로 로그인', get('login')); no('토큰 없는 조회', post('state'), /로그인/); no('__proto__ 요청', post('__proto__', {}), /로그인/);
no('시연 기관 로그인', post('login', { inst: 'DEMO', id: '임보람', pw: '' }));
no('틀린 암호', post('login', { inst: 'OLD', id: '가교사', pw: 'x' }), /맞지/);
let t = post('login', { inst: 'OLD', id: '가교사', pw: 'plainpw1' }); ok('옛 평문 계정 로그인', t.ok && !t.me.admin && t.state.ideas.length === 1);
ok('평문 암호를 암호화로 교체', /^h1\$/.test(sheets.teachers.d[1][4])); ok('바뀐 뒤에도 로그인', post('login', { inst: 'OLD', id: '가교사', pw: 'plainpw1' }).ok);
let a = post('login', { inst: 'OLD', id: 'boss@test.kr', pw: 'oldpass1' }); ok('관리자 로그인', a.ok && a.me.admin);
no('위조 토큰', post('state', {}, t.token.slice(0, -2) + 'xx'), /로그인/);
no('교사가 배점 변경', post('saveScores', { scores: {} }, t.token), /관리자/); no('교사가 학교 설정 변경', post('saveConfig', { schoolName: 'x' }, t.token), /관리자/);
// 가입 → 승인
no('짧은 암호', post('registerTeacher', { inst: 'OLD', name: '나교사', subject: '수학', email: 'b@test.kr', pw: '123' }), /8자/);
ok('가입 신청', post('registerTeacher', { inst: 'OLD', name: '나교사', subject: '수학', email: 'b@test.kr', pw: 'secret-b1' }).ok);
no('같은 이름 가입', post('registerTeacher', { inst: 'OLD', name: '나교사', subject: '수학', email: 'b@test.kr', pw: 'secret-b1' }), /이미/);
no('승인 전 로그인', post('login', { inst: 'OLD', id: '나교사', pw: 'secret-b1' }), /승인/);
ok('승인', post('setTeacherStatus', { name: '나교사', status: '승인' }, a.token).ok);
let b = post('login', { inst: 'OLD', id: '나교사', pw: 'secret-b1' }); ok('승인 뒤 로그인', b.ok); ok('동료 메일은 보이지 않음', !JSON.stringify(b.state).includes('a@test.kr'));
// 수업나눔 한 바퀴
const les = { subject: '국어', date: '2099-05-14', period: '7교시', capacity: 1, topic: '=HYPERLINK("x")', aiLight: '노랑' };
no('없는 날짜', post('addSchedule', { ...les, date: '2099-02-30' }, t.token), /날짜/); no('외부 첨부 주소', post('addSchedule', { ...les, planFileUrl: 'javascript:alert(1)' }, t.token), /첨부/);
let s = post('addSchedule', les, t.token); ok('수업 열기', s.ok && s.state.schedules[0].topic === '=HYPERLINK("x")'); const sid = s.state.schedules[0].id;
ok('날짜가 글자로 유지', s.state.schedules[0].date === '2099-05-14');
no('자기 수업 신청', post('apply', { id: sid }, t.token)); ok('신청', post('apply', { id: sid }, b.token).ok); no('중복 신청', post('apply', { id: sid }, b.token), /이미/);
no('남의 수업 수정', post('updateSchedule', { ...les, id: sid }, b.token), /내가 연/); no('출석 전 참관록', post('addReport', { scheduleId: sid }, b.token), /출석/);
const ap = post('state', {}, b.token).state.applications[0]; no('참관자가 스스로 출석', post('attend', { id: ap.id, attended: true }, b.token));
ok('수업자가 출석 확인', post('attend', { id: ap.id, attended: true }, t.token).state.applications[0].attended === true);
let r = post('addReport', { scheduleId: sid, title: '제목', understand: '가', encourage: '나', challenge: '다' }, b.token); ok('참관록', r.ok && r.state.reports[0].challenge === '다');
no('참관록 있는 일정 삭제', post('deleteSchedule', { id: sid }, a.token), /참관록/);
// 공유마당
r = post('addIdea', { title: '새 글', content: '본문', tags: '#국어, 질문' }, b.token); const iid = r.state.ideas.find(x => x.title === '새 글').id;
ok('좋아요', post('toggleLike', { id: iid }, t.token).state.likes.length === 1); ok('좋아요 취소', post('toggleLike', { id: iid }, t.token).state.likes.length === 0);
for (let i = 0; i < 7; i++) post('addComment', { id: iid, content: '댓글' + i }, t.token);
no('남의 글 삭제', post('deleteIdea', { id: iid }, t.token)); r = post('deleteIdea', { id: iid }, b.token); ok('글과 댓글 함께 삭제', r.ok && r.state.comments.length === 0 && r.state.ideas.length === 1);
no('다른 기관 자료 접근', post('toggleLike', { id: 'D1' }, t.token), /찾을 수/);
ok('분과 고르기', post('joinGroup', { id: 'G2' }, b.token).state.teachers.find(x => x.name === '나교사').groupId === 'G2');
r = post('saveScores', { scores: { 댓글점수: 3 } }, a.token); ok('배점 저장', r.state.settings.find(x => x.key === '댓글점수').score === 3); ok('다른 기관 배점은 그대로', get('demo').state.settings.find(x => x.key === '댓글점수').score === 5);
ok('등급 저장', post('saveLevels', { levels: [{ name: '하나', icon: '1', minScore: 0, color: '#112233' }] }, a.token).state.levels.length === 1);
ok('학교명', post('saveConfig', { schoolName: '새이름중' }, a.token).state.inst.name === '새이름중');
ok('파일 올리기', post('uploadFile', { name: '지도안.pdf', base64: 'AAAA' }, t.token).ok); no('실행 파일', post('uploadFile', { name: 'a.exe', base64: 'AAAA' }, t.token), /형식/);
// 계정
no('옛 암호 틀림', post('saveProfile', { subject: '국어', email: 'a@test.kr', oldPw: 'no', newPw: 'brandnew1' }, t.token));
r = post('saveProfile', { subject: '국어', email: 'a@test.kr', oldPw: 'plainpw1', newPw: 'brandnew1' }, t.token); ok('암호 변경', r.ok && post('state', {}, r.token).ok); no('옛 토큰 무효', post('state', {}, t.token), /로그인/);
r = post('resetPassword', { name: '나교사' }, a.token); ok('임시 암호 로그인', post('login', { inst: 'OLD', id: '나교사', pw: r.temp }).ok);
const again = post('login', { inst: 'OLD', id: '나교사', pw: r.temp }); post('setTeacherStatus', { name: '나교사', status: '중지' }, a.token); no('중지한 계정', post('state', {}, again.token), /로그인/);
no('암호를 정하기 전 슈퍼관리자', post('superLogin', { pw: '' }), /암호가 아직/); no('짧은 슈퍼관리자 암호', (() => { try { g.setSuper_('short'); return { ok: true }; } catch (e) { return { ok: false, msg: e.message }; } })(), /10자/);
props.ADMIN_PASSCODE = 'test-master-code'; ok('예전 방식 암호도 사용', post('superLogin', { pw: 'test-master-code' }).ok); g.setSuper_('super-secret-1'); ok('슈퍼관리자 암호는 암호화', /^h1\$/.test(props.SUPER_HASH));
no('새 암호를 정하면 예전 암호는 막힘', post('superLogin', { pw: 'test-master-code' }), /맞지/); no('로그인 화면으로 슈퍼관리자 흉내', post('login', { inst: 'OLD', id: '@super', pw: 'super-secret-1' }), /맞지/);
const su = post('superLogin', { pw: 'super-secret-1' }); ok('슈퍼관리자 로그인', su.ok && su.schools.length === 1 && su.schools[0].teachers === 2 && !/"pw"|h1\$/.test(JSON.stringify(su)));
for (const [k, p] of [['superHome'], ['superEnter', { code: 'OLD' }], ['superSchool', { code: 'OLD', status: '중지' }], ['setTeacherAdmin', { name: '나교사', admin: true }], ['registerInstitution', { code: 'NEW', name: '새학교', email: 'c@test.kr', pw: 'newschool1' }]]) { no('학교 관리자의 ' + k, post(k, p, a.token), /슈퍼관리자만/); no('로그인 없는 ' + k, post(k, p), /로그인/); }
no('학교를 고르기 전 자료 조회', post('state', {}, su.token), /학교를 먼저/); no('학교를 고르기 전 저장', post('addIdea', { title: 'x', content: 'x' }, su.token), /학교를 먼저/); no('시연 학교 들어가기', post('superEnter', { code: 'DEMO' }, su.token), /찾을 수/);
no('이전용 코드로 등록', post('registerInstitution', { code: 'SAMHYEON', name: 'x', email: 'c@test.kr', pw: 'newschool1' }, su.token), /이전/);
ok('기관 등록', post('registerInstitution', { code: 'NEW', name: '새학교', email: 'c@test.kr', pw: 'newschool1' }, su.token).ok); ok('새 기관은 기본 배점·분과로 시작', post('login', { inst: 'NEW', id: 'c@test.kr', pw: 'newschool1' }).state.groups.length === 4);
const en = post('superEnter', { code: 'OLD' }, su.token); ok('학교에 들어가기', en.ok && en.state.teachers.length === 2); no('슈퍼관리자 암호를 학교에서 변경', post('saveProfile', { oldPw: 'super-secret-1', newPw: 'zzzzzzzz1' }, en.token), /시트 메뉴/);
ok('다시 승인', post('setTeacherStatus', { name: '나교사', status: '승인' }, en.token).ok); ok('관리자로 지정', post('setTeacherAdmin', { name: '나교사', admin: true }, en.token).state.teachers.find(x => x.name === '나교사').boss);
r = post('resetPassword', { name: '나교사' }, en.token); let nb = post('login', { inst: 'OLD', id: '나교사', pw: r.temp }); ok('지정한 교사는 관리자 화면', nb.me.admin); post('setTeacherAdmin', { name: '나교사', admin: false }, en.token); no('관리자에서 빼면 바로 막힘', post('resetPassword', { name: '가교사' }, nb.token), /관리자/);
ok('학교 중지', post('superSchool', { code: 'OLD', status: '중지' }, su.token).schools.find(x => x.code === 'OLD').status === '중지'); no('중지한 학교는 로그인한 사람도 막힘', post('state', {}, nb.token), /로그인/); no('중지한 학교 로그인', post('login', { inst: 'OLD', id: 'boss@test.kr', pw: 'oldpass1' }), /맞지/); ok('중지한 학교는 목록에 없음', !JSON.stringify(get('institutions')).includes('옛중학교'));
post('superSchool', { code: 'OLD', status: '운영' }, su.token); ok('다시 열기', post('state', {}, nb.token).ok);
// 비밀번호 찾기: 요청 → 허용 → 변경
const row = () => { vm.runInContext('sheetMemo_={}', g); return g.teacherRow_('OLD', '나교사'); }, f1 = post('forgot', { inst: 'OLD', name: '나교사', email: 'wrong@test.kr' });
ok('정보가 틀려도 응답은 같고 요청은 남지 않음', f1.ok && /^[0-9A-F]{4}-[0-9A-F]{4}$/.test(f1.code) && !row().resetState && Object.keys(f1).join() === Object.keys(post('forgot', { inst: 'OLD', name: '없는이' })).join());
const f2 = post('forgot', { inst: 'OLD', name: '나교사', email: 'B@test.kr' }), chg = (code, pw = 'my-new-pw-1', x = {}) => post('resetByCode', { inst: 'OLD', name: '나교사', code, pw, ...x });
ok('요청 접수', row().resetState === '요청'); no('허용 전 변경', chg(f2.code), /허용하지/);
ok('관리자에게만 보임', post('state', {}, a.token).state.teachers.some(x => x.resetCode === f2.code) && !/resetCode|"boss"/.test(JSON.stringify(post('state', {}, nb.token)))); no('교사가 스스로 허용', post('allowReset', { name: '나교사', code: f2.code, allow: true }, nb.token), /관리자/);
no('다른 확인번호로 허용', post('allowReset', { name: '나교사', code: f1.code, allow: true }, a.token), /확인번호/); ok('허용', post('allowReset', { name: '나교사', code: f2.code, allow: true }, a.token).ok);
post('forgot', { inst: 'OLD', name: '나교사', email: 'b@test.kr' }); ok('허용한 뒤 남이 다시 요청해도 번호 유지', row().resetCode === f2.code);
no('틀린 확인번호', chg('0000-0000'), /맞지/); no('짧은 새 비밀번호', chg(f2.code, '123'), /8자/); no('두 칸이 다름', chg(f2.code, 'my-new-pw-1', { pw2: 'x' }), /다릅니다/);
const keep = row(), stale = new Date(Date.now() - 25 * 36e5).toISOString(); g.patch_('teachers', keep._row, { resetAt: stale }); no('24시간이 지난 허용', chg(f2.code), /지났/); g.patch_('teachers', row()._row, { resetAt: new Date().toISOString() });
ok('비밀번호 변경', chg(f2.code.toLowerCase().replace('-', ' ')).ok); ok('새 비밀번호 로그인', post('login', { inst: 'OLD', id: '나교사', pw: 'my-new-pw-1' }).ok); no('확인번호 다시 쓰기', chg(f2.code), /맞지/); no('바꾸기 전 로그인은 풀림', post('state', {}, nb.token), /로그인/);
g.patch_('teachers', row()._row, { email: '' }); for (const k in cache) delete cache[k]; ok('이메일이 없는 교원은 이름만으로 요청', post('forgot', { inst: 'OLD', name: '나교사' }).ok && row().resetState === '요청'); ok('거절', post('allowReset', { name: '나교사', allow: false }, a.token).ok && !row().resetCode);
for (let i = 0; i < 6; i++) r = post('forgot', { inst: 'OLD', name: '나교사' }); no('연속 요청 잠금', r, /잠겼/); for (let i = 0; i < 9; i++) r = chg('1111-1111'); no('확인번호 연속 실패 잠금', r, /잠겼/);
for (let i = 0; i < 9; i++) r = post('superLogin', { pw: 'bad' }); no('슈퍼관리자 연속 실패 잠금', r, /잠겼/);
for (let i = 0; i < 9; i++) r = post('login', { inst: 'OLD', id: '가교사', pw: 'bad' }); no('연속 실패 잠금', r, /잠겼/);
ok('시연 데이터는 그대로', JSON.stringify(get('demo').state.applications) === JSON.stringify(d.state.applications)); ok('시연 기관 토큰 불가', !JSON.stringify(sheets.institutions.d).includes('undefined'));
// 구버전 계정과 실명 기록 이전
const mig = who => { vm.runInContext('sheetMemo_={}', g); try { return { ok: true, ...g.migrate_('OLD', who) }; } catch (e) { return { ok: false, msg: e.message }; } };
const before = JSON.stringify([sheets.teachers.d, sheets.schedules.d]);
no('공개된 시트에는 옮기지 않음', mig('하나갑'), /제한됨/); sharing.now = 'PRIVATE';
no('명단에 없는 관리자', mig('아무개'), /명단/); no('비밀번호 없는 관리자', mig('세나병'), /비밀번호/);
ok('막혔을 때 시트는 그대로', JSON.stringify([sheets.teachers.d, sheets.schedules.d]) === before);
r = mig('하나갑'); ok('이전 집계', r.teachers === 4 && r.schedules === 25 && r.applications === 2 && r.ready === 2 && r.noPw === 2 && r.weak === 1); no('두 번 옮기기', mig('하나갑'), /이미/);
const S9 = 'SAMHYEON', mineRows = sheets.teachers.d.filter(x => x[0] === S9);
ok('비밀번호는 모두 암호화', mineRows.length === 4 && mineRows.every(x => x[4] === '' || /^h1\$/.test(x[4])) && !/long-enough-1|"1234"/.test(JSON.stringify(sheets)));
let m1 = post('login', { inst: S9, id: '하나갑', pw: 'long-enough-1' }); ok('관리자 교사 로그인', m1.ok && m1.me.admin && !m1.weak);
let m2 = post('login', { inst: S9, id: 'H2@test.kr', pw: '1234' }); ok('이메일 로그인과 짧은 암호 안내', m2.ok && m2.me.name === '두리을' && !m2.me.admin && m2.weak);
no('틀린 비밀번호', post('login', { inst: S9, id: '두리을', pw: '12345' }), /맞지/); no('암호화된 옛 값으로는 로그인 불가', post('login', { inst: S9, id: '네모정', pw: 'a'.repeat(64) }), /맞지/);
no('시험 계정은 옮기지 않음', post('login', { inst: S9, id: 'test', pw: 'x' }), /맞지/);
ok('실명 기록 연결', m2.state.schedules.find(x => x.id === 'S1').teacherName === '하나갑' && m2.state.applications.filter(x => x.teacherName === '두리을').length === 2 && m2.state.teachers.find(x => x.name === '두리을').subject === '기술·가정' && m2.state.reports.length === 1 && m2.state.ideas[0].content === 'https://a.kr' && m2.state.likes.length === 1);
ok('집계는 시연과 같음', L.yearStats(m2.state, 2026).total === 470); ok('동료 메일 숨김', !JSON.stringify(m2.state).includes('h1@test.kr'));
r = post('resetPassword', { name: '세나병' }, m1.token); ok('비밀번호 없는 교원은 임시 비밀번호로', post('login', { inst: S9, id: '세나병', pw: r.temp }).ok);
r = post('saveProfile', { subject: '', email: '', oldPw: '1234', newPw: 'changed-99' }, m2.token); ok('교과가 비어도 비밀번호 변경', r.ok); ok('바꾼 비밀번호 로그인', post('login', { inst: S9, id: '두리을', pw: 'changed-99' }).ok);
ok('로그인 전에는 실명이 보이지 않음', !/하나갑|두리을|세나병|네모정/.test(JSON.stringify([get('demo'), get('institutions')])));
ok('예상 밖 오류 없음 ' + g.errs, g.errs.length === 0);
console.log('통과 ' + n + '건');
