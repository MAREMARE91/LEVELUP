// 二つ名（称号）生成システムの型定義

/** 5つのステータス */
export type StatKey = 'STR' | 'VIT' | 'AGI' | 'INT' | 'SEN';

export const STAT_KEYS: readonly StatKey[] = ['STR', 'VIT', 'AGI', 'INT', 'SEN'];

/** 2つのステータスの組み合わせ（並びは STAT_KEYS の順） */
export type HybridKey =
  | 'STR_VIT' | 'STR_AGI' | 'STR_INT' | 'STR_SEN'
  | 'VIT_AGI' | 'VIT_INT' | 'VIT_SEN'
  | 'AGI_INT' | 'AGI_SEN'
  | 'INT_SEN';

/** ビルド（Core の分類）: 単独5 + 組み合わせ10 + 均衡1 = 16 */
export type BuildKey = StatKey | HybridKey | 'BALANCED';

export const BUILD_KEYS: readonly BuildKey[] = [
  'STR', 'VIT', 'AGI', 'INT', 'SEN',
  'STR_VIT', 'STR_AGI', 'STR_INT', 'STR_SEN',
  'VIT_AGI', 'VIT_INT', 'VIT_SEN',
  'AGI_INT', 'AGI_SEN',
  'INT_SEN',
  'BALANCED',
];

/** Tier（100レベルごと。Tier1 = Lv5〜95 … Tier10 = Lv900〜1000） */
export type Tier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

/** 称号の1かたまり。ruby はカタカナの読み（英語・ラテン語など） */
export interface TitleSegment {
  text: string;
  ruby?: string;
}

/** 称号パーツ（Prefix または Core 1個） */
export interface TitlePart {
  segments: TitleSegment[];
}

/** 1つの Tier の辞書。index 0〜3 の4個ずつ */
export interface TierDictionary {
  prefix: Record<StatKey, [TitlePart, TitlePart, TitlePart, TitlePart]>;
  core: Record<BuildKey, [TitlePart, TitlePart, TitlePart, TitlePart]>;
}

/** パーツ辞書（分割ファイル / 統合ファイル共通の形） */
export interface TitlePartsFile {
  tiers: Partial<Record<`${Tier}`, TierDictionary>>;
}

/** 隠し称号のID */
export type SecretTitleId =
  | 'SECRET_MILLENNIUM_GOD'
  | 'SECRET_PERFECT_BALANCE'
  | 'SECRET_PURE_ONE'
  | 'SECRET_GLASS_CANNON'
  | 'SECRET_PACIFIST';

export interface SecretTitle {
  id: SecretTitleId;
  /** 条件の説明（人が読むためのもの。判定は generator.ts） */
  condition: string;
  minLevel: number;
  title: TitlePart;
}

export interface SecretTitlesFile {
  secrets: SecretTitle[];
}

/** 生成エンジンへの入力 */
export interface TitleInput {
  /** 今のレベル（1〜1000） */
  level: number;
  /** 今のステータス値（初期値を含む） */
  stats: Record<StatKey, number>;
  /** 直近5レベルで増えた量 */
  recentGrowth: Record<StatKey, number>;
  /** 初期値。省略時は全ステータス10 */
  initialStats?: Record<StatKey, number>;
}

/** 生成結果 */
export interface GeneratedTitle {
  /** 例: 剛力の狂戦士 */
  fullText: string;
  /** 例: 剛力の狂戦士（マイティ・バーサーカー）。ルビが無ければ fullText と同じ */
  fullRubyText: string;
  segments: TitleSegment[];
  isSecret: boolean;
  tier: Tier;
  /** 以下は確認用の情報 */
  titleLevel: number;
  secretId?: SecretTitleId;
  build?: BuildKey;
  coreIndex?: number;
  prefixStat?: StatKey;
  prefixIndex?: number;
}
