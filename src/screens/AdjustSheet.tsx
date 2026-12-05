import { useState } from 'preact/hooks';
import { getData, update } from '../store';
import { idbSet } from '../lib/idb';
import { applyOps, preview } from '../adjust/ops';
import type { FoundAdjust } from '../sync/drive';
import { Sheet } from '../ui/kit';

/** Mostra os ajustes sugeridos (antes → depois). Nada muda até tocar em Aplicar. */
export function AdjustSheet({ items: initial, onClose }: { items: FoundAdjust[]; onClose: () => void }) {
  const [items] = useState(initial); // fixa a lista: ela encolhe quando um arquivo é aplicado
  const [idx, setIdx] = useState(0);
  const cur = items[idx];
  const data = getData();
  const res = cur?.result;
  const previews = res?.ok ? res.file.ops.map((op) => preview(data, op)) : [];
  const [off, setOff] = useState<Set<number>>(new Set());
  const [done, setDone] = useState<string | null>(null);

  const markDone = (d: ReturnType<typeof getData>) => {
    d.adjustDone = [...(d.adjustDone ?? []), cur.fileId, ...(res?.ok ? [`id:${res.file.id}`] : [])].slice(-200);
  };
  const next = () => { setOff(new Set()); if (idx + 1 < items.length) setIdx(idx + 1); else onClose(); };

  const apply = async () => {
    if (!res?.ok) return;
    const chosen = res.file.ops.filter((_, i) => !off.has(i) && !previews[i].error);
    await idbSet(`backup-${Date.now()}`, getData()); // cópia local antes de mudar
    let n = 0;
    update((d) => { n = applyOps(d, chosen); markDone(d); });
    setDone(`${n} ${n === 1 ? 'ajuste aplicado' : 'ajustes aplicados'}`);
  };
  const discard = () => { update(markDone); next(); };

  if (!cur) return null;
  if (done) {
    return (
      <Sheet title="Pronto" onClose={onClose}>
        <p>{done}.</p>
        <div class="btns"><button class="btn" onClick={() => { setDone(null); next(); }}>{idx + 1 < items.length ? 'Próximo arquivo' : 'Fechar'}</button></div>
      </Sheet>
    );
  }

  const usable = previews.filter((p, i) => !p.error && !off.has(i)).length;
  return (
    <Sheet title="Ajustes sugeridos" onClose={onClose}>
      {items.length > 1 && <div class="small" style={{ marginBottom: 8 }}>Arquivo {idx + 1} de {items.length}</div>}
      {!res.ok ? (
        <>
          <p><b>Não dá para usar este arquivo.</b></p>
          <p class="small">{cur.name}: {res.error}</p>
          <div class="btns"><button class="btn ghost" onClick={discard}>Descartar</button></div>
        </>
      ) : (
        <>
          {res.file.note && <p class="small" style={{ marginTop: 0 }}>{res.file.note}</p>}
          <div class="card tight" style={{ margin: '0 0 12px' }}>
            {previews.map((p, i) => {
              const on = !p.error && !off.has(i);
              return (
                <button key={i} class="row adj-row" disabled={!!p.error} aria-pressed={on} style={{ alignItems: 'flex-start', opacity: p.error ? 0.55 : 1 }}
                  onClick={() => { const s = new Set(off); if (s.has(i)) s.delete(i); else s.add(i); setOff(s); }}>
                  <span class={`adj-check ${on ? 'on' : ''}`} aria-hidden="true">{on ? '✓' : ''}</span>
                  <div class="grow">
                    <div style={{ fontWeight: 600 }}>{p.title}</div>
                    {p.error && <div class="small red">Não dá: {p.error}</div>}
                    {p.lines.map((l, j) => (
                      <div key={j} class="small adj-line">
                        <span class="muted">{l.label}</span>
                        <span>{l.before != null && <><s class="muted">{l.before}</s> → </>}<b>{l.after}</b></span>
                      </div>
                    ))}
                    {p.note && <div class="small muted" style={{ marginTop: 2 }}>{p.note}</div>}
                  </div>
                </button>
              );
            })}
          </div>
          <div class="btns">
            <button class="btn" disabled={!usable} onClick={apply}>{usable ? `Aplicar ${usable}` : 'Nada para aplicar'}</button>
            <button class="btn plain" onClick={discard}>Descartar</button>
          </div>
          <p class="small" style={{ textAlign: 'center' }}>Toque num item para deixar de fora.</p>
        </>
      )}
    </Sheet>
  );
}
