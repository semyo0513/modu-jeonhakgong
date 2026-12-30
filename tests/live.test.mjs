/** 배포된 서버 확인(읽기와 거절만 시험하고 아무것도 저장하지 않는다):  node tests/live.test.mjs */
import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import assert from 'node:assert';
const L = createRequire(import.meta.url)('../js/logic.js'), U = readFileSync(new URL('../js/config.js', import.meta.url), 'utf8').match(/GAS_URL: '([^']+)'/)[1];
const seed = JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url)));
const t0 = Date.now(), post = (action, payload, token) => fetch(U, { method: 'POST', body: JSON.stringify({ action, payload, token }) }).then(r => r.json());
const [demo, inst, a, b, c, d, e] = await Promise.all([
  fetch(U + '?action=demo').then(async r => { const j = await r.json(); console.log('시연 데이터 응답', Date.now() - t0, 'ms'); return j; }), fetch(U + '?action=institutions').then(r => r.json()),
  post('state'), post('addIdea', { title: 'x', content: 'x' }, 'a.b'), post('login', { inst: 'DEMO', id: '임보람', pw: 'x' }), post('registerInstitution', { master: 'x' }), fetch(U).then(r => r.json())]);
const y = L.yearStats(demo.state, 2026);
assert.deepEqual([y.total, y.classes, y.outer, y.subjects.length], [470, 13, 34, 8]);
assert.deepEqual(L.scores(demo.state), L.scores(seed)); // 시트를 거쳐도 점수가 같다
for (const k of ['teachers', 'applications', 'likes', 'schedules', 'reports', 'ideas', 'comments', 'goals']) assert.equal(demo.state[k].length, seed[k].length, k);
assert.deepEqual(demo.state.schedules.map(s => [s.id, s.date, s.topic, s.dayCount, s.capacity]), seed.schedules.map(s => [s.id, s.date, s.topic, s.dayCount, s.capacity]));
assert(!/"pw"|"email"/.test(JSON.stringify([demo, inst])), '개인정보 노출');
for (const x of [a, b, c, d, e]) assert.equal(x.ok, false);
console.log('통과. 기관:', inst.institutions.length, '/ 기관 등록 가능:', inst.canRegister, '/ 거절 문구:', [a, b, c, d, e].map(x => x.msg).join(' | '));
