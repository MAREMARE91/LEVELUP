// 称号パーツの検証と統合
// 使い方: node titles/scripts/validate_and_merge.ts
// data/parts_tier_1_5.json と data/parts_tier_6_10.json を検証し、
// エラー0件のときだけ data/title_parts.json に1つにまとめる。

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_KEYS, STAT_KEYS } from '../src/types.ts';
import type { SecretTitlesFile, TitlePart, TitlePartsFile } from '../src/types.ts';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const PARTS_PER_TIER = STAT_KEYS.length * 4 + BUILD_KEYS.length * 4; // 20 + 64 = 84
const FILES: { name: string; tiers: number[] }[] = [
  { name: 'parts_tier_1_5.json', tiers: [1, 2, 3, 4, 5] },
  { name: 'parts_tier_6_10.json', tiers: [6, 7, 8, 9, 10] },
];
const KATAKANA = /^[ァ-ヺ・ー]+$/; // カタカナ・「・」・「ー」だけ

const errors: string[] = [];
const err = (msg: string) => errors.push(msg);
const textOf = (p: TitlePart) => p.segments.map((s) => s.text).join('');

/** 1個のパーツの形とルビを調べる */
function checkPart(p: TitlePart, where: string, tier: number): boolean {
  if (!p || !Array.isArray(p.segments) || p.segments.length === 0) {
    err(`${where}: segments がありません`);
    return false;
  }
  let rubyCount = 0;
  for (const [i, s] of p.segments.entries()) {
    if (typeof s.text !== 'string' || s.text.trim() === '') err(`${where}: segments[${i}] の text が空です`);
    if (/省略|\.\.\.|…|\/\//.test(s.text ?? '')) err(`${where}: 略記らしき文字があります「${s.text}」`);
    if (s.ruby !== undefined) {
      rubyCount++;
      if (typeof s.ruby !== 'string' || !KATAKANA.test(s.ruby)) err(`${where}: ルビはカタカナ・「・」・「ー」だけにしてください「${s.ruby}」`);
      if (/^・|・$|・・/.test(s.ruby)) err(`${where}: ルビの「・」の位置がおかしいです「${s.ruby}」`);
    }
  }
  if (tier <= 2 && rubyCount > 0) err(`${where}: Tier${tier} はルビなしです「${textOf(p)}」`);
  if (tier >= 3 && rubyCount === 0) err(`${where}: Tier${tier} はルビが必要です「${textOf(p)}」`);
  return true;
}

const seen = new Map<string, string>(); // 文言 → 最初に出た場所
function checkDuplicate(text: string, where: string) {
  const first = seen.get(text);
  if (first) err(`${where}: 「${text}」が ${first} と重複しています`);
  else seen.set(text, where);
}

// 隠し称号も重複チェックの対象にする
const secrets = JSON.parse(readFileSync(join(DATA, 'secret_titles.json'), 'utf8')) as SecretTitlesFile;
if (secrets.secrets?.length !== 5) err(`secret_titles.json: 隠し称号は5種必要です（${secrets.secrets?.length ?? 0}種）`);
for (const s of secrets.secrets ?? []) {
  checkPart(s.title, `secret ${s.id}`, 10);
  checkDuplicate(textOf(s.title), `secret ${s.id}`);
}

const merged: TitlePartsFile = { tiers: {} };
let grandTotal = 0;

for (const file of FILES) {
  let json: TitlePartsFile;
  try {
    json = JSON.parse(readFileSync(join(DATA, file.name), 'utf8'));
  } catch (e) {
    err(`${file.name}: 読み込めません（${(e as Error).message}）`);
    continue;
  }
  let count = 0;
  const extra = Object.keys(json.tiers ?? {}).filter((t) => !file.tiers.includes(Number(t)));
  if (extra.length) err(`${file.name}: 想定外の Tier があります（${extra.join(', ')}）`);

  for (const tier of file.tiers) {
    const dict = json.tiers?.[`${tier}` as '1'];
    if (!dict) { err(`${file.name}: Tier${tier} がありません`); continue; }

    for (const stat of STAT_KEYS) {
      const list = dict.prefix?.[stat];
      if (!Array.isArray(list) || list.length !== 4) { err(`${file.name}: Tier${tier} prefix.${stat} は4個必要です`); continue; }
      list.forEach((p, i) => {
        const where = `${file.name} T${tier} prefix.${stat}[${i}]`;
        if (checkPart(p, where, tier)) { count++; checkDuplicate(textOf(p), where); }
      });
    }
    for (const build of BUILD_KEYS) {
      const list = dict.core?.[build];
      if (!Array.isArray(list) || list.length !== 4) { err(`${file.name}: Tier${tier} core.${build} は4個必要です`); continue; }
      list.forEach((p, i) => {
        const where = `${file.name} T${tier} core.${build}[${i}]`;
        if (checkPart(p, where, tier)) {
          count++;
          checkDuplicate(textOf(p), where);
          if (textOf(p).startsWith('の')) err(`${where}: Core は「の」で始めないでください`);
        }
      });
    }

    // 同じ Tier の Prefix と Core をすべて組み合わせて「のの」を調べる
    const prefixes = STAT_KEYS.flatMap((k) => dict.prefix?.[k] ?? []);
    const cores = BUILD_KEYS.flatMap((k) => dict.core?.[k] ?? []);
    for (const p of prefixes) for (const c of cores) {
      const joined = textOf(p) + textOf(c);
      if (joined.includes('のの')) err(`${file.name} T${tier}: 「${joined}」で「のの」が続きます`);
      // 同じ言葉の重なり（例: 天啓の天啓の代行者、次元を裂く次元の魔剣）も読みにくいので不可
      const head = p.segments.find((s) => s.ruby)?.text ?? p.segments[0].text.replace(/(の|な|なる|たる|き|い)$/, '');
      const words = new Set<string>(head.length >= 2 ? [head] : []);
      for (let i = 0; i + 1 < head.length; i++) {
        const w = head.slice(i, i + 2);
        if (/^[\u4E00-\u9FFF々]{2}$/.test(w)) words.add(w); // 漢字2文字の並び
      }
      const hit = [...words].find((w) => textOf(c).includes(w));
      if (hit) err(`${file.name} T${tier}: 「${joined}」で「${hit}」が重なります`);
      // ルビの単語の重なり（例: ディメンシオ・ディメンシオ・ルーン）も不可
      const rubyWords = (x: TitlePart) => x.segments.filter((s) => s.ruby).flatMap((s) => (s.ruby as string).split('・'));
      const pw = new Set(rubyWords(p));
      const rhit = rubyWords(c).find((w) => pw.has(w));
      if (rhit) err(`${file.name} T${tier}: 「${joined}」でルビ「${rhit}」が重なります`);
    }
    merged.tiers[`${tier}` as '1'] = dict;
  }
  if (count !== PARTS_PER_TIER * file.tiers.length) {
    err(`${file.name}: パーツ数が ${count} 個です（${PARTS_PER_TIER * file.tiers.length} 個必要）`);
  }
  console.log(`${file.name}: ${count} パーツ`);
  grandTotal += count;
}

if (grandTotal !== PARTS_PER_TIER * 10) err(`合計 ${grandTotal} パーツです（${PARTS_PER_TIER * 10} 個必要）`);

if (errors.length > 0) {
  console.error(`\nエラー ${errors.length} 件`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

writeFileSync(join(DATA, 'title_parts.json'), JSON.stringify(merged, null, 2) + '\n');
console.log(`\nエラー 0 件。合計 ${grandTotal} パーツを data/title_parts.json にまとめました。`);
