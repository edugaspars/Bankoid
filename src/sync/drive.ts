import { useEffect, useState } from 'preact/hooks';
import { GOOGLE_CLIENT_ID } from '../config';
import { getData, onChange, replaceAll } from '../store';
import { idbSet } from '../lib/idb';
import type { Data } from '../model/types';

/**
 * Sincronização com o Google Drive do próprio usuário.
 * - Escopo mínimo "drive.appdata": o app só enxerga uma pasta oculta dele mesmo, nada dos seus arquivos.
 * - Login pelo fluxo do Google direto no navegador (sem servidor no meio).
 * - O arquivo "bankoid.json" fica na pasta oculta do app no seu Drive.
 */
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE = 'bankoid.json';
/** Só para a cópia de diagnóstico: o app enxerga apenas os arquivos que ele mesmo criou no seu Drive. */
const DIAG_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DIAG_FOLDER = 'Bankoid';
const DIAG_FILE = 'bankoid-diagnostico.json';
const LS = { connected: 'bk.connected', synced: 'bk.syncedAt', token: 'bk.token', diag: 'bk.diagAt', diagPending: 'bk.diagPending' };

export type SyncState = 'off' | 'login' | 'syncing' | 'ok' | 'erro';
let state: SyncState = 'off';
let lastSync = localStorage.getItem(LS.synced) ?? '';
const subs = new Set<() => void>();
const set = (s: SyncState) => { state = s; subs.forEach((f) => f()); };

export function useSync() {
  const [, f] = useState(0);
  useEffect(() => { const l = () => f((x) => x + 1); subs.add(l); return () => { subs.delete(l); }; }, []);
  return { state, lastSync, available: !!GOOGLE_CLIENT_ID, connected: !!localStorage.getItem(LS.connected) };
}

function tokenRec(): { v: string; exp: number; scope?: string } | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(LS.token) ?? 'null');
    return t && t.exp > Date.now() + 60_000 ? t : null;
  } catch { return null; }
}
function token(): string | null { return tokenRec()?.v ?? null; }

/** Vai para a tela de login do Google e volta para o app. */
export function login(silent = false, extraScope = '') {
  if (!GOOGLE_CLIENT_ID) return;
  const redirect = location.origin + location.pathname;
  const p = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID, redirect_uri: redirect, response_type: 'token', scope: [SCOPE, extraScope].filter(Boolean).join(' '),
    include_granted_scopes: 'true', state: location.hash.slice(1) || 'inicio',
  });
  if (silent) p.set('prompt', 'none');
  location.href = `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export function disconnect() {
  const t = token();
  localStorage.removeItem(LS.connected);
  sessionStorage.removeItem(LS.token);
  if (t) fetch(`https://oauth2.googleapis.com/revoke?token=${t}`, { method: 'POST' }).catch(() => {});
  set('off');
}

/** Lê o retorno do login (#access_token=...) */
function readRedirect(): boolean {
  if (!location.hash.includes('access_token=') && !location.hash.includes('error=')) return false;
  const p = new URLSearchParams(location.hash.slice(1));
  const route = p.get('state') || 'inicio';
  if (p.get('access_token')) {
    sessionStorage.setItem(LS.token, JSON.stringify({ v: p.get('access_token'), exp: Date.now() + Number(p.get('expires_in') ?? 3600) * 1000, scope: p.get('scope') ?? '' }));
    localStorage.setItem(LS.connected, '1');
  } else if (p.get('error')) {
    set('login');
    sessionStorage.removeItem(LS.diagPending);
  }
  history.replaceState(null, '', `${location.pathname}#${route}`);
  return true;
}

async function api(path: string, init: RequestInit = {}) {
  const t = token();
  if (!t) throw new Error('sem token');
  const r = await fetch(`https://www.googleapis.com${path}`, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${t}` } });
  if (r.status === 401) { sessionStorage.removeItem(LS.token); throw new Error('401'); }
  if (!r.ok) throw new Error(String(r.status));
  return r;
}

async function findFile(): Promise<string | null> {
  const r = await api(`/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(`name='${FILE}'`)}&fields=files(id)`);
  const j = await r.json();
  return j.files?.[0]?.id ?? null;
}

async function upload(id: string | null, data: Data): Promise<string> {
  const meta = id ? {} : { name: FILE, parents: ['appDataFolder'] };
  const body = new FormData();
  body.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
  body.append('file', new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const r = await api(id ? `/upload/drive/v3/files/${id}?uploadType=multipart&fields=id` : '/upload/drive/v3/files?uploadType=multipart&fields=id', { method: id ? 'PATCH' : 'POST', body });
  return (await r.json()).id;
}

let fileId: string | null = null;
let pushing = false;

/** Baixa do Drive, decide quem é mais novo e envia se preciso. */
export async function syncNow(): Promise<void> {
  if (!token()) { if (localStorage.getItem(LS.connected)) set('login'); return; }
  set('syncing');
  try {
    fileId ??= await findFile();
    const local = getData();
    if (fileId) {
      const remote: Data = await (await api(`/drive/v3/files/${fileId}?alt=media`)).json();
      if (remote.updatedAt > local.updatedAt) {
        // guarda a versão local antes de substituir (segurança)
        if (local.updatedAt > (lastSync || '')) await idbSet(`backup-${Date.now()}`, local);
        replaceAll(remote);
      } else if (local.updatedAt > remote.updatedAt) {
        await upload(fileId, local);
      }
    } else {
      fileId = await upload(null, local);
    }
    lastSync = new Date().toISOString();
    localStorage.setItem(LS.synced, lastSync);
    set('ok');
  } catch (e) {
    console.error('sync', e);
    set(token() ? 'erro' : 'login');
  }
}

export type DiagState = 'idle' | 'sending' | 'ok' | 'erro';
let diagState: DiagState = 'idle';
export function useDiag() {
  const [, f] = useState(0);
  useEffect(() => { const l = () => f((x) => x + 1); subs.add(l); return () => { subs.delete(l); }; }, []);
  return { state: diagState, at: localStorage.getItem(LS.diag) ?? '' };
}
const setDiag = (s: DiagState) => { diagState = s; subs.forEach((f) => f()); };

/**
 * Salva uma cópia visível em "Meu Drive > Bankoid > bankoid-diagnostico.json" (substitui a anterior),
 * para você compartilhar quando quiser ajuda para achar erros. Pede permissão extra só na primeira vez.
 */
export async function sendDiagnostic(): Promise<void> {
  const t = tokenRec();
  if (!t || !(t.scope ?? '').includes(DIAG_SCOPE)) {
    sessionStorage.setItem(LS.diagPending, '1');
    login(false, DIAG_SCOPE);
    return;
  }
  sessionStorage.removeItem(LS.diagPending);
  setDiag('sending');
  try {
    const q = async (query: string) => (await (await api(`/drive/v3/files?q=${encodeURIComponent(query + ' and trashed=false')}&fields=files(id)`)).json()).files?.[0]?.id as string | undefined;
    let folder = await q(`name='${DIAG_FOLDER}' and mimeType='application/vnd.google-apps.folder'`);
    if (!folder) {
      const r = await api('/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: DIAG_FOLDER, mimeType: 'application/vnd.google-apps.folder' }) });
      folder = (await r.json()).id as string;
    }
    const id = await q(`name='${DIAG_FILE}' and '${folder}' in parents`);
    const meta = id ? {} : { name: DIAG_FILE, parents: [folder] };
    const body = new FormData();
    body.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    body.append('file', new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), data: getData() }, null, 1)], { type: 'application/json' }));
    await api(id ? `/upload/drive/v3/files/${id}?uploadType=multipart` : '/upload/drive/v3/files?uploadType=multipart', { method: id ? 'PATCH' : 'POST', body });
    localStorage.setItem(LS.diag, new Date().toISOString());
    setDiag('ok');
  } catch (e) {
    console.error('diag', e);
    setDiag('erro');
  }
}

let timer: number | undefined;
export function initSync() {
  if (!GOOGLE_CLIENT_ID) return;
  readRedirect();
  if (!localStorage.getItem(LS.connected)) return;
  if (!token()) {
    // login silencioso: volta na hora se você já estiver logado no Google
    if (!sessionStorage.getItem('bk.silentTried')) { sessionStorage.setItem('bk.silentTried', '1'); login(true); return; }
    set('login');
    return;
  }
  syncNow();
  if (sessionStorage.getItem(LS.diagPending)) sendDiagnostic();
  onChange(() => {
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      if (pushing) return;
      pushing = true;
      await syncNow();
      pushing = false;
    }, 2000);
  });
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
}
