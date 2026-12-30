/**
 * 구버전 웹앱(전학공 레벨업 ver5)의 계정과 실명 기록을 이 시트의 학교 계정으로 옮긴다. 한 번만 쓴다.
 *   시트 메뉴 [모두의 전학공 → 구버전 계정과 기록 옮기기]
 *
 * - 비밀번호는 여기서 읽자마자 암호화해 저장하고, 화면이나 기록에 남기지 않는다.
 * - 이 시트가 '제한됨' 공유일 때만 옮긴다.
 * - 구버전 시트는 읽기만 한다. 주소는 저장소에 올리지 않는 Local.gs 의 OLD_SHEET_ID 에 둔다.
 */
var MIGRATE = { CODE: 'SAMHYEON', NAME: '삼현여자중학교', SKIP: ['test', '참관'] };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('모두의 전학공').addItem('슈퍼관리자 암호 정하기', 'superMenu').addItem('구버전 계정과 기록 옮기기', 'migrateMenu').addToUi();
}

/** 슈퍼관리자 암호를 정하거나 바꾼다. 암호화해 저장하므로 나중에 볼 수는 없다. 바꾸면 로그인해 있던 슈퍼관리자는 풀린다. */
function superMenu() {
  var ui = SpreadsheetApp.getUi(), title = '슈퍼관리자 암호 정하기';
  try {
    if (!isPrivate_(DriveApp.getFileById(ss_().getId()))) throw userError_('시트 공유가 ‘제한됨’이 아닙니다. 오른쪽 위 [공유]에서 먼저 바꿔 주세요.');
    var ask = ui.prompt(title, '모든 학교를 관리하는 암호입니다. 10자 이상으로 정하고 다른 곳에서 쓰지 않는 암호를 넣어 주세요.', ui.ButtonSet.OK_CANCEL);
    if (ask.getSelectedButton() !== ui.Button.OK) return;
    setSuper_(ask.getResponseText());
    ui.alert(title, '정했습니다. 웹앱 첫 화면 아래의 [슈퍼관리자]에서 로그인하세요.', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert(title, e.user ? e.message : '저장하지 못했습니다: ' + e.message, ui.ButtonSet.OK);
  }
}
function setSuper_(pw) {
  pw = String(pw || '');
  if (pw.length < 10 || pw.length > 64) throw userError_('암호는 10자 이상으로 정해 주세요.');
  if (pw !== pw.trim()) throw userError_('암호 앞뒤에 빈칸이 있습니다.');
  PropertiesService.getScriptProperties().setProperty('SUPER_HASH', newHash_(pw));
}

function migrateMenu() {
  var ui = SpreadsheetApp.getUi(), title = '구버전 계정과 기록 옮기기';
  try {
    if (migrated_()) throw userError_('이미 옮겼습니다. 새 기록을 지키기 위해 다시 옮기지 않습니다.');
    var file = DriveApp.getFileById(ss_().getId());
    if (!isPrivate_(file)) {
      var yes = ui.alert(title, '이 시트는 지금 링크를 아는 사람이 볼 수 있습니다. 실명과 계정을 넣으려면 공유를 ‘제한됨’으로 바꿔야 합니다.\n\n지금 바꿀까요? 웹앱은 그대로 작동합니다.', ui.ButtonSet.YES_NO);
      if (yes !== ui.Button.YES) return;
      try { file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.EDIT); } catch (e) { /* 아래에서 다시 확인한다 */ }
      if (!isPrivate_(file)) throw userError_('공유를 바꾸지 못했습니다. 오른쪽 위 [공유]에서 일반 액세스를 ‘제한됨’으로 바꾼 뒤 다시 실행해 주세요.');
    }
    var ask = ui.prompt(title, '관리자로 쓸 선생님의 이름을 구버전 명단 그대로 입력해 주세요.\n이 선생님은 쓰던 비밀번호로 로그인하면 관리자 화면이 열립니다.', ui.ButtonSet.OK_CANCEL);
    if (ask.getSelectedButton() !== ui.Button.OK) return;
    var r = migrate_(OLD_SHEET_ID, ask.getResponseText());
    ui.alert('모두 옮겼습니다', '교원 ' + r.teachers + '명, 일정 ' + r.schedules + '개, 신청 ' + r.applications + '건을 옮겼습니다.\n\n'
      + '쓰던 비밀번호로 로그인할 수 있는 교원: ' + r.ready + '명\n'
      + '비밀번호가 없어 임시 비밀번호가 필요한 교원: ' + r.noPw + '명\n'
      + '8자보다 짧거나 여럿이 같은 비밀번호를 쓰는 교원: ' + r.weak + '명\n\n'
      + '웹앱에서 ‘' + MIGRATE.NAME + '’를 고르고 이름과 비밀번호로 로그인하세요.', ui.ButtonSet.OK);
  } catch (e) {
    if (!e.user) console.error('migrate: ' + (e.stack || e));
    ui.alert(title, e.user ? e.message : '옮기지 못했습니다: ' + e.message, ui.ButtonSet.OK);
  }
}
function isPrivate_(file) { return String(file.getSharingAccess()) === String(DriveApp.Access.PRIVATE); }
function migrated_() { return rows_('institutions').some(function (r) { return sameInst_(r.code, MIGRATE.CODE); }); }

/** 먼저 모두 읽고 검사한 뒤에 쓴다. 학교 등록 행을 맨 끝에 써서, 중간에 멈추면 다시 실행할 수 있다. */
function migrate_(oldId, adminName) {
  if (!isPrivate_(DriveApp.getFileById(ss_().getId()))) throw userError_('시트 공유가 ‘제한됨’이 아닙니다.');
  if (migrated_()) throw userError_('이미 옮겼습니다.');
  var old = SpreadsheetApp.openById(oldId), D = MIGRATE.CODE;
  function body(name, raw) {
    var sh = old.getSheetByName(name);
    if (!sh) throw userError_('구버전 시트에 ‘' + name + '’ 탭이 없습니다.');
    var v = raw ? sh.getDataRange().getValues() : sh.getDataRange().getDisplayValues();
    return v.slice(1).map(function (r) { return r.map(function (x) { return String(x === null || x === undefined ? '' : x).trim(); }); });
  }
  function iso(s) {
    var m = String(s).match(/(\d{4})-(\d\d?)-(\d\d?) (\d+):(\d\d):(\d\d)/);
    return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], m[4] - 9, +m[5], +m[6])).toISOString() : new Date().toISOString();
  }

  /* 교원 */
  var pws = body('교사명단', true), list = body('교사명단').map(function (r, i) {
    return { name: r[1], subject: r[2].replace(/\s*\(대표\)/, '').replace('기술가정', '기술·가정'), email: r[3], pw: pws[i][4], createdAt: iso(r[10]) };
  }).filter(function (t) { return t.name && MIGRATE.SKIP.indexOf(t.name) < 0; });
  var names = {}, used = {};
  list.forEach(function (t) {
    if (names[t.name]) throw userError_('구버전 명단에 같은 이름이 두 번 있습니다: ' + t.name);
    names[t.name] = 1; if (t.pw) used[t.pw] = (used[t.pw] || 0) + 1;
  });
  adminName = String(adminName || '').trim();
  var boss = list.filter(function (t) { return t.name === adminName; })[0];
  if (!boss) throw userError_('구버전 명단에 없는 이름입니다. 띄어쓰기까지 그대로 입력해 주세요.');
  if (!boss.pw || digest_(boss.pw)) throw userError_('이 선생님은 구버전 비밀번호를 옮길 수 없어 관리자로 정할 수 없습니다. 다른 이름을 입력해 주세요.');

  /* 일정: 정리한 내용은 시연 자료와 같고, 나눔교사만 실명으로 넣는다 */
  var host = {}; body('수업나눔일정').forEach(function (r) { if (r[0]) host['S' + r[0]] = r[4]; });
  var schedules = SEED.schedules.map(function (s) {
    var o = {}; for (var k in s) o[k] = s[k];
    if (/^S\d/.test(s.id)) { if (!names[host[s.id]]) throw userError_('일정 ' + s.id.slice(1) + '번의 나눔교사가 명단에 없습니다.'); o.teacherName = host[s.id]; }
    return o;
  });
  var known = {}; schedules.forEach(function (s) { known[s.id] = s; });

  /* 신청과 출석: 같은 사람이 같은 일정에 두 번 있으면 한 번만 */
  var seen = {}, applications = [];
  body('참관신청').forEach(function (r) {
    var sid = 'S' + r[1], key = sid + '|' + r[2];
    if (!names[r[2]] || !known[sid] || seen[key]) return;
    seen[key] = 1;
    applications.push({ id: 'A' + (applications.length + 1), scheduleId: sid, teacherName: r[2], appliedAt: iso(r[3]), attended: r[5] === '출석' });
  });

  /* 분과: 이끄는 분과 → 7월 신청 → 출석한 6월 동아리 */
  var gid = {}; schedules.forEach(function (s) { SEED.groups.forEach(function (g) { if (s.kind === '전학공' && s.topic === g.name) gid[s.id] = g.id; }); });
  function groupOf(n) {
    var lead = Object.keys(gid).filter(function (id) { return known[id].teacherName === n; }).pop(); if (lead) return gid[lead];
    var mine = applications.filter(function (a) { return a.teacherName === n && gid[a.scheduleId]; });
    var a = mine.filter(function (x) { return known[x.scheduleId].date >= '2026-07-01'; })[0] || mine.filter(function (x) { return x.attended; })[0];
    return a ? gid[a.scheduleId] : '';
  }

  /* 글: 링크와 첨부 주소까지 그대로 */
  var writer = function (n) { return n === '관리자' ? '운영 담당자' : n; };
  var full = function (r) { return r[0]; };
  var reports = body('참관록').filter(full).map(function (r) { return { id: 'R' + r[0], scheduleId: 'S' + r[1], teacherName: r[2], title: r[3], content: r[4], fileUrl: r[5], fileName: r[6], createdAt: iso(r[7]) }; });
  var ideas = body('수업아이디어').filter(full).map(function (r) { return { id: 'D' + r[0], title: r[1], content: r[2], teacherName: writer(r[3]), tags: r[4], fileUrl: r[5], fileName: r[6], createdAt: iso(r[9]) }; });
  var born = {}; ideas.forEach(function (d) { born[d.id] = d.createdAt; });
  var comments = body('댓글').filter(full).map(function (r) { return { id: 'M' + r[0], ideaId: 'D' + r[1], teacherName: writer(r[2]), content: r[3], createdAt: iso(r[4]) }; });
  var likes = body('좋아요').filter(function (r) { return r[0] && iso(r[2]) >= (born['D' + r[0]] || '9'); }) // 글보다 먼저 눌린 것은 지워진 옛 글의 좋아요
    .map(function (r, i) { return { id: 'L' + (i + 1), ideaId: 'D' + r[0], teacherName: r[1], createdAt: iso(r[2]) }; });

  /* 암호화: 원래 값은 이 함수 밖으로 나가지 않는다 */
  var noPw = 0, weak = 0;
  var teachers = list.map(function (t) {
    var ok = t.pw && !digest_(t.pw);
    if (!ok) noPw++; else if (t.pw.length < 8 || used[t.pw] > 1) weak++;
    return { name: t.name, subject: t.subject, email: t.email, pw: ok ? newHash_(t.pw) : '', isAdmin: t === boss, isInstAdmin: false, createdAt: t.createdAt, groupId: groupOf(t.name), status: '승인' };
  });

  var data = { teachers: teachers, groups: SEED.groups, schedules: schedules, applications: applications, reports: reports, ideas: ideas, likes: likes, comments: comments, settings: SEED.settings, levels: SEED.levels, goals: SEED.goals };
  withLock_(function () {
    STATE_TABLES.forEach(function (n) {
      remove_(n, function (r) { return sameInst_(r.instCode, D); }); // 앞서 멈춘 이전의 흔적
      append_(n, stamp_(data[n], D));
    });
    append_('institutions', [{ code: D, name: MIGRATE.NAME, email: '', pw: '', createdAt: new Date().toISOString() }]);
    dropCache_(D);
  });
  log_('migrate', D, 'ok');
  return { teachers: teachers.length, schedules: schedules.length, applications: applications.length, ready: teachers.length - noPw, noPw: noPw, weak: weak };
}
/** 이미 다른 방식으로 암호화된 값은 옮겨도 로그인할 수 없다. */
function digest_(pw) { return /^[0-9a-f]{32,128}$/i.test(pw) || /^[A-Za-z0-9+\/]{43}=$/.test(pw) || /^\$?\w{1,8}\$.{20,}/.test(pw); }
