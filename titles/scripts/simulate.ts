// 二つ名のシミュレーションテスト
// 使い方: node titles/scripts/simulate.ts
// 1. 840個のパーツがすべて出る可能性があるか
// 2. 16ビルドを Lv1→1000 まで育てたときの称号
// 3. 隠し称号5種の成立・不成立
// 4. 同じ入力で同じ結果になるか（決定性）

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_KEYS, STAT_KEYS } from '../src/types.ts';
import type { BuildKey, SecretTitlesFile, StatKey, TitleInput, TitlePartsFile } from '../src/types.ts';
import { decideCore, decidePrefix, generateTitle } from '../src/generator.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const parts = JSON.parse(readFileSync(join(ROOT, 'data', 'title_parts.json'), 'utf8')) as TitlePartsFile;
const secrets = JSON.parse(readFileSync(join(ROOT, 'data', 'secret_titles.json'), 'utf8')) as SecretTitlesFile;

const out: string[] = [];
const log = (s = '') => { out.push(s); console.log(s); };
let failures = 0;
const check = (ok: boolean, label: string) => { if (!ok) failures++; log(`${ok ? '✓' : '✗'} ${label}`); };

type Stats = Record<StatKey, number>;
const zero = (): Stats => ({ STR: 0, VIT: 0, AGI: 0, INT: 0, SEN: 0 });
const plus10 = (a: Stats): Stats => ({ STR: a.STR + 10, VIT: a.VIT + 10, AGI: a.AGI + 10, INT: a.INT + 10, SEN: a.SEN + 10 });

/** 重みに沿って毎レベル5ポイントを振る（いつも同じ結果になる配り方） */
function growth(weights: Partial<Stats>, maxLv: number): Stats[] {
  const w = { ...zero(), ...weights };
  const wsum = STAT_KEYS.reduce((s, k) => s + w[k], 0);
  const history: Stats[] = [zero(), zero()]; // index = レベル
  const cur = zero();
  for (let lv = 2; lv <= maxLv; lv++) {
    for (let p = 0; p < 5; p++) {
      const given = STAT_KEYS.reduce((s, k) => s + cur[k], 0) + 1;
      const pick = [...STAT_KEYS].sort((a, b) =>
        (w[b] / wsum * given - cur[b]) - (w[a] / wsum * given - cur[a]) || STAT_KEYS.indexOf(a) - STAT_KEYS.indexOf(b))[0];
      cur[pick]++;
    }
    history[lv] = { ...cur };
  }
  return history;
}

function inputAt(history: Stats[], lv: number): TitleInput {
  const now = history[lv], before = history[Math.max(1, lv - 5)];
  const recent = zero();
  for (const k of STAT_KEYS) recent[k] = now[k] - before[k];
  return { level: lv, stats: plus10(now), recentGrowth: recent };
}

// ---------- 1. パーツの到達チェック ----------
log('■ 1. 840パーツの到達チェック');
const coreHit = new Set<string>();
const prefixHit = new Set<string>();
let seed = 12345;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; // テスト専用の疑似乱数
for (let i = 0; i < 300000; i++) {
  const s = zero(), r = zero();
  const scale = 1 + Math.floor(rand() * 400);
  for (const k of STAT_KEYS) {
    s[k] = 10 + Math.floor(rand() ** (1 + rand() * 3) * scale);
    r[k] = rand() < 0.4 ? 0 : Math.floor(rand() * 25);
  }
  const c = decideCore(s);
  coreHit.add(`${c.build}:${c.index}`);
  const p = decidePrefix({ level: 50, stats: s, recentGrowth: r });
  prefixHit.add(`${p.stat}:${p.index}`);
}
const missingCore = BUILD_KEYS.flatMap((b) => [0, 1, 2, 3].map((i) => `${b}:${i}`)).filter((k) => !coreHit.has(k));
const missingPrefix = STAT_KEYS.flatMap((s) => [0, 1, 2, 3].map((i) => `${s}:${i}`)).filter((k) => !prefixHit.has(k));
check(missingCore.length === 0, `Core 16ビルド×4段階 = 64通りすべてに到達（不足: ${missingCore.join(', ') || 'なし'}）`);
check(missingPrefix.length === 0, `Prefix 5ステータス×4段階 = 20通りすべてに到達（不足: ${missingPrefix.join(', ') || 'なし'}）`);
check(Object.keys(parts.tiers).length === 10, 'Tier 1〜10 の辞書がそろっている → (64 + 20) × 10 = 840 パーツすべてに到達可能');

// ---------- 2. 16ビルドの育成シミュレーション ----------
log('');
log('■ 2. 16ビルドの育成シミュレーション（毎レベル5ポイント、Lv5〜1000）');
const others = (main: StatKey[], each: number): Partial<Stats> =>
  Object.fromEntries(STAT_KEYS.filter((k) => !main.includes(k)).map((k) => [k, each]));
const plans: { build: BuildKey; weights: Partial<Stats> }[] = [
  ...(['STR', 'VIT', 'AGI', 'INT', 'SEN'] as StatKey[]).map((k) => ({ build: k as BuildKey, weights: { ...others([k], 0.1), [k]: 0.6 } })),
  ...BUILD_KEYS.filter((b) => b.includes('_')).map((b) => {
    const [a, c] = b.split('_') as StatKey[];
    return { build: b, weights: { ...others([a, c], 0.25 / 3), [a]: 0.4, [c]: 0.35 } };
  }),
  { build: 'BALANCED', weights: { STR: 0.21, VIT: 0.2, AGI: 0.2, INT: 0.2, SEN: 0.19 } },
];
const SHOW = [5, 50, 150, 250, 350, 450, 550, 650, 750, 850, 950, 995];
for (const plan of plans) {
  const h = growth(plan.weights, 1000);
  let matched = 0, steps = 0, secretCount = 0;
  for (let lv = 5; lv <= 1000; lv += 5) {
    const t = generateTitle(inputAt(h, lv), parts, secrets)!;
    steps++;
    if (t.isSecret) secretCount++;
    else if (t.build === plan.build) matched++;
  }
  log('');
  log(`【${plan.build}】 ${steps}回中 ${matched}回が ${plan.build} 判定（隠し称号 ${secretCount}回）`);
  for (const lv of SHOW) {
    const t = generateTitle(inputAt(h, lv), parts, secrets)!;
    const info = t.isSecret ? `隠し ${t.secretId}` : `${t.build}[${t.coreIndex}] / ${t.prefixStat}[${t.prefixIndex}]`;
    log(`  Lv${String(lv).padStart(4)} T${String(t.tier).padStart(2)}  ${t.fullRubyText}   … ${info}`);
  }
  const t500 = generateTitle(inputAt(h, 500), parts, secrets)!;
  check(t500.isSecret || t500.build === plan.build, `${plan.build}: Lv500 の判定が ${plan.build}${t500.isSecret ? '（隠し称号）' : ''}`);
}

// ---------- 3. 隠し称号ルート ----------
log('');
log('■ 3. 隠し称号ルート');
const titleAt = (w: Partial<Stats>, lv: number) => generateTitle(inputAt(growth(w, lv), lv), parts, secrets)!;
const show = (label: string, t: ReturnType<typeof titleAt>, expectSecret: string | null) => {
  const ok = expectSecret ? t.secretId === expectSecret : !t.isSecret;
  check(ok, `${label} → ${t.fullRubyText}`);
};
const even = { STR: 1, VIT: 1, AGI: 1, INT: 1, SEN: 1 };
show('完全なる均衡: 5つ均等で Lv100', titleAt(even, 100), 'SECRET_PERFECT_BALANCE');
show('完全なる均衡: 5つ均等で Lv200', titleAt(even, 200), 'SECRET_PERFECT_BALANCE');
show('（不成立）5つ均等でも Lv105 は節目ではない', titleAt(even, 105), null);
show('（不成立）5つ均等でも Lv95 はレベル不足', titleAt(even, 95), null);
show('一点突破: STRだけで Lv100', titleAt({ STR: 1 }, 100), 'SECRET_PURE_ONE');
show('一点突破: SENだけで Lv555', titleAt({ SEN: 1 }, 555), 'SECRET_PURE_ONE');
show('（不成立）STRだけでも Lv95 はレベル不足', titleAt({ STR: 1 }, 95), null);
show('硝子の覇王: STRとAGIだけで Lv300', titleAt({ STR: 1, AGI: 1 }, 300), 'SECRET_GLASS_CANNON');
show('硝子の覇王: STR4・AGI4・INT1・SEN1 で Lv400（80%ちょうど）', titleAt({ STR: 4, AGI: 4, INT: 1, SEN: 1 }, 400), 'SECRET_GLASS_CANNON');
show('（不成立）STRとAGIだけでも Lv295 はレベル不足', titleAt({ STR: 1, AGI: 1 }, 295), null);
show('（不成立）VITに少しでも振ると不成立', titleAt({ STR: 10, AGI: 10, VIT: 1 }, 300), null);
show('（不成立）STR+AGI が80%未満', titleAt({ STR: 3, AGI: 3, INT: 2, SEN: 2 }, 300), null);
show('聖者: VITとSENだけで Lv300', titleAt({ VIT: 1, SEN: 1 }, 300), 'SECRET_PACIFIST');
show('聖者: VIT9・SEN8・INT3 で Lv600（85%）', titleAt({ VIT: 9, SEN: 8, INT: 3 }, 600), 'SECRET_PACIFIST');
show('（不成立）STRに少しでも振ると不成立', titleAt({ VIT: 10, SEN: 10, STR: 1 }, 300), null);
show('千年の天帝: Lv1000（どのビルドでも）', titleAt({ STR: 3, INT: 2, VIT: 1, AGI: 1, SEN: 1 }, 1000), 'SECRET_MILLENNIUM_GOD');
show('千年の天帝: Lv1000 は完全な均衡より優先', titleAt(even, 1000), 'SECRET_MILLENNIUM_GOD');
show('（不成立）Lv995 はまだ届かない', titleAt({ STR: 3, INT: 2, VIT: 1, AGI: 1, SEN: 1 }, 995), null);

// ---------- 4. 決定性・境界 ----------
log('');
log('■ 4. 決定性と境界');
const sample: TitleInput = { level: 437, stats: { STR: 512, VIT: 300, AGI: 610, INT: 120, SEN: 643 }, recentGrowth: { STR: 0, VIT: 0, AGI: 10, INT: 0, SEN: 15 } };
const a = JSON.stringify(generateTitle(sample, parts, secrets));
const same = Array.from({ length: 1000 }, () => JSON.stringify(generateTitle(sample, parts, secrets))).every((x) => x === a);
check(same, `同じ入力を1000回 → すべて同じ結果（${generateTitle(sample, parts, secrets)!.fullRubyText}）`);
const src = readFileSync(join(ROOT, 'src', 'generator.ts'), 'utf8');
check(!/Math\.random|Date\.now|new Date/.test(src), 'generator.ts に Math.random・時刻の読み取りが無い');
check(generateTitle({ ...sample, level: 4 }, parts, secrets) === null, 'Lv4 では称号なし（null）');
check(generateTitle({ ...sample, level: 5 }, parts, secrets)!.tier === 1, 'Lv5 は Tier1');
check(generateTitle({ ...sample, level: 99 }, parts, secrets)!.titleLevel === 95, 'Lv99 の称号は Lv95 のもの');
check(generateTitle({ ...sample, level: 100 }, parts, secrets)!.tier === 2, 'Lv100 は Tier2');
check(generateTitle({ ...sample, level: 995 }, parts, secrets)!.tier === 10, 'Lv995 は Tier10');
const noRuby = generateTitle({ ...sample, level: 150 }, parts, secrets)!;
check(noRuby.fullRubyText === noRuby.fullText, `Tier2 はルビなしで fullRubyText = fullText（${noRuby.fullText}）`);

log('');
log(failures === 0 ? '結果: すべて合格' : `結果: ${failures} 件の不合格`);
writeFileSync(join(ROOT, 'simulation_result.txt'), out.join('\n') + '\n');
process.exit(failures === 0 ? 0 : 1);
