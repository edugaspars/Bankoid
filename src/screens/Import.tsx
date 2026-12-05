import { useRef, useState } from 'preact/hooks';
import type { Route } from '../app';
import { getData, update, useData } from '../store';
import { brl } from '../lib/money';
import { formatDate, monthName } from '../lib/month';
import { readFile, type ReadResult } from '../import/read';
import { commit, prepare, sameThing, suggestRecurring, suggestionToRecurring, type Prepared, type RecurringSuggestion } from '../import/apply';
import { parseSchedule, type ParsedSchedule } from '../import/schedule';
import { readXlsx } from '../import/xlsx';
import { CATEGORIES, categorize } from '../model/categorize';
import { uid, type Account } from '../model/types';
import { prettyName } from '../model/savings';
import { Top } from '../ui/Top';
import { Seg, Sheet } from '../ui/kit';
import { ICheck, IFile, IUpload } from '../ui/icons';

type Job = { id: string; name: string; status: 'lendo' | 'pronto' | 'erro' | 'salvo'; progress?: number; result?: ReadResult };

export function Import({ go }: { go: (r: Route) => void }) {
  const data = useData();
  const input = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [review, setReview] = useState<Job | null>(null);
  const [suggest, setSuggest] = useState<RecurringSuggestion[] | null>(null);
  const [over, setOver] = useState(false);

  const setJob = (id: string, patch: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));

  const handle = async (files: FileList | File[]) => {
    const list = [...files].map((f) => ({ f, job: { id: uid(), name: f.name, status: 'lendo' as const } }));
    setJobs((js) => [...list.map((x) => x.job), ...js]);
    for (const { f, job } of list) {
      const result = await readFile(f, (p) => setJob(job.id, { progress: p }));
      setJob(job.id, { status: result.type === 'error' ? 'erro' : 'pronto', result });
      if (result.type !== 'error') setReview((r) => r ?? { ...job, status: 'pronto', result });
    }
  };

  const done = (job: Job, saved: boolean, wasStatement = false) => {
    setJob(job.id, { status: saved ? 'salvo' : 'pronto' });
    setReview(null);
    if (saved && wasStatement) {
      const s = suggestRecurring(getData());
      if (s.length) { setSuggest(s); return; }
    }
    // próximo arquivo pendente
    setJobs((js) => {
      const next = js.find((j) => j.status === 'pronto' && j.id !== job.id);
      if (next) setTimeout(() => setReview(next));
      return js;
    });
  };

  const bills = [...data.bills].sort((a, b) => b.dueMonth.localeCompare(a.dueMonth));

  return (
    <>
      <Top title="Importar" go={go} />
      <div class="desk-2">
        <div>
          <div
            class={`drop ${over ? 'over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer?.files) handle(e.dataTransfer.files); }}
          >
            <div class="empty" style={{ padding: 0 }}>
              <div class="ico"><IUpload /></div>
              <h3>Fatura, extrato ou print</h3>
              <p>PDF, print da fatura aberta ou planilha do financiamento</p>
            </div>
            <button class="btn" onClick={() => input.current?.click()}>Escolher arquivos</button>
            <input ref={input} type="file" multiple hidden accept=".pdf,application/pdf,image/*,.xlsx" onChange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) handle(f); (e.target as HTMLInputElement).value = ''; }} />
          </div>

          {jobs.length > 0 && (
            <div class="card tight" style={{ marginTop: 12 }}>
              {jobs.map((j) => (
                <button key={j.id} class="row" disabled={j.status !== 'pronto'} onClick={() => setReview(j)}>
                  <IFile size={20} />
                  <div class="grow">
                    <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{j.name}</div>
                    <div class={`small ${j.status === 'erro' ? 'red' : ''}`}>
                      {j.status === 'lendo' && (j.progress ? `Lendo imagem... ${Math.round(j.progress * 100)}%` : 'Lendo...')}
                      {j.status === 'pronto' && 'Toque para conferir'}
                      {j.status === 'salvo' && 'Salvo'}
                      {j.status === 'erro' && j.result?.type === 'error' && j.result.message}
                    </div>
                  </div>
                  {j.status === 'salvo' && <span class="blue"><ICheck /></span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div class="section-title">Faturas importadas</div>
          <div class="card tight">
            {bills.length === 0 && <div class="row muted">Nenhuma ainda</div>}
            {bills.map((b) => (
              <div key={b.id} class="row">
                <div class="grow">
                  <div style={{ fontWeight: 600 }}>Fatura de {monthName(b.dueMonth, true)}</div>
                  <div class="small">{b.status === 'aberta' ? 'Aberta (print)' : 'Fechada'} · {b.items.length} lançamentos</div>
                </div>
                <span class="val">{brl(b.total)}</span>
              </div>
            ))}
          </div>
          <div class="section-title">Extratos</div>
          <div class="card tight">
            {data.accounts.filter((a) => data.txns.some((t) => t.accountId === a.id)).map((a) => {
              const t = data.txns.filter((x) => x.accountId === a.id).map((x) => x.date).sort();
              return (
                <div key={a.id} class="row">
                  <div class="grow"><div style={{ fontWeight: 600 }}>{a.name}</div><div class="small">{formatDate(t[0])} a {formatDate(t[t.length - 1])}</div></div>
                  <span class="small">{t.length} lançamentos</span>
                </div>
              );
            })}
            {!data.txns.length && <div class="row muted">Nenhum ainda</div>}
          </div>
        </div>
      </div>

      {review?.result?.type === 'doc' && <DocReview key={review.id} result={review.result} name={review.name} onDone={(saved, st) => done(review, saved, st)} />}
      {review?.result?.type === 'schedule' && <ScheduleReview key={review.id} result={review.result} onDone={(saved) => done(review, saved)} />}
      {suggest && <SuggestSheet items={suggest} onClose={() => setSuggest(null)} />}
    </>
  );
}

function bankName(b: string) {
  return b === 'itau' ? 'Itaú' : b === 'caixa' ? 'Caixa' : b === 'rico' ? 'Rico' : 'Banco';
}

function DocReview({ result, name, onDone }: { result: Extract<ReadResult, { type: 'doc' }>; name: string; onDone: (saved: boolean, statement: boolean) => void }) {
  const data = getData();
  const doc = result.doc;
  const isBill = doc.kind === 'fatura';
  const bank = bankName(doc.bank);
  const accs = data.accounts.filter((a) => a.group === 'corrente');
  const key = bank.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 4);
  const guess = accs.find((a) => a.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(key))?.id ?? (doc.bank === 'outro' ? accs[0]?.id : undefined) ?? 'new';
  const [accountId, setAccountId] = useState(guess);
  const [status, setStatus] = useState<'aberta' | 'fechada'>(result.source === 'imagem' ? 'aberta' : 'fechada');
  const [cats, setCats] = useState<Record<number, string>>({});
  const [showAll, setShowAll] = useState(false);

  const p: Prepared = prepare(data, doc, name, accountId);
  const items = isBill ? doc.lines : p.newTxns;
  const due = doc.dueDate?.slice(0, 7);

  const save = () => {
    update((d) => {
      let id = accountId;
      if (!isBill && id === 'new') {
        const a: Account = { id: uid(), name: bank, group: 'corrente', balance: 0, updatedAt: '', ignoreSpending: doc.bank === 'caixa' ? true : undefined };
        d.accounts.push(a);
        id = a.id;
      }
      const prepared = isBill ? p : prepare(d, doc, name, id);
      commit(d, prepared, { accountId: id, status, categories: cats });
    });
    onDone(true, !isBill);
  };

  const shown = showAll ? items : items.slice(0, 8);

  return (
    <Sheet title={isBill ? `Fatura ${bank}${due ? ` de ${monthName(due)}` : ''}` : `Extrato ${bank}`} onClose={() => onDone(false, false)}>
      <div class="card" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
        {isBill ? (
          <>
            <div class="label">Total da fatura</div>
            <div class="big">{brl(doc.total ?? 0)}</div>
            {doc.dueDate && <div class="small">Vence {formatDate(doc.dueDate)} · {doc.lines.length} lançamentos</div>}
          </>
        ) : (
          <>
            <div class="label">Lançamentos novos</div>
            <div class="big">{p.newTxns.length}</div>
            <div class="small">{p.dupCount > 0 ? `${p.dupCount} já estavam no app e foram ignorados` : 'Nenhum repetido'}</div>
          </>
        )}
        {p.check && (
          <div style={{ marginTop: 12 }}>
            {p.check.ok
              ? <span class="pill ok"><ICheck size={14} /> Confere com o banco</span>
              : <span class="pill apertado">Diferença de {brl(Math.abs(p.check.diff ?? 0))}</span>}
          </div>
        )}
        {!p.check && <div style={{ marginTop: 12 }}><span class="pill apertado">Sem total para conferir</span></div>}
      </div>

      {isBill && (
        <>
          <Seg value={status} onChange={setStatus} options={[['fechada', 'Fechada'], ['aberta', 'Aberta (ainda mudando)']]} />
          {p.replacesBill && <p class="small" style={{ marginTop: -4 }}>Substitui a fatura deste mês que já estava no app (não soma de novo).</p>}
        </>
      )}

      {!isBill && (
        <label class="field">
          <span>Conta</span>
          <select class="input" value={accountId} onChange={(e) => setAccountId((e.target as HTMLSelectElement).value)}>
            {accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value="new">Nova conta: {bank}</option>
          </select>
        </label>
      )}

      {items.length > 0 && (
        <div class="card tight" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
          {shown.map((l, i) => {
            const isSpend = isBill ? l.amount > 0 : l.amount < 0;
            const inst = 'installment' in l ? l.installment : undefined;
            return (
              <div key={i} class="row" style={{ alignItems: 'flex-start' }}>
                <div class="grow">
                  <div style={{ fontWeight: 600 }}>{prettyName(l.description)}</div>
                  <div class="small">{formatDate(l.date)}{inst ? ` · parcela ${inst.n} de ${inst.of}` : ''}</div>
                  {isSpend && !inst && (
                    <select class="cat-select" value={cats[i] ?? ('memo' in l ? categorize(l.description, l.memo) : categorize(l.description))} onChange={(e) => setCats({ ...cats, [i]: (e.target as HTMLSelectElement).value })}>
                      {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  )}
                </div>
                <span class={`val ${(isBill ? l.amount < 0 : l.amount > 0) ? 'blue' : ''}`}>{brl(isBill ? l.amount : l.amount)}</span>
              </div>
            );
          })}
          {items.length > 8 && !showAll && <button class="row blue" style={{ fontWeight: 600, justifyContent: 'center' }} onClick={() => setShowAll(true)}>Ver todos ({items.length})</button>}
        </div>
      )}

      <div class="btns">
        <button class="btn" onClick={save} disabled={!isBill && p.newTxns.length === 0}>{!isBill && p.newTxns.length === 0 ? 'Nada novo para salvar' : 'Salvar'}</button>
        <button class="btn plain" onClick={() => onDone(false, false)}>Cancelar</button>
      </div>
    </Sheet>
  );
}

function ScheduleReview({ result, onDone }: { result: Extract<ReadResult, { type: 'schedule' }>; onDone: (saved: boolean) => void }) {
  const [mode, setMode] = useState<'estimado' | 'documentos'>('estimado');
  const sched: ParsedSchedule = (mode === 'estimado' ? result.schedule : parseSchedule(readXlsx(result.buf), 'documentos')) ?? result.schedule;
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(sched.groups.map((g) => [g.name, true])));
  const now = new Date().toISOString().slice(0, 7);
  const replaced = getData().recurring.filter((r) => r.type === 'saida' && sched.groups.some((g) => on[g.name] && sameThing(r.name, g.name)));

  const save = () => {
    update((d) => {
      for (const g of sched.groups) {
        if (!on[g.name]) continue;
        const name = g.name.toLowerCase().includes('caixa') ? 'Financiamento Caixa' : g.name;
        const ex = d.debts.find((x) => x.name === name);
        const payments = Object.fromEntries(Object.entries(g.payments).filter(([m]) => m >= now));
        if (ex) { ex.payments = payments; ex.day = g.day; }
        else d.debts.push({ id: uid(), name, group: 'casa', day: g.day, payments });
        // conta fixa com o mesmo nome (ex.: boleto achado no extrato) vira esta dívida, para não contar duas vezes
        d.recurring = d.recurring.filter((r) => r.type !== 'saida' || !sameThing(r.name, g.name));
      }
    });
    onDone(true);
  };

  return (
    <Sheet title="Planilha de pagamentos" onClose={() => onDone(false)}>
      <Seg value={mode} onChange={setMode} options={[['estimado', 'Com correção'], ['documentos', 'Pelos documentos']]} />
      <p class="small" style={{ marginTop: -4 }}>{mode === 'estimado' ? 'Usa os valores corrigidos (mais seguro: não superestima o que sobra).' : 'Usa os valores oficiais, sem correção.'}</p>
      <div class="card tight" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        {sched.groups.map((g) => {
          const future = Object.entries(g.payments).filter(([m]) => m >= now);
          return (
            <label key={g.name} class="row">
              <input type="checkbox" checked={on[g.name]} onChange={(e) => setOn({ ...on, [g.name]: (e.target as HTMLInputElement).checked })} style={{ width: 22, height: 22 }} />
              <div class="grow">
                <div style={{ fontWeight: 600 }}>{g.name}</div>
                <div class="small">{future.length} meses · dia {g.day} · este mês {brl(g.payments[now] ?? 0)}</div>
              </div>
              <span class="val">{brl(future.reduce((a, [, v]) => a + v, 0))}</span>
            </label>
          );
        })}
      </div>
      {replaced.map((r) => <p key={r.id} class="small">Substitui a conta fixa "{r.name}" (não conta duas vezes).</p>)}
      {sched.skipped.map((s) => (
        <p key={s.name} class="small">{s.name}: {s.count} parcelas ignoradas, porque já vêm na fatura.</p>
      ))}
      <div class="btns">
        <button class="btn" onClick={save}>Salvar na projeção</button>
        <button class="btn plain" onClick={() => onDone(false)}>Cancelar</button>
      </div>
    </Sheet>
  );
}

function SuggestSheet({ items, onClose }: { items: RecurringSuggestion[]; onClose: () => void }) {
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(items.map((s) => [s.key, s.type === 'entrada' || s.amount >= 5000])));
  const [names, setNames] = useState<Record<string, string>>(Object.fromEntries(items.map((s) => [s.key, s.name])));
  const save = () => {
    update((d) => { for (const s of items) if (on[s.key]) d.recurring.push(suggestionToRecurring({ ...s, name: names[s.key]?.trim() || s.name })); });
    onClose();
  };
  return (
    <Sheet title="Isso se repete todo mês?" onClose={onClose}>
      <p class="small" style={{ marginTop: -8 }}>Marque o que deve entrar na projeção. Dá para editar depois.</p>
      <div class="card tight" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        {items.map((s) => (
          <label key={s.key} class="row">
            <input type="checkbox" checked={on[s.key]} onChange={(e) => setOn({ ...on, [s.key]: (e.target as HTMLInputElement).checked })} style={{ width: 22, height: 22 }} />
            <div class="grow">
              <input class="input" style={{ minHeight: 40, padding: '6px 10px', fontSize: 16, fontWeight: 600 }} value={names[s.key]} aria-label="Nome" onClick={(e) => e.preventDefault()} onInput={(e) => setNames({ ...names, [s.key]: (e.target as HTMLInputElement).value })} />
              <div class="small" style={{ marginTop: 4 }}>{s.type === 'entrada' ? 'Entra' : 'Sai'} por volta do dia {s.day} · toque no nome para mudar</div>
            </div>
            <span class={`val ${s.type === 'entrada' ? 'blue' : ''}`}>{brl(s.amount)}</span>
          </label>
        ))}
      </div>
      <div class="btns">
        <button class="btn" onClick={save}>Adicionar marcados</button>
        <button class="btn plain" onClick={onClose}>Agora não</button>
      </div>
    </Sheet>
  );
}
