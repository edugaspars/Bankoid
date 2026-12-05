import { useState } from 'preact/hooks';
import type { Route } from '../app';
import { getData, replaceAll, update, useData } from '../store';
import { checkAdjustments, disconnect, login, sendDiagnostic, syncNow, useAdjust, useDiag, useSync } from '../sync/drive';
import { AdjustSheet } from './AdjustSheet';
import { Top } from '../ui/Top';
import { Seg, Sheet, TextInput } from '../ui/kit';
import { ICloud } from '../ui/icons';
import { emptyData } from '../model/types';

export function Settings({ go }: { go: (r: Route) => void }) {
  const data = useData();
  const sync = useSync();
  const diag = useDiag();
  const adj = useAdjust();
  const [adjOpen, setAdjOpen] = useState(false);
  const [card, setCard] = useState(false);
  const [wipe, setWipe] = useState(false);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(getData(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bankoid-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const importJson = (f: File) => f.text().then((t) => { const d = JSON.parse(t); if (d.version === 1) { replaceAll({ ...d, updatedAt: new Date().toISOString() }); syncNow(); } });

  const when = sync.lastSync ? new Date(sync.lastSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';

  return (
    <>
      <Top title="Ajustes" go={go} back="inicio" />
      <div class="section-title">Backup no Google Drive</div>
      <div class="card">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span class="blue"><ICloud /></span>
          <div style={{ flex: 1 }}>
            {!sync.available && <><b>Ainda não configurado</b><div class="small">Falta ligar o app ao Google.</div></>}
            {sync.available && !sync.connected && <><b>Desligado</b><div class="small">Seus dados estão só neste aparelho.</div></>}
            {sync.available && sync.connected && (
              <>
                <b>{sync.state === 'syncing' ? 'Sincronizando...' : sync.state === 'erro' ? 'Erro ao sincronizar' : sync.state === 'login' ? 'Entre de novo no Google' : 'Ligado'}</b>
                {when && <div class="small">Última vez: {when}</div>}
              </>
            )}
          </div>
        </div>
        {sync.available && (
          <div class="btns">
            {!sync.connected && <button class="btn" onClick={() => login()}>Entrar com Google</button>}
            {sync.connected && sync.state === 'login' && <button class="btn" onClick={() => login()}>Entrar com Google</button>}
            {sync.connected && sync.state !== 'login' && <button class="btn ghost" onClick={() => syncNow()}>Sincronizar agora</button>}
            {sync.connected && <button class="btn plain" onClick={disconnect}>Desligar</button>}
          </div>
        )}
        <p class="small" style={{ marginBottom: 0 }}>Fica numa pasta oculta do app no seu Drive. Só você acessa.</p>
      </div>

      <div class="section-title">Aparência</div>
      <Seg value={data.settings.theme} onChange={(t) => update((d) => { d.settings.theme = t; })} options={[['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']]} />

      <div class="section-title">Cartão</div>
      <div class="card tight">
        <button class="row" onClick={() => setCard(true)}>
          <div class="grow"><div style={{ fontWeight: 600 }}>{data.cards[0]?.name ?? 'Cartão de crédito'}</div><div class="small">{data.cards[0] ? `Fecha dia ${data.cards[0].closingDay} · vence dia ${data.cards[0].dueDay}` : 'Criado ao importar a primeira fatura'}</div></div>
        </button>
      </div>

      <div class="section-title">Cópia manual</div>
      <div class="card tight">
        <button class="row" onClick={exportJson}><div class="grow" style={{ fontWeight: 600 }}>Baixar cópia dos dados</div></button>
        <label class="row" style={{ cursor: 'pointer' }}>
          <div class="grow" style={{ fontWeight: 600 }}>Restaurar de uma cópia</div>
          <input type="file" accept="application/json,.json" hidden onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importJson(f); }} />
        </label>
        {sync.available && (
          <button class="row" disabled={diag.state === 'sending'} onClick={() => sendDiagnostic()}>
            <div class="grow">
              <div style={{ fontWeight: 600 }}>Enviar cópia para diagnóstico</div>
              <div class="small">
                {diag.state === 'sending' ? 'Enviando...' : diag.state === 'erro' ? 'Não deu certo. Tente de novo.'
                  : diag.at ? `No seu Drive, pasta Bankoid · ${new Date(diag.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Vai para a pasta Bankoid do seu Drive'}
              </div>
            </div>
          </button>
        )}
        {sync.available && (
          <button class="row" disabled={adj.state === 'checking'} onClick={() => (adj.pending.length ? setAdjOpen(true) : checkAdjustments())}>
            <div class="grow">
              <div style={{ fontWeight: 600 }}>Ajustes sugeridos{adj.pending.length ? ` (${adj.pending.length})` : ''}</div>
              <div class="small">
                {adj.state === 'checking' ? 'Procurando no Drive...' : adj.state === 'erro' ? 'Não deu certo. Tente de novo.'
                  : adj.pending.length ? 'Toque para conferir e aplicar' : adj.state === 'ok' ? 'Nenhum novo. Toque para procurar de novo.' : 'Procurar no seu Drive (só leitura)'}
              </div>
            </div>
          </button>
        )}
        <button class="row red" onClick={() => setWipe(true)}><div class="grow" style={{ fontWeight: 600 }}>Apagar tudo deste aparelho</div></button>
      </div>
      <p class="small" style={{ textAlign: 'center' }}>Bankoid · sem anúncios, sem IA, sem servidor</p>

      {adjOpen && <AdjustSheet items={adj.pending} onClose={() => setAdjOpen(false)} />}
      {card && <CardSheet onClose={() => setCard(false)} />}
      {wipe && (
        <Sheet title="Apagar tudo?" onClose={() => setWipe(false)}>
          <p>Os dados deste aparelho serão apagados. Se o backup estiver ligado, a cópia do Drive continua lá.</p>
          <div class="btns">
            <button class="btn danger" onClick={() => { disconnect(); replaceAll(emptyData()); setWipe(false); go('inicio'); }}>Apagar</button>
            <button class="btn plain" onClick={() => setWipe(false)}>Cancelar</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function CardSheet({ onClose }: { onClose: () => void }) {
  const c = getData().cards[0];
  const [name, setName] = useState(c?.name ?? 'Cartão Itaú');
  const [closing, setClosing] = useState(String(c?.closingDay ?? 28));
  const [due, setDue] = useState(String(c?.dueDay ?? 5));
  const save = () => {
    update((d) => {
      const v = { id: c?.id ?? crypto.randomUUID(), name, closingDay: +closing || 28, dueDay: +due || 5 };
      if (d.cards[0]) d.cards[0] = v; else d.cards.push(v);
    });
    onClose();
  };
  return (
    <Sheet title="Cartão" onClose={onClose}>
      <TextInput label="Nome" value={name} onChange={setName} />
      <div class="fields-2">
        <TextInput label="Fecha no dia" value={closing} onChange={setClosing} inputMode="numeric" />
        <TextInput label="Vence no dia" value={due} onChange={setDue} inputMode="numeric" />
      </div>
      <div class="btns"><button class="btn" onClick={save}>Salvar</button></div>
    </Sheet>
  );
}
