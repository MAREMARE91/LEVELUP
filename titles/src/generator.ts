// 二つ名（称号）生成エンジン
// 同じ入力からは必ず同じ称号を返す純粋関数。乱数は使わない。
// 評価の順番: 隠し称号 → Core（ビルド） → Prefix（直近の伸び）

import { STAT_KEYS } from './types.ts';
import type {
  BuildKey, GeneratedTitle, SecretTitle, SecretTitleId, SecretTitlesFile,
  StatKey, Tier, TitleInput, TitlePart, TitlePartsFile, TitleSegment,
} from './types.ts';

export const TITLE_STEP = 5;
export const MAX_LEVEL = 1000;
const DEFAULT_INITIAL = 10;

/** 称号を決めるレベル（5刻み）。Lv5未満は null */
export function titleLevelOf(level: number): number | null {
  const lv = Math.min(MAX_LEVEL, Math.floor(level));
  if (lv < TITLE_STEP) return null;
  return Math.floor(lv / TITLE_STEP) * TITLE_STEP;
}

/** Tier: Lv5〜95 → 1, Lv100〜195 → 2 … Lv900〜1000 → 10 */
export function tierOf(titleLevel: number): Tier {
  return Math.min(10, Math.floor(titleLevel / 100) + 1) as Tier;
}

/** fullText と fullRubyText を作る */
export function composeText(segments: TitleSegment[]): { fullText: string; fullRubyText: string } {
  const fullText = segments.map((s) => s.text).join('');
  const rubies = segments.filter((s) => s.ruby).map((s) => s.ruby as string);
  const fullRubyText = rubies.length > 0 ? `${fullText}（${rubies.join('・')}）` : fullText;
  return { fullText, fullRubyText };
}

/** ステータスを値の大きい順に並べる（同じ値は STAT_KEYS の順） */
export function rankStats(values: Record<StatKey, number>): StatKey[] {
  return [...STAT_KEYS].sort((a, b) => values[b] - values[a] || STAT_KEYS.indexOf(a) - STAT_KEYS.indexOf(b));
}

function pairKey(a: StatKey, b: StatKey): BuildKey {
  const [x, y] = STAT_KEYS.indexOf(a) < STAT_KEYS.indexOf(b) ? [a, b] : [b, a];
  return `${x}_${y}` as BuildKey;
}

function initialOf(input: TitleInput): Record<StatKey, number> {
  return input.initialStats ?? { STR: DEFAULT_INITIAL, VIT: DEFAULT_INITIAL, AGI: DEFAULT_INITIAL, INT: DEFAULT_INITIAL, SEN: DEFAULT_INITIAL };
}

/** 初期値から振ったポイント（マイナスにはしない） */
function allocatedOf(input: TitleInput): Record<StatKey, number> {
  const init = initialOf(input);
  const out = {} as Record<StatKey, number>;
  for (const k of STAT_KEYS) out[k] = Math.max(0, input.stats[k] - init[k]);
  return out;
}

/** 隠し称号の判定。当てはまらなければ null */
export function detectSecret(input: TitleInput, titleLevel: number): SecretTitleId | null {
  const level = Math.min(MAX_LEVEL, Math.floor(input.level));
  const init = initialOf(input);
  const alloc = allocatedOf(input);
  const allocTotal = STAT_KEYS.reduce((s, k) => s + alloc[k], 0);
  const raised = STAT_KEYS.filter((k) => input.stats[k] !== init[k]);
  const atInit = (k: StatKey) => input.stats[k] === init[k];

  if (level >= 1000) return 'SECRET_MILLENNIUM_GOD';

  if (level >= 100 && titleLevel % 100 === 0 && allocTotal > 0) {
    const v = input.stats.STR;
    if (STAT_KEYS.every((k) => input.stats[k] === v)) return 'SECRET_PERFECT_BALANCE';
  }

  if (level >= 100 && raised.length === 1) return 'SECRET_PURE_ONE';

  if (level >= 300 && allocTotal > 0) {
    if (atInit('VIT') && (alloc.STR + alloc.AGI) / allocTotal >= 0.8) return 'SECRET_GLASS_CANNON';
    if (atInit('STR') && (alloc.VIT + alloc.SEN) / allocTotal >= 0.8) return 'SECRET_PACIFIST';
  }
  return null;
}

/** Core: ビルドと index（0〜3）を決める */
export function decideCore(stats: Record<StatKey, number>): { build: BuildKey; index: number } {
  const order = rankStats(stats);
  const total = STAT_KEYS.reduce((s, k) => s + stats[k], 0);
  if (total <= 0) return { build: 'BALANCED', index: 0 };
  const [k1, k2, k3] = order;
  const top1 = stats[k1], top2 = stats[k2], top3 = stats[k3];
  const min = stats[order[4]];

  const spread = (top1 - min) / total;
  if (spread < 0.10) {
    return { build: 'BALANCED', index: Math.min(3, Math.floor(spread / 0.025)) };
  }

  const gap12 = (top1 - top2) / total;
  const gap23 = (top2 - top3) / total;
  if (gap12 < 0.15 && gap23 >= 0.10) {
    return { build: pairKey(k1, k2), index: Math.min(3, Math.floor(gap12 / 0.0375)) };
  }

  const index = gap12 < 0.15 ? 0 : gap12 < 0.30 ? 1 : gap12 < 0.50 ? 2 : 3;
  return { build: k1, index };
}

/** Prefix: 直近5レベルで一番伸びたステータスと index（0〜3）を決める */
export function decidePrefix(input: TitleInput): { stat: StatKey; index: number } {
  const recent = input.recentGrowth;
  const recentTotal = STAT_KEYS.reduce((s, k) => s + Math.max(0, recent[k]), 0);

  // 直近の伸びが無いときは、これまでに振ったポイントで代わりに決める
  const alloc = allocatedOf(input);
  const base = recentTotal > 0 ? recent : alloc;
  const baseTotal = recentTotal > 0 ? recentTotal : STAT_KEYS.reduce((s, k) => s + alloc[k], 0);

  // 一番伸びた順。同じなら累積値が高い方、さらに同じなら STAT_KEYS の順
  const stat = [...STAT_KEYS].sort((a, b) =>
    base[b] - base[a] || input.stats[b] - input.stats[a] || STAT_KEYS.indexOf(a) - STAT_KEYS.indexOf(b))[0];

  if (baseTotal <= 0) return { stat, index: 3 };
  const focus = Math.max(0, base[stat]) / baseTotal;
  const index = focus >= 1 ? 0 : focus >= 0.8 ? 1 : focus >= 0.6 ? 2 : 3;
  return { stat, index };
}

/** 二つ名を生成する。Lv5未満は null */
export function generateTitle(
  input: TitleInput,
  parts: TitlePartsFile,
  secrets: SecretTitlesFile,
): GeneratedTitle | null {
  const titleLevel = titleLevelOf(input.level);
  if (titleLevel === null) return null;
  const tier = tierOf(titleLevel);

  // 1. 隠し称号
  const secretId = detectSecret(input, titleLevel);
  if (secretId) {
    const secret = secrets.secrets.find((s: SecretTitle) => s.id === secretId);
    if (secret) {
      const segments = secret.title.segments.map((s) => ({ ...s }));
      return { ...composeText(segments), segments, isSecret: true, tier, titleLevel, secretId };
    }
  }

  const dict = parts.tiers[`${tier}`];
  if (!dict) throw new Error(`Tier ${tier} の辞書がありません`);

  // 2. Core
  const core = decideCore(input.stats);
  const corePart: TitlePart = dict.core[core.build][core.index];

  // 3. Prefix
  const prefix = decidePrefix(input);
  const prefixPart: TitlePart = dict.prefix[prefix.stat][prefix.index];

  const segments = [...prefixPart.segments, ...corePart.segments].map((s) => ({ ...s }));
  return {
    ...composeText(segments),
    segments,
    isSecret: false,
    tier,
    titleLevel,
    build: core.build,
    coreIndex: core.index,
    prefixStat: prefix.stat,
    prefixIndex: prefix.index,
  };
}
