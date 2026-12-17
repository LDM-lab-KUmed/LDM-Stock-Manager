import type { P2pCatalogItem, Reagent, ReagentFormInput } from './types';

const CLOUD_RUN_API_ORIGIN =
  'https://ldm-stock-manager-128056626645.us-east1.run.app';

export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('github.io')
  ) {
    return CLOUD_RUN_API_ORIGIN;
  }
  return '';
}

function apiUrl(path: string): string {
  return `${getApiBaseUrl()}${path}`;
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `요청 처리 중 오류가 발생했습니다 (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchReagents(): Promise<Reagent[]> {
  const res = await fetch(apiUrl('/api/reagents'), { cache: 'no-store' });
  const data = await parseJsonResponse<{ items: Reagent[] }>(res);
  return data.items || [];
}

export async function createReagent(
  input: ReagentFormInput,
  actorName: string
): Promise<Reagent> {
  const res = await fetch(apiUrl('/api/reagents'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, actorName }),
  });
  const data = await parseJsonResponse<{ item: Reagent }>(res);
  return data.item;
}

export async function updateReagent(
  reagentId: string,
  input: ReagentFormInput,
  actorName: string
): Promise<Reagent> {
  const res = await fetch(
    apiUrl(`/api/reagents/${encodeURIComponent(reagentId)}`),
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, actorName }),
    }
  );
  const data = await parseJsonResponse<{ item: Reagent }>(res);
  return data.item;
}

export async function adjustReagentQuantity(
  reagentId: string,
  delta: number,
  actorName: string
): Promise<Reagent> {
  const res = await fetch(
    apiUrl(`/api/reagents/${encodeURIComponent(reagentId)}/quantity`),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delta, actorName }),
    }
  );
  const data = await parseJsonResponse<{ item: Reagent }>(res);
  return data.item;
}

export async function deleteReagent(reagentId: string): Promise<void> {
  const res = await fetch(
    apiUrl(`/api/reagents/${encodeURIComponent(reagentId)}`),
    {
      method: 'DELETE',
    }
  );
  await parseJsonResponse<{ ok: boolean }>(res);
}

export interface P2pCatalogResponse {
  items: P2pCatalogItem[];
  totalOrders: number;
  updatedAt: string | null;
}

export async function fetchP2pCatalog(
  forceRefresh = false
): Promise<P2pCatalogResponse> {
  const path = forceRefresh
    ? '/api/p2p-catalog?refresh=1'
    : '/api/p2p-catalog';
  const res = await fetch(apiUrl(path));
  return parseJsonResponse<P2pCatalogResponse>(res);
}

export async function createReagentsBulk(
  inputs: ReagentFormInput[],
  actorName: string
): Promise<Reagent[]> {
  const BATCH_SIZE = 150;
  const allCreated: Reagent[] = [];

  for (let i = 0; i < inputs.length; i += BATCH_SIZE) {
    const chunk = inputs.slice(i, i + BATCH_SIZE);
    const res = await fetch(apiUrl('/api/reagents/bulk'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: chunk, actorName }),
    });
    const data = await parseJsonResponse<{ items: Reagent[]; count: number }>(
      res
    );
    allCreated.push(...(data.items || []));
  }

  return allCreated;
}
