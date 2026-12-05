import { useEffect, useState } from 'preact/hooks';
import { idbGet, idbSet } from './lib/idb';
import { emptyData, type Data } from './model/types';

let state: Data = emptyData();
let loaded = false;
const listeners = new Set<() => void>();
const changeHooks = new Set<(d: Data) => void>();

export async function loadStore(): Promise<void> {
  const saved = await idbGet<Data>('data');
  if (saved) state = migrate(saved);
  loaded = true;
  emit();
}

function migrate(d: Data): Data {
  const e = emptyData();
  const out = { ...e, ...d, settings: { ...e.settings, ...d.settings } };
  // conta da Caixa é só para pagar o financiamento: saídas dela não são dia a dia
  for (const a of out.accounts) if (a.ignoreSpending == null && /caixa/i.test(a.name) && a.group === 'corrente') a.ignoreSpending = true;
  return out;
}

function emit() {
  for (const l of listeners) l();
}

export function getData(): Data {
  return state;
}

/** Altera os dados (de forma imutável), salva no aparelho e avisa a sincronização. */
export function update(fn: (d: Data) => Data | void): void {
  const draft = structuredClone(state);
  const next = fn(draft) ?? draft;
  next.updatedAt = new Date().toISOString();
  state = next;
  void idbSet('data', state);
  emit();
  for (const h of changeHooks) h(state);
}

/** Substitui tudo (usado ao baixar do Drive) sem disparar novo envio. */
export function replaceAll(d: Data): void {
  state = migrate(d);
  void idbSet('data', state);
  emit();
}

export function onChange(fn: (d: Data) => void): () => void {
  changeHooks.add(fn);
  return () => changeHooks.delete(fn);
}

export function useData(): Data {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return state;
}

export function isLoaded() {
  return loaded;
}
