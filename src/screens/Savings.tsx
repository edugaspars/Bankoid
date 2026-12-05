import { useMemo, useState } from 'preact/hooks';
import type { Route } from '../app';
import { useData } from '../store';
import { brl } from '../lib/money';
import { monthShort } from '../lib/month';
import { savingsReport } from '../model/savings';
import { Top } from '../ui/Top';
import { Empty } from '../ui/kit';
import { IPiggy } from '../ui/icons';

export function Savings({ go }: { go: (r: Route) => void }) {
  const data = useData();
  const r = useMemo(() => savingsReport(data), [data]);
  const [open, setOpen] = useState<string | null>(null);

  if (!r.months.length) {
    return (
      <>
        <Top title="Economizar" go={go} />
        <div class="card"><Empty icon={<IPiggy />} title="Onde vai seu dinheiro" text="Importe faturas e extratos para ver assinaturas e gastos por categoria." action="Importar" onAction={() => go('importar')} /></div>
      </>
    );
  }

  const cuttable = r.categories.filter((c) => !c.essential && !c.noCut);
  const half = Math.round(cuttable.reduce((a, c) => a + c.monthly, 0) / 2);
  const max = Math.max(1, ...r.categories.map((c) => c.monthly));
  const period = r.months.length > 1 ? `${monthShort(r.months[0])} a ${monthShort(r.months[r.months.length - 1])}` : monthShort(r.months[0]);

  return (
    <>
      <Top title="Economizar" go={go} />
      <p class="small" style={{ margin: '-6px 4px 12px' }}>Média por mês · {period}</p>

      <div class="desk-2">
        <div>
          {half > 0 && (
            <section class="card">
              <div class="label">Cortando metade do que não é essencial</div>
              <div class="big blue">+ {brl(half)}</div>
              <div class="small">por mês · {brl(half * 12)} por ano</div>
            </section>
          )}

          <div class="section-title">Assinaturas</div>
          <div class="card tight">
            {r.subscriptions.length === 0 && <div class="row muted">Nenhuma cobrança repetida encontrada</div>}
            {r.subscriptions.map((s) => (
              <div key={s.name} class="row" style={{ opacity: s.stopped ? 0.55 : 1 }}>
                <div class="grow"><div style={{ fontWeight: 600 }}>{s.name}</div><div class="small">{s.stopped ? 'Não veio no último mês' : `${brl(s.yearly)} por ano`}</div></div>
                <span class="val">{brl(s.monthly)}</span>
              </div>
            ))}
            {r.subscriptions.length > 0 && (
              <div class="row" style={{ fontWeight: 700 }}>
                <div class="grow">Total</div>
                <span class="val">{brl(r.subscriptionsMonthly)}<span class="small" style={{ fontWeight: 500 }}>/mês</span></span>
              </div>
            )}
          </div>
        </div>

        <div>
          <div class="section-title">Dia a dia por categoria</div>
          <div class="card tight">
            {r.categories.map((c) => (
              <button key={c.category} class="row" style={{ flexWrap: 'wrap' }} onClick={() => setOpen(open === c.category ? null : c.category)} aria-expanded={open === c.category}>
                <div class="grow">
                  <div style={{ fontWeight: 600 }}>{c.category} {c.essential && <span class="cat-chip">essencial</span>}{c.noCut && <span class="cat-chip">transferência</span>}</div>
                  <div class="bar" style={{ margin: '8px 0 0', height: 6 }}><i style={{ width: `${(c.monthly / max) * 100}%`, background: c.essential || c.noCut ? 'var(--faint)' : 'var(--blue)' }} /></div>
                </div>
                <span class="val">{brl(c.monthly)}</span>
                {open === c.category && (
                  <div style={{ width: '100%', paddingTop: 8 }}>
                    {c.top.map((t) => (
                      <div key={t.name} class="small" style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', gap: 12 }}>
                        <span style={{ wordBreak: 'break-word' }}>{t.name}</span><span>{brl(t.monthly)}</span>
                      </div>
                    ))}
                    {!c.essential && !c.noCut && <div class="small blue" style={{ paddingTop: 6, fontWeight: 600 }}>Metade disso: + {brl(Math.round(c.monthly / 2))}/mês</div>}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
