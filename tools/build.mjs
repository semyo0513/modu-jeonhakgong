/** js/logic.js·data/seed.json → GAS용 Logic.gs·Seed.gs, 브라우저용 js/seed.js 생성 */
import { readFileSync, writeFileSync } from 'node:fs';
const at = p => new URL('../' + p, import.meta.url);
const note = '// 자동 생성 파일입니다. 직접 고치지 말고 node tools/build.mjs 를 실행하세요.\n';
const seed = readFileSync(at('data/seed.json'), 'utf8');
writeFileSync(at('gas/Logic.gs'), note + readFileSync(at('js/logic.js'), 'utf8'));
writeFileSync(at('gas/Seed.gs'), note + 'var SEED = ' + seed + ';\n');
writeFileSync(at('js/seed.js'), note + 'window.SEED = ' + seed.replace(/</g, '\\u003c') + ';\n');
