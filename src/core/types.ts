/** x 是汙染附魔，不占前後綴 */
export type Side = 'p' | 's' | 'x';
export type Priority = 'must' | 'good' | 'ok' | 'avoid';
export type SourceKind = 'desecrated' | 'essence' | 'alloy' | 'bloodmark' | 'rune' | 'genesis' | 'otherworldly' | 'corrupted' | 'sacrifice';

export interface Tier {
  /** 物品等級需求 */
  l: number;
  /** 每個數字的範圍，例如 "28–30" */
  v: string[];
  /** 可直接給出這一階的精髓 */
  e?: string[];
}

export interface ModDef {
  id: string;
  t: Side;
  zh: string;
  en: string;
  /** 由 T1（最好）往下排 */
  tiers: Tier[];
  /** 權重：單一數字代表各階相同，陣列由 T1 排起；沒有代表查不到 */
  w?: number | number[];
  /** 權重是推估值 */
  we?: 1;
  /** 只能由特殊途徑取得 */
  src?: SourceKind;
  /** 要用哪個物品取得 */
  from?: string;
  /** 互斥群組；同一件裝備不會有兩條同群組的詞綴 */
  f?: string[];
  /** 尚未翻譯 */
  nt?: 1;
  /** 逐行文字 [英文, 官方中文?]，用來比對物品文字 */
  tx?: string[][];
}

export interface BaseDef {
  en: string;
  zh?: string;
  l?: number;
  im?: string;
  /** 這個基底敲不出的詞綴 id */
  no?: string[];
}

export interface Pool {
  id: string;
  zh: string;
  en: string;
  cat: string;
  mods: ModDef[];
  bases: BaseDef[];
}

export interface RecipeMod {
  id: string;
  priority: Priority;
  minTier?: number;
  note?: string;
}

/** 停手目標：mods 裡任選 n 條，階級要達到各自的 minTier */
export interface Goal {
  name: string;
  n: number;
  mods: string[];
}

export interface Recipe {
  id: string;
  name: string;
  pool: string;
  bases: string[];
  target: string;
  minIlvl: number;
  updated: string;
  mods: RecipeMod[];
  /** 全部達成就可以停手；沒有這個欄位代表還沒設定 */
  goals?: Goal[];
  stop: string[];
  notes: string;
  sources: string[];
}

export type Rarity = 'normal' | 'magic' | 'rare' | 'unique';

export interface ItemMod {
  side: Side;
  /** 物品上的原文 */
  text: string;
  /** 對到的詞綴 id；對不到時沒有 */
  id?: string;
  /** 1 是最好；數值對不上任何一階，或分不出是哪一階時沒有 */
  tier?: number;
  /** 相鄰階級的數值會重疊，一般複製又沒有範圍，分不出時列出所有可能，好的在前 */
  tiers?: number[];
}

export interface ParsedItem {
  pool?: string;
  base?: string;
  ilvl?: number;
  rarity?: Rarity;
  name?: string;
  /** 物品文字上的類別與基底那一行，認不出時顯示給使用者看 */
  className?: string;
  typeLine?: string;
  corrupted: boolean;
  /** 物品文字有標出前後綴（Ctrl+Alt+C），詞綴數量才可信 */
  detailed: boolean;
  mods: ItemMod[];
}
