export const LDM_P2P_URL = 'https://ldm-lab-kumed.github.io/LDM-P2P/';
export const LDM_P2P_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1JcnjUnHdWoy7ZzBRZmgku9boFxIco9WbSWKSQxy4GD8/edit';

export const CATEGORIES = [
  '핵산·올리고',
  '효소·분자생물학 키트',
  '항체',
  '버퍼·염·용매',
  '세포배양·처리 시약',
  '검출·정량 시약',
  '처리용 화합물·리간드',
  '기타',
] as const;

export type ReagentCategory = (typeof CATEGORIES)[number];

export const FORMS = [
  '분말',
  '원액',
  '작업용 희석액',
  'Ready-to-use',
  '키트',
  '기타',
] as const;

export type ReagentForm = (typeof FORMS)[number];

export const STORAGE_CONDITIONS = [
  '실온',
  '2–8°C',
  '4°C',
  '−20°C',
  '−80°C',
  '액체질소',
  '기타',
] as const;

export type StorageCondition = (typeof STORAGE_CONDITIONS)[number];

export const CONCENTRATION_UNIT_SUGGESTIONS = [
  'mM',
  'µM',
  'nM',
  'M',
  'mg/mL',
  'µg/mL',
  'ng/µL',
  'U/µL',
  'X',
  '%',
  'g/L',
] as const;

export const SOLVENT_SUGGESTIONS = [
  'DW (멸균수)',
  'DMSO',
  '1X PBS',
  'DPBS',
  '1X TE',
  'Ethanol',
  'Methanol',
  'TBS',
  '없음',
] as const;

export const QUANTITY_UNIT_SUGGESTIONS = [
  'mL',
  'µL',
  'L',
  'g',
  'mg',
  'vial',
  '개',
  '병',
  'box',
  'kit',
  'tube',
  'rxn',
] as const;

export const EXPIRY_SOON_DAYS = 30;

export interface Reagent {
  id: string;
  labelId: string;
  seqNumber: number;
  name: string;
  manufacturer: string;
  catalogNumber: string;
  vendor: string;
  category: ReagentCategory | '';
  form: ReagentForm | '';
  concentrationValue: string;
  concentrationUnit: string;
  solvent: string;
  storageCondition: StorageCondition | '';
  location: string;
  quantityAmount: number | null;
  quantityUnit: string;
  purchaseDate: string;
  expiryDate: string;
  memo: string;
  createdByName: string;
  createdAt: string;
  updatedByName: string;
  updatedAt: string;
}

export interface ReagentFormInput {
  name: string;
  manufacturer: string;
  catalogNumber: string;
  vendor: string;
  category: ReagentCategory | '';
  form: ReagentForm | '';
  concentrationValue: string;
  concentrationUnit: string;
  solvent: string;
  storageCondition: StorageCondition | '';
  location: string;
  quantityAmount: number | null;
  quantityUnit: string;
  purchaseDate: string;
  expiryDate: string;
  memo: string;
}

export interface P2pCatalogItem {
  name: string;
  manufacturer: string;
  catalogNumber: string;
  sizeUnit: string;
  orderDate: string;
  vendor: string;
  sheetName: string;
  orderCount: number;
}

export type ExpiryStatus = 'expired' | 'expiring' | 'ok' | 'none';

export interface ExpiryInfo {
  status: ExpiryStatus;
  daysLeft: number | null;
  badgeText: string;
}

export type SortKey =
  | 'newest'
  | 'labelAsc'
  | 'nameAsc'
  | 'expiryAsc'
  | 'quantityAsc';

export type QuickStatusFilter = 'all' | 'expiryAlert' | 'lowStock';

export function formatConcentration(value: string, unit: string): string {
  const v = value.trim();
  const u = unit.trim();
  if (!v && !u) return '—';
  if (!u) return v;
  if (!v) return u;
  return `${v} ${u}`;
}

export function formatQuantity(
  amount: number | null,
  unit: string
): string {
  if (amount === null || amount === undefined) return '—';
  const numStr = Number.isInteger(amount)
    ? String(amount)
    : Number(amount.toFixed(3)).toString();
  const u = unit.trim();
  return u ? `${numStr} ${u}` : numStr;
}

export function formatBrandCatalog(
  manufacturer: string,
  catalogNumber: string
): string {
  const m = manufacturer.trim();
  const c = catalogNumber.trim();
  if (m && c) return `${m} · Cat. ${c}`;
  if (m) return m;
  if (c) return `Cat. ${c}`;
  return '';
}

export function getExpiryInfo(expiryDate: string): ExpiryInfo {
  const trimmed = expiryDate.trim();
  if (!trimmed || !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { status: 'none', daysLeft: null, badgeText: '' };
  }

  const [y, m, d] = trimmed.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = target.getTime() - today.getTime();
  const daysLeft = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    return { status: 'expired', daysLeft, badgeText: '만료' };
  }
  if (daysLeft === 0) {
    return { status: 'expiring', daysLeft: 0, badgeText: 'D-Day' };
  }
  if (daysLeft <= EXPIRY_SOON_DAYS) {
    return { status: 'expiring', daysLeft, badgeText: `D-${daysLeft}` };
  }
  return { status: 'ok', daysLeft, badgeText: '정상' };
}

export function getStorageBadgeClass(condition: StorageCondition | ''): string {
  switch (condition) {
    case '실온':
      return 'badge-temp-rt';
    case '2–8°C':
    case '4°C':
      return 'badge-temp-4c';
    case '−20°C':
      return 'badge-temp-m20';
    case '−80°C':
      return 'badge-temp-m80';
    case '액체질소':
      return 'badge-temp-ln2';
    default:
      return 'badge-temp-other';
  }
}

export function formatShortTimestamp(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${month}.${day} ${hour}:${min}`;
}

export function exportReagentsToCsv(
  reagents: Reagent[],
  label = '전체'
): void {
  const headers = [
    'ID',
    '시약명',
    '제조사',
    'Cat. No.',
    '공급업체',
    '분류',
    '형태',
    '보관농도',
    '농도단위',
    '용매·희석용매',
    '보관조건',
    '실제위치',
    '남은수량',
    '수량단위',
    '구매일',
    '유효기간',
    '메모',
    '최근수정자',
    '최근수정일시',
  ];

  const escapeCell = (val: string | number | null): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = reagents.map((r) => [
    r.labelId,
    r.name,
    r.manufacturer,
    r.catalogNumber,
    r.vendor,
    r.category,
    r.form,
    r.concentrationValue,
    r.concentrationUnit,
    r.solvent,
    r.storageCondition,
    r.location,
    r.quantityAmount,
    r.quantityUnit,
    r.purchaseDate,
    r.expiryDate,
    r.memo,
    r.updatedByName,
    r.updatedAt,
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const todayStr = new Date().toISOString().slice(0, 10);
  const suffix = label === '전체' ? '' : '_필터결과';
  link.href = url;
  link.download = `LDM_LAB_시약대장_백업_${todayStr}${suffix}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
