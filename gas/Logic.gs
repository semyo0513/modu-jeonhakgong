// 자동 생성 파일입니다. 직접 고치지 말고 node tools/build.mjs 를 실행하세요.
/**
 * 모두의 전학공 — 화면(깃허브)과 서버(GAS)가 함께 쓰는 규칙
 * ─────────────────────────────────────────────────────────
 * plan(state, action, payload, me, ctx) 가 요청을 검사해 '무엇을 바꿀지'(ops)를 돌려준다.
 *   - 화면은 ops를 자기 상태에 바로 적용하고(applyOps), 서버는 같은 ops를 시트에 쓴다.
 *   - 그래서 시연 모드와 실제 모드의 규칙이 언제나 같다.
 * 이 파일이 원본이다. gas/Logic.gs 는 `node tools/build.mjs` 가 만드는 사본이다.
 */
var Logic = (function () {
  var LIMITS = { title: 80, topic: 100, short: 60, text: 1500, comment: 300, subject: 20, name: 20, email: 80 };
  var LIGHTS = ['초록', '노랑', '빨강'];
  var STATUS = ['모집중', '마감', '반려'];

  function fail(msg) { var e = new Error(msg); e.user = true; throw e; }

  /** 받침에 맞는 조사를 붙인다. josa('배점','은','는') → 배점은 */
  function josa(word, a, b) {
    var c = String(word).charCodeAt(String(word).length - 1) - 0xAC00;
    return word + (c >= 0 && c < 11172 && c % 28 ? a : b);
  }

  /** 글자 정리 → 필수·길이 검사 */
  function text(v, label, max, required) {
    var s = String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
    if (required && !s) fail(josa(label, '을', '를') + ' 입력해 주세요.');
    if (s.length > max) fail(josa(label, '은', '는') + ' ' + max + '자까지 쓸 수 있습니다.');
    return s;
  }
  function int(v, label, min, max) {
    var n = Number(v || 0);
    if (!isFinite(n) || Math.floor(n) !== n || n < min || n > max) fail(josa(label, '은', '는') + ' ' + min + '~' + max + ' 사이의 수로 입력해 주세요.');
    return n;
  }
  function date(v) {
    var s = String(v || '');
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    var d = m && new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
    if (!d || d.getUTCMonth() !== m[2] - 1 || d.getUTCDate() !== +m[3]) fail('날짜를 확인해 주세요.');
    return s;
  }
  function fileUrl(v) {
    var s = String(v || '').trim();
    if (s && !/^https:\/\/(drive|docs)\.google\.com\//.test(s)) fail('첨부 파일 주소가 올바르지 않습니다.');
    return s;
  }
  function find(list, id, label) {
    for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
    fail(josa(label, '을', '를') + ' 찾을 수 없습니다. 새로고침해 주세요.');
  }
  function needAdmin(me) { if (!me.admin) fail('관리자만 할 수 있습니다.'); }

  /** 실제로 열린 모임(반려 제외) */
  function live(state) { return state.schedules.filter(function (s) { return s.status !== '반려'; }); }
  function isPast(s, today) { return s.date < today; }

  /** 수업나눔 입력값 검사 */
  function scheduleFields(p) {
    var light = p.aiLight ? String(p.aiLight) : '';
    if (light && LIGHTS.indexOf(light) < 0) fail('AI 신호등 값을 확인해 주세요.');
    return {
      subject: text(p.subject, '교과', LIMITS.subject, true),
      date: date(p.date),
      period: text(p.period, '교시', 10, true),
      capacity: int(p.capacity, '정원', 0, 200),
      topic: text(p.topic, '수업 주제', LIMITS.topic, true),
      desc: text(p.desc, '수업 설명', LIMITS.text, false),
      coreQuestion: text(p.coreQuestion, '핵심 질문', LIMITS.topic, false),
      verify: text(p.verify, 'AI 검증 활동', LIMITS.topic, false),
      aiLight: light,
      planFileName: text(p.planFileName, '파일 이름', 120, false),
      planFileUrl: fileUrl(p.planFileUrl)
    };
  }

  var ACTIONS = {
    addSchedule: function (st, p, me, c) {
      var f = scheduleFields(p);
      var teacher = me.name;
      if (me.admin) {
        teacher = text(p.teacherName, '나눔교사', LIMITS.name, true);
      }
      f.id = c.id('SCH'); f.kind = '수업나눔'; f.teacherName = teacher; f.status = '모집중';
      f.createdByAdmin = !!me.admin; f.external = 0; f.createdAt = c.now;
      return { ops: [{ op: 'add', table: 'schedules', row: f }], msg: '수업나눔을 열었습니다.', id: f.id };
    },
    updateSchedule: function (st, p, me) {
      var s = find(st.schedules, p.id, '일정');
      if (!me.admin && s.teacherName !== me.name) fail('내가 연 수업만 고칠 수 있습니다.');
      var f = scheduleFields(p);
      if (!f.planFileUrl) { delete f.planFileUrl; delete f.planFileName; }
      return { ops: [{ op: 'set', table: 'schedules', id: s.id, patch: f }], msg: '수업나눔을 고쳤습니다.' };
    },
    setStatus: function (st, p, me) {
      var s = find(st.schedules, p.id, '일정');
      if (!me.admin && s.teacherName !== me.name) fail('내가 연 수업만 바꿀 수 있습니다.');
      if (STATUS.indexOf(p.status) < 0) fail('상태 값을 확인해 주세요.');
      if (!me.admin && (p.status === '반려' || s.status === '반려')) fail('관리자만 할 수 있습니다.');
      return { ops: [{ op: 'set', table: 'schedules', id: s.id, patch: { status: p.status } }], msg: '‘' + p.status + '’ 상태로 바꿨습니다.' };
    },
    setExternal: function (st, p, me) {
      needAdmin(me);
      var s = find(st.schedules, p.id, '일정');
      return { ops: [{ op: 'set', table: 'schedules', id: s.id, patch: { external: int(p.external, '외부 참관 인원', 0, 500) } }], msg: '외부 참관 인원을 저장했습니다.' };
    },
    deleteSchedule: function (st, p, me) {
      var s = find(st.schedules, p.id, '일정');
      if (!me.admin && s.teacherName !== me.name) fail('내가 연 수업만 지울 수 있습니다.');
      var used = st.reports.some(function (r) { return r.scheduleId === s.id; });
      if (used) fail('참관록이 있는 일정은 지울 수 없습니다. 대신 마감해 주세요.');
      var ops = st.applications.filter(function (a) { return a.scheduleId === s.id; })
        .map(function (a) { return { op: 'del', table: 'applications', id: a.id }; });
      ops.push({ op: 'del', table: 'schedules', id: s.id });
      return { ops: ops, msg: '일정을 지웠습니다.' };
    },
    apply: function (st, p, me, c) {
      var s = find(st.schedules, p.id, '일정');
      if (s.status !== '모집중' || isPast(s, c.today)) fail('지금은 신청할 수 없는 일정입니다.');
      if (s.teacherName === me.name) fail('내가 여는 수업에는 신청할 수 없습니다.');
      var list = st.applications.filter(function (a) { return a.scheduleId === s.id; });
      if (list.some(function (a) { return a.teacherName === me.name; })) fail('이미 신청한 일정입니다.');
      if (s.capacity > 0 && list.length >= s.capacity) fail('정원이 찼습니다.');
      return { ops: [{ op: 'add', table: 'applications', row: { id: c.id('APP'), scheduleId: s.id, teacherName: me.name, appliedAt: c.now, attended: false } }], msg: '참관을 신청했습니다.' };
    },
    cancelApply: function (st, p, me, c) {
      var a = st.applications.filter(function (x) { return x.scheduleId === p.id && x.teacherName === me.name; })[0];
      if (!a) fail('신청 내역이 없습니다.');
      if (a.attended) fail('출석한 일정은 취소할 수 없습니다.');
      return { ops: [{ op: 'del', table: 'applications', id: a.id }], msg: '신청을 취소했습니다.' };
    },
    attend: function (st, p, me) {
      var a = find(st.applications, p.id, '신청 내역');
      var s = find(st.schedules, a.scheduleId, '일정');
      if (!me.admin && s.teacherName !== me.name) fail('관리자와 수업자만 출석을 확인할 수 있습니다.');
      return { ops: [{ op: 'set', table: 'applications', id: a.id, patch: { attended: !!p.attended } }], msg: '' };
    },
    addReport: function (st, p, me, c) {
      var s = find(st.schedules, p.scheduleId, '일정');
      var a = st.applications.filter(function (x) { return x.scheduleId === s.id && x.teacherName === me.name; })[0];
      if (!a || !a.attended) fail('출석이 확인된 뒤에 참관록을 쓸 수 있습니다.');
      if (st.reports.some(function (r) { return r.scheduleId === s.id && r.teacherName === me.name; })) fail('이미 참관록을 썼습니다.');
      var row = {
        id: c.id('RPT'), scheduleId: s.id, teacherName: me.name,
        title: text(p.title, '제목', LIMITS.title, true),
        understand: text(p.understand, '이해', LIMITS.text, true),
        encourage: text(p.encourage, '격려', LIMITS.text, true),
        challenge: text(p.challenge, '도전', LIMITS.text, true),
        content: '', fileName: text(p.fileName, '파일 이름', 120, false), fileUrl: fileUrl(p.fileUrl), createdAt: c.now
      };
      return { ops: [{ op: 'add', table: 'reports', row: row }], msg: '참관록을 등록했습니다.' };
    },
    addIdea: function (st, p, me, c) {
      var tags = String(p.tags || '').split(',').map(function (t) { return t.replace(/#/g, '').trim(); }).filter(Boolean).slice(0, 5);
      var row = {
        id: c.id('IDEA'), teacherName: me.name,
        title: text(p.title, '제목', LIMITS.title, true),
        content: text(p.content, '내용', LIMITS.text, true),
        tags: text(tags.join(','), '태그', 100, false),
        fileName: text(p.fileName, '파일 이름', 120, false), fileUrl: fileUrl(p.fileUrl), createdAt: c.now
      };
      return { ops: [{ op: 'add', table: 'ideas', row: row }], msg: '아이디어를 나눴습니다.' };
    },
    deleteIdea: function (st, p, me) {
      var d = find(st.ideas, p.id, '아이디어');
      if (!me.admin && d.teacherName !== me.name) fail('내가 쓴 글만 지울 수 있습니다.');
      var ops = [];
      ['likes', 'comments'].forEach(function (t) {
        st[t].forEach(function (x) { if (x.ideaId === d.id) ops.push({ op: 'del', table: t, id: x.id }); });
      });
      ops.push({ op: 'del', table: 'ideas', id: d.id });
      return { ops: ops, msg: '아이디어를 지웠습니다.' };
    },
    toggleLike: function (st, p, me, c) {
      var d = find(st.ideas, p.id, '아이디어');
      var l = st.likes.filter(function (x) { return x.ideaId === d.id && x.teacherName === me.name; })[0];
      if (l) return { ops: [{ op: 'del', table: 'likes', id: l.id }], msg: '' };
      return { ops: [{ op: 'add', table: 'likes', row: { id: c.id('LK'), ideaId: d.id, teacherName: me.name, createdAt: c.now } }], msg: '' };
    },
    addComment: function (st, p, me, c) {
      var d = find(st.ideas, p.id, '아이디어');
      return { ops: [{ op: 'add', table: 'comments', row: { id: c.id('CMT'), ideaId: d.id, teacherName: me.name, content: text(p.content, '댓글', LIMITS.comment, true), createdAt: c.now } }], msg: '' };
    },
    joinGroup: function (st, p, me) {
      var g = find(st.groups, p.id, '분과');
      if (!st.teachers.some(function (t) { return t.name === me.name; })) fail('교사 계정으로 로그인하면 분과를 고를 수 있습니다.');
      return { ops: [{ op: 'set', table: 'teachers', key: 'name', id: me.name, patch: { groupId: g.id } }], msg: '‘' + g.name + '’ 분과로 옮겼습니다.' };
    },
    saveScores: function (st, p, me) {
      needAdmin(me);
      var rows = st.settings.map(function (s) {
        var v = p.scores && p.scores[s.key] !== undefined ? p.scores[s.key] : s.score;
        return { key: s.key, score: int(v, s.key, 0, 100), desc: s.desc };
      });
      return { ops: [{ op: 'replace', table: 'settings', rows: rows }], msg: '점수 배점을 저장했습니다.' };
    },
    saveLevels: function (st, p, me) {
      needAdmin(me);
      var src = Array.isArray(p.levels) ? p.levels : [];
      if (!src.length || src.length > 10) fail('등급은 1~10개로 정해 주세요.');
      var rows = src.map(function (l) {
        var color = String(l.color || '');
        if (!/^#[0-9a-fA-F]{6}$/.test(color)) fail('등급 색을 확인해 주세요.');
        return { name: text(l.name, '등급 이름', 20, true), icon: text(l.icon, '아이콘', 8, true), minScore: int(l.minScore, '필요 점수', 0, 10000), color: color, desc: text(l.desc, '설명', LIMITS.short, false) };
      }).sort(function (a, b) { return a.minScore - b.minScore; });
      if (rows[0].minScore !== 0) fail('첫 등급의 필요 점수는 0이어야 합니다.');
      rows.forEach(function (r, i) { r.level = i + 1; });
      return { ops: [{ op: 'replace', table: 'levels', rows: rows }], msg: '등급을 저장했습니다.' };
    },
    setTeacherStatus: function (st, p, me) {
      needAdmin(me);
      if (['승인', '대기', '중지'].indexOf(p.status) < 0) fail('상태 값을 확인해 주세요.');
      var t = st.teachers.filter(function (x) { return x.name === p.name; })[0];
      if (!t) fail('교사를 찾을 수 없습니다.');
      return { ops: [{ op: 'set', table: 'teachers', key: 'name', id: t.name, patch: { status: p.status } }], msg: t.name + ' 선생님을 ‘' + p.status + '’ 처리했습니다.' };
    }
  };

  function plan(state, action, payload, me, ctx) {
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) fail('알 수 없는 요청입니다.');
    return ACTIONS[action](state, payload || {}, me, ctx);
  }

  /** ops를 상태 사본에 적용해 돌려준다(원본은 그대로 둔다). */
  function applyOps(state, ops) {
    var next = {};
    for (var k in state) next[k] = state[k];
    ops.forEach(function (o) {
      var key = o.key || 'id';
      if (o.op === 'add') next[o.table] = next[o.table].concat([o.row]);
      if (o.op === 'del') next[o.table] = next[o.table].filter(function (r) { return r[key] !== o.id; });
      if (o.op === 'replace') next[o.table] = o.rows;
      if (o.op === 'set') next[o.table] = next[o.table].map(function (r) {
        if (r[key] !== o.id) return r;
        var c = {}; for (var a in r) c[a] = r[a]; for (var b in o.patch) c[b] = o.patch[b];
        return c;
      });
    });
    return next;
  }

  /** 교사별 점수. 한 번 훑어 모두 계산한다. */
  function scores(state) {
    var pt = {}; state.settings.forEach(function (s) { pt[s.key] = Number(s.score) || 0; });
    var by = {}, kind = {};
    state.teachers.forEach(function (t) { by[t.name] = { name: t.name, subject: t.subject, share: 0, observe: 0, report: 0, idea: 0, comment: 0, total: 0 }; });
    function add(n, f, v) { if (by[n]) { by[n][f] += v || 0; by[n].total += v || 0; } }
    live(state).forEach(function (s) { kind[s.id] = s.kind || '수업나눔'; if (kind[s.id] === '수업나눔') add(s.teacherName, 'share', pt['수업나눔점수']); });
    state.applications.forEach(function (a) {
      if (!kind[a.scheduleId]) return;
      if (kind[a.scheduleId] === '수업나눔') add(a.teacherName, 'observe', pt['참관신청점수'] + (a.attended ? pt['참관출석점수'] : 0));
      else if (a.attended) add(a.teacherName, 'observe', pt['전학공출석점수']);
    });
    state.reports.forEach(function (r) { add(r.teacherName, 'report', pt['참관록점수']); });
    state.ideas.forEach(function (d) { add(d.teacherName, 'idea', pt['아이디어점수']); });
    state.comments.forEach(function (c) { add(c.teacherName, 'comment', pt['댓글점수']); });
    var list = Object.keys(by).map(function (n) { by[n].level = levelOf(state, by[n].total); return by[n]; });
    list.sort(function (a, b) { return b.total - a.total || a.name.localeCompare(b.name, 'ko'); });
    var rank = 0, prev = null;
    list.forEach(function (r, i) { if (r.total !== prev) { rank = i + 1; prev = r.total; } r.rank = rank; });
    return list;
  }
  function levelOf(state, total) {
    var cur = state.levels[0], next = null;
    state.levels.forEach(function (l) { if (total >= l.minScore) cur = l; else if (!next) next = l; });
    return { cur: cur, next: next };
  }

  /** 한 해 운영 집계. 화면의 모든 수치는 여기서만 계산한다. */
  function yearStats(state, year) {
    var list = live(state).filter(function (s) { return s.date.slice(0, 4) === String(year); });
    var att = {};
    state.applications.forEach(function (a) { if (a.attended) att[a.scheduleId] = (att[a.scheduleId] || 0) + 1; });
    var days = {};
    list.forEach(function (s) {
      var k = s.date + '|' + s.kind;
      var d = days[k] || (days[k] = { date: s.date, kind: s.kind, title: s.eventTitle || s.topic, classes: 0, inner: 0, outer: 0, items: [], dayCount: 0, dayOuter: 0 });
      if (s.kind === '수업나눔') d.classes++;
      var n = att[s.id] || 0;
      d.inner += n + (n && s.kind === '수업나눔' ? 1 : 0); // 출석이 있으면 수업자 1명을 더한다
      d.outer += Number(s.external) || 0; d.items.push(s);
      d.dayCount = Math.max(d.dayCount, Number(s.dayCount) || 0); d.dayOuter = Math.max(d.dayOuter, Number(s.dayOuter) || 0);
    });
    var rows = Object.keys(days).sort().map(function (k) { var d = days[k];
      // 등록부로 센 그날 전체 인원이 있으면 개인별 출석보다 앞세운다
      if (d.dayCount) d.inner = d.dayCount;
      if (d.dayOuter) d.outer = d.dayOuter;
      d.total = d.inner + d.outer; return d;
    });
    function sum(f) { return rows.reduce(function (n, r) { return n + r[f]; }, 0); }
    return {
      year: year, rows: rows, classes: sum('classes'), outer: sum('outer'), total: sum('total'),
      shareDays: rows.filter(function (r) { return r.kind === '수업나눔'; }).length,
      plcDays: rows.filter(function (r) { return r.kind === '전학공'; }).length,
      subjects: list.filter(function (s) { return s.kind === '수업나눔'; }).map(function (s) { return s.subject; }).filter(function (v, i, a) { return a.indexOf(v) === i; })
    };
  }

  return { josa: josa, plan: plan, applyOps: applyOps, scores: scores, levelOf: levelOf, yearStats: yearStats, isPast: isPast, LIMITS: LIMITS, LIGHTS: LIGHTS };
})();
if (typeof module !== 'undefined') module.exports = Logic;
