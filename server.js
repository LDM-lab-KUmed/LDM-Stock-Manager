import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);

const adminApp =
  getApps()[0] ??
  initializeApp({
    projectId: firebaseConfig.projectId,
  });

const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const CATEGORIES = new Set([
  '핵산·올리고',
  '효소·분자생물학 키트',
  '항체',
  '버퍼·염·용매',
  '세포배양·처리 시약',
  '검출·정량 시약',
  '처리용 화합물·리간드',
  '기타',
]);

const FORMS = new Set([
  '분말',
  '원액',
  '작업용 희석액',
  'Ready-to-use',
  '키트',
  '기타',
]);

const STORAGE_CONDITIONS = new Set([
  '실온',
  '2–8°C',
  '4°C',
  '−20°C',
  '−80°C',
  '액체질소',
  '기타',
]);

// LDM LAB 구매·결제 Google 스프레드시트 (LDM-P2P 연동)
const P2P_SPREADSHEET_ID = '1JcnjUnHdWoy7ZzBRZmgku9boFxIco9WbSWKSQxy4GD8';
const P2P_VENDOR_SHEETS = [
  '네이처사이언스',
  'BTB(동인)',
  '웰진',
  'Thermo본사',
  '엔지노믹스',
  '코스모진텍&마크로젠',
  '아이셀',
  '제노셀',
  '이효바이오(addgene)',
  '셀투바이오',
  '기타업체',
  '바이오닉스',
  '큐어바이오',
  'SG바이오',
  '아름사이언스',
];
const P2P_CACHE_TTL_MS = 5 * 60 * 1000;

let p2pCache = {
  items: [],
  totalOrders: 0,
  updatedAt: null,
  expiresAt: 0,
};

// SSE clients for instant cross-lab sync without auth or polling overhead
const sseClients = new Set();

function broadcastChange(eventType, labelId = '') {
  const payload = `data: ${JSON.stringify({ type: eventType, labelId, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function formatLabelId(seqNumber) {
  return `LDM-${String(seqNumber).padStart(4, '0')}`;
}

function sanitizeStr(val, maxLen) {
  return String(val ?? '').trim().slice(0, maxLen);
}

function sanitizeDate(val) {
  const str = String(val ?? '').trim();
  if (!str) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(str) ? str : '';
}

function sanitizeQuantity(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return undefined;
  if (n > 1000000000) return undefined;
  return Math.round(n * 1000) / 1000;
}

function validateReagentBody(body) {
  if (!body || typeof body !== 'object') {
    return { error: '요청 형식이 올바르지 않습니다.' };
  }

  const name = sanitizeStr(body.name, 120);
  if (!name) {
    return { error: '시약명을 입력해 주세요.' };
  }

  const category = String(body.category ?? '').trim();
  if (category && !CATEGORIES.has(category)) {
    return { error: '유효한 분류를 선택해 주세요.' };
  }

  const form = String(body.form ?? '').trim();
  if (form && !FORMS.has(form)) {
    return { error: '유효한 형태를 선택해 주세요.' };
  }

  const storageCondition = String(body.storageCondition ?? '').trim();
  if (storageCondition && !STORAGE_CONDITIONS.has(storageCondition)) {
    return { error: '유효한 보관조건을 선택해 주세요.' };
  }

  const quantityAmount = sanitizeQuantity(body.quantityAmount);
  if (quantityAmount === undefined) {
    return { error: '남은 수량은 0 이상의 숫자로 입력해 주세요.' };
  }

  const purchaseDateRaw = String(body.purchaseDate ?? '').trim();
  const purchaseDate = sanitizeDate(purchaseDateRaw);
  if (purchaseDateRaw && !purchaseDate) {
    return { error: '구매일 형식이 올바르지 않습니다 (YYYY-MM-DD).' };
  }

  const expiryDateRaw = String(body.expiryDate ?? '').trim();
  const expiryDate = sanitizeDate(expiryDateRaw);
  if (expiryDateRaw && !expiryDate) {
    return { error: '유효기간 형식이 올바르지 않습니다 (YYYY-MM-DD).' };
  }

  const actorName = sanitizeStr(body.actorName, 60) || '랩원';

  return {
    data: {
      name,
      manufacturer: sanitizeStr(body.manufacturer, 80),
      catalogNumber: sanitizeStr(body.catalogNumber, 60),
      vendor: sanitizeStr(body.vendor, 80),
      category,
      form,
      concentrationValue: sanitizeStr(body.concentrationValue, 40),
      concentrationUnit: sanitizeStr(body.concentrationUnit, 30),
      solvent: sanitizeStr(body.solvent, 80),
      storageCondition,
      location: sanitizeStr(body.location, 120),
      quantityAmount,
      quantityUnit: sanitizeStr(body.quantityUnit, 30),
      purchaseDate,
      expiryDate,
      memo: sanitizeStr(body.memo, 300),
      actorName,
    },
  };
}

function toIsoTimestamp(val) {
  if (!val) return '';
  if (typeof val === 'object' && typeof val.toDate === 'function') {
    return val.toDate().toISOString();
  }
  return String(val);
}

function serializeReagent(docSnap) {
  const d = docSnap.data() || {};
  const rawQty = d.quantityAmount;
  const quantityAmount =
    rawQty === null || rawQty === undefined || rawQty === ''
      ? null
      : Number(rawQty);
  return {
    id: docSnap.id,
    labelId: String(d.labelId ?? docSnap.id),
    seqNumber: Number(d.seqNumber ?? 0),
    name: String(d.name ?? ''),
    manufacturer: String(d.manufacturer ?? ''),
    catalogNumber: String(d.catalogNumber ?? ''),
    vendor: String(d.vendor ?? ''),
    category: String(d.category ?? ''),
    form: String(d.form ?? ''),
    concentrationValue: String(d.concentrationValue ?? ''),
    concentrationUnit: String(d.concentrationUnit ?? ''),
    solvent: String(d.solvent ?? ''),
    storageCondition: String(d.storageCondition ?? ''),
    location: String(d.location ?? ''),
    quantityAmount: Number.isFinite(quantityAmount) ? quantityAmount : null,
    quantityUnit: String(d.quantityUnit ?? ''),
    purchaseDate: String(d.purchaseDate ?? ''),
    expiryDate: String(d.expiryDate ?? ''),
    memo: String(d.memo ?? ''),
    createdByName: String(d.createdByName ?? '랩원'),
    createdAt: toIsoTimestamp(d.createdAt),
    updatedByName: String(d.updatedByName ?? '랩원'),
    updatedAt: toIsoTimestamp(d.updatedAt),
  };
}

// ==================== LDM-P2P Google Sheet Catalog Loader ====================
function normalizeP2pDate(val, formatted) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'string' && val.startsWith('Date(')) {
    const m = val.match(/Date\((\d+),(\d+),(\d+)\)/);
    if (m) {
      return `${m[1]}-${String(Number(m[2]) + 1).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')}`;
    }
  }
  const str = String(formatted || val || '').trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{8}$/.test(str)) return `${str.slice(0, 4)}-${str.slice(4, 6)}-${str.slice(6, 8)}`;
  if (/^\d{6}$/.test(str)) return `20${str.slice(0, 2)}-${str.slice(2, 4)}-${str.slice(4, 6)}`;
  const m4 = str.match(/^(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})/);
  if (m4) {
    return `${m4[1]}-${String(Number(m4[2])).padStart(2, '0')}-${String(Number(m4[3])).padStart(2, '0')}`;
  }
  const m2 = str.match(/^(\d{2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})/);
  if (m2) {
    return `20${m2[1]}-${String(Number(m2[2])).padStart(2, '0')}-${String(Number(m2[3])).padStart(2, '0')}`;
  }
  return '';
}

function gvizCellText(row, idx) {
  if (!row || !row.c || !row.c[idx]) return '';
  const cell = row.c[idx];
  if (cell.f !== undefined && cell.f !== null && String(cell.f).trim() !== '') {
    return String(cell.f).trim();
  }
  return cell.v === null || cell.v === undefined ? '' : String(cell.v).trim();
}

function gvizCellVal(row, idx) {
  if (!row || !row.c || !row.c[idx]) return '';
  const cell = row.c[idx];
  return cell.v === null || cell.v === undefined ? '' : cell.v;
}

function isSummaryOrHeaderRow(itemText) {
  if (!itemText) return true;
  const lower = itemText.toLowerCase();
  return (
    itemText.includes('미수금 현황') ||
    itemText.includes('이월금액') ||
    /^\d{4}[.\-/]?\d{2}[.\-/]?\d{2}\s*(일)?\s*(결제|미수금)/.test(itemText) ||
    lower === 'item'
  );
}

async function fetchSingleVendorSheet(sheetName) {
  const url =
    `https://docs.google.com/spreadsheets/d/${encodeURIComponent(P2P_SPREADSHEET_ID)}/gviz/tq` +
    `?sheet=${encodeURIComponent(sheetName)}&tqx=out:json`;

  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) return [];
  const text = await res.text();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return [];

  const parsed = JSON.parse(text.slice(start, end + 1));
  if (!parsed || parsed.status !== 'ok' || !parsed.table) return [];

  const rows = parsed.table.rows || [];
  const extracted = [];

  for (const r of rows) {
    const item = gvizCellText(r, 1);
    if (isSummaryOrHeaderRow(item)) continue;

    const manufacturer = gvizCellText(r, 2);
    const catalogNumber = gvizCellText(r, 3);
    const sizeUnit = gvizCellText(r, 4);
    const orderDate = normalizeP2pDate(gvizCellVal(r, 9), gvizCellText(r, 9));
    const vendor = gvizCellText(r, 10) || sheetName;

    extracted.push({
      name: item.slice(0, 120),
      manufacturer: manufacturer.slice(0, 80),
      catalogNumber: catalogNumber.slice(0, 60),
      sizeUnit: sizeUnit.slice(0, 50),
      orderDate: sanitizeDate(orderDate),
      vendor: vendor.slice(0, 80),
      sheetName,
    });
  }

  return extracted;
}

async function getP2pCatalog(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && p2pCache.expiresAt > now && p2pCache.items.length > 0) {
    return p2pCache;
  }

  const results = await Promise.allSettled(
    P2P_VENDOR_SHEETS.map((sheet) => fetchSingleVendorSheet(sheet))
  );

  const allOrders = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      allOrders.push(...r.value);
    }
  }

  // Deduplicate by normalized (name + manufacturer + catalogNumber), keeping latest orderDate
  const dedupMap = new Map();
  for (const entry of allOrders) {
    const key = [
      entry.name.toLowerCase().replace(/\s+/g, ' '),
      entry.manufacturer.toLowerCase(),
      entry.catalogNumber.toLowerCase(),
    ].join('||');

    const prev = dedupMap.get(key);
    if (!prev) {
      dedupMap.set(key, { ...entry, orderCount: 1 });
    } else {
      prev.orderCount += 1;
      if (entry.orderDate && (!prev.orderDate || entry.orderDate > prev.orderDate)) {
        prev.orderDate = entry.orderDate;
        if (entry.sizeUnit) prev.sizeUnit = entry.sizeUnit;
        if (entry.vendor) prev.vendor = entry.vendor;
      }
    }
  }

  const items = Array.from(dedupMap.values()).sort((a, b) => {
    const dateDiff = (b.orderDate || '').localeCompare(a.orderDate || '');
    if (dateDiff !== 0) return dateDiff;
    return b.orderCount - a.orderCount;
  });

  p2pCache = {
    items,
    totalOrders: allOrders.length,
    updatedAt: new Date().toISOString(),
    expiresAt: now + P2P_CACHE_TTL_MS,
  };

  return p2pCache;
}

// ==================== Express App ====================
const app = express();
const distDir = path.join(__dirname, 'dist');

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

const ALLOWED_ORIGINS = new Set([
  'https://ldm-lab-kumed.github.io',
  'https://ldm-stock-manager-128056626645.us-east1.run.app',
  'https://ldm-stock-manager-4mydgauyha-ue.a.run.app',
  'http://localhost:5173',
  'http://localhost:8080',
]);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS'
    );
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'ldm-stock-manager' });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

  sseClients.add(res);
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

app.get('/api/p2p-catalog', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const data = await getP2pCatalog(force);
    res.json({
      items: data.items,
      totalOrders: data.totalOrders,
      updatedAt: data.updatedAt,
    });
  } catch (err) {
    console.error('GET /api/p2p-catalog error:', err);
    res.status(502).json({
      error: '구매주문관리 시트에서 품목 목록을 불러오지 못했습니다.',
    });
  }
});

app.get('/api/reagents', async (_req, res) => {
  try {
    const snap = await db
      .collection('reagents')
      .orderBy('seqNumber', 'desc')
      .get();
    const items = snap.docs.map(serializeReagent);
    res.json({ items });
  } catch (err) {
    console.error('GET /api/reagents error:', err);
    res.status(500).json({ error: '시약 목록을 불러오는 중 오류가 발생했습니다.' });
  }
});

app.post('/api/reagents', async (req, res) => {
  const validated = validateReagentBody(req.body);
  if (validated.error) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const payload = validated.data;
  const counterRef = db.collection('counters').doc('reagents');

  try {
    const assignedLabelId = await db.runTransaction(async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextSeq = counterSnap.exists
        ? Number(counterSnap.data()?.nextSeq || 1)
        : 1;
      const labelId = formatLabelId(nextSeq);
      const reagentRef = db.collection('reagents').doc(labelId);

      tx.set(counterRef, {
        nextSeq: nextSeq + 1,
        lastLabelId: labelId,
        updatedByName: payload.actorName,
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(reagentRef, {
        labelId,
        seqNumber: nextSeq,
        name: payload.name,
        manufacturer: payload.manufacturer,
        catalogNumber: payload.catalogNumber,
        vendor: payload.vendor,
        category: payload.category,
        form: payload.form,
        concentrationValue: payload.concentrationValue,
        concentrationUnit: payload.concentrationUnit,
        solvent: payload.solvent,
        storageCondition: payload.storageCondition,
        location: payload.location,
        quantityAmount: payload.quantityAmount,
        quantityUnit: payload.quantityUnit,
        purchaseDate: payload.purchaseDate,
        expiryDate: payload.expiryDate,
        memo: payload.memo,
        createdByName: payload.actorName,
        createdAt: FieldValue.serverTimestamp(),
        updatedByName: payload.actorName,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return labelId;
    });

    const createdSnap = await db.collection('reagents').doc(assignedLabelId).get();
    const item = serializeReagent(createdSnap);
    broadcastChange('created', assignedLabelId);
    res.status(201).json({ item });
  } catch (err) {
    console.error('POST /api/reagents error:', err);
    res.status(500).json({ error: '시약 등록 중 오류가 발생했습니다.' });
  }
});

app.post('/api/reagents/bulk', async (req, res) => {
  const rawItems = req.body?.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    res.status(400).json({ error: '등록할 시약 항목이 비어 있습니다.' });
    return;
  }
  if (rawItems.length > 200) {
    res.status(400).json({
      error: '한 번에 최대 200건까지 등록할 수 있습니다.',
    });
    return;
  }

  const defaultActor = sanitizeStr(req.body?.actorName, 60) || '랩원';
  const validatedList = [];
  for (let i = 0; i < rawItems.length; i++) {
    const v = validateReagentBody({
      ...rawItems[i],
      actorName: rawItems[i]?.actorName || defaultActor,
    });
    if (v.error) {
      res.status(400).json({ error: `${i + 1}번째 항목 오류: ${v.error}` });
      return;
    }
    validatedList.push(v.data);
  }

  const counterRef = db.collection('counters').doc('reagents');

  try {
    const assignedIds = await db.runTransaction(async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const startSeq = counterSnap.exists
        ? Number(counterSnap.data()?.nextSeq || 1)
        : 1;

      const ids = [];
      let lastLabelId = '';

      for (let i = 0; i < validatedList.length; i++) {
        const seqNumber = startSeq + i;
        const labelId = formatLabelId(seqNumber);
        const payload = validatedList[i];
        const reagentRef = db.collection('reagents').doc(labelId);

        tx.set(reagentRef, {
          labelId,
          seqNumber,
          name: payload.name,
          manufacturer: payload.manufacturer,
          catalogNumber: payload.catalogNumber,
          vendor: payload.vendor,
          category: payload.category,
          form: payload.form,
          concentrationValue: payload.concentrationValue,
          concentrationUnit: payload.concentrationUnit,
          solvent: payload.solvent,
          storageCondition: payload.storageCondition,
          location: payload.location,
          quantityAmount: payload.quantityAmount,
          quantityUnit: payload.quantityUnit,
          purchaseDate: payload.purchaseDate,
          expiryDate: payload.expiryDate,
          memo: payload.memo,
          createdByName: payload.actorName,
          createdAt: FieldValue.serverTimestamp(),
          updatedByName: payload.actorName,
          updatedAt: FieldValue.serverTimestamp(),
        });

        ids.push(labelId);
        lastLabelId = labelId;
      }

      tx.set(counterRef, {
        nextSeq: startSeq + validatedList.length,
        lastLabelId,
        updatedByName: defaultActor,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return ids;
    });

    const nowIso = new Date().toISOString();
    const createdItems = validatedList
      .map((payload, idx) => ({
        id: assignedIds[idx],
        labelId: assignedIds[idx],
        seqNumber: Number(assignedIds[idx].replace('LDM-', '')),
        name: payload.name,
        manufacturer: payload.manufacturer,
        catalogNumber: payload.catalogNumber,
        vendor: payload.vendor,
        category: payload.category,
        form: payload.form,
        concentrationValue: payload.concentrationValue,
        concentrationUnit: payload.concentrationUnit,
        solvent: payload.solvent,
        storageCondition: payload.storageCondition,
        location: payload.location,
        quantityAmount: payload.quantityAmount,
        quantityUnit: payload.quantityUnit,
        purchaseDate: payload.purchaseDate,
        expiryDate: payload.expiryDate,
        memo: payload.memo,
        createdByName: payload.actorName,
        createdAt: nowIso,
        updatedByName: payload.actorName,
        updatedAt: nowIso,
      }))
      .reverse();

    broadcastChange('created', assignedIds[assignedIds.length - 1] || '');
    res.status(201).json({ items: createdItems, count: createdItems.length });
  } catch (err) {
    console.error('POST /api/reagents/bulk error:', err);
    res.status(500).json({ error: 'CSV 일괄 등록 중 오류가 발생했습니다.' });
  }
});

app.put('/api/reagents/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!/^LDM-[0-9]{4,6}$/.test(id)) {
    res.status(400).json({ error: '잘못된 시약 ID 형식입니다.' });
    return;
  }

  const validated = validateReagentBody(req.body);
  if (validated.error) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const payload = validated.data;
  const ref = db.collection('reagents').doc(id);

  try {
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: '해당 시약을 찾을 수 없습니다.' });
      return;
    }

    await ref.update({
      name: payload.name,
      manufacturer: payload.manufacturer,
      catalogNumber: payload.catalogNumber,
      vendor: payload.vendor,
      category: payload.category,
      form: payload.form,
      concentrationValue: payload.concentrationValue,
      concentrationUnit: payload.concentrationUnit,
      solvent: payload.solvent,
      storageCondition: payload.storageCondition,
      location: payload.location,
      quantityAmount: payload.quantityAmount,
      quantityUnit: payload.quantityUnit,
      purchaseDate: payload.purchaseDate,
      expiryDate: payload.expiryDate,
      memo: payload.memo,
      updatedByName: payload.actorName,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updatedSnap = await ref.get();
    const item = serializeReagent(updatedSnap);
    broadcastChange('updated', id);
    res.json({ item });
  } catch (err) {
    console.error(`PUT /api/reagents/${id} error:`, err);
    res.status(500).json({ error: '시약 수정 중 오류가 발생했습니다.' });
  }
});

app.patch('/api/reagents/:id/quantity', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!/^LDM-[0-9]{4,6}$/.test(id)) {
    res.status(400).json({ error: '잘못된 시약 ID 형식입니다.' });
    return;
  }

  const delta = Number(req.body?.delta);
  if (!Number.isFinite(delta) || Math.abs(delta) > 100000) {
    res.status(400).json({ error: '올바른 수량 변동값을 입력해 주세요.' });
    return;
  }

  const actorName = sanitizeStr(req.body?.actorName, 60) || '랩원';
  const ref = db.collection('reagents').doc(id);

  try {
    const found = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const current = Number(snap.data()?.quantityAmount ?? 0);
      const nextAmount = Math.round(Math.max(0, current + delta) * 1000) / 1000;
      tx.update(ref, {
        quantityAmount: nextAmount,
        updatedByName: actorName,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    });

    if (!found) {
      res.status(404).json({ error: '해당 시약을 찾을 수 없습니다.' });
      return;
    }

    const updatedSnap = await ref.get();
    const item = serializeReagent(updatedSnap);
    broadcastChange('updated', id);
    res.json({ item });
  } catch (err) {
    console.error(`PATCH /api/reagents/${id}/quantity error:`, err);
    res.status(500).json({ error: '수량 변경 중 오류가 발생했습니다.' });
  }
});

app.delete('/api/reagents/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!/^LDM-[0-9]{4,6}$/.test(id)) {
    res.status(400).json({ error: '잘못된 시약 ID 형식입니다.' });
    return;
  }

  const ref = db.collection('reagents').doc(id);

  try {
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: '해당 시약을 찾을 수 없습니다.' });
      return;
    }
    await ref.delete();
    broadcastChange('deleted', id);
    res.json({ ok: true, id });
  } catch (err) {
    console.error(`DELETE /api/reagents/${id} error:`, err);
    res.status(500).json({ error: '시약 삭제 중 오류가 발생했습니다.' });
  }
});

app.use(
  express.static(distDir, {
    index: 'index.html',
    maxAge: '1h',
  })
);

app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`LDM Stock Manager listening on http://localhost:${port}`);
});
