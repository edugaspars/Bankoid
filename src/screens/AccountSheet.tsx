import { useState } from 'preact/hooks';
import { update } from '../store';
import { GROUP_LABEL, uid, type Account, type AccountGroup } from '../model/types';
import { MoneyInput, Seg, Sheet, Switch, TextInput } from '../ui/kit';

export function AccountSheet({ account, onClose }: { account?: Account; onClose: () => void }) {
  const [name, setName] = useState(account?.name ?? '');
  const [group, setGroup] = useState<AccountGroup>(account?.group ?? 'corrente');
  const [balance, setBalance] = useState(account?.balance ?? 0);
  const [ignore, setIgnore] = useState(account?.ignoreSpending ?? false);

  const save = () => {
    update((d) => {
      const a: Account = { id: account?.id ?? uid(), name: name.trim() || 'Conta', group, balance, updatedAt: new Date().toISOString(), balanceDate: new Date().toISOString().slice(0, 10), ignoreSpending: group === 'corrente' ? ignore : undefined };
      const i = d.accounts.findIndex((x) => x.id === a.id);
      if (i >= 0) d.accounts[i] = a; else d.accounts.push(a);
    });
    onClose();
  };
  const remove = () => {
    update((d) => { d.accounts = d.accounts.filter((x) => x.id !== account!.id); });
    onClose();
  };

  return (
    <Sheet title={account ? account.name : 'Novo saldo'} onClose={onClose}>
      <MoneyInput label="Saldo hoje" value={balance} onChange={setBalance} autoFocus={!!account} />
      <TextInput label="Nome" value={name} onChange={setName} placeholder="Ex.: Itaú, Caixa, Rico, Cofrinho" />
      <div class="field"><span class="label">Tipo</span></div>
      <Seg value={group} onChange={setGroup} options={(Object.keys(GROUP_LABEL) as AccountGroup[]).map((g) => [g, g === 'contas' ? 'Para contas' : GROUP_LABEL[g]])} />
      <p class="small" style={{ marginTop: -4 }}>
        {group === 'corrente' && 'Dinheiro do dia a dia. Entra na projeção.'}
        {group === 'contas' && 'Guardado para pagar contas do mês (ex.: cofrinho da fatura). Entra na projeção.'}
        {group === 'reserva' && 'Reserva e investimentos. Não entra na projeção.'}
      </p>
      {group === 'corrente' && (
        <div class="toggle" style={{ margin: '8px 0' }}>
          <div><div style={{ fontWeight: 600 }}>Só para pagar contas</div><div class="small">Saídas daqui não contam como gasto do dia a dia</div></div>
          <Switch on={ignore} onChange={setIgnore} label="Só para pagar contas" />
        </div>
      )}
      <div class="btns">
        <button class="btn" onClick={save}>Salvar</button>
        {account && <button class="btn plain" onClick={remove}>Apagar</button>}
      </div>
    </Sheet>
  );
}
