import { createEmptyStore, mergeStores, type AppStore } from './domain';

const STORE_KEY = 'minha_saude_store_v1';
const GIST_CFG_KEY = 'minha_saude_gist_cfg_v1';
const GIST_FILENAME = 'minha-saude-data.json';

export type GistSyncConfig = {
  token: string;
  gistId: string;
  lastSyncAt?: string;
};

export function loadLocalStore(): AppStore {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return createEmptyStore();
    const parsed = JSON.parse(raw) as Partial<AppStore>;
    return {
      version: 1,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      records: Array.isArray(parsed.records) ? parsed.records : [],
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      confirmations: Array.isArray(parsed.confirmations) ? parsed.confirmations : [],
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      deletedIds: parsed.deletedIds && typeof parsed.deletedIds === 'object' ? parsed.deletedIds : {},
    };
  } catch {
    return createEmptyStore();
  }
}

export function saveLocalStore(store: AppStore): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
}

export function loadGistConfig(): GistSyncConfig {
  try {
    const raw = localStorage.getItem(GIST_CFG_KEY);
    if (!raw) return { token: '', gistId: '' };
    const parsed = JSON.parse(raw) as Partial<GistSyncConfig>;
    return {
      token: parsed.token || '',
      gistId: parsed.gistId || '',
      lastSyncAt: parsed.lastSyncAt,
    };
  } catch {
    return { token: '', gistId: '' };
  }
}

export function saveGistConfig(cfg: GistSyncConfig): void {
  localStorage.setItem(GIST_CFG_KEY, JSON.stringify(cfg));
}

export function parseImportedJson(rawText: string, current: AppStore): AppStore {
  const parsed = JSON.parse(rawText) as Partial<AppStore>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.records)) {
    throw new Error('Arquivo JSON inválido: campo "records" não encontrado.');
  }
  const incoming: AppStore = {
    version: 1,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    records: parsed.records,
    schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
    confirmations: Array.isArray(parsed.confirmations) ? parsed.confirmations : [],
    documents: Array.isArray(parsed.documents) ? parsed.documents : [],
    deletedIds: parsed.deletedIds && typeof parsed.deletedIds === 'object' ? parsed.deletedIds : {},
  };
  return mergeStores(current, incoming);
}

/** Cria um GitHub Gist SECRETO (privado) na conta do usuário com o JSON atual. */
export async function createPrivateGist(token: string, store: AppStore): Promise<string> {
  const res = await fetch('https://api.github.com/gists', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: 'Minha Saúde — Backup e Sincronização Privada (JSON)',
      public: false,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(store, null, 2),
        },
      },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Falha ao criar Gist privado (${res.status}): ${err.slice(0, 140)}`);
  }
  const data = (await res.json()) as { id: string };
  return data.id;
}

/** Sincroniza bidirecionalmente com o GitHub Gist privado (baixa, faz merge e atualiza). */
export async function syncWithGitHubGist(
  token: string,
  gistId: string,
  localStore: AppStore
): Promise<AppStore> {
  const cleanToken = token.trim();
  const cleanId = gistId.trim();
  if (!cleanToken || !cleanId) {
    throw new Error('Informe o Token do GitHub (escopo gist) e o ID do Gist.');
  }

  // 1. Baixa versão remota
  const getRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(cleanId)}`, {
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/vnd.github+json',
    },
  });
  if (!getRes.ok) {
    throw new Error(`Não foi possível ler o Gist (${getRes.status}). Verifique o Token e o ID.`);
  }
  const gistData = (await getRes.json()) as {
    files?: Record<string, { content?: string }>;
  };

  let merged = localStore;
  const remoteContent = gistData.files?.[GIST_FILENAME]?.content;
  if (remoteContent) {
    try {
      merged = parseImportedJson(remoteContent, localStore);
    } catch {
      merged = localStore;
    }
  }

  // 2. Envia versão mesclada de volta ao Gist privado
  const patchRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(cleanId)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(merged, null, 2),
        },
      },
    }),
  });
  if (!patchRes.ok) {
    throw new Error(`Não foi possível atualizar o Gist (${patchRes.status}).`);
  }

  saveLocalStore(merged);
  return merged;
}
