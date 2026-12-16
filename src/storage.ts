import {
  assembleStoreFromPartitions,
  createEmptyStore,
  mergeStores,
  partitionStoreByMonth,
  type AppStore,
  type MetaPartition,
  type MonthlyPartition,
} from './domain';
import {
  loadStoreFromIdb,
  loadSyncCache,
  saveStoreToIdb,
  saveSyncCache,
} from './idb';

const GIT_CFG_KEY = 'minha_saude_git_cfg_v1';
const DATA_META_PATH = 'data/meta.json';
const DATA_RECORDS_DIR = 'data/records';

export type GitRepoSyncConfig = {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  lastSyncAt?: string;
};

export type SyncResult = {
  store: AppStore;
  pulledFiles: number;
  pushedFiles: number;
  totalMonths: number;
};

export async function loadLocalStore(): Promise<AppStore> {
  return loadStoreFromIdb();
}

export async function saveLocalStore(store: AppStore): Promise<void> {
  await saveStoreToIdb(store);
}

export function loadGitConfig(): GitRepoSyncConfig {
  const defaults: GitRepoSyncConfig = {
    owner: 'franciscojcardoso',
    repo: 'minha-saude',
    branch: 'main',
    token: '',
  };
  try {
    const raw = localStorage.getItem(GIT_CFG_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GitRepoSyncConfig>;
    return {
      owner: parsed.owner?.trim() || defaults.owner,
      repo: parsed.repo?.trim() || defaults.repo,
      branch: parsed.branch?.trim() || defaults.branch,
      token: parsed.token || '',
      lastSyncAt: parsed.lastSyncAt,
    };
  } catch {
    return defaults;
  }
}

export function saveGitConfig(cfg: GitRepoSyncConfig): void {
  localStorage.setItem(GIT_CFG_KEY, JSON.stringify(cfg));
}

export function parseImportedJson(rawText: string, current: AppStore): AppStore {
  const parsed = JSON.parse(rawText) as Record<string, unknown> | unknown[];

  let rawRecords: unknown[] | null = null;
  let updatedAt = new Date().toISOString();
  let schedules: AppStore['schedules'] = [];
  let confirmations: AppStore['confirmations'] = [];
  let documents: AppStore['documents'] = [];
  let deletedIds: AppStore['deletedIds'] = {};

  if (Array.isArray(parsed)) {
    rawRecords = parsed;
  } else if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.records)) {
      rawRecords = parsed.records;
    } else if (Array.isArray(parsed.registros)) {
      rawRecords = parsed.registros;
    }

    if (typeof parsed.updatedAt === 'string') {
      updatedAt = parsed.updatedAt;
    } else if (typeof parsed.exportadoEm === 'string') {
      updatedAt = parsed.exportadoEm;
    }

    if (Array.isArray(parsed.schedules)) schedules = parsed.schedules as AppStore['schedules'];
    else if (Array.isArray(parsed.rotinas)) schedules = parsed.rotinas as AppStore['schedules'];

    if (Array.isArray(parsed.confirmations)) confirmations = parsed.confirmations as AppStore['confirmations'];
    else if (Array.isArray(parsed.confirmacoes)) confirmations = parsed.confirmacoes as AppStore['confirmations'];

    if (Array.isArray(parsed.documents)) documents = parsed.documents as AppStore['documents'];
    else if (Array.isArray(parsed.documentos)) documents = parsed.documentos as AppStore['documents'];

    if (parsed.deletedIds && typeof parsed.deletedIds === 'object') {
      deletedIds = parsed.deletedIds as AppStore['deletedIds'];
    }
  }

  if (!rawRecords) {
    throw new Error('Arquivo JSON inválido: campo "records" ou "registros" não encontrado.');
  }

  const normalizedRecords = rawRecords
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const rawAt = typeof item.at === 'string' ? item.at : updatedAt;
      // Normaliza datas locais "YYYY-MM-DDTHH:MM" (legado) para ISO com fuso America/Fortaleza (-03:00)
      const normalizedAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawAt)
        ? `${rawAt}:00-03:00`
        : rawAt;
      return {
        id: typeof item.id === 'string' && item.id ? item.id : `imp_${Math.random().toString(36).slice(2, 10)}`,
        kind: item.kind as AppStore['records'][number]['kind'],
        at: normalizedAt,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : updatedAt,
        data:
          item.data && typeof item.data === 'object'
            ? (item.data as Record<string, string>)
            : {},
      };
    });

  const incoming: AppStore = {
    version: 1,
    updatedAt,
    records: normalizedRecords,
    schedules,
    confirmations,
    documents,
    deletedIds,
  };
  return mergeStores(current, incoming);
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function ghHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

type GitHubFileResponse = {
  sha: string;
  content?: string;
  encoding?: string;
};

type GitHubDirEntry = {
  name: string;
  path: string;
  sha: string;
  type: 'file' | 'dir';
};

async function fetchRepoFile(
  cfg: GitRepoSyncConfig,
  path: string
): Promise<{ sha: string; text: string } | null> {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${path}?ref=${encodeURIComponent(cfg.branch)}`;
  const res = await fetch(url, {
    headers: ghHeaders(cfg.token),
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Erro ao ler ${path} (${res.status}): ${err.slice(0, 140)}`);
  }
  const data = (await res.json()) as GitHubFileResponse;
  if (!data.content) return null;
  return { sha: data.sha, text: fromBase64Utf8(data.content) };
}

async function listRepoDir(
  cfg: GitRepoSyncConfig,
  dirPath: string
): Promise<GitHubDirEntry[]> {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${dirPath}?ref=${encodeURIComponent(cfg.branch)}`;
  const res = await fetch(url, {
    headers: ghHeaders(cfg.token),
    cache: 'no-store',
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Erro ao listar ${dirPath} (${res.status}): ${err.slice(0, 140)}`);
  }
  const data = (await res.json()) as GitHubDirEntry[];
  return Array.isArray(data) ? data : [];
}

async function putRepoFile(
  cfg: GitRepoSyncConfig,
  path: string,
  content: string,
  message: string,
  sha?: string
): Promise<string> {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${path}`;
  const body: Record<string, string> = {
    message,
    content: toBase64Utf8(content),
    branch: cfg.branch,
  };
  if (sha) body.sha = sha;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      ...ghHeaders(cfg.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (res.status === 409) {
    // Conflito de SHA: busca SHA mais recente e tenta novamente uma vez
    const latest = await fetchRepoFile(cfg, path);
    const retryBody: Record<string, string> = {
      message,
      content: toBase64Utf8(content),
      branch: cfg.branch,
    };
    if (latest?.sha) retryBody.sha = latest.sha;
    const retryRes = await fetch(url, {
      method: 'PUT',
      headers: {
        ...ghHeaders(cfg.token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(retryBody),
    });
    if (!retryRes.ok) {
      const err = await retryRes.text();
      throw new Error(`Conflito ao salvar ${path} (${retryRes.status}): ${err.slice(0, 140)}`);
    }
    const retryData = (await retryRes.json()) as { content?: { sha?: string } };
    return retryData.content?.sha || latest?.sha || '';
  }

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Erro ao salvar ${path} (${res.status}): ${err.slice(0, 140)}`);
  }
  const data = (await res.json()) as { content?: { sha?: string } };
  return data.content?.sha || sha || '';
}

function stableMetaJson(meta: MetaPartition): string {
  const { updatedAt: _u, ...rest } = meta;
  return JSON.stringify(rest, null, 2);
}

function stableMonthJson(part: MonthlyPartition): string {
  const { updatedAt: _u, ...rest } = part;
  return JSON.stringify(rest, null, 2);
}

/**
 * Sincroniza bidirecionalmente com o repositório Git (pasta data/) usando particionamento mensal:
 * - Baixa apenas arquivos cujo SHA remoto mudou em relação ao cache local (IndexedDB).
 * - Faz merge determinístico por id + updatedAt + deletedIds.
 * - Envia commits pequenos apenas para os arquivos (meta ou meses) que realmente mudaram.
 */
export async function syncWithGitRepo(
  cfg: GitRepoSyncConfig,
  localStore: AppStore
): Promise<SyncResult> {
  if (!cfg.owner.trim() || !cfg.repo.trim()) {
    throw new Error('Informe o proprietário e o nome do repositório GitHub.');
  }
  if (!cfg.token.trim()) {
    throw new Error('Informe o GitHub Personal Access Token (permissão Contents: Read and write).');
  }

  const cache = await loadSyncCache();
  let pulledFiles = 0;
  let pushedFiles = 0;

  // 1. Pull incremental de data/meta.json
  let remoteMeta: Partial<MetaPartition> | null = null;
  const metaFile = await fetchRepoFile(cfg, DATA_META_PATH);
  if (metaFile) {
    cache.shas[DATA_META_PATH] = metaFile.sha;
    try {
      remoteMeta = JSON.parse(metaFile.text) as Partial<MetaPartition>;
      pulledFiles++;
    } catch {
      remoteMeta = null;
    }
  }

  // 2. Lista data/records e baixa apenas os meses cujo SHA mudou
  const remoteEntries = await listRepoDir(cfg, DATA_RECORDS_DIR);
  const remotePartitions: Record<string, Partial<MonthlyPartition>> = {};

  for (const entry of remoteEntries) {
    if (entry.type !== 'file' || !entry.name.endsWith('.json')) continue;
    const monthKey = entry.name.replace(/\.json$/, '');
    const cachedSha = cache.shas[entry.path];

    if (cachedSha === entry.sha && cache.syncedContent[entry.path]) {
      // Mês inalterado no remoto: não precisa baixar!
      continue;
    }

    const file = await fetchRepoFile(cfg, entry.path);
    if (file) {
      cache.shas[entry.path] = file.sha;
      try {
        remotePartitions[monthKey] = JSON.parse(file.text) as Partial<MonthlyPartition>;
        pulledFiles++;
      } catch {
        // Ignora arquivo inválido
      }
    }
  }

  // 3. Merge determinístico com o estado local
  let merged = localStore;
  if (remoteMeta || Object.keys(remotePartitions).length > 0) {
    const remoteStore = assembleStoreFromPartitions(remoteMeta || {}, remotePartitions);
    merged = mergeStores(localStore, remoteStore);
  } else if (merged.records.length === 0 && merged.schedules.length === 0) {
    merged = createEmptyStore();
  }

  // 4. Particiona o estado mesclado e envia apenas os arquivos que mudaram
  const { meta, months } = partitionStoreByMonth(merged);
  const metaSerialized = stableMetaJson(meta);

  if (cache.syncedContent[DATA_META_PATH] !== metaSerialized || !metaFile) {
    const newSha = await putRepoFile(
      cfg,
      DATA_META_PATH,
      metaSerialized,
      'data: atualiza metadados (Minha Saúde)',
      cache.shas[DATA_META_PATH]
    );
    cache.shas[DATA_META_PATH] = newSha;
    cache.syncedContent[DATA_META_PATH] = metaSerialized;
    pushedFiles++;
  }

  for (const [monthKey, partition] of Object.entries(months)) {
    const path = `${DATA_RECORDS_DIR}/${monthKey}.json`;
    const serialized = stableMonthJson(partition);
    if (cache.syncedContent[path] !== serialized) {
      const newSha = await putRepoFile(
        cfg,
        path,
        serialized,
        `data: atualiza registros de ${monthKey}`,
        cache.shas[path]
      );
      cache.shas[path] = newSha;
      cache.syncedContent[path] = serialized;
      pushedFiles++;
    }
  }

  await saveLocalStore(merged);
  await saveSyncCache(cache);

  return {
    store: merged,
    pulledFiles,
    pushedFiles,
    totalMonths: Object.keys(months).length,
  };
}
