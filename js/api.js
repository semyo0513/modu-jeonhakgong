/** 서버(GAS) 통신과 상태 보관. 화면은 Store만 쓴다. */
(function () {
  var C = window.CONFIG;

  async function request(method, action, payload, token) {
    if (!C.GAS_URL) throw new Error('서버 주소가 없습니다.');
    var ac = new AbortController(), t = setTimeout(function () { ac.abort(); }, C.TIMEOUT_MS), res;
    try {
      res = method === 'GET'
        ? await fetch(C.GAS_URL + '?action=' + encodeURIComponent(action), { signal: ac.signal })
        : await fetch(C.GAS_URL, { method: 'POST', body: JSON.stringify({ action: action, token: token, payload: payload || {} }), signal: ac.signal });
      var data = await res.json();
      if (!data.ok) { var e = new Error(data.msg || '요청을 처리하지 못했습니다.'); e.server = true; e.auth = data.auth; throw e; }
      return data;
    } catch (err) {
      if (err.server) throw err;
      throw new Error('서버에 연결하지 못했습니다. 인터넷 상태를 확인하고 다시 해 주세요.');
    } finally { clearTimeout(t); }
  }

  var seq = 0;
  function ctx() {
    var now = new Date();
    return {
      now: now.toISOString(),
      today: new Date(now.getTime() + 9 * 36e5).toISOString().slice(0, 10), // 한국 날짜
      id: function (p) { return p + '_local_' + (++seq); }
    };
  }

  window.Store = {
    mode: null,        // 'demo' | 'live'
    state: null, me: null, token: null, source: 'seed', touched: false,
    today: function () { return ctx().today; },
    get: function (action) { return request('GET', action); },
    post: function (action, payload) { return request('POST', action, payload, this.token); },

    /** 시연: 내장 데이터로 바로 열고, 시트의 최신 시연 데이터를 받으면 바꿔 끼운다. */
    openDemo: function (role, onSync) {
      var self = this;
      self.mode = 'demo'; self.state = window.SEED; self.source = 'seed'; self.touched = false; self.token = null;
      self.me = { name: role === 'admin' ? window.SEED.demo.admin : window.SEED.demo.teacher, admin: role === 'admin' };
      if (C.GAS_URL) request('GET', 'demo').then(function (d) {
        if (self.mode !== 'demo') return;
        self.source = 'sheet';
        if (!self.touched) { self.state = d.state; }
        onSync();
      }).catch(function () { /* 연결이 안 되면 내장 데이터로 계속한다 */ });
    },
    /** 슈퍼관리자의 학교 목록 화면 */
    openSuper: function (d) {
      this.mode = 'super'; this.state = null; this.home = { schools: d.schools, logs: d.logs };
      if (d.token) { this.token = this.superToken = d.token; this.me = d.me; }
      this.save();
    },
    /** 학교에서 나와 학교 목록으로 */
    backToSuper: async function () {
      var d = await request('POST', 'superHome', {}, this.superToken);
      this.token = this.superToken; this.me = { inst: '', name: '슈퍼관리자', admin: true, super: true }; this.openSuper(d);
    },
    openLive: function (d) {
      this.mode = 'live'; this.state = d.state; this.source = 'sheet';
      if (d.token) this.token = d.token;
      if (d.me) this.me = d.me;
      this.save();
    },
    save: function () { try { sessionStorage.setItem('jh_live', JSON.stringify({ token: this.token, me: this.me, sup: this.superToken })); } catch (e) { /* 저장이 막힌 환경 */ } },
    resume: async function () {
      var s; try { s = JSON.parse(sessionStorage.getItem('jh_live')); } catch (e) { s = null; }
      if (!s || !s.token) return false;
      this.token = s.token; this.me = s.me; this.superToken = s.sup || null;
      try { if (s.me && s.me.super && !s.me.inst) { this.openSuper(await this.post('superHome')); return true; } this.openLive(await this.post('state')); return true; } catch (e) { this.close(); return false; }
    },
    close: function () { this.mode = this.state = this.me = this.token = this.superToken = this.home = null; try { sessionStorage.removeItem('jh_live'); } catch (e) { /* 무시 */ } },

    /** 규칙 검사 → 화면에 먼저 반영 → 서버 저장. 실패하면 되돌린다. */
    act: async function (action, payload, onChange) {
      var before = this.state, res = Logic.plan(before, action, payload, this.me, ctx());
      this.state = Logic.applyOps(before, res.ops); this.touched = true;
      if (this.mode === 'demo') { onChange(); return res; }
      onChange();
      try { var d = await this.post(action, payload); this.state = d.state; onChange(); return d; }
      catch (e) { this.state = before; onChange(); throw e; }
    }
  };
})();
