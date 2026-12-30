/** 모두의 전학공 화면. 사용자 글은 모두 textContent로만 그린다. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = window.Store, C = window.CONFIG;
  var ui = { view: 'home', year: 2026, subject: '', status: '', q: '', tag: '', mine: false };
  var insts = null;

  /* ═════ 도우미 ═════ */
  function h(tag, props) {
    var svg = /^(svg|path|circle|rect)$/.test(tag), el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
    for (var k in props || {}) {
      var v = props[k];
      if (v === null || v === undefined || v === false) continue;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.setAttribute('class', v);
      else if (k === 'style') el.style.cssText = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else el.appendChild(c.nodeType ? c : document.createTextNode(c));
  }
  var ICON = {
    home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', share: 'M4 5h16v11H4zM9 20h6M12 16v4', group: 'M8 11a3 3 0 100-6 3 3 0 000 6zM16.5 11a2.5 2.5 0 100-5M2.5 19c.5-3.5 2.5-5 5.5-5s5 1.5 5.5 5M16 14c3 0 5 1.5 5.5 5',
    plaza: 'M5 4h14v12h-7l-4 4v-4H5z', grow: 'M5 20v-6M12 20V9M19 20V4', report: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7', set: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5'
  };
  function icon(n) { return h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, h('path', { d: ICON[n] })); }
  var DAY = '일월화수목금토';
  function fmt(d, full) { var p = d.slice(0, 10).split('-'); return (full ? p[0] + '. ' : '') + +p[1] + '. ' + +p[2] + '.(' + DAY[new Date(Date.UTC(+p[0], p[1] - 1, +p[2])).getUTCDay()] + ')'; }
  function toast(msg, bad) {
    if (!msg) return;
    var t = $('toast'); t.textContent = msg; t.className = 'on' + (bad ? ' bad' : '');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = ''; }, bad ? 5000 : 2600);
  }
  function btn(label, cls, fn, more) { return h('button', Object.assign({ type: 'button', class: 'btn ' + cls, onclick: fn }, more || {}), label); }
  function by(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
  function apps(sid) { return S.state.applications.filter(function (a) { return a.scheduleId === sid; }); }
  function myApp(sid) { return apps(sid).filter(function (a) { return a.teacherName === S.me.name; })[0]; }
  function past(s) { return Logic.isPast(s, S.today()); }
  function isLesson(s) { return s.kind === '수업나눔'; }
  function statusTag(s) {
    if (s.status === '반려') return h('span', { class: 'tag no' }, '반려');
    if (past(s)) return h('span', { class: 'tag' }, '나눔 완료');
    return h('span', { class: 'tag ' + (s.status === '모집중' ? 'open' : '') }, s.status);
  }
  function light(v) { return v ? h('span', { class: 'tag', title: '삼현 AI 신호등: 초록 자유 활용, 노랑 과정·출처 기록 후 활용, 빨강 스스로 해결' }, h('i', { class: 'dot ' + v }), 'AI ' + v) : null; }

  /** 요청 실행. 버튼을 잠그고 결과를 알린다. */
  async function act(action, payload, button) {
    if (button) button.disabled = true;
    try { var r = await S.act(action, payload, refresh); toast(r.msg); return true; }
    catch (e) { toast(e.message, true); if (e.auth) leave(); return false; }
    finally { if (button) button.disabled = false; }
  }

  /* ═════ 창(모달) ═════ */
  var modal = null; // {draw, el}
  function openModal(draw) {
    var from = document.activeElement;
    modal = { draw: draw, back: from }; drawModal(true);
  }
  function drawModal(first) {
    var box = h('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': '상세' }), content = modal.draw();
    if (!content) return closeModal();
    add(box, content);
    var top = !first && $('layer').querySelector('.mo>div'); var y = top ? top.scrollTop : 0;
    var wrap = h('div', { class: 'mo', onmousedown: function (e) { if (e.target === wrap) closeModal(); } }, box);
    if (!first) box.style.animation = 'none';
    $('layer').replaceChildren(wrap); document.body.style.overflow = 'hidden'; box.scrollTop = y;
    if (first) { var f = box.querySelector('input,textarea,select') || box.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
  }
  function closeModal() { $('layer').replaceChildren(); document.body.style.overflow = ''; var b = modal && modal.back; modal = null; if (b && b.isConnected) b.focus(); }
  function top(title, sub) { return h('div', { class: 'top' }, h('div', null, sub, h('h2', { style: 'font-size:1.4rem' }, title)), h('button', { type: 'button', class: 'x', 'aria-label': '닫기', onclick: closeModal }, '✕')); }
  document.addEventListener('keydown', function (e) {
    if (!modal) return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') { // 창 안에서만 이동
      var f = $('layer').querySelectorAll('button:not([disabled]),input,select,textarea,a[href]'), a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  });
  function ask(title, text, label, fn) {
    openModal(function () { return [top(title), h('p', null, text), h('div', { class: 'row', style: 'margin-top:20px;justify-content:flex-end' }, btn('그만두기', 'line', closeModal), btn(label, 'warn', function () { closeModal(); fn(); }))]; });
  }

  /* ═════ 폼 ═════ */
  function field(label, name, o) {
    o = o || {};
    var props = { name: name, value: o.value === undefined ? '' : o.value, placeholder: o.ph, maxlength: o.max, type: o.type, min: o.min, required: o.req, autocomplete: o.auto || 'off', accept: o.accept };
    var el = o.options ? h('select', { name: name }, o.options.map(function (x) { return h('option', { value: x[0] === undefined ? x : x[0], selected: String(x[0]) === String(o.value) }, x[1]); })) : h(o.area ? 'textarea' : 'input', props);
    return h('label', { class: 'f' }, label, o.hint ? h('small', null, ' ' + o.hint) : null, el);
  }
  function form(children, label, onsubmit, extra) {
    var err = h('p', { class: 'err', role: 'alert' }), go = h('button', { class: 'btn main' }, label);
    return h('form', { class: 'stack', novalidate: true, onsubmit: async function (e) {
      e.preventDefault(); err.textContent = ''; go.disabled = true; go.textContent = '처리하는 중';
      try { await onsubmit(Object.fromEntries(new FormData(e.target)), e.target); }
      catch (x) { err.textContent = x.message; }
      finally { go.disabled = false; go.textContent = label; }
    } }, children, err, h('div', { class: 'row' }, go, extra));
  }
  async function submit(action, data) { var r = await S.act(action, data, refresh); closeModal(); toast(r.msg); }
  function filePart(label) {
    return S.mode === 'demo' ? h('p', { class: 'small muted' }, label + ' 파일 올리기는 학교 계정으로 로그인하면 쓸 수 있습니다.')
      : field(label + ' 파일', 'file', { type: 'file', hint: '선택 · 8MB까지', accept: '.pdf,.hwp,.hwpx,.docx,.pptx,.xlsx,.png,.jpg,.jpeg' });
  }
  /** 파일이 있으면 먼저 드라이브에 올리고 주소를 받는다. */
  async function upload(data) {
    var f = data.file; delete data.file;
    if (!f || !f.size) return null;
    if (f.size > 8 * 1024 * 1024) throw new Error('파일은 8MB까지 올릴 수 있습니다.');
    var b64 = await new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result.split(',')[1]); }; r.onerror = function () { no(new Error('파일을 읽지 못했습니다.')); }; r.readAsDataURL(f); });
    return S.post('uploadFile', { name: f.name, base64: b64 });
  }
  function fileLink(name, url, label) { return /^https:\/\/(drive|docs)\.google\.com\//.test(url || '') ? h('a', { class: 'btn line', href: url, target: '_blank', rel: 'noopener' }, label + ': ' + name) : null; }

  /* ═════ 첫 화면 ═════ */
  var find = ''; // 비밀번호 찾기 단계: '' | 'ask' | 'code'
  function landing(tab) {
    tab = tab || 'login';
    var y = Logic.yearStats(window.SEED, 2026), max = Math.max.apply(null, y.rows.map(function (r) { return r.total; }));
    var opts = !C.GAS_URL ? [['', '서버 연결 전입니다']] : !insts ? [['', '학교 목록을 불러오는 중']] : [['', '학교 선택']].concat(insts.institutions.map(function (i) { return [i.code, i.name]; }));
    var saved = ''; try { saved = localStorage.getItem('jh_inst') || ''; } catch (e) { /* 무시 */ }
    var forms = {
      login: function () { return form([
        field('학교', 'inst', { options: opts, value: saved }), field('이름 또는 이메일', 'id', { auto: 'username' }), field('비밀번호', 'pw', { type: 'password', auto: 'current-password' })
      ], '로그인', async function (d) { var r = await S.post('login', d); try { localStorage.setItem('jh_inst', d.inst); } catch (e) { /* 무시 */ } S.openLive(r); go(r.weak ? 'set' : 'home'); if (r.weak) toast('비밀번호가 짧습니다. 8자 이상으로 바꿔 주세요.', true); }); },
      join: function () { return form([
        field('학교', 'inst', { options: opts, value: saved }), h('div', { class: 'two' }, field('이름', 'name', { max: 20 }), field('교과', 'subject', { max: 20 })),
        field('이메일', 'email', { type: 'email' }), field('비밀번호', 'pw', { type: 'password', hint: '8자 이상', auto: 'new-password' })
      ], '가입 신청', async function (d) { var r = await S.post('registerTeacher', d); toast(r.msg); landing('login'); }); },
      find: function () {
        var k = null; try { k = JSON.parse(localStorage.getItem('jh_reset')); } catch (e) { /* 무시 */ }
        if (find === 'code' || (!find && k)) { k = k || {}; return h('div', { class: 'stack' },
          k.code ? h('div', { class: 'card' }, h('p', { class: 'small muted' }, k.name + ' 선생님의 확인번호'), h('p', { style: 'font-size:1.6rem;font-weight:800;letter-spacing:.04em;user-select:all' }, k.code),
            h('p', { class: 'small' }, '이 번호를 학교 관리자에게 직접 알려 주세요. 입력한 정보가 등록된 정보와 같으면 관리자 화면에 요청이 보입니다. 관리자가 허용하면 24시간 안에 아래에서 바꿀 수 있습니다.')) : null,
          form([field('학교', 'inst', { options: opts, value: k.inst || saved }), h('div', { class: 'two' }, field('이름', 'name', { value: k.name, max: 20 }), field('확인번호', 'code', { value: k.code, max: 12 })),
            field('새 비밀번호', 'pw', { type: 'password', hint: '8자 이상', auto: 'new-password' }), field('새 비밀번호 한 번 더', 'pw2', { type: 'password', auto: 'new-password' })
          ], '비밀번호 바꾸기', async function (d) { var r = await S.post('resetByCode', d); try { localStorage.removeItem('jh_reset'); localStorage.setItem('jh_inst', d.inst); } catch (e) { /* 무시 */ } find = ''; toast(r.msg); landing('login'); },
          btn('다시 요청하기', 'line', function () { find = 'ask'; landing('find'); }))); }
        return form([h('p', { class: 'muted small' }, '관리자의 허용을 받아 비밀번호를 새로 정합니다. 등록된 이메일이 없거나 기억나지 않으면 이메일을 비워 두고 관리자에게 임시 비밀번호를 요청해도 됩니다.'),
          field('학교', 'inst', { options: opts, value: saved }), field('이름', 'name', { max: 20 }), field('등록한 이메일', 'email', { type: 'email', hint: '등록한 적이 없으면 비워 두세요', auto: 'email' })
        ], '비밀번호 찾기 요청', async function (d) {
          var r = await S.post('forgot', d); try { localStorage.setItem('jh_reset', JSON.stringify({ inst: d.inst, name: d.name.trim(), code: r.code })); } catch (e) { /* 무시 */ }
          find = 'code'; landing('find'); if (!localStorage.getItem('jh_reset')) toast('확인번호: ' + r.code);
        }, btn('확인번호가 있어요', 'line', function () { find = 'code'; landing('find'); }));
      },
      sup: function () { return form([h('p', { class: 'muted small' }, '모든 학교를 관리하는 화면입니다. 암호는 구글 시트 메뉴 ‘모두의 전학공 → 슈퍼관리자 암호 정하기’에서 정합니다.'),
        field('슈퍼관리자 암호', 'pw', { type: 'password', auto: 'current-password' })
      ], '슈퍼관리자 로그인', async function (d) { S.openSuper(await S.post('superLogin', d)); refresh(); scrollTo(0, 0); }); }
    };
    $('root').replaceChildren(h('div', { class: 'land' },
      h('section', { class: 'land-l' },
        h('div', null, h('p', { class: 'school' }, '삼현여자중학교 전문적학습공동체'), h('h1', null, '수업을 열고,', h('br'), '배움을 기록합니다')),
        h('p', null, '참관 신청과 출석, 이해·격려·도전 참관록, 한 해 성과 정리까지 한곳에서 합니다.'),
        h('div', { class: 'skyline', role: 'img', 'aria-label': '2026년 활동 9회의 참여 인원. 모두 ' + y.total + '명' }, y.rows.map(function (r) { return h('i', { style: 'height:' + r.total / max * 100 + '%' }, r.outer ? h('b', { style: 'height:' + r.outer / r.total * 100 + '%' }) : null); })),
        h('div', { class: 'row' }, btn('교사로 둘러보기', 'main', function () { demo('teacher'); }), btn('관리자로 둘러보기', 'ghost', function () { demo('admin'); })),
        h('p', { class: 'note' }, '로그인 없이 바로 볼 수 있는 시연용 화면입니다. 삼현여자중학교의 2026년 실제 기록이며, 교사 이름은 가명입니다.')),
      h('section', { class: 'land-r' },
        h('div', { class: 'seg', style: 'margin-bottom:20px;width:max-content' }, [['login', '로그인'], ['join', '교사 가입'], ['find', '비밀번호 찾기']].map(function (t) { return h('button', { type: 'button', 'aria-pressed': String(t[0] === tab), onclick: function () { landing(t[0]); } }, t[1]); })),
        forms[tab](),
        h('div', { class: 'row between', style: 'margin-top:26px' }, h('p', { class: 'small muted' }, C.FOOTER), h('button', { type: 'button', class: 'link small', onclick: function () { landing(tab === 'sup' ? 'login' : 'sup'); } }, tab === 'sup' ? '교사 로그인으로' : '슈퍼관리자')))));
    landing.tab = tab;
  }
  function loadInsts() {
    if (!C.GAS_URL) return;
    S.get('institutions').then(function (d) {
      insts = d;
      if (S.mode) return;
      // 입력 중인 글자를 지우지 않도록 목록만 바꾼다
      document.querySelectorAll('select[name=inst]').forEach(function (s) {
        s.replaceChildren(h('option', { value: '' }, '학교 선택')); d.institutions.forEach(function (i) { s.appendChild(h('option', { value: i.code }, i.name)); });
        try { s.value = localStorage.getItem('jh_inst') || ''; } catch (e) { /* 무시 */ }
      });
    }).catch(function () { document.querySelectorAll('select[name=inst] option').forEach(function (o) { o.textContent = '학교 목록을 불러오지 못했습니다'; }); });
  }
  function demo(role, view) { S.openDemo(role, refresh); go(view || 'home'); }
  function leave() { S.close(); if (modal) closeModal(); history.replaceState(null, '', location.pathname); landing(); if (!insts) loadInsts(); }

  /* ═════ 앱 틀 ═════ */
  var VIEWS = [['home', '홈', '홈'], ['share', '수업나눔', '나눔'], ['group', '전학공 분과', '분과'], ['plaza', '공유마당', '공유'], ['grow', '성장 기록', '성장'], ['report', '성과 리포트', '성과'], ['set', '설정', '설정']];
  function go(v) { ui.view = v; if (location.hash !== '#' + v) history.pushState(null, '', '#' + v); refresh(); scrollTo(0, 0); }
  window.addEventListener('popstate', function () { var v = location.hash.slice(1); if (S.mode && PAGES[v]) { ui.view = v; if (modal) closeModal(); refresh(); } });

  function refresh() {
    if (!S.mode) return;
    if (S.mode === 'super') return superPage();
    var school = S.state.inst.name || '우리 학교', dark = document.documentElement.dataset.theme === 'dark';
    document.title = C.APP_NAME + ' | ' + school;
    // 다시 그려도 입력 중인 검색창을 잃지 않게 한다
    var a = document.activeElement, keep = a && a.dataset && a.dataset.keep, pos = keep ? a.selectionStart : 0;
    var theme = function () { var d = document.documentElement; if (d.dataset.theme === 'dark') delete d.dataset.theme; else d.dataset.theme = 'dark'; try { localStorage.setItem('jh_theme', d.dataset.theme || 'light'); } catch (e) { /* 무시 */ } refresh(); };
    $('root').replaceChildren(h('div', { class: 'app' },
      h('div', { class: 'mtop' }, h('div', null, h('b', null, C.APP_NAME), h('small', null, school)), h('button', { type: 'button', onclick: leave }, '나가기')),
      h('nav', { class: 'side', 'aria-label': '메뉴' },
        h('div', { class: 'brand' }, C.APP_NAME, h('span', null, school)),
        VIEWS.map(function (v) { return h('button', { type: 'button', class: 'nav', 'aria-current': ui.view === v[0] ? 'page' : null, onclick: function () { go(v[0]); } }, icon(v[0]), innerWidth <= 960 ? v[2] : v[1]); }),
        h('div', { class: 'foot' }, h('div', { class: 'who' }, h('b', null, S.me.name + (S.me.admin ? '' : ' 선생님')), S.me.super ? '모든 학교 관리' : S.me.admin ? '관리자' : (teacher() || {}).subject || ''),
          h('button', { type: 'button', class: 'nav', onclick: theme }, dark ? '밝은 화면' : '어두운 화면'), h('button', { type: 'button', class: 'nav', onclick: leave }, '나가기'))),
      h('main', { class: 'page' },
        S.mode === 'demo' ? h('div', { class: 'ribbon' }, h('span', null, '2026년 실제 기록을 옮긴 시연 화면입니다. 교사 이름은 가명이며, 바꾼 내용은 저장되지 않습니다.'),
          h('button', { type: 'button', style: 'font-weight:700;text-decoration:underline;padding:0', onclick: function () { S.openDemo(S.me.admin ? 'teacher' : 'admin', refresh); refresh(); toast(S.me.admin ? '관리자 화면입니다.' : '교사 화면입니다.'); } }, (S.me.admin ? '교사' : '관리자') + ' 화면으로 바꾸기')) : null,
        S.me.super ? h('div', { class: 'ribbon' }, h('span', null, '슈퍼관리자로 ' + school + '에 들어와 있습니다. 바꾸면 실제로 저장됩니다.'),
          h('button', { type: 'button', style: 'font-weight:700;text-decoration:underline;padding:0', onclick: toSchools }, '학교 목록으로')) : null,
        PAGES[ui.view](), h('footer', null, C.FOOTER))));
    if (keep) { var el = document.querySelector('[data-keep="' + keep + '"]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* 무시 */ } } }
    if (modal) drawModal(false);
  }
  /* ═════ 슈퍼관리자 ═════ */
  async function toSchools() { try { await S.backToSuper(); history.replaceState(null, '', location.pathname); refresh(); scrollTo(0, 0); } catch (e) { toast(e.message, true); if (e.auth) leave(); } }
  /** 슈퍼관리자 요청. 끝나면 목록을 새로 그린다. */
  async function sup(action, payload, button) {
    if (button) button.disabled = true;
    try { var r = await S.post(action, payload); if (r.schools) { S.openSuper(r); refresh(); } toast(r.msg); return r; }
    catch (e) { toast(e.message, true); if (e.auth) leave(); return null; }
    finally { if (button) button.disabled = false; }
  }
  var WORK = { login: '로그인', superLogin: '슈퍼관리자 로그인', superEnter: '학교 들어가기', superSchool: '학교 상태 변경', registerInstitution: '학교 등록', registerTeacher: '교사 가입 신청', forgot: '비밀번호 찾기 요청', allowReset: '비밀번호 찾기 처리', resetByCode: '비밀번호 바꾸기', resetPassword: '임시 비밀번호 만들기', setTeacherAdmin: '관리자 지정', setTeacherStatus: '교사 계정 상태 변경', migrate: '구버전 기록 이전', addSchedule: '수업나눔 열기', updateSchedule: '수업나눔 고치기', deleteSchedule: '일정 지우기', apply: '참관 신청', cancelApply: '신청 취소', attend: '출석 확인', addReport: '참관록 쓰기', addIdea: '아이디어 쓰기', addComment: '댓글 쓰기', toggleLike: '좋아요', saveProfile: '내 정보 저장', saveConfig: '학교 설정 저장', saveScores: '배점 저장', saveLevels: '등급 저장', joinGroup: '분과 옮기기', uploadFile: '파일 올리기', setStatus: '일정 상태 변경', setExternal: '외부 인원 저장', deleteIdea: '아이디어 지우기' };
  function superPage() {
    var d = S.home, sum = function (k) { return d.schools.reduce(function (n, s) { return n + s[k]; }, 0); };
    var when = function (t) { var x = new Date(Date.parse(t) + 9 * 36e5); return isNaN(x) ? t : x.toISOString().slice(5, 16).replace('-', '. ').replace('T', '. '); };
    document.title = C.APP_NAME + ' | 슈퍼관리자';
    $('root').replaceChildren(h('main', { class: 'page', style: 'max-width:1100px;margin:0 auto' },
      head('슈퍼관리자', '모든 학교를 한곳에서 관리합니다.', h('div', { class: 'row' }, btn('새로고침', 'line', function (e) { sup('superHome', {}, e.currentTarget); }), btn('학교 등록', 'main', schoolForm), btn('나가기', 'line', leave))),
      kpis([['학교', d.schools.length, '곳', '운영 중 ' + d.schools.filter(function (s) { return s.status !== '중지'; }).length + '곳'], ['교원', sum('teachers'), '명', '모든 학교 합계'], ['가입 승인 대기', sum('waiting'), '명', '학교에 들어가 설정에서 처리'], ['비밀번호 찾기', sum('resets'), '건', '학교에 들어가 설정에서 처리']]),
      h('div', { class: 'stack' }, d.schools.length ? d.schools.map(function (s) {
        var off = s.status === '중지', todo = [s.waiting ? '가입 대기 ' + s.waiting + '명' : '', s.resets ? '비밀번호 찾기 ' + s.resets + '건' : ''].filter(Boolean).join(', ');
        return h('section', { class: 'card' }, h('div', { class: 'row between' },
          h('div', { style: 'flex:1;min-width:220px' }, h('div', { class: 'row' }, h('h2', null, s.name), h('span', { class: 'tag ' + (off ? 'no' : 'open') }, off ? '중지' : '운영'), todo ? h('span', { class: 'tag plan' }, todo) : null),
            h('p', { class: 'muted small' }, s.code + ', 교원 ' + s.teachers + '명, 일정 ' + s.schedules + '개'),
            h('p', { class: 'small' }, '관리자: ' + (s.bosses.concat(s.mail ? [s.mail] : []).join(', ') || '없음. 학교에 들어가 정해 주세요.'))),
          h('div', { class: 'row' }, btn('들어가기', 'main', async function (e) { var r = await sup('superEnter', { code: s.code }, e.currentTarget); if (r) { S.openLive(r); go(s.waiting || s.resets || !s.bosses.length ? 'set' : 'home'); } }),
            off ? btn('다시 열기', 'line', function (e) { sup('superSchool', { code: s.code, status: '운영' }, e.currentTarget); })
              : btn('중지', 'warn', function () { ask(s.name + '을(를) 중지할까요?', '이 학교의 모든 선생님이 바로 로그아웃되고 로그인할 수 없습니다. 자료는 지워지지 않으며 다시 열 수 있습니다.', '중지', function () { sup('superSchool', { code: s.code, status: '중지' }); }); }))));
      }) : h('p', { class: 'empty' }, '등록된 학교가 없습니다.')),
      h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, '최근 기록'), h('p', { class: 'muted small' }, '누가 했는지는 남기지 않고 시각과 한 일만 남깁니다.'), d.logs.length ? h('div', { class: 'tw' }, h('table', null, h('thead', null, h('tr', null, h('th', null, '시각'), h('th', null, '학교'), h('th', null, '한 일'))), h('tbody', null, d.logs.map(function (l) {
        return h('tr', null, h('td', { class: 'nw' }, when(l.time)), h('td', { class: 'nw' }, l.inst || '-'), h('td', null, (WORK[l.action] || l.action) + (/super/.test(l.result) ? ' (슈퍼관리자)' : ''))); })))) : h('p', { class: 'empty' }, '기록이 없습니다.')),
      h('footer', null, C.FOOTER)));
    if (modal) drawModal(false);
  }
  function schoolForm() {
    openModal(function () { return [top('학교 등록'), form([h('div', { class: 'two' }, field('기관코드', 'code', { hint: '영문·숫자 2~20자', max: 20 }), field('기관명', 'name', { max: 40 })), field('관리자 이메일', 'email', { type: 'email' }), field('관리자 비밀번호', 'pw', { type: 'password', hint: '8자 이상', auto: 'new-password' })],
      '등록', async function (d) { var r = await S.post('registerInstitution', d); insts = null; closeModal(); await sup('superHome', {}); toast(r.msg); }, btn('그만두기', 'line', closeModal))]; });
    freeze();
  }
  /** 관리자가 처리할 비밀번호 찾기 요청 */
  function resetBox(list) {
    async function run(p, e) { if (e) e.currentTarget.disabled = true; try { var r = await S.post('allowReset', p); S.openLive(r); refresh(); toast(r.msg); } catch (x) { toast(x.message, true); if (x.auth) leave(); else refresh(); } }
    return h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, '비밀번호 찾기 요청 ' + list.length + '건'), h('p', { class: 'muted small' }, '선생님을 직접 만나거나 통화해 확인번호가 같은지 본 뒤에만 허용해 주세요. 번호가 다르면 다른 사람이 낸 요청입니다.'),
      h('ul', { class: 'list' }, list.map(function (t) { var ok = t.resetState === '허용'; return h('li', { class: 'row between' },
        h('div', { style: 'flex:1;min-width:200px' }, h('div', { class: 'row' }, h('b', null, t.name), h('b', { class: 'num', style: 'font-size:1.15rem;letter-spacing:.04em' }, t.resetCode), ok ? h('span', { class: 'tag open' }, '허용함') : null), h('p', { class: 'muted small' }, t.email ? '등록한 이메일과 맞음' : '등록된 이메일이 없음. 본인인지 꼭 확인해 주세요.')),
        h('div', { class: 'row' }, ok ? null : btn('허용', 'main', function (e) { run({ name: t.name, code: t.resetCode, allow: true }, e); }), btn(ok ? '허용 취소' : '거절', 'line', function (e) { run({ name: t.name, allow: false }, e); }))); })));
  }
  function teacher() { return S.state.teachers.filter(function (t) { return t.name === S.me.name; })[0]; }
  /** 이름 뒤에 '선생님'을 붙인다. 기록이 없거나 담당자 계정이면 그대로 */
  function sir(n) { return !n ? '나눔교사 기록 없음' : /담당자$|관리자$/.test(n) ? n : n + ' 선생님'; }
  /** 지난 일정의 인원. 출석 표시가 없으면 신청 인원임을 밝힌다. */
  function came(s) {
    var l = apps(s.id), c = l.filter(function (a) { return a.attended; }).length;
    return c ? '출석 ' + c + '명' : l.length ? '신청 ' + l.length + '명' : '';
  }
  function head(title, sub, right) { return h('div', { class: 'head' }, h('div', null, h('h1', null, title), sub ? h('p', null, sub) : null), right); }

  /* ═════ 한 해 그래프 ═════ */
  function yearChart(y) {
    if (!y.rows.length) return h('p', { class: 'empty' }, '아직 기록된 활동이 없습니다.');
    var max = Math.max.apply(null, y.rows.map(function (r) { return r.total; })) || 1;
    var px = function (n) { return Math.round(n / max * 168); };
    return [h('div', { class: 'year' }, y.rows.map(function (r) {
      return h('button', { type: 'button', 'aria-label': fmt(r.date) + ' ' + r.title + ' 참여 ' + r.total + '명', onclick: function () { dayModal(r); } },
        h('span', { class: 'v num' }, r.total), r.outer ? h('i', { class: 'out', style: 'height:' + px(r.outer) + 'px' }) : null, h('i', { class: 'in', style: 'height:' + px(r.inner) + 'px' }),
        h('span', { class: 'tip' }, h('b', null, r.title), h('br'), '교내 ' + r.inner + '명' + (r.outer ? ', 외부 ' + r.outer + '명' : ''), r.classes ? [h('br'), '공개수업 ' + r.classes + '개'] : null));
    })), h('div', { class: 'xax' }, y.rows.map(function (r) { return h('div', null, h('b', null, +r.date.slice(5, 7) + '.' + +r.date.slice(8)), h('span', { class: 't' }, r.title.replace(' 수업나눔의 날', ' 나눔').replace('제', ''))); }))];
  }
  function dayModal(r) {
    openModal(function () { return [top(r.title, h('p', { class: 'muted' }, fmt(r.date, true))), h('p', null, '참여 ' + r.total + '명 (교내 ' + r.inner + '명' + (r.outer ? ', 외부 ' + r.outer + '명' : '') + ')'),
      h('ul', { class: 'list', style: 'margin-top:12px' }, r.items.map(function (s) { return h('li', null, h('button', { type: 'button', class: 'link', onclick: function () { detail(s.id); } }, s.topic), h('p', { class: 'muted small' }, isLesson(s) ? s.subject + ', ' + sir(s.teacherName) : s.desc)); }))]; });
  }
  var legend = function () { return h('div', { class: 'legend' }, h('span', null, h('i'), '교내 교원'), h('span', null, h('i', { class: 'o' }), '외부 참관')); };
  function kpis(list) { return h('dl', { class: 'kpis' }, list.map(function (k) { return h('div', { class: 'kpi' }, h('dt', null, k[0]), h('dd', { class: 'num' }, String(k[1]), h('small', null, k[2])), h('p', null, k[3])); })); }

  /** 성과를 정리할 해. 시연은 2026년, 학교는 이번 학년도(1·2월은 지난해) */
  function baseYear() { var d = S.today(); return S.mode === 'demo' ? 2026 : +d.slice(0, 4) - (d.slice(5, 7) < '03' ? 1 : 0); }
  var PAGES = {};
  /* ═════ 홈 ═════ */
  PAGES.home = function () {
    var st = S.state, y = Logic.yearStats(st, baseYear()), rank = Logic.scores(st), mine = rank.filter(function (r) { return r.name === S.me.name; })[0];
    var soon = st.schedules.filter(function (s) { return isLesson(s) && !past(s) && s.status !== '반려'; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    var talks = st.reports.map(function (r) { return { t: r.createdAt, who: r.teacherName, title: r.title, kind: '참관록', go: function () { detail(r.scheduleId); } }; })
      .concat(st.ideas.map(function (d) { return { t: d.createdAt, who: d.teacherName, title: d.title, kind: '아이디어', go: function () { ideaModal(d.id); } }; })).sort(function (a, b) { return b.t.localeCompare(a.t); }).slice(0, 5);
    var todo = st.applications.filter(function (a) { return a.teacherName === S.me.name && a.attended && !st.reports.some(function (r) { return r.scheduleId === a.scheduleId && r.teacherName === S.me.name; }) && isLesson(by(st.schedules, a.scheduleId) || {}); });
    var jobs = S.mode === 'live' && S.me.admin ? [[st.teachers.filter(function (t) { return t.status === '대기'; }).length, '가입 승인'], [st.teachers.filter(function (t) { return t.resetState === '요청'; }).length, '비밀번호 찾기']].filter(function (x) { return x[0]; }) : [];
    return [jobs.length ? h('div', { class: 'ribbon' }, h('span', null, '처리할 요청이 있습니다: ' + jobs.map(function (x) { return x[1] + ' ' + x[0] + '건'; }).join(', ')), h('button', { type: 'button', style: 'font-weight:700;text-decoration:underline;padding:0', onclick: function () { go('set'); } }, '설정에서 처리하기')) : null,
      head(S.me.admin ? '운영 현황' : S.me.name + ' 선생님, 안녕하세요', S.me.admin ? '한 해 활동과 다음 일정을 확인하세요.' : todo.length ? '아직 쓰지 않은 참관록이 ' + todo.length + '편 있습니다.' : '다음 수업나눔을 살펴보세요.',
      btn('수업나눔 열기', 'main', function () { lessonForm(); })),
      kpis([['공개수업', y.classes, '개', y.subjects.length + '개 교과가 참여'], ['연인원', y.total, '명', '활동 ' + y.rows.length + '회 합산'], ['외부 참관', y.outer, '명', '수업나눔의 날 ' + y.shareDays + '회'], ['우리 교원', st.teachers.length, '명', '분과 ' + st.groups.length + '개에서 활동']]),
      h('div', { class: 'grid g2' },
        h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', null, y.year + '년, 매달 만난 기록'), legend()), yearChart(y)),
        h('section', { class: 'card' }, mine ? myLevel(mine) : [h('h2', null, '교사 성장 단계'), levelDist(rank)])),
      h('div', { class: 'grid g2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', null, '다가오는 수업나눔'), h('button', { type: 'button', class: 'link small', onclick: function () { ui.year = +(soon[0] || { date: '2027' }).date.slice(0, 4); go('share'); } }, '모두 보기')),
          soon.length ? h('ul', { class: 'list' }, soon.slice(0, 4).map(function (s) { return h('li', { class: 'row between' }, h('div', { style: 'flex:1;min-width:200px' }, h('button', { type: 'button', class: 'link', onclick: function () { detail(s.id); } }, s.topic), h('p', { class: 'muted small' }, fmt(s.date, true) + ', ' + s.subject + ', ' + sir(s.teacherName))), applyBtn(s)); })) : h('p', { class: 'empty' }, '예정된 수업나눔이 없습니다. 먼저 열어 보세요.')),
        h('section', { class: 'card' }, h('h2', null, '새 글'), talks.length ? h('ul', { class: 'list' }, talks.map(function (t) { return h('li', null, h('button', { type: 'button', class: 'link', onclick: t.go }, t.title), h('p', { class: 'muted small' }, t.kind + ', ' + sir(t.who) + ', ' + fmt(t.t))); })) : h('p', { class: 'empty' }, '아직 글이 없습니다.')))];
  };
  function myLevel(m) {
    var c = m.level.cur, n = m.level.next, pct = n ? (m.total - c.minScore) / (n.minScore - c.minScore) * 100 : 100;
    return [h('h2', null, '나의 성장'), h('div', { class: 'lv', style: 'margin:14px 0 12px' }, h('span', { class: 'ic', 'aria-hidden': 'true' }, c.icon), h('div', null, h('h3', null, c.name), h('p', { class: 'muted small' }, m.total + '점' + (n ? ', ' + n.name + '까지 ' + (n.minScore - m.total) + '점' : '')))),
      h('div', { class: 'bar' }, h('i', { style: 'width:' + pct + '%' })),
      h('table', { style: 'margin-top:12px' }, h('tbody', null, [['수업 나눔', m.share], ['참관·모임', m.observe], ['참관록', m.report], ['아이디어·댓글', m.idea + m.comment]].map(function (r) { return h('tr', null, h('td', null, r[0]), h('td', { class: 'r' }, r[1] + '점')); })))];
  }
  function levelDist(rank) {
    var max = 1, rows = S.state.levels.map(function (l) { var n = rank.filter(function (r) { return r.level.cur.name === l.name; }).length; max = Math.max(max, n); return [l, n]; });
    return rows.map(function (r) { return h('div', { class: 'meter', style: 'grid-template-columns:118px 1fr 48px' }, h('span', null, r[0].icon + ' ' + r[0].name), h('div', { class: 'bar', style: 'grid-column:auto;grid-row:auto' }, h('i', { style: 'width:' + r[1] / max * 100 + '%' })), h('b', null, r[1] + '명')); });
  }

  /* ═════ 수업나눔 ═════ */
  function applyBtn(s) {
    if (past(s) || !teacher() || s.teacherName === S.me.name) return null;
    var a = myApp(s.id), full = s.capacity > 0 && apps(s.id).length >= s.capacity;
    if (a) return btn('신청 취소', 'line', function (e) { act('cancelApply', { id: s.id }, e.currentTarget); });
    return btn(full ? '정원 마감' : '참관 신청', 'main', function (e) { act('apply', { id: s.id }, e.currentTarget); }, { disabled: full || s.status !== '모집중' });
  }
  PAGES.share = function () {
    var all = S.state.schedules.filter(isLesson), years = all.map(function (s) { return +s.date.slice(0, 4); }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
    if (years.length && years.indexOf(ui.year) < 0) ui.year = years[years.length - 1];
    var inYear = all.filter(function (s) { return +s.date.slice(0, 4) === ui.year; }), subs = inYear.map(function (s) { return s.subject; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    var list = inYear.filter(function (s) {
      return (!ui.subject || s.subject === ui.subject) && (!ui.q || (s.topic + s.teacherName + s.subject + s.coreQuestion).indexOf(ui.q) >= 0) && (!ui.mine || s.teacherName === S.me.name || myApp(s.id));
    }).sort(function (a, b) { return a.date.localeCompare(b.date) || a.id.localeCompare(b.id, 'ko', { numeric: true }); });
    return [head('수업나눔', '수업을 고르면 수업 내용과 참관록을 볼 수 있습니다.', btn('수업나눔 열기', 'main', function () { lessonForm(); })),
      h('div', { class: 'filters' },
        h('div', { class: 'seg' }, years.map(function (y) { return h('button', { type: 'button', 'aria-pressed': String(y === ui.year), onclick: function () { ui.year = y; ui.subject = ''; refresh(); } }, y + '년'); })),
        h('select', { 'aria-label': '교과', onchange: function (e) { ui.subject = e.target.value; refresh(); } }, h('option', { value: '' }, '모든 교과'), subs.map(function (s) { return h('option', { value: s, selected: s === ui.subject }, s); })),
        h('input', { type: 'search', placeholder: '주제, 질문, 교사 찾기', 'aria-label': '수업 찾기', 'data-keep': 'q', value: ui.q, oninput: function (e) { ui.q = e.target.value; if (!e.isComposing) refresh(); }, oncompositionend: function (e) { ui.q = e.target.value; refresh(); } }),
        !teacher() ? null : btn('내 수업만', ui.mine ? 'main' : 'line', function () { ui.mine = !ui.mine; refresh(); }, { 'aria-pressed': String(ui.mine) })),
      list.length ? h('div', { class: 'cards' }, list.map(function (s) {
        var n = apps(s.id).length, rep = S.state.reports.filter(function (r) { return r.scheduleId === s.id; }).length;
        return h('button', { type: 'button', class: 'card les', onclick: function () { detail(s.id); } },
          h('div', { class: 'row' }, statusTag(s), h('span', { class: 'tag' }, s.subject), light(s.aiLight), myApp(s.id) && !past(s) ? h('span', { class: 'tag plan' }, '신청함') : null),
          h('h3', null, s.topic), s.coreQuestion ? h('p', { class: 'q' }, s.coreQuestion) : null,
          h('div', { class: 'btm' }, h('span', null, fmt(s.date) + ' ' + s.period + ', ' + (s.teacherName || '교사 기록 없음')), h('span', { class: 'num' }, past(s) ? (rep ? '참관록 ' + rep : came(s)) : '신청 ' + n + (s.capacity ? '/' + s.capacity : ''))));
      })) : h('p', { class: 'empty' }, '조건에 맞는 수업이 없습니다.')];
  };
  function detail(id) {
    openModal(function () {
      var s = by(S.state.schedules, id); if (!s) return null;
      var list = apps(id), own = s.teacherName === S.me.name, boss = S.me.admin || own, a = myApp(id), reps = S.state.reports.filter(function (r) { return r.scheduleId === id; });
      var here = list.filter(function (x) { return x.attended; }).length;
      return [top(s.topic, h('div', { class: 'row', style: 'margin-bottom:6px' }, statusTag(s), h('span', { class: 'tag' }, s.subject), light(s.aiLight))),
        s.desc ? h('p', { style: 'white-space:pre-line' }, s.desc) : null,
        h('dl', { class: 'facts' }, [['일시', fmt(s.date, true) + ' ' + s.period], isLesson(s) ? ['나눔교사', s.teacherName ? sir(s.teacherName) : '기록 없음'] : null, s.coreQuestion ? ['핵심 질문', s.coreQuestion] : null, s.verify ? ['AI 검증 활동', s.verify] : null,
          past(s) ? [isLesson(s) ? '참관' : '참여', (came(s) ? came(s) + (here ? '' : ' (출석 기록 없음)') : '일정별 명단 기록 없음') + (s.external ? ', 외부 ' + s.external + '명' : '') + (s.dayCount ? '. 이날 전체 교내 ' + s.dayCount + '명' + (s.dayOuter ? ', 외부 ' + s.dayOuter + '명' : '') : '')] : ['신청', list.length + '명' + (s.capacity ? ' (정원 ' + s.capacity + '명)' : '')]
        ].filter(Boolean).map(function (f) { return [h('dt', null, f[0]), h('dd', null, f[1])]; })),
        h('div', { class: 'row' }, applyBtn(s), fileLink(s.planFileName, s.planFileUrl, '지도안'),
          a && a.attended && isLesson(s) && !reps.some(function (r) { return r.teacherName === S.me.name; }) ? btn('참관록 쓰기', 'main', function () { reportForm(s); }) : null,
          boss && !past(s) ? [btn('고치기', 'line', function () { lessonForm(s); }), btn(s.status === '모집중' ? '모집 마감' : '다시 모집', 'line', function (e) { act('setStatus', { id: id, status: s.status === '모집중' ? '마감' : '모집중' }, e.currentTarget); }),
            S.me.admin && s.status !== '반려' && !s.createdByAdmin ? btn('반려', 'warn', function (e) { act('setStatus', { id: id, status: '반려' }, e.currentTarget); }) : null,
            btn('지우기', 'warn', function () { ask('일정을 지울까요?', '신청 ' + list.length + '건도 함께 지워지며 되돌릴 수 없습니다.', '지우기', function () { act('deleteSchedule', { id: id }); }); })] : null),
        boss && list.length ? h('details', { style: 'margin-top:18px' }, h('summary', { style: 'cursor:pointer;font-weight:700;min-height:44px;padding-top:8px' }, '신청자와 출석 (' + here + '/' + list.length + ')'),
          S.me.admin && isLesson(s) ? h('div', { class: 'row', style: 'margin-bottom:8px' }, h('label', { class: 'f' }, '외부 참관 인원', h('input', { type: 'number', min: 0, max: 500, value: s.external, style: 'width:120px', onchange: function (e) { act('setExternal', { id: id, external: e.target.value }); } }))) : null,
          h('table', null, h('tbody', null, list.map(function (x) { return h('tr', null, h('td', null, x.teacherName), h('td', { class: 'r' }, h('label', { style: 'display:inline-flex;gap:8px;align-items:center;cursor:pointer' }, h('input', { type: 'checkbox', checked: x.attended, style: 'width:22px;min-height:22px;margin:0;accent-color:var(--pine)', onchange: function (e) { act('attend', { id: x.id, attended: e.target.checked }); } }), '출석'))); })))) : null,
        (isLesson(s) && past(s)) || reps.length ? h('section', { style: 'margin-top:20px' }, h('h2', null, '참관록 ' + reps.length + '편'), reps.length ? reps.map(function (r) {
          return h('article', { class: 'rep' }, h('h3', null, r.title), h('p', { class: 'muted small' }, sir(r.teacherName)), r.content ? h('p', { style: 'white-space:pre-wrap' }, r.content) : null,
            r.understand ? h('dl', { class: 'iec' }, [['이해', r.understand], ['격려', r.encourage], ['도전', r.challenge]].map(function (x) { return [h('dt', null, x[0]), h('dd', null, x[1])]; })) : null, fileLink(r.fileName, r.fileUrl, '첨부'));
        }) : h('p', { class: 'muted' }, '아직 참관록이 없습니다.')) : null];
    });
  }
  function lessonForm(s) {
    var v = s || {};
    openModal(function () { return [top(s ? '수업나눔 고치기' : '수업나눔 열기'), form([
      S.me.admin && !s ? field('나눔교사', 'teacherName', { max: 20 }) : null,
      field('수업 주제', 'topic', { value: v.topic, max: 100, ph: '예: 하늘에서 본 상평의 변화를 전하는 글쓰기' }),
      h('div', { class: 'two' }, field('교과', 'subject', { value: v.subject || (teacher() || {}).subject, max: 20 }), field('날짜', 'date', { type: 'date', value: v.date }),
        field('교시', 'period', { value: v.period || '7교시', max: 10 }), field('정원', 'capacity', { type: 'number', min: 0, value: v.capacity || 0, hint: '0은 제한 없음' })),
      field('핵심 질문', 'coreQuestion', { value: v.coreQuestion, max: 100, hint: '선택', ph: '학생이 끝까지 붙들 질문 하나' }),
      field('AI 검증 활동', 'verify', { value: v.verify, max: 100, hint: '선택', ph: '예: AI가 든 근거의 출처 교차 확인' }),
      field('삼현 AI 신호등', 'aiLight', { value: v.aiLight || '', options: [['', '표시하지 않음'], ['초록', '초록: 자유롭게 활용'], ['노랑', '노랑: 과정과 출처를 적고 활용'], ['빨강', '빨강: 스스로 해결']] }),
      field('수업 설명', 'desc', { value: v.desc, area: true, max: 1500, hint: '선택' }), filePart('지도안')
    ], s ? '저장' : '수업나눔 열기', async function (d) {
      if (s) d.id = s.id;
      var f = await upload(d); if (f) { d.planFileName = f.fileName; d.planFileUrl = f.fileUrl; }
      await submit(s ? 'updateSchedule' : 'addSchedule', d);
      if (!s) { ui.year = +d.date.slice(0, 4); ui.subject = ui.q = ''; go('share'); }
    }, btn('그만두기', 'line', closeModal))]; });
    freeze();
  }
  /** 입력 창은 뒤에서 상태가 바뀌어도 다시 그리지 않는다(쓰던 글 보호). */
  function freeze() { var node = $('layer').firstChild; modal.draw = null; drawModalKeep = node; }
  var drawModalKeep = null, drawModal0 = drawModal;
  drawModal = function (first) { if (!first && modal && !modal.draw) return; drawModal0(first); };

  function reportForm(s) {
    openModal(function () { return [top('참관록 쓰기', h('p', { class: 'muted' }, s.topic)), form([
      field('제목', 'title', { max: 80 }),
      field('이해', 'understand', { area: true, max: 1500, hint: '수업자의 의도와 고민', ph: '평가하지 말고, 수업자가 들려준 고민에 공감하며 적어 주세요.' }),
      field('격려', 'encourage', { area: true, max: 1500, hint: '배움이 일어난 장면', ph: '“좋았어요” 대신 눈으로 본 장면을 적어 주세요.' }),
      field('도전', 'challenge', { area: true, max: 1500, hint: '내 수업에 가져갈 점', ph: '해결책을 권하기보다 내가 해 볼 일을 적어 주세요.' }), filePart('첨부')
    ], '참관록 등록', async function (d) { d.scheduleId = s.id; var f = await upload(d); if (f) { d.fileName = f.fileName; d.fileUrl = f.fileUrl; } await submit('addReport', d); detail(s.id); }, btn('그만두기', 'line', closeModal))]; });
    freeze();
  }

  /* ═════ 전학공 분과 ═════ */
  PAGES.group = function () {
    var st = S.state, me = teacher(), meets = st.schedules.filter(function (s) { return s.kind === '전학공'; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    return [head('전학공 분과', '모든 교원이 관심 주제에 따라 분과를 고릅니다.'),
      h('div', { class: 'grid g2e' }, st.groups.map(function (g) {
        var list = st.teachers.filter(function (t) { return t.groupId === g.id; }), mine = me && me.groupId === g.id;
        return h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('div', { class: 'lv' }, h('span', { class: 'ic', 'aria-hidden': 'true' }, g.icon), h('div', null, h('h2', null, g.name), h('p', { class: 'muted' }, g.theme))),
          mine ? h('span', { class: 'tag open' }, '내 분과') : me ? btn('이 분과로 옮기기', 'line', function (e) { act('joinGroup', { id: g.id }, e.currentTarget); }) : null),
          h('dl', { class: 'facts' }, h('dt', null, '3월 탐색'), h('dd', null, g.explore), h('dt', null, '6월 심화'), h('dd', null, g.deepen)),
          h('div', null, h('p', { class: 'small muted', style: 'margin-bottom:6px' }, '함께하는 교원 ' + list.length + '명'), h('div', { class: 'names' }, list.map(function (t) { return h('span', { class: t.name === S.me.name ? 'me' : null }, t.name); }))));
      })),
      h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, '전학공 모임'), meets.length ? h('div', { class: 'tw' }, h('table', null, h('thead', null, h('tr', null, h('th', null, '날짜'), h('th', null, '모임'), h('th', null, '내용'), h('th', { class: 'r' }, '참여'))), h('tbody', null, meets.map(function (s) {
        return h('tr', null, h('td', { class: 'nw' }, fmt(s.date, true)), h('td', { class: 'nw' }, s.eventTitle || s.topic), h('td', null, s.desc || s.topic), h('td', { class: 'r nw' }, came(s) || (s.dayCount ? '전체 ' + s.dayCount + '명' : '-')));
      })))) : h('p', { class: 'empty' }, '기록된 모임이 없습니다.'))];
  };

  /* ═════ 공유마당 ═════ */
  PAGES.plaza = function () {
    var st = S.state, count = {};
    st.ideas.forEach(function (d) { d.tags.split(',').forEach(function (t) { t = t.trim(); if (t) count[t] = (count[t] || 0) + 1; }); });
    var tags = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; }).slice(0, 8);
    var list = st.ideas.filter(function (d) { return !ui.tag || d.tags.split(',').indexOf(ui.tag) >= 0; }).sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); });
    return [head('공유마당', '수업에서 바로 써 본 방법을 나눕니다.', btn('아이디어 나누기', 'main', ideaForm)),
      h('div', { class: 'filters' }, h('div', { class: 'seg', style: 'flex-wrap:wrap' }, [''].concat(tags).map(function (t) { return h('button', { type: 'button', 'aria-pressed': String(ui.tag === t), onclick: function () { ui.tag = t; refresh(); } }, t || '전체'); }))),
      list.length ? h('div', { class: 'cards' }, list.map(function (d) {
        return h('button', { type: 'button', class: 'card les', onclick: function () { ideaModal(d.id); } }, h('h3', null, d.title), h('p', { class: 'muted' }, d.content.length > 90 ? d.content.slice(0, 90) + '…' : d.content),
          h('div', { class: 'btm' }, h('span', null, sir(d.teacherName) + ', ' + fmt(d.createdAt)), h('span', { class: 'num' }, '좋아요 ' + st.likes.filter(function (l) { return l.ideaId === d.id; }).length + ', 댓글 ' + st.comments.filter(function (c) { return c.ideaId === d.id; }).length)));
      })) : h('p', { class: 'empty' }, '아직 나눈 아이디어가 없습니다.')];
  };
  function ideaForm() {
    openModal(function () { return [top('아이디어 나누기'), form([field('제목', 'title', { max: 80 }), field('내용', 'content', { area: true, max: 1500, ph: '어떤 수업에서, 어떻게 해 보았는지 적어 주세요.' }), field('태그', 'tags', { hint: '쉼표로 나누어 5개까지', ph: '국어, 질문, AI검증' }), filePart('첨부')],
      '아이디어 나누기', async function (d) { var f = await upload(d); if (f) { d.fileName = f.fileName; d.fileUrl = f.fileUrl; } ui.tag = ''; await submit('addIdea', d); }, btn('그만두기', 'line', closeModal))]; });
    freeze();
  }
  function ideaModal(id) {
    var draft = '';
    openModal(function () {
      var st = S.state, d = by(st.ideas, id); if (!d) return null;
      var likes = st.likes.filter(function (l) { return l.ideaId === id; }), on = likes.some(function (l) { return l.teacherName === S.me.name; }), cs = st.comments.filter(function (c) { return c.ideaId === id; }).sort(function (a, b) { return a.createdAt.localeCompare(b.createdAt); });
      var box = h('textarea', { 'aria-label': '댓글', maxlength: 300, style: 'min-height:64px', placeholder: '써 본 이야기나 궁금한 점을 남겨 주세요.', value: draft, oninput: function (e) { draft = e.target.value; } });
      return [top(d.title, h('p', { class: 'muted' }, sir(d.teacherName) + ', ' + fmt(d.createdAt, true))), h('p', { style: 'white-space:pre-wrap' }, d.content),
        h('div', { class: 'row', style: 'margin:16px 0' }, btn('좋아요 ' + likes.length, on ? 'main' : 'line', function (e) { act('toggleLike', { id: id }, e.currentTarget); }, { 'aria-pressed': String(on) }), fileLink(d.fileName, d.fileUrl, '첨부'), d.tags.split(',').filter(Boolean).map(function (t) { return h('span', { class: 'tag' }, t.trim()); }),
          S.me.admin || d.teacherName === S.me.name ? btn('지우기', 'warn', function () { ask('아이디어를 지울까요?', '댓글 ' + cs.length + '개와 좋아요도 함께 지워지며 되돌릴 수 없습니다.', '지우기', function () { act('deleteIdea', { id: id }); }); }) : null),
        h('h2', null, '댓글 ' + cs.length), h('ul', { class: 'list' }, cs.map(function (c) { return h('li', null, h('p', null, c.content), h('p', { class: 'muted small' }, sir(c.teacherName) + ', ' + fmt(c.createdAt))); })),
        box, h('div', { class: 'row', style: 'margin-top:10px' }, btn('댓글 남기기', 'main', async function (e) { var t = draft; draft = ''; if (!await act('addComment', { id: id, content: t }, e.currentTarget)) { draft = t; if (modal) drawModal(false); } }))];
    });
  }

  /* ═════ 성장 기록 ═════ */
  PAGES.grow = function () {
    var rank = Logic.scores(S.state), mine = rank.filter(function (r) { return r.name === S.me.name; })[0], show = ui.all ? rank : rank.slice(0, 10);
    if (mine && show.indexOf(mine) < 0) show = show.concat([mine]);
    return [head('성장 기록', '나눔과 참관, 기록이 점수로 쌓입니다. 경쟁보다 한 해의 걸음을 돌아보는 자료입니다.'),
      h('div', { class: 'grid g2' },
        h('section', { class: 'card' }, h('h2', null, '참여 점수'), h('div', { class: 'tw' }, h('table', null, h('thead', null, h('tr', null, h('th', { class: 'r' }, '순위'), h('th', null, '교사'), h('th', null, '단계'), h('th', { class: 'r' }, '나눔'), h('th', { class: 'r' }, '참관'), h('th', { class: 'r' }, '참관록'), h('th', { class: 'r' }, '아이디어'), h('th', { class: 'r' }, '합계'))),
          h('tbody', null, show.map(function (r) { return h('tr', { class: r === mine ? 'mine' : null }, h('td', { class: 'r' }, r.rank), h('td', { class: 'nw' }, h('b', null, r.name), ' ', h('span', { class: 'muted small' }, r.subject)), h('td', { class: 'nw' }, r.level.cur.icon + ' ' + r.level.cur.name), h('td', { class: 'r' }, r.share), h('td', { class: 'r' }, r.observe), h('td', { class: 'r' }, r.report), h('td', { class: 'r' }, r.idea + r.comment), h('td', { class: 'r' }, h('b', null, r.total))); })))),
          rank.length > 10 ? h('div', { style: 'margin-top:12px' }, btn(ui.all ? '10명만 보기' : '모두 보기 (' + rank.length + '명)', 'line', function () { ui.all = !ui.all; refresh(); })) : null),
        h('div', { class: 'stack' }, h('section', { class: 'card' }, mine ? myLevel(mine) : [h('h2', null, '교사 성장 단계'), levelDist(rank)]),
          h('section', { class: 'card' }, h('h2', null, '점수가 쌓이는 때'), h('table', null, h('tbody', null, S.state.settings.map(function (s) { return h('tr', null, h('td', null, s.desc || s.key), h('td', { class: 'r nw' }, s.score + '점')); }))))))];
  };

  /* ═════ 성과 리포트 (계획서용) ═════ */
  PAGES.report = function () {
    var st = S.state, Y = baseYear(), y = Logic.yearStats(st, Y), n = Logic.yearStats(st, Y + 1);
    var ks = st.goals.filter(function (g) { return g.type === '성과지표'; }), sv = st.goals.filter(function (g) { return g.type === '설문'; }), pl = st.goals.filter(function (g) { return g.type === '예정수업'; });
    var lessons = y.rows.filter(function (r) { return r.kind === '수업나눔'; }).reduce(function (a, r) { return a.concat(r.items); }, []);
    var full = lessons.some(function (s) { return s.coreQuestion || s.verify || s.aiLight; });
    var auto = { plans: pl.length ? pl.length + '개 교과 수업 설계' : n.subjects.length + '개 교과 수업안 등록', classes: n.classes + '개 일정 등록', outer: n.outer + '명' };
    function block(title, table, note) {
      return h('section', { class: 'card', style: 'margin-top:16px' }, h('div', { class: 'row between', style: 'margin-bottom:8px' }, h('h2', null, title), btn('표 복사', 'line noprint', function () { copyTable(table); })), h('div', { class: 'tw' }, table), note ? h('p', { class: 'small muted', style: 'margin-top:10px' }, note) : null);
    }
    function table(heads, rows, foot) {
      var right = heads.map(function (x) { return x.charAt(0) === '>'; });
      return h('table', null, h('thead', null, h('tr', null, heads.map(function (x, i) { return h('th', { class: right[i] ? 'r' : null }, x.replace('>', '')); }))), h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c, i) { return h('td', { class: right[i] ? 'r nw' : i === 0 ? 'nw' : null }, String(c)); })); })), foot ? h('tfoot', null, h('tr', null, foot.map(function (c, i) { return h('td', { class: right[i] ? 'r' : null }, String(c)); }))) : null);
    }
    return [head('성과 리포트', '계획서와 보고서에 넣을 표와 그래프를 정리했습니다.', h('div', { class: 'row noprint' }, btn('CSV 내려받기', 'line', function () { csv(lessons); }), btn('인쇄·PDF 저장', 'main', function () { print(); }))),
      kpis([['공개수업', y.classes, '개', y.subjects.length + '개 교과'], ['연인원', y.total, '명', '전학공 ' + y.plcDays + '회, 수업나눔 ' + y.shareDays + '회'], ['외부 참관', y.outer, '명', y.rows.filter(function (r) { return r.outer; }).map(function (r) { return +r.date.slice(5, 7) + '월 ' + r.outer + '명'; }).join(', ')], ['사후협의회 만족', (sv[0] || { base: '-' }).base, '%', '참관교사 설문']]),
      h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', null, Y + '년 활동별 참여 인원'), legend()), yearChart(y)),
      !ks.length ? null : block(Y + 1 + '년 성과 지표', table(['성과 지표', Y + '년 기준', Y + 1 + '년 목표', '확인 방법', '지금까지'], ks.map(function (g) { return [g.label, g.base, g.target, g.check, auto[g.auto] || '운영 시작 전']; })), '‘지금까지’는 이 웹앱에 등록된 다음 해 일정으로 자동 계산합니다.'),
      block(Y + '년 활동 기록', table(['날짜', '활동', '구분', '>교내', '>외부', '>합계'], y.rows.map(function (r) { return [fmt(r.date), r.title, r.kind, r.inner + '명', r.outer ? r.outer + '명' : '-', r.total + '명']; }), ['합계', y.rows.length + '회', '', y.total - y.outer + '명', y.outer + '명', y.total + '명'])),
      block('공개수업 ' + y.classes + '개', full ? table(['날짜', '교과', '수업 주제', '핵심 질문', 'AI 검증·확인 활동', '신호등'], lessons.map(function (s) { return [fmt(s.date), s.subject, s.topic, s.coreQuestion, s.verify, s.aiLight]; }))
        : table(['날짜', '교과', '수업 주제', '>교내 참관'], lessons.map(function (s) { return [fmt(s.date), s.subject, s.topic, came(s) || '-']; })), full ? '' : '‘신청’은 출석 표시가 없는 수업의 신청 인원, ‘-’는 수업별 명단이 없는 수업입니다.'),
      !n.rows.length ? null : block(Y + 1 + '년 예정 수업', table(['시기', '교과', '수업 주제', '핵심 질문', 'AI 검증 활동'], n.rows.reduce(function (a, r) { return a.concat(r.items); }, []).map(function (s) { return [+s.date.slice(5, 7) + '월', s.subject, s.topic, s.coreQuestion, s.verify]; }))),
      !pl.length ? null : block(Y + 1 + '년 「AI 궤도 수업」 설계', table(['교과', '수업(예정)', '핵심 질문', 'AI 검증 활동'], pl.map(function (g) { return [g.label, g.base, g.target, g.check]; }))),
      sv.length ? h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, '참여 교원 설문'), h('p', { class: 'muted small' }, '2026년 9월 제3회 수업나눔의 날, 21명 응답'), sv.map(function (g) { return h('div', { class: 'meter' }, h('span', null, g.label, h('br'), h('span', { class: 'small muted' }, g.check)), h('div', { class: 'bar' }, h('i', { style: 'width:' + Number(g.base) + '%' })), h('b', null, g.base + '%')); })) : null,
      h('p', { class: 'small muted', style: 'margin-top:16px' }, S.mode === 'demo' ? '일정, 신청, 출석, 참관록, 아이디어는 삼현여자중학교가 2026년에 쓴 웹앱의 기록입니다. 날짜별 전체 인원과 외부 참관, 9월 이후 활동, 설문은 2026년 운영 성과 자료, 성과 지표와 2027년 수업은 운영 계획서의 값입니다. 교사 이름은 모두 가명입니다.' : '이 학교가 웹앱에 등록한 기록으로 계산했습니다.')];
  };
  /** 한글(HWP)·워드에 붙여 넣으면 테두리가 있는 표가 되도록 복사한다. */
  async function copyTable(t) {
    var c = t.cloneNode(true); c.setAttribute('border', '1'); c.style.cssText = 'border-collapse:collapse;font-family:맑은 고딕;font-size:10pt';
    c.querySelectorAll('th,td').forEach(function (x) { x.style.cssText = 'border:1px solid #888;padding:4px 6px;' + (x.tagName === 'TH' ? 'background:#e0f0e8;font-weight:bold;text-align:center' : x.className.indexOf('r') === 0 ? 'text-align:right' : ''); });
    var plain = [].map.call(t.rows, function (r) { return [].map.call(r.cells, function (x) { return x.textContent; }).join('\t'); }).join('\n');
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([c.outerHTML], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]); toast('표를 복사했습니다. 한글이나 워드에 붙여 넣으세요.'); }
    catch (e) {
      // 권한이 막힌 브라우저: 화면의 표를 골라 옛 방식으로 복사
      var r = document.createRange(), sel = getSelection(); r.selectNode(t); sel.removeAllRanges(); sel.addRange(r);
      var ok = document.execCommand('copy'); if (ok) sel.removeAllRanges();
      toast(ok ? '표를 복사했습니다. 한글이나 워드에 붙여 넣으세요.' : '자동 복사가 막혔습니다. 선택된 표를 Ctrl+C로 복사해 주세요.', !ok);
    }
  }
  function csv(list) {
    var rows = [['날짜', '교과', '수업 주제', '핵심 질문', '검증 활동', 'AI 신호등', '나눔교사', '참관 신청', '출석 확인', '외부 참관']].concat(list.map(function (s) { return [s.date, s.subject, s.topic, s.coreQuestion, s.verify, s.aiLight, s.teacherName, apps(s.id).length || '', apps(s.id).filter(function (a) { return a.attended; }).length || '', s.external || '']; }));
    var txt = '\ufeff' + rows.map(function (r) { return r.map(function (v) { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var a = h('a', { href: URL.createObjectURL(new Blob([txt], { type: 'text/csv' })), download: (S.mode === 'demo' ? '[시연용] ' : '') + '공개수업 목록.csv' }); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ═════ 설정 ═════ */
  PAGES.set = function () {
    var st = S.state, live = S.mode === 'live', t = teacher() || {}, out = [head('설정', S.me.admin ? '배점과 등급, 교사 계정을 관리합니다.' : '내 정보를 관리합니다.')];
    var asked = live && S.me.admin ? st.teachers.filter(function (x) { return x.resetState; }) : [];
    if (asked.length) out.push(resetBox(asked));
    if (live && S.me.super) { /* 슈퍼관리자는 학교에 내 정보가 없다 */ }
    else if (live) out.push(h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', { style: 'margin-bottom:10px' }, '내 정보'), form([S.me.name === '운영 담당자' ? null : h('div', { class: 'two' }, field('교과', 'subject', { value: t.subject, max: 20 }), field('이메일', 'email', { type: 'email', value: t.email })), h('div', { class: 'two' }, field('현재 비밀번호', 'oldPw', { type: 'password', auto: 'current-password' }), field('새 비밀번호', 'newPw', { type: 'password', hint: '바꿀 때만, 8자 이상', auto: 'new-password' }))], '저장', async function (d) { var r = await S.post('saveProfile', d); S.openLive(r); refresh(); toast(r.msg); })));
    else out.push(h('p', { class: 'card muted' }, '시연 화면에서는 내 정보와 학교 연결 설정을 바꿀 수 없습니다. 배점과 등급은 바꿔 보실 수 있습니다.'));
    if (!S.me.admin) return out;
    if (live) out.push(h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', { style: 'margin-bottom:10px' }, '학교 설정'), form([field('학교명', 'schoolName', { value: st.inst.name, max: 40 }), field('구글 드라이브 폴더 주소', 'driveUrl', { value: st.inst.driveUrl, hint: '지도안과 참관록 파일을 모을 곳' })], '저장', async function (d) { var r = await S.post('saveConfig', d); S.openLive(r); refresh(); toast(r.msg); })));
    out.push(h('div', { class: 'grid g2e', style: 'margin-top:16px;align-items:start' },
      h('section', { class: 'card' }, h('h2', { style: 'margin-bottom:10px' }, '활동 배점'), form(st.settings.map(function (s) { return field(s.key, s.key, { type: 'number', min: 0, value: s.score, hint: s.desc }); }), '배점 저장', async function (d) { var r = await S.act('saveScores', { scores: d }, refresh); toast(r.msg); })),
      h('section', { class: 'card' }, h('h2', { style: 'margin-bottom:10px' }, '성장 단계'), form(st.levels.map(function (l, i) { return h('div', { style: 'display:grid;grid-template-columns:58px 1fr 84px 52px;gap:8px' }, ['icon', 'name', 'minScore', 'color'].map(function (k) { return h('input', { name: k + i, value: l[k], type: k === 'color' ? 'color' : k === 'minScore' ? 'number' : 'text', 'aria-label': l.name + ' ' + { icon: '아이콘', name: '이름', minScore: '필요 점수', color: '색' }[k], style: k === 'color' ? 'padding:4px' : null }); })); }), '등급 저장', async function (d) {
        var r = await S.act('saveLevels', { levels: st.levels.map(function (l, i) { return { icon: d['icon' + i], name: d['name' + i], minScore: d['minScore' + i], color: d['color' + i], desc: l.desc }; }) }, refresh); toast(r.msg); }))));
    var order = { '대기': 0, '승인': 1, '중지': 2 }, list = st.teachers.slice().sort(function (a, b) { return (order[a.status] || 0) - (order[b.status] || 0) || a.name.localeCompare(b.name, 'ko'); });
    out.push(h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, '교사 계정 ' + list.length + '명'), h('div', { class: 'tw' }, h('table', null, h('tbody', null, list.map(function (x) {
      return h('tr', null, h('td', { class: 'nw' }, h('b', null, x.name), x.boss ? h('span', { class: 'tag', style: 'margin-left:6px' }, '관리자') : null), h('td', null, x.subject), h('td', null, h('span', { class: 'tag ' + (x.status === '승인' ? 'open' : x.status === '대기' ? 'plan' : 'no') }, x.status)), h('td', { class: 'r nw' },
        btn(x.status === '승인' ? '중지' : '승인', 'line', function (e) { act('setTeacherStatus', { name: x.name, status: x.status === '승인' ? '중지' : '승인' }, e.currentTarget); }), ' ',
        live && S.me.super ? btn(x.boss ? '관리자에서 빼기' : '관리자로', 'line', async function (e) { var b = e.currentTarget; b.disabled = true; try { var r = await S.post('setTeacherAdmin', { name: x.name, admin: !x.boss }); S.openLive(r); refresh(); toast(r.msg); } catch (y) { toast(y.message, true); b.disabled = false; } }) : null, ' ',
        live ? btn('임시 비밀번호', 'line', function () { ask('임시 비밀번호를 만들까요?', x.name + ' 선생님의 지금 비밀번호는 더 이상 쓸 수 없게 됩니다.', '만들기', async function () { try { var r = await S.post('resetPassword', { name: x.name }); openModal(function () { return [top('임시 비밀번호'), h('p', null, x.name + ' 선생님께 직접 전해 주세요. 이 창을 닫으면 다시 볼 수 없습니다.'), h('p', { style: 'font-size:1.6rem;font-weight:800;margin-top:12px;user-select:all' }, r.temp)]; }); } catch (e) { toast(e.message, true); } }); }) : null));
    }))))));
    return out;
  };

  /* ═════ 시작: ?demo=teacher|admin#화면 으로 바로 열 수 있다 ═════ */
  (async function () {
    var role = new URLSearchParams(location.search).get('demo'), v = location.hash.slice(1); if (!PAGES[v]) v = 'home';
    if (role === 'teacher' || role === 'admin') return demo(role, v);
    if (C.GAS_URL && await S.resume()) return S.mode === 'super' ? refresh() : go(v);
    landing(); loadInsts();
  })();
})();
