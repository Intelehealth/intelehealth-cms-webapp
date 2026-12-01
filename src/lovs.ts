import { en } from './i18n/en';

export interface LovItem {
  code: string;
  display_value: string;
  sort_order?: number;
}

export interface Lookups {
  requester_types: LovItem[];
  right_types: LovItem[];
  requester_relations: LovItem[];
  nominee_relationships: LovItem[];
}

const toItems = (labels: Record<string, string>): LovItem[] =>
  Object.entries(labels).map(([code, display_value], i) => ({ code, display_value, sort_order: i + 1 }));

export const FALLBACK_LOOKUPS: Lookups = {
  requester_types: toItems(en.lov.requesterType),
  right_types: toItems(en.lov.right),
  requester_relations: toItems(en.lov.requester),
  nominee_relationships: toItems(en.lov.relationship),
};

export const SELF_CODE = 'SELF';
export const PATIENT_CODE = 'PATIENT';

export const WITHDRAWAL_RIGHT_CODE = 'WITHDRAWAL_REQUEST';
export const isWithdrawalRight = (code: string) => code === WITHDRAWAL_RIGHT_CODE;

export type DetailKind = 'TEXT' | 'NOMINATE' | 'UPDATE';

const DETAIL_KIND_BY_RIGHT: Record<string, DetailKind> = {
  NOMINATE_REQUEST: 'NOMINATE',
  CORRECTION_REQUEST: 'UPDATE',
};

export const detailKindFor = (rightCode: string): DetailKind | null =>
  rightCode ? (DETAIL_KIND_BY_RIGHT[rightCode] ?? 'TEXT') : null;
