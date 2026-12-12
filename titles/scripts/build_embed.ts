// アプリ（index.html）に埋め込むための1ファイルを作る
// 使い方: node titles/scripts/validate_and_merge.ts && node titles/scripts/build_embed.ts
// できるもの: dist/titles_embed.js（生成エンジン＋840パーツ＋隠し称号。外部ファイルに頼らない）

import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'src', 'generator.ts'), 'utf8');
let js = stripTypeScriptTypes(src)
  .replace(/^import[\s\S]*?from\s+'[^']+';\s*$/gm, '')
  .replace(/^export /gm, '')
  .replace(/(\S) {2,}(?=[),;=\]])/g, '$1') // 型を消した跡の空白をつめる
  .replace(/\) {2,}\{/g, ') {')
  .replace(/(\S) {2,}(?=\S)/g, '$1 ');
js = js.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');

const parts = JSON.stringify(JSON.parse(readFileSync(join(ROOT, 'data', 'title_parts.json'), 'utf8')));
const secrets = JSON.stringify(JSON.parse(readFileSync(join(ROOT, 'data', 'secret_titles.json'), 'utf8')));

const out = `// 二つ名の生成エンジン（titles/scripts/build_embed.ts で自動生成。直接は直さない）
const TITLES = (() => {
const STAT_KEYS = ['STR', 'VIT', 'AGI', 'INT', 'SEN'];
${js.trim()}
const PARTS = ${parts};
const SECRETS = ${secrets};
// core: ステータスだけで決まる後半（二つ名の前半はアプリが行動から決める。v0.11.0〜）
const core = (input) => { const tl = titleLevelOf(input.level); if (tl === null) return null; const c = decideCore(input.stats); return PARTS.tiers[String(tierOf(tl))].core[c.build][c.index].segments.map((x) => ({ ...x })); };
return { generate: (input) => generateTitle(input, PARTS, SECRETS), core, titleLevelOf, tierOf };
})();
`;
writeFileSync(join(ROOT, 'dist', 'titles_embed.js'), out);
console.log(`dist/titles_embed.js を作りました（${out.length.toLocaleString()} 文字）`);
