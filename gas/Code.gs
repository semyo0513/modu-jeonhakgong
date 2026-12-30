/**
 * 모두의 전학공 — Google Apps Script 서버 (구글 시트 = DB)
 * ════════════════════════════════════════════════════════
 * 화면은 깃허브 Pages에 있고, 이 서버는 JSON만 주고받는다.
 *   GET  ?action=ping | institutions | demo
 *   POST {action, token, payload}   (Content-Type 지정 없이 text/plain)
 * 규칙 검사는 Logic.gs, 시연 데이터는 Seed.gs 에 있다. (둘 다 자동 생성 파일)
 *
 * 스크립트 속성
 *   SUPER_HASH     : 슈퍼관리자 암호(암호화). 시트 메뉴 [모두의 전학공 → 슈퍼관리자 암호 정하기]로 넣는다.
 *   ADMIN_PASSCODE : 예전 방식의 슈퍼관리자 암호(10자 이상). SUPER_HASH 가 있으면 쓰지 않는다.
 *   TOKEN_SECRET   : 로그인 토큰 서명 키. 처음 실행할 때 자동으로 만든다.
 */
var CONFIG = {
  DEMO_CODE: 'DEMO',               // 시연 데이터 기관코드. 이 기관은 읽기만 된다.
  TOKEN_HOURS: 12,
  CACHE_SEC: 60,                   // 시트를 직접 고치면 이 시간 안에 화면에 반영된다.
  HASH_ROUNDS: 300,
  RESET_HOURS: 24,                 // 비밀번호 찾기를 허용한 뒤 바꿀 수 있는 시간
  MAX_FAIL: 8, FAIL_LOCK_SEC: 600,
  MAX_FILE: 8 * 1024 * 1024,
  FILE_EXT: ['pdf', 'hwp', 'hwpx', 'docx', 'pptx', 'xlsx', 'png', 'jpg', 'jpeg'],
  DEFAULT_FOLDER: '모두의전학공_자료실'
};

/** 시트별 열. 이미 있는 시트에는 빠진 열만 뒤에 덧붙인다(기존 자료 유지). */
var SCHEMA = {
  institutions: ['code', 'name', 'email', 'pw', 'createdAt', 'status'],
  teachers: ['instCode', 'name', 'subject', 'email', 'pw', 'isAdmin', 'isInstAdmin', 'createdAt', 'groupId', 'status', 'resetState', 'resetCode', 'resetAt'],
  groups: ['instCode', 'id', 'name', 'icon', 'theme', 'explore', 'deepen'],
  schedules: ['id', 'instCode', 'subject', 'date', 'period', 'capacity', 'topic', 'desc', 'teacherName', 'createdByAdmin', 'status', 'planFileName', 'planFileUrl', 'createdAt', 'kind', 'eventTitle', 'coreQuestion', 'verify', 'aiLight', 'external', 'dayCount', 'dayOuter'],
  applications: ['id', 'scheduleId', 'instCode', 'teacherName', 'appliedAt', 'attended'],
  reports: ['id', 'scheduleId', 'instCode', 'teacherName', 'title', 'content', 'fileName', 'fileUrl', 'createdAt', 'understand', 'encourage', 'challenge'],
  ideas: ['id', 'instCode', 'teacherName', 'title', 'content', 'tags', 'fileName', 'fileUrl', 'likesCount', 'createdAt'],
  likes: ['id', 'ideaId', 'instCode', 'teacherName', 'createdAt'],
  comments: ['id', 'ideaId', 'instCode', 'teacherName', 'content', 'createdAt'],
  settings: ['key', 'score', 'desc', 'instCode'],
  levels: ['level', 'name', 'icon', 'minScore', 'color', 'desc', 'instCode'],
  goals: ['instCode', 'id', 'type', 'label', 'base', 'target', 'check', 'auto'],
  config: ['instCode', 'schoolName', 'driveFolderId', 'driveFolderUrl', 'dbType', 'firebaseConfig', 'updatedAt'],
  log: ['time', 'action', 'instCode', 'result']
};
var STATE_TABLES = ['teachers', 'groups', 'schedules', 'applications', 'reports', 'ideas', 'likes', 'comments', 'settings', 'levels', 'goals'];
var NUM = { capacity: 1, external: 1, dayCount: 1, dayOuter: 1, score: 1, minScore: 1, level: 1 };
var BOOL = { attended: 1, createdByAdmin: 1, isAdmin: 1, isInstAdmin: 1 };

/** 요청표: 여기에 없는 이름은 Logic.gs의 규칙으로 넘어간다(로그인 필요). */
var ROUTES = {
  ping: { get: true, fn: function () { return { time: new Date().toISOString(), seed: SEED.version }; } },
  institutions: { get: true, fn: listInstitutions_ },
  demo: { get: true, fn: demoState_ },
  login: { fn: login_ },
  registerTeacher: { fn: registerTeacher_ },
  forgot: { fn: forgot_ },
  resetByCode: { fn: resetByCode_ },
  superLogin: { fn: superLogin_ },
  superHome: { auth: true, sup: true, fn: superHome_ },
  superEnter: { auth: true, sup: true, fn: superEnter_ },
  superSchool: { auth: true, sup: true, fn: superSchool_ },
  registerInstitution: { auth: true, sup: true, fn: registerInstitution_ },
  setTeacherAdmin: { auth: true, sup: true, fn: setTeacherAdmin_ },
  allowReset: { auth: true, admin: true, fn: allowReset_ },
  state: { auth: true, fn: function (p, me) { return { state: publicState_(me.inst, me) }; } },
  uploadFile: { auth: true, fn: uploadFile_ },
  saveProfile: { auth: true, fn: saveProfile_ },
  saveConfig: { auth: true, admin: true, fn: saveConfig_ },
  resetPassword: { auth: true, admin: true, fn: resetPassword_ }
};

function doGet(e) { return respond_('GET', e && e.parameter || {}); }
function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, msg: '요청 형식이 올바르지 않습니다.' }); }
  return respond_('POST', body || {});
}

function respond_(method, req) {
  var action = String(req.action || ''), inst = '';
  try {
    var route = Object.prototype.hasOwnProperty.call(ROUTES, action) ? ROUTES[action] : null;
    if (method === 'GET' && !(route && route.get)) throw userError_('지원하지 않는 주소입니다. 웹앱은 깃허브 주소로 접속해 주세요.');
    var me = null;
    if (!route || route.auth) {
      me = readToken_(req.token); inst = me.inst;
      if (route && route.sup && !me.super) throw userError_('슈퍼관리자만 할 수 있습니다.');
      if (!me.inst && !(route && route.sup)) throw userError_('학교를 먼저 골라 주세요.'); // 학교에 들어가기 전의 슈퍼관리자
      if (route && route.admin && !me.admin) throw userError_('관리자만 할 수 있습니다.');
    }
    var data = route ? route.fn(req.payload || {}, me) : mutate_(action, req.payload || {}, me);
    data.ok = true;
    if (action === 'login' || (method === 'POST' && action !== 'state')) log_(action, inst || data.inst || '', me && me.super ? 'ok(super)' : 'ok');
    return json_(data);
  } catch (err) {
    if (!err.user) console.error(action + ': ' + (err.stack || err));
    return json_({ ok: false, auth: !!err.auth, msg: err.user ? err.message : '서버에서 문제가 생겼습니다. 잠시 뒤 다시 해 주세요.' });
  }
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function userError_(msg, auth) { var e = new Error(msg); e.user = true; e.auth = !!auth; return e; }

/* ═════════ 시트 입출력 ═════════ */
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

/** 시트와 열 이름 → {sheet, heads}. 없으면 만들고, 빠진 열은 덧붙인다. */
var sheetMemo_ = {};
function table_(name) {
  if (sheetMemo_[name]) return sheetMemo_[name];
  var sh = ss_().getSheetByName(name) || ss_().insertSheet(name);
  var last = sh.getLastColumn();
  var heads = last ? sh.getRange(1, 1, 1, last).getValues()[0].map(String) : [];
  var miss = SCHEMA[name].filter(function (h) { return heads.indexOf(h) < 0; });
  if (miss.length) {
    var need = heads.length + miss.length;
    if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
    sh.getRange(1, heads.length + 1, 1, miss.length).setValues([miss]).setFontWeight('bold').setBackground('#1f5c43').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    heads = heads.concat(miss);
  }
  return (sheetMemo_[name] = { sheet: sh, heads: heads });
}
/** 모든 행을 객체로 읽는다. _row = 시트 행 번호 */
function rows_(name) {
  var t = table_(name), n = t.sheet.getLastRow();
  if (n < 2) return [];
  return t.sheet.getRange(2, 1, n - 1, t.heads.length).getValues().map(function (v, i) {
    var o = { _row: i + 2 };
    t.heads.forEach(function (h, c) { o[h] = fromCell_(h, v[c]); });
    return o;
  });
}
function fromCell_(h, v) {
  if (BOOL[h]) return v === true || v === 'TRUE' || v === 'true' || v === 'Y' || v === '출석';
  if (NUM[h]) return Number(v) || 0;
  if (v instanceof Date) return h === 'date' ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : v.toISOString();
  return String(v === null || v === undefined ? '' : v);
}
/** 수식으로 읽힐 글자는 앞에 '를 붙여 글자로 저장한다. */
function toCell_(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string' && /^[=+\-@']/.test(v)) return "'" + v;
  return v;
}
function append_(name, objs) {
  if (!objs.length) return;
  var t = table_(name), start = t.sheet.getLastRow() + 1, need = start + objs.length - 1;
  if (t.sheet.getMaxRows() < need) t.sheet.insertRowsAfter(t.sheet.getMaxRows(), need - t.sheet.getMaxRows());
  var rg = t.sheet.getRange(start, 1, objs.length, t.heads.length);
  rg.setNumberFormat('@'); // 날짜·교시가 멋대로 바뀌지 않게 글자로 둔다
  rg.setValues(objs.map(function (o) { return t.heads.map(function (h) { return toCell_(o[h]); }); }));
}
function patch_(name, row, obj) {
  var t = table_(name);
  var rg = t.sheet.getRange(row, 1, 1, t.heads.length), cur = rg.getValues()[0];
  rg.setValues([t.heads.map(function (h, c) { return Object.prototype.hasOwnProperty.call(obj, h) ? toCell_(obj[h]) : (typeof cur[c] === 'string' ? toCell_(cur[c]) : cur[c]); })]);
}
/** 조건에 맞는 행을 지운다. 남길 행을 한 번에 다시 쓴다. */
function remove_(name, test) {
  var t = table_(name), all = rows_(name);
  var hit = all.filter(test);
  if (!hit.length) return;
  if (hit.length <= 5) { hit.map(function (r) { return r._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { t.sheet.deleteRow(n); }); return; }
  var keep = all.filter(function (r) { return !test(r); });
  t.sheet.getRange(2, 1, all.length, t.heads.length).clearContent();
  append_(name, keep);
}
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw userError_('지금 저장 요청이 많습니다. 잠시 뒤 다시 해 주세요.');
  try { var r = fn(); SpreadsheetApp.flush(); return r; } finally { lock.releaseLock(); }
}
function log_(action, inst, result) {
  try { table_('log').sheet.appendRow([new Date().toISOString(), action, inst, result]); } catch (e) { /* 기록 실패는 무시 */ }
}

/* ═════════ 기관별 상태 읽기 ═════════ */
function sameInst_(a, b) { return String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase(); }

function loadState_(inst) {
  var st = {};
  STATE_TABLES.forEach(function (n) {
    st[n] = rows_(n).filter(function (r) { return sameInst_(r.instCode, inst); });
  });
  // 배점·등급·분과가 아직 없는 기관은 기본값으로 시작한다.
  if (!st.settings.length) st.settings = SEED.settings;
  if (!st.levels.length) st.levels = SEED.levels;
  if (!st.groups.length) st.groups = SEED.groups;
  st.levels.sort(function (a, b) { return a.minScore - b.minScore; });
  st.schedules.forEach(function (s) { if (!s.kind) s.kind = '수업나눔'; });
  st.teachers.forEach(function (t) { if (!t.status) t.status = '승인'; });
  return st;
}
/** 화면으로 보내도 되는 값만 고른다. 암호는 어떤 경우에도 보내지 않는다. */
function publicState_(inst, me) {
  var key = 'st_' + inst, cache = CacheService.getScriptCache(), st = null, hit = cache.get(key);
  if (hit) st = JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(hit), 'application/x-gzip')).getDataAsString('UTF-8'));
  if (!st) {
    st = loadState_(inst);
    STATE_TABLES.forEach(function (n) {
      st[n] = st[n].map(function (r) {
        var o = {}; if (n === 'teachers') o.boss = !!(r.isAdmin || r.isInstAdmin);
        for (var k in r) if (['_row', 'instCode', 'pw', 'isAdmin', 'isInstAdmin', 'likesCount'].indexOf(k) < 0) o[k] = r[k];
        return o;
      });
    });
    var info = instInfo_(inst);
    st.inst = { code: inst, name: info.name, driveUrl: info.driveUrl };
    try {
      var z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(st), 'application/json')).getBytes());
      if (z.length < 95000) cache.put(key, z, CONFIG.CACHE_SEC);
    } catch (e) { /* 캐시는 없어도 된다 */ }
  }
  if (!(me && me.admin)) {
    st.teachers = st.teachers.filter(function (t) { return t.status === '승인' || (me && t.name === me.name); })
      .map(function (t) { if (!me || t.name !== me.name) delete t.email; ['boss', 'resetState', 'resetCode', 'resetAt'].forEach(function (k) { delete t[k]; }); return t; });
  }
  return st;
}
function dropCache_(inst) { CacheService.getScriptCache().remove('st_' + inst); }

function instInfo_(inst) {
  var i = rows_('institutions').filter(function (r) { return sameInst_(r.code, inst); })[0] || {};
  var c = rows_('config').filter(function (r) { return sameInst_(r.instCode, inst); })[0] || {};
  return { name: c.schoolName || i.name || '', driveUrl: c.driveFolderUrl || '', folderId: c.driveFolderId || '' };
}
function listInstitutions_() {
  return {
    institutions: rows_('institutions').filter(function (r) { return r.code && r.status !== '중지' && !sameInst_(r.code, CONFIG.DEMO_CODE); })
      .map(function (r) { return { code: r.code.toUpperCase(), name: r.name }; }),
    superReady: !!superKey_()
  };
}

/* ═════════ 저장 ═════════ */
function mutate_(action, payload, me) {
  if (sameInst_(me.inst, CONFIG.DEMO_CODE)) throw userError_('시연 데이터는 고칠 수 없습니다.');
  return withLock_(function () {
    var st = loadState_(me.inst), n = 0, now = new Date();
    var ctx = {
      now: now.toISOString(), today: Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd'),
      id: function (p) { return p + '_' + Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMddHHmmss') + '_' + Utilities.getUuid().slice(0, 6) + (n++ || ''); }
    };
    var res = Logic.plan(st, action, payload, me, ctx);
    if (action === 'joinGroup' && !rows_('groups').some(function (g) { return sameInst_(g.instCode, me.inst); })) append_('groups', stamp_(SEED.groups, me.inst));
    var dels = {};
    res.ops.forEach(function (o) {
      if (o.op === 'add') append_(o.table, stamp_([o.row], me.inst));
      if (o.op === 'set') {
        var hit = st[o.table].filter(function (r) { return r[o.key || 'id'] === o.id; })[0];
        patch_(o.table, hit._row, o.patch);
      }
      if (o.op === 'del') (dels[o.table] = dels[o.table] || {})[o.id] = 1;
      if (o.op === 'replace') {
        remove_(o.table, function (r) { return sameInst_(r.instCode, me.inst); });
        append_(o.table, stamp_(o.rows, me.inst));
      }
    });
    Object.keys(dels).forEach(function (t) { remove_(t, function (r) { return dels[t][r.id] && sameInst_(r.instCode, me.inst); }); });
    dropCache_(me.inst);
    return { msg: res.msg, state: publicState_(me.inst, me) };
  });
}
function stamp_(list, inst) {
  return list.map(function (r) { var o = {}; for (var k in r) if (k !== '_row') o[k] = r[k]; o.instCode = inst; return o; });
}

/* ═════════ 시연 데이터 ═════════ */
/** 로그인 없이 보는 시연 화면. 시연 데이터가 없거나 판이 바뀌면 시트에 새로 넣는다. */
function demoState_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SEED_VERSION') !== SEED.version) {
    withLock_(function () {
      if (props.getProperty('SEED_VERSION') === SEED.version) return;
      seedDemo_();
      props.setProperty('SEED_VERSION', SEED.version);
    });
  }
  var st = publicState_(CONFIG.DEMO_CODE, null);
  st.demo = SEED.demo;
  return { state: st };
}
function seedDemo_() {
  var D = CONFIG.DEMO_CODE, now = new Date().toISOString();
  STATE_TABLES.forEach(function (n) {
    remove_(n, function (r) { return sameInst_(r.instCode, D); });
    append_(n, stamp_(SEED[n], D));
  });
  remove_('institutions', function (r) { return sameInst_(r.code, D); });
  append_('institutions', [{ code: D, name: SEED.inst.name, createdAt: now }]); // 암호가 없어 로그인할 수 없다
  dropCache_(D);
}
/** 편집기에서 한 번 실행하면 시트·열과 시연 데이터를 새로 만든다. (선택) */
function setup() {
  Object.keys(SCHEMA).forEach(table_);
  secret_();
  withLock_(seedDemo_);
  PropertiesService.getScriptProperties().setProperty('SEED_VERSION', SEED.version);
}

/* ═════════ 인증 ═════════ */
function passcode_() { var p = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSCODE') || ''; return p.length >= 10 ? p : ''; }
function secret_() {
  var props = PropertiesService.getScriptProperties(), s = props.getProperty('TOKEN_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('TOKEN_SECRET', s); }
  return s;
}
function b64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function sign_(text) { return b64_(Utilities.computeHmacSha256Signature(text, secret_(), Utilities.Charset.UTF_8)); }
function makeToken_(me) {
  me.exp = Date.now() + CONFIG.TOKEN_HOURS * 36e5;
  var body = b64_(Utilities.newBlob(JSON.stringify(me)).getBytes());
  return body + '.' + sign_(body);
}
function readToken_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 2 || sign_(p[0]) !== p[1]) throw userError_('다시 로그인해 주세요.', true);
  var me = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p[0])).getDataAsString('UTF-8'));
  if (!(me.exp > Date.now())) throw userError_('로그인 시간이 지났습니다. 다시 로그인해 주세요.', true);
  // 중지되거나 암호가 바뀐 계정은 바로 막는다.
  var row = account_(me.inst, me.id);
  if (!row || row.ver !== me.ver) throw userError_('다시 로그인해 주세요.', true);
  return { inst: me.inst, name: row.name, admin: row.admin, id: me.id, super: me.id === '@super' };
}
function hash_(pw, salt) {
  var h = salt + '|' + pw + '|' + secret_();
  for (var i = 0; i < CONFIG.HASH_ROUNDS; i++) h = b64_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8));
  return 'h1$' + salt + '$' + h;
}
function newHash_(pw) { return hash_(pw, Utilities.getUuid().slice(0, 8)); }
function checkPw_(stored, pw) {
  if (!stored) return false;
  if (stored.indexOf('h1$') === 0) return hash_(pw, stored.split('$')[1]) === stored;
  return stored === pw; // 옛 앱의 평문 암호. 로그인에 성공하면 바로 암호화해 바꾼다.
}
function needPw_(pw) {
  var s = String(pw || '');
  if (s.length < 8 || s.length > 64) throw userError_('비밀번호는 8자 이상으로 정해 주세요.');
  return s;
}
/** id: '@관리자' 는 기관 관리자, 그 밖에는 교사 이름 */
function account_(inst, id) {
  if (id === '@super') { var k = superKey_(); return k ? { table: '', row: null, name: '슈퍼관리자', admin: true, pw: k, ver: ver_(k), ok: true } : null; }
  var i = rows_('institutions').filter(function (r) { return sameInst_(r.code, inst); })[0];
  if (i && i.status === '중지') return null; // 중지한 학교는 로그인한 사람도 바로 막힌다
  if (id === '@admin') {
    return i && i.pw ? { table: 'institutions', row: i, name: '운영 담당자', admin: true, pw: i.pw, ver: ver_(i.pw), ok: true } : null;
  }
  var t = rows_('teachers').filter(function (r) { return sameInst_(r.instCode, inst) && r.name === id; })[0];
  if (!t || !t.pw || (t.status && t.status === '중지')) return null;
  return { table: 'teachers', row: t, name: t.name, admin: t.isAdmin || t.isInstAdmin, pw: t.pw, ver: ver_(t.pw), ok: !t.status || t.status === '승인' };
}
function ver_(pw) { return sign_('v|' + pw).slice(0, 10); }

function login_(p) {
  var inst = String(p.inst || '').trim().toUpperCase(), who = String(p.id || '').trim();
  if (who === '@super') throw userError_('입력한 정보가 맞지 않습니다.');
  if (!inst || !who || !p.pw) throw userError_('학교, 이름(또는 관리자 이메일), 비밀번호를 모두 입력해 주세요.');
  if (sameInst_(inst, CONFIG.DEMO_CODE)) throw userError_('시연 화면은 첫 화면의 둘러보기 버튼으로 들어가 주세요.');
  var cache = CacheService.getScriptCache(), key = 'f_' + sign_(inst + '|' + who).slice(0, 30), fails = Number(cache.get(key) || 0);
  if (fails >= CONFIG.MAX_FAIL) throw userError_('여러 번 틀려 잠시 잠겼습니다. 10분 뒤 다시 해 주세요.');
  var id = who;
  if (who.indexOf('@') > 0) {
    var ins = rows_('institutions').filter(function (r) { return sameInst_(r.code, inst); })[0];
    id = ins && ins.pw && ins.email.toLowerCase() === who.toLowerCase() ? '@admin' : '';
    if (!id) { // 교사도 이메일로 로그인할 수 있다. 같은 이메일이 둘이면 이름으로만 받는다.
      var same = rows_('teachers').filter(function (r) { return sameInst_(r.instCode, inst) && r.email.toLowerCase() === who.toLowerCase(); });
      if (same.length === 1) id = same[0].name;
    }
  }
  var a = id ? account_(inst, id) : null;
  if (!a || !checkPw_(a.pw, String(p.pw))) {
    cache.put(key, String(fails + 1), CONFIG.FAIL_LOCK_SEC);
    throw userError_('입력한 정보가 맞지 않습니다.');
  }
  if (!a.ok) throw userError_('아직 관리자 승인을 기다리는 계정입니다.');
  if (a.pw.indexOf('h1$') !== 0) {
    var h = newHash_(String(p.pw));
    withLock_(function () { patch_(a.table, a.row._row, { pw: h }); });
    a.ver = ver_(h);
  }
  cache.remove(key);
  var me = { inst: inst, name: a.name, admin: a.admin };
  return { inst: inst, token: makeToken_({ inst: inst, id: id, ver: a.ver }), me: me, weak: String(p.pw).length < 8, state: publicState_(inst, me) };
}
function registerTeacher_(p) {
  var inst = String(p.inst || '').trim().toUpperCase();
  var name = clean_(p.name, 20, '이름'), pw = needPw_(p.pw);
  if (/@/.test(name)) throw userError_('이름에는 @를 쓸 수 없습니다.');
  if (sameInst_(inst, CONFIG.DEMO_CODE) || !rows_('institutions').some(function (r) { return sameInst_(r.code, inst); })) throw userError_('학교를 골라 주세요.');
  var h = newHash_(pw);
  return withLock_(function () {
    if (rows_('teachers').some(function (t) { return sameInst_(t.instCode, inst) && t.name === name; })) throw userError_('이미 등록된 이름입니다. 이름이 같으면 뒤에 A, B를 붙여 주세요.');
    append_('teachers', [{ instCode: inst, name: name, subject: clean_(p.subject, 20, '교과'), email: email_(p.email), pw: h, isAdmin: false, isInstAdmin: false, createdAt: new Date().toISOString(), groupId: '', status: '대기' }]);
    dropCache_(inst);
    return { inst: inst, msg: '가입을 신청했습니다. 학교 관리자가 승인하면 로그인할 수 있습니다.' };
  });
}
function registerInstitution_(p) {
  var code = String(p.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{2,20}$/.test(code)) throw userError_('기관코드는 영문과 숫자 2~20자로 정해 주세요.');
  var h = newHash_(needPw_(p.pw)), name = clean_(p.name, 40, '기관명'), mail = email_(p.email);
  return withLock_(function () {
    if (rows_('institutions').some(function (r) { return sameInst_(r.code, code); })) throw userError_('이미 있는 기관코드입니다.');
    if (code === MIGRATE.CODE) throw userError_('이 기관코드는 구버전 이전에 쓰는 코드입니다. 다른 코드를 정해 주세요.');
    append_('institutions', [{ code: code, name: name, email: mail, pw: h, createdAt: new Date().toISOString() }]);
    return { inst: code, msg: Logic.josa(name, '을', '를') + ' 등록했습니다. 관리자 이메일로 로그인할 수 있습니다.' };
  });
}
function saveProfile_(p, me) {
  var a = account_(me.inst, me.id);
  if (!a.table) throw userError_('슈퍼관리자 암호는 시트 메뉴에서 바꿔 주세요.');
  if (!checkPw_(a.pw, String(p.oldPw || ''))) throw userError_('현재 비밀번호가 맞지 않습니다.');
  var patch = {};
  if (a.table === 'teachers') { patch.subject = p.subject ? clean_(p.subject, 20, '교과') : ''; patch.email = p.email ? email_(p.email) : ''; }
  if (p.newPw) patch.pw = newHash_(needPw_(p.newPw));
  return withLock_(function () {
    patch_(a.table, a.row._row, patch);
    dropCache_(me.inst);
    var out = { msg: '내 정보를 저장했습니다.', state: publicState_(me.inst, me) };
    if (patch.pw) out.token = makeToken_({ inst: me.inst, id: me.id, ver: ver_(patch.pw) });
    return out;
  });
}
/** 관리자가 교사의 임시 비밀번호를 만든다. 화면에 한 번만 보여 준다. */
function resetPassword_(p, me) {
  var temp = Utilities.getUuid().replace(/-/g, '').slice(0, 10), h = newHash_(temp);
  return withLock_(function () {
    var t = rows_('teachers').filter(function (r) { return sameInst_(r.instCode, me.inst) && r.name === String(p.name || ''); })[0];
    if (!t) throw userError_('교사를 찾을 수 없습니다.');
    patch_('teachers', t._row, { pw: h, resetState: '', resetCode: '', resetAt: '' });
    dropCache_(me.inst);
    return { temp: temp, msg: t.name + ' 선생님의 임시 비밀번호를 만들었습니다.' };
  });
}

/* ═════════ 비밀번호 찾기: 요청 → 관리자 허용 → 본인이 바꾸기 ═════════ */
function hit_(key, max) {
  var c = CacheService.getScriptCache(), n = Number(c.get(key) || 0);
  if (n >= max) throw userError_('여러 번 시도해 잠시 잠겼습니다. 10분 뒤 다시 해 주세요.');
  c.put(key, String(n + 1), CONFIG.FAIL_LOCK_SEC);
}
function teacherRow_(inst, name) { return rows_('teachers').filter(function (r) { return sameInst_(r.instCode, inst) && r.name === name; })[0]; }
function resetOpen_(t) { return t.resetState === '허용' && Date.now() - Date.parse(t.resetAt) < CONFIG.RESET_HOURS * 36e5; }
/** 등록된 정보와 맞는지는 알려 주지 않는다. 맞지 않으면 요청이 관리자에게 가지 않을 뿐이다. */
function forgot_(p) {
  var inst = String(p.inst || '').trim().toUpperCase(), name = clean_(p.name, 20, '이름'), mail = String(p.email || '').trim().toLowerCase();
  if (!inst || sameInst_(inst, CONFIG.DEMO_CODE)) throw userError_('학교를 골라 주세요.');
  hit_('q_' + sign_(inst + '|' + name).slice(0, 30), 5); hit_('q_' + sign_(inst).slice(0, 30), 60);
  var raw = Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase(), code = raw.slice(0, 4) + '-' + raw.slice(4);
  withLock_(function () {
    var t = teacherRow_(inst, name);
    if (!t || t.status === '대기' || t.status === '중지' || resetOpen_(t)) return;
    if (t.email && t.email.toLowerCase() !== mail) return;
    patch_('teachers', t._row, { resetState: '요청', resetCode: code, resetAt: new Date().toISOString() });
    dropCache_(inst);
  });
  return { inst: inst, code: code, msg: '비밀번호 찾기를 요청했습니다.' };
}
function allowReset_(p, me) {
  return withLock_(function () {
    var t = teacherRow_(me.inst, String(p.name || ''));
    if (!t || !t.resetState) throw userError_('비밀번호 찾기 요청이 없습니다. 새로고침해 주세요.');
    if (p.allow && String(p.code || '') !== t.resetCode) throw userError_('그 사이 새 요청이 들어왔습니다. 확인번호를 다시 봐 주세요.');
    patch_('teachers', t._row, p.allow ? { resetState: '허용', resetAt: new Date().toISOString() } : { resetState: '', resetCode: '', resetAt: '' });
    dropCache_(me.inst);
    return { msg: p.allow ? t.name + ' 선생님이 ' + CONFIG.RESET_HOURS + '시간 안에 비밀번호를 바꿀 수 있습니다.' : '요청을 지웠습니다.', state: publicState_(me.inst, me) };
  });
}
function resetByCode_(p) {
  var inst = String(p.inst || '').trim().toUpperCase(), name = String(p.name || '').trim(), code = String(p.code || '').replace(/[^0-9a-z]/gi, '').toUpperCase(), pw = needPw_(p.pw);
  if (p.pw2 !== undefined && p.pw2 !== p.pw) throw userError_('새 비밀번호 두 칸이 서로 다릅니다.');
  var key = 'c_' + sign_(inst + '|' + name).slice(0, 30), t = teacherRow_(inst, name);
  if (!code || !t || !t.resetCode || t.resetCode.replace('-', '') !== code) { hit_(key, CONFIG.MAX_FAIL); throw userError_('입력한 정보가 맞지 않습니다. 이름과 확인번호를 다시 봐 주세요.'); }
  if (t.resetState === '요청') throw userError_('아직 관리자가 허용하지 않았습니다. 관리자에게 확인번호를 알려 주세요.');
  if (!resetOpen_(t)) throw userError_('허용된 시간이 지났습니다. 비밀번호 찾기를 다시 요청해 주세요.');
  var h = newHash_(pw);
  withLock_(function () {
    var now = teacherRow_(inst, name);
    if (!now || now.resetCode !== t.resetCode || now.resetState !== '허용') throw userError_('이미 쓴 확인번호입니다.');
    patch_('teachers', now._row, { pw: h, resetState: '', resetCode: '', resetAt: '' });
    dropCache_(inst);
  });
  CacheService.getScriptCache().remove('f_' + sign_(inst + '|' + name).slice(0, 30));
  return { inst: inst, msg: '비밀번호를 바꿨습니다. 새 비밀번호로 로그인해 주세요.' };
}

/* ═════════ 슈퍼관리자: 모든 학교를 관리한다 ═════════ */
function superKey_() { return PropertiesService.getScriptProperties().getProperty('SUPER_HASH') || passcode_(); }
function superLogin_(p) {
  var k = superKey_();
  if (!k) throw userError_('슈퍼관리자 암호가 아직 없습니다. 시트 메뉴 [모두의 전학공 → 슈퍼관리자 암호 정하기]에서 먼저 정해 주세요.');
  var cache = CacheService.getScriptCache(), n = Number(cache.get('f_super') || 0);
  if (n >= CONFIG.MAX_FAIL) throw userError_('여러 번 틀려 잠시 잠겼습니다. 10분 뒤 다시 해 주세요.');
  if (!checkPw_(k, String(p.pw || ''))) { cache.put('f_super', String(n + 1), CONFIG.FAIL_LOCK_SEC); throw userError_('슈퍼관리자 암호가 맞지 않습니다.'); }
  cache.remove('f_super');
  var out = superHome_();
  out.me = { inst: '', name: '슈퍼관리자', admin: true, super: true };
  out.token = makeToken_({ inst: '', id: '@super', ver: ver_(k) });
  return out;
}
function superHome_() {
  var teachers = rows_('teachers'), schedules = rows_('schedules');
  var schools = rows_('institutions').filter(function (r) { return r.code && !sameInst_(r.code, CONFIG.DEMO_CODE); }).map(function (r) {
    var ts = teachers.filter(function (t) { return sameInst_(t.instCode, r.code); });
    return {
      code: r.code.toUpperCase(), name: instInfo_(r.code).name, status: r.status || '운영', teachers: ts.length,
      waiting: ts.filter(function (t) { return t.status === '대기'; }).length, resets: ts.filter(function (t) { return t.resetState === '요청'; }).length,
      schedules: schedules.filter(function (s) { return sameInst_(s.instCode, r.code); }).length,
      bosses: ts.filter(function (t) { return t.isAdmin || t.isInstAdmin; }).map(function (t) { return t.name; }), mail: r.pw ? r.email : ''
    };
  });
  return { schools: schools, logs: recentLog_(30) };
}
function recentLog_(n) {
  var t = table_('log'), last = t.sheet.getLastRow(); if (last < 2) return [];
  var from = Math.max(2, last - n + 1);
  return t.sheet.getRange(from, 1, last - from + 1, 4).getValues().reverse().map(function (r) { return { time: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), action: String(r[1]), inst: String(r[2]), result: String(r[3]) }; });
}
function schoolRow_(code) {
  var r = !sameInst_(code, CONFIG.DEMO_CODE) && rows_('institutions').filter(function (x) { return x.code && sameInst_(x.code, code); })[0];
  if (!r) throw userError_('학교를 찾을 수 없습니다.');
  return r;
}
/** 학교에 관리자로 들어간다. 학교 자료만 담긴 새 토큰을 준다. */
function superEnter_(p) {
  var code = schoolRow_(p.code).code.toUpperCase(), me = { inst: code, name: '슈퍼관리자', admin: true, super: true };
  return { inst: code, me: me, token: makeToken_({ inst: code, id: '@super', ver: ver_(superKey_()) }), state: publicState_(code, me) };
}
function superSchool_(p) {
  if (['운영', '중지'].indexOf(p.status) < 0) throw userError_('상태 값을 확인해 주세요.');
  withLock_(function () { var r = schoolRow_(p.code); patch_('institutions', r._row, { status: p.status }); dropCache_(r.code.toUpperCase()); });
  var out = superHome_(); out.msg = p.status === '중지' ? '학교를 중지했습니다. 자료는 그대로 있고, 로그인만 막힙니다.' : '학교를 다시 열었습니다.'; return out;
}
function setTeacherAdmin_(p, me) {
  if (!me.inst) throw userError_('학교를 먼저 골라 주세요.');
  return withLock_(function () {
    var t = teacherRow_(me.inst, String(p.name || '')); if (!t) throw userError_('교사를 찾을 수 없습니다.');
    patch_('teachers', t._row, { isAdmin: !!p.admin, isInstAdmin: false }); dropCache_(me.inst);
    return { msg: t.name + ' 선생님을 관리자' + (p.admin ? '로 정했습니다.' : '에서 뺐습니다.'), state: publicState_(me.inst, me) };
  });
}

function saveConfig_(p, me) {
  var name = clean_(p.schoolName, 40, '학교명'), raw = String(p.driveUrl || '').trim(), id = '';
  if (raw) {
    var m = raw.match(/folders\/([\w-]{10,})/) || raw.match(/^([\w-]{10,})$/);
    if (!m) throw userError_('드라이브 폴더 주소를 확인해 주세요.');
    id = m[1];
    try { DriveApp.getFolderById(id).getName(); } catch (e) { throw userError_('이 폴더를 열 수 없습니다. 웹앱을 배포한 계정에 편집 권한을 주세요.'); }
  }
  return withLock_(function () {
    var row = { instCode: me.inst, schoolName: name, driveFolderId: id, driveFolderUrl: id ? 'https://drive.google.com/drive/folders/' + id : '', dbType: 'sheets', updatedAt: new Date().toISOString() };
    var c = rows_('config').filter(function (r) { return sameInst_(r.instCode, me.inst); })[0];
    if (c) patch_('config', c._row, row); else append_('config', [row]);
    dropCache_(me.inst);
    return { msg: '학교 설정을 저장했습니다.', state: publicState_(me.inst, me) };
  });
}
function uploadFile_(p, me) {
  if (sameInst_(me.inst, CONFIG.DEMO_CODE)) throw userError_('시연 화면에서는 파일을 올릴 수 없습니다.');
  var name = String(p.name || '').replace(/[\\\/:*?"<>|\u0000-\u001f]/g, '_').slice(-100), ext = (name.split('.').pop() || '').toLowerCase();
  if (CONFIG.FILE_EXT.indexOf(ext) < 0) throw userError_('올릴 수 없는 파일 형식입니다. (' + CONFIG.FILE_EXT.join(', ') + ')');
  var b64 = String(p.base64 || '');
  if (!b64 || b64.length * 0.75 > CONFIG.MAX_FILE) throw userError_('파일은 8MB까지 올릴 수 있습니다.');
  var info = instInfo_(me.inst), folder;
  try { folder = info.folderId && DriveApp.getFolderById(info.folderId); } catch (e) { folder = null; }
  if (!folder) { var it = DriveApp.getFoldersByName(CONFIG.DEFAULT_FOLDER); folder = it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.DEFAULT_FOLDER); }
  var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(b64), 'application/octet-stream', name));
  try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* 도메인 정책으로 막힌 경우 */ }
  return { fileName: name, fileUrl: f.getUrl() };
}
function clean_(v, max, label) {
  var s = String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim();
  if (!s) throw userError_(Logic.josa(label, '을', '를') + ' 입력해 주세요.');
  if (s.length > max) throw userError_(Logic.josa(label, '은', '는') + ' ' + max + '자까지 쓸 수 있습니다.');
  return s;
}
function email_(v) {
  var s = String(v || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.length > 80) throw userError_('이메일을 확인해 주세요.');
  return s;
}
