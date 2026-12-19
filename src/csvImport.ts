import * as XLSX from 'xlsx';
import {
  CATEGORIES,
  FORMS,
  STORAGE_CONDITIONS,
  type ReagentCategory,
  type ReagentForm,
  type ReagentFormInput,
  type StorageCondition,
} from './types';

export interface ParsedCsvRow {
  rowNumber: number;
  input: ReagentFormInput;
  warnings: string[];
}

export interface SpreadsheetParseResult {
  rows: ParsedCsvRow[];
  skipped: { rowNumber: number; reason: string }[];
  sourceLabel: string;
  sheetNames: string[];
  selectedSheet: string | null;
}

export async function decodeCsvFile(
  file: File
): Promise<{ text: string; encoding: 'UTF-8' | 'EUC-KR' }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const hasUtf8Bom =
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf;

  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const text = decoder.decode(hasUtf8Bom ? bytes.subarray(3) : bytes);
    return { text, encoding: 'UTF-8' };
  } catch {
    try {
      const decoder = new TextDecoder('euc-kr');
      const text = decoder.decode(bytes);
      return { text, encoding: 'EUC-KR' };
    } catch {
      const text = new TextDecoder('utf-8').decode(bytes);
      return { text, encoding: 'UTF-8' };
    }
  }
}

function parseRawCsv(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[\r\n\s·ㆍ._\-/()]+/g, '');
}

function extractParenUnit(rawHeader: string): string {
  const matches = Array.from(rawHeader.matchAll(/\(([^()]{1,18})\)/g));
  for (let i = matches.length - 1; i >= 0; i--) {
    const unit = matches[i][1].trim();
    if (/^(mM|µM|uM|nM|M|mg\/mL|µg\/mL|ng\/µL|U\/µL|X|%|mg|g|µg|ug|mL|ml|µL|uL|L|vial|ea|개|병)$/i.test(unit)) {
      return unit;
    }
  }
  return '';
}

type CanonicalField =
  | 'name'
  | 'manufacturer'
  | 'catalogNumber'
  | 'vendor'
  | 'category'
  | 'form'
  | 'concentrationValue'
  | 'concentrationUnit'
  | 'solvent'
  | 'storageCondition'
  | 'location'
  | 'quantityAmount'
  | 'quantityUnit'
  | 'purchaseDate'
  | 'expiryDate'
  | 'memo'
  | 'targetReceptor'
  | 'role'
  | 'mw';

const HEADER_ALIASES: Record<string, CanonicalField> = {
  시약명: 'name',
  품명: 'name',
  시약이름: 'name',
  제품명: 'name',
  화합물: 'name',
  화합물명: 'name',
  리간드: 'name',
  item: 'name',
  name: 'name',
  compound: 'name',
  reagent: 'name',
  reagentname: 'name',

  제조사: 'manufacturer',
  브랜드: 'manufacturer',
  벤더: 'manufacturer',
  brand: 'manufacturer',
  manufacturer: 'manufacturer',
  company: 'manufacturer',

  catno: 'catalogNumber',
  cat: 'catalogNumber',
  catalogno: 'catalogNumber',
  catalognumber: 'catalogNumber',
  catalogue: 'catalogNumber',
  'catalogue#': 'catalogNumber',
  카탈로그번호: 'catalogNumber',
  카탈로그: 'catalogNumber',

  공급업체: 'vendor',
  구매처: 'vendor',
  업체: 'vendor',
  vendor: 'vendor',
  supplier: 'vendor',

  분류: 'category',
  카테고리: 'category',
  category: 'category',

  형태: 'form',
  성상: 'form',
  form: 'form',

  보관농도: 'concentrationValue',
  농도: 'concentrationValue',
  master농도: 'concentrationValue',
  master농도mm: 'concentrationValue',
  stock농도: 'concentrationValue',
  stock농도mm: 'concentrationValue',
  concentration: 'concentrationValue',
  concentrationvalue: 'concentrationValue',
  stockconcentration: 'concentrationValue',
  농도단위: 'concentrationUnit',
  concentrationunit: 'concentrationUnit',

  용매: 'solvent',
  용해용매: 'solvent',
  희석용매: 'solvent',
  용매희석용매: 'solvent',
  solvent: 'solvent',

  보관조건: 'storageCondition',
  보관온도: 'storageCondition',
  온도: 'storageCondition',
  storage: 'storageCondition',
  storagecondition: 'storageCondition',

  실제위치: 'location',
  위치: 'location',
  보관위치: 'location',
  location: 'location',

  남은수량: 'quantityAmount',
  수량: 'quantityAmount',
  재고수량: 'quantityAmount',
  보유파우더: 'quantityAmount',
  보유파우더mg: 'quantityAmount',
  보유량: 'quantityAmount',
  quantity: 'quantityAmount',
  quantityamount: 'quantityAmount',
  amount: 'quantityAmount',
  수량단위: 'quantityUnit',
  단위: 'quantityUnit',
  quantityunit: 'quantityUnit',
  unit: 'quantityUnit',

  구매일: 'purchaseDate',
  구입일: 'purchaseDate',
  주문일: 'purchaseDate',
  orderdate: 'purchaseDate',
  purchasedate: 'purchaseDate',
  유효기간: 'expiryDate',
  만료일: 'expiryDate',
  유통기한: 'expiryDate',
  expiry: 'expiryDate',
  expirydate: 'expiryDate',
  expirationdate: 'expiryDate',

  메모: 'memo',
  비고: 'memo',
  용도메모: 'memo',
  참고: 'memo',
  memo: 'memo',
  note: 'memo',
  notes: 'memo',

  // Extra lab columns folded cleanly into memo / category inference
  표적수용체: 'targetReceptor',
  수용체: 'targetReceptor',
  target: 'targetReceptor',
  역할: 'role',
  작용: 'role',
  role: 'role',
  mwgmolcoa: 'mw',
  'mwgmol※coa': 'mw',
  mw: 'mw',
};

function normalizeCategory(
  raw: string,
  roleHint = ''
): { value: ReagentCategory | ''; defaulted: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) {
    if (/작용제|길항제|역작용|agonist|antagonist|inhibitor|ligand/i.test(roleHint)) {
      return { value: '처리용 화합물·리간드', defaulted: false };
    }
    return { value: '', defaulted: false };
  }
  const exact = CATEGORIES.find((c) => c === trimmed);
  if (exact) return { value: exact, defaulted: false };

  const compact = normalizeHeaderKey(trimmed);
  for (const c of CATEGORIES) {
    if (normalizeHeaderKey(c) === compact) return { value: c, defaulted: false };
  }

  if (/핵산|올리고|프라이머|dna|rna|oligo|primer|plasmid/i.test(trimmed)) {
    return { value: '핵산·올리고', defaulted: false };
  }
  if (/효소|키트|enzyme|kit|ligase|polymerase|taq/i.test(trimmed)) {
    return { value: '효소·분자생물학 키트', defaulted: false };
  }
  if (/항체|antibody|anti-/i.test(trimmed)) {
    return { value: '항체', defaulted: false };
  }
  if (/버퍼|염|용매|buffer|salt|solvent|pbs|tbs|dmso/i.test(trimmed)) {
    return { value: '버퍼·염·용매', defaulted: false };
  }
  if (/세포|배양|배지|cell|media|dmem|fbs|trypsin|dpbs/i.test(trimmed)) {
    return { value: '세포배양·처리 시약', defaulted: false };
  }
  if (/검출|정량|assay|ecl|seap|elisa|bca/i.test(trimmed)) {
    return { value: '검출·정량 시약', defaulted: false };
  }
  if (/화합물|리간드|compound|ligand|inhibitor|agonist|drug/i.test(trimmed)) {
    return { value: '처리용 화합물·리간드', defaulted: false };
  }

  return { value: '기타', defaulted: true };
}

function normalizeForm(raw: string): {
  value: ReagentForm | '';
  defaulted: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', defaulted: false };
  const exact = FORMS.find((f) => f === trimmed);
  if (exact) return { value: exact, defaulted: false };

  if (/분말|파우더|powder|solid|고체/i.test(trimmed))
    return { value: '분말', defaulted: false };
  if (/원액|스톡|stock|liquid|액체/i.test(trimmed))
    return { value: '원액', defaulted: false };
  if (/희석|작업|working|dilut/i.test(trimmed))
    return { value: '작업용 희석액', defaulted: false };
  if (/ready|rtu|즉시/i.test(trimmed))
    return { value: 'Ready-to-use', defaulted: false };
  if (/키트|kit/i.test(trimmed)) return { value: '키트', defaulted: false };
  return { value: '기타', defaulted: true };
}

function normalizeStorage(raw: string): {
  value: StorageCondition | '';
  defaulted: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', defaulted: false };
  const exact = STORAGE_CONDITIONS.find((s) => s === trimmed);
  if (exact) return { value: exact, defaulted: false };

  const normalized = trimmed.replace(/[−–—]/g, '-').replace(/\s+/g, '');
  if (/^(실온|상온|rt|roomtemp|roomtemperature|25°?c?)$/i.test(normalized)) {
    return { value: '실온', defaulted: false };
  }
  if (/^2[-~]8[°℃]?c?$/i.test(normalized))
    return { value: '2–8°C', defaulted: false };
  if (/^4[°℃]?c?$|^냉장$/i.test(normalized))
    return { value: '4°C', defaulted: false };
  if (/^-20[°℃]?c?$|^냉동$/i.test(normalized))
    return { value: '−20°C', defaulted: false };
  if (/^-80[°℃]?c?$|^초저온|deepfreezer/i.test(normalized)) {
    return { value: '−80°C', defaulted: false };
  }
  if (/액체질소|ln2|liquidnitrogen/i.test(normalized)) {
    return { value: '액체질소', defaulted: false };
  }

  return { value: '기타', defaulted: true };
}

function normalizeDate(raw: string): string {
  const str = raw.trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{8}$/.test(str))
    return `${str.slice(0, 4)}-${str.slice(4, 6)}-${str.slice(6, 8)}`;
  if (/^\d{6}$/.test(str))
    return `20${str.slice(0, 2)}-${str.slice(2, 4)}-${str.slice(4, 6)}`;
  const m = str.match(/^(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})/);
  if (m) {
    return `${m[1]}-${String(Number(m[2])).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')}`;
  }
  const m2 = str.match(/^(\d{2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})/);
  if (m2) {
    return `20${m2[1]}-${String(Number(m2[2])).padStart(2, '0')}-${String(Number(m2[3])).padStart(2, '0')}`;
  }
  return '';
}

function splitValueAndUnit(
  rawVal: string,
  rawUnit: string,
  headerDefaultUnit = ''
): { value: string; unit: string } {
  const v = rawVal.trim();
  const u = rawUnit.trim();
  if (!v) return { value: '', unit: u };
  if (u) return { value: v, unit: u };
  if (/^[0-9]+(?:\.[0-9]+)?$/.test(v)) {
    return { value: v, unit: headerDefaultUnit };
  }
  const m = v.match(/^([0-9]+(?:\.[0-9]+)?)\s*([^\d\s.].*)$/);
  if (m) {
    return { value: m[1].trim(), unit: m[2].trim() };
  }
  return { value: v, unit: headerDefaultUnit };
}

function parseQuantityAndUnit(
  rawQty: string,
  rawUnit: string,
  headerDefaultUnit = ''
): { amount: number | null; unit: string } {
  const qStr = rawQty.trim();
  let unit = rawUnit.trim();
  if (!qStr) return { amount: null, unit: '' };

  const numOnly = Number(qStr.replace(/,/g, ''));
  if (Number.isFinite(numOnly) && numOnly >= 0) {
    return {
      amount: Math.round(numOnly * 1000) / 1000,
      unit: unit || headerDefaultUnit,
    };
  }

  const m = qStr.replace(/,/g, '').match(/^([0-9]+(?:\.[0-9]+)?)\s*(.*)$/);
  if (m) {
    const parsed = Number(m[1]);
    if (Number.isFinite(parsed) && parsed >= 0) {
      if (!unit && m[2]) unit = m[2].trim();
      return {
        amount: Math.round(parsed * 1000) / 1000,
        unit: unit || headerDefaultUnit,
      };
    }
  }

  return { amount: null, unit: '' };
}

function detectHeaderRow(rawRows: string[][]): {
  headerRowIdx: number;
  bestScore: number;
} {
  let headerRowIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(8, rawRows.length);
  for (let i = 0; i < maxScan; i++) {
    let score = 0;
    for (const cell of rawRows[i]) {
      const norm = normalizeHeaderKey(cell);
      if (HEADER_ALIASES[norm]) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }
  return { headerRowIdx, bestScore };
}

function parseMatrixRows(
  matrix: string[][],
  sourceLabel: string,
  sheetNames: string[] = [],
  selectedSheet: string | null = null
): SpreadsheetParseResult {
  const rawRows = matrix.filter((r) => r.some((cell) => cell !== ''));
  if (rawRows.length === 0) {
    return { rows: [], skipped: [], sourceLabel, sheetNames, selectedSheet };
  }

  const { headerRowIdx, bestScore } = detectHeaderRow(rawRows);
  const headerCells = rawRows[headerRowIdx];
  const columnMap = new Map<number, CanonicalField>();
  const headerUnits = new Map<CanonicalField, string>();

  headerCells.forEach((cell, idx) => {
    const key = normalizeHeaderKey(cell);
    const mapped = HEADER_ALIASES[key];
    if (mapped && !Array.from(columnMap.values()).includes(mapped)) {
      columnMap.set(idx, mapped);
      const unit = extractParenUnit(cell);
      if (unit) headerUnits.set(mapped, unit);
    }
  });

  const hasRecognizableHeader = bestScore >= 1;
  if (!hasRecognizableHeader) {
    const fallbackOrder: CanonicalField[] = [
      'name',
      'category',
      'form',
      'concentrationValue',
      'concentrationUnit',
      'solvent',
      'storageCondition',
      'location',
      'quantityAmount',
      'quantityUnit',
      'purchaseDate',
      'expiryDate',
      'manufacturer',
      'catalogNumber',
      'memo',
    ];
    fallbackOrder.forEach((field, idx) => columnMap.set(idx, field));
  }

  const dataStartIdx = hasRecognizableHeader ? headerRowIdx + 1 : 0;
  const parsedRows: ParsedCsvRow[] = [];
  const skipped: { rowNumber: number; reason: string }[] = [];

  for (let r = dataStartIdx; r < rawRows.length; r++) {
    const cells = rawRows[r];
    const rowNumber = r + 1;
    const raw: Partial<Record<CanonicalField, string>> = {};
    columnMap.forEach((field, colIdx) => {
      raw[field] = (cells[colIdx] ?? '').trim();
    });

    const firstCell = (cells[0] ?? '').trim();
    if (/^(범례|예시)\s*[:(]/i.test(firstCell)) {
      skipped.push({ rowNumber, reason: '설명/범례 행 건너뜀' });
      continue;
    }

    const name = (raw.name ?? '').trim();
    if (!name) {
      skipped.push({ rowNumber, reason: '시약명이 비어 있어 건너뜀' });
      continue;
    }

    const warnings: string[] = [];
    const cat = normalizeCategory(raw.category ?? '', raw.role ?? '');
    if (cat.defaulted && raw.category) {
      warnings.push(`분류 '${raw.category}' → '기타'로 변환됨`);
    }

    const form = normalizeForm(raw.form ?? '');
    if (form.defaulted && raw.form) {
      warnings.push(`형태 '${raw.form}' → '기타'로 변환됨`);
    }

    const storage = normalizeStorage(raw.storageCondition ?? '');
    if (storage.defaulted && raw.storageCondition) {
      warnings.push(`보관조건 '${raw.storageCondition}' → '기타'로 변환됨`);
    }

    const conc = splitValueAndUnit(
      raw.concentrationValue ?? '',
      raw.concentrationUnit ?? '',
      headerUnits.get('concentrationValue') ?? ''
    );
    const qty = parseQuantityAndUnit(
      raw.quantityAmount ?? '',
      raw.quantityUnit ?? '',
      headerUnits.get('quantityAmount') ?? ''
    );

    const purchaseDate = normalizeDate(raw.purchaseDate ?? '');
    if ((raw.purchaseDate ?? '').trim() && !purchaseDate) {
      warnings.push(`구매일 '${raw.purchaseDate}' 형식 미인식(비움)`);
    }

    const expiryDate = normalizeDate(raw.expiryDate ?? '');
    if ((raw.expiryDate ?? '').trim() && !expiryDate) {
      warnings.push(`유효기간 '${raw.expiryDate}' 형식 미인식(비움)`);
    }

    const memoParts: string[] = [];
    if (raw.targetReceptor) memoParts.push(raw.targetReceptor);
    if (raw.role) memoParts.push(raw.role);
    if (raw.mw) memoParts.push(`MW ${raw.mw}`);
    if (raw.memo) memoParts.push(raw.memo);
    const combinedMemo = memoParts.join(' · ').slice(0, 300);

    parsedRows.push({
      rowNumber,
      warnings,
      input: {
        name: name.slice(0, 120),
        manufacturer: (raw.manufacturer ?? '').slice(0, 80),
        catalogNumber: (raw.catalogNumber ?? '').slice(0, 60),
        vendor: (raw.vendor ?? '').slice(0, 80),
        category: cat.value,
        form: form.value,
        concentrationValue: conc.value.slice(0, 40),
        concentrationUnit: conc.unit.slice(0, 30),
        solvent: (raw.solvent ?? '').slice(0, 80),
        storageCondition: storage.value,
        location: (raw.location ?? '').slice(0, 120),
        quantityAmount: qty.amount,
        quantityUnit: qty.unit.slice(0, 30),
        purchaseDate,
        expiryDate,
        memo: combinedMemo,
      },
    });
  }

  return {
    rows: parsedRows,
    skipped,
    sourceLabel,
    sheetNames,
    selectedSheet,
  };
}

function excelCellToString(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const adjusted = new Date(cell.getTime() + 12 * 60 * 60 * 1000);
    const y = adjusted.getUTCFullYear();
    const m = String(adjusted.getUTCMonth() + 1).padStart(2, '0');
    const d = String(adjusted.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(cell).trim();
}

function sheetToStringMatrix(ws: XLSX.WorkSheet): string[][] {
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: '',
    blankrows: false,
  });
  return aoa.map((row) =>
    Array.isArray(row) ? row.map(excelCellToString) : []
  );
}

export function isExcelFileName(fileName: string): boolean {
  return /\.(xlsx|xls|xlsm|ods)$/i.test(fileName);
}

export async function parseSpreadsheetFile(
  file: File,
  preferredSheetName?: string
): Promise<SpreadsheetParseResult> {
  if (isExcelFileName(file.name)) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const sheetNames = workbook.SheetNames || [];
    if (sheetNames.length === 0) {
      return {
        rows: [],
        skipped: [],
        sourceLabel: 'Excel',
        sheetNames: [],
        selectedSheet: null,
      };
    }

    let chosenSheet =
      preferredSheetName && sheetNames.includes(preferredSheetName)
        ? preferredSheetName
        : sheetNames[0];

    if (!preferredSheetName && sheetNames.length > 1) {
      let bestTabScore = -1;
      for (const name of sheetNames) {
        const ws = workbook.Sheets[name];
        if (!ws) continue;
        const matrix = sheetToStringMatrix(ws);
        const { bestScore } = detectHeaderRow(matrix);
        const bonus = /시약|stock|reagent|inventory/i.test(name) ? 2 : 0;
        if (bestScore + bonus > bestTabScore) {
          bestTabScore = bestScore + bonus;
          chosenSheet = name;
        }
      }
    }

    const ws = workbook.Sheets[chosenSheet];
    const matrix = ws ? sheetToStringMatrix(ws) : [];
    const ext = file.name.split('.').pop()?.toUpperCase() || 'EXCEL';
    return parseMatrixRows(matrix, ext, sheetNames, chosenSheet);
  }

  const decoded = await decodeCsvFile(file);
  const matrix = parseRawCsv(decoded.text);
  return parseMatrixRows(matrix, `CSV · ${decoded.encoding}`, [], null);
}

const TEMPLATE_HEADERS = [
  '시약명',
  '제조사',
  'Cat. No.',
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
];

const TEMPLATE_EXAMPLES = [
  [
    'Trypsin-EDTA (0.25%)',
    'Gibco',
    '25200-056',
    '세포배양·처리 시약',
    'Ready-to-use',
    '0.25',
    '%',
    'DPBS',
    '−20°C',
    '-20°C 냉동고 2단 Box A',
    5,
    '병',
    '2026-12-01',
    '2027-12-01',
    '분주 보관 (10 mL aliquots)',
  ],
  [
    'DAPI',
    'Thermo',
    'D1306',
    '검출·정량 시약',
    '원액',
    '10',
    'mg/mL',
    'DW (멸균수)',
    '−20°C',
    '-20°C Rack 1-B',
    2,
    'vial',
    '2026-11-15',
    '',
    '차광 보관',
  ],
];

export function downloadExcelTemplate(): void {
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...TEMPLATE_EXAMPLES]);
  ws['!cols'] = [
    { wch: 24 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 14 },
    { wch: 10 },
    { wch: 24 },
    { wch: 10 },
    { wch: 10 },
    { wch: 13 },
    { wch: 13 },
    { wch: 26 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '시약대장');
  XLSX.writeFile(wb, 'LDM_LAB_시약등록_양식.xlsx');
}

export function downloadCsvTemplate(): void {
  const escape = (val: string | number) => {
    const str = String(val);
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  const content =
    '\uFEFF' +
    [TEMPLATE_HEADERS, ...TEMPLATE_EXAMPLES]
      .map((row) => row.map(escape).join(','))
      .join('\r\n');

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'LDM_LAB_시약등록_양식.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportReagentsToExcel(
  reagents: import('./types').Reagent[],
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
    r.quantityAmount === null ? '' : r.quantityAmount,
    r.quantityUnit,
    r.purchaseDate,
    r.expiryDate,
    r.memo,
    r.updatedByName,
    r.updatedAt,
  ]);

  const wsMain = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  wsMain['!cols'] = [
    { wch: 12 }, // ID
    { wch: 28 }, // 시약명
    { wch: 15 }, // 제조사
    { wch: 15 }, // Cat. No.
    { wch: 16 }, // 공급업체
    { wch: 20 }, // 분류
    { wch: 14 }, // 형태
    { wch: 10 }, // 보관농도
    { wch: 10 }, // 농도단위
    { wch: 18 }, // 용매
    { wch: 10 }, // 보관조건
    { wch: 24 }, // 실제위치
    { wch: 10 }, // 남은수량
    { wch: 10 }, // 수량단위
    { wch: 13 }, // 구매일
    { wch: 13 }, // 유효기간
    { wch: 36 }, // 메모
    { wch: 14 }, // 최근수정자
    { wch: 22 }, // 최근수정일시
  ];

  // Backup summary sheet
  const now = new Date();
  const kstStr = now.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const catCount = new Map<string, number>();
  for (const r of reagents) {
    const key = r.category || '(미분류)';
    catCount.set(key, (catCount.get(key) ?? 0) + 1);
  }

  const summaryRows: (string | number)[][] = [
    ['LDM LAB 시약·스톡 대장 백업 요약', ''],
    ['백업 시각 (KST)', kstStr],
    ['백업 범위', label],
    ['총 시약 수', reagents.length],
    ['', ''],
    ['분류별 현황', '건수'],
    ...Array.from(catCount.entries()),
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 26 }, { wch: 26 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, '시약대장');
  XLSX.utils.book_append_sheet(wb, wsSummary, '백업요약');

  const todayStr = new Date().toISOString().slice(0, 10);
  const suffix = label === '전체' ? '' : '_필터결과';
  XLSX.writeFile(wb, `LDM_LAB_시약대장_백업_${todayStr}${suffix}.xlsx`);
}
