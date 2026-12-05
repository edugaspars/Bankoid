import { useState } from 'preact/hooks';
import { update } from '../store';
import { monthOf } from '../lib/month';
import { uid, type Recurring } from '../model/types';
import { MoneyInput, Seg, Sheet, TextInput } from '../ui/kit';

export function RecurringSheet({ item, type: t0, onClose }: { item?: Recurring; type?: 'entrada' | 'saida'; onClose: () => void }) {
  const [type, setType] = useState<'entrada' | 'saida'>(item?.type ?? t0 ?? 'saida');
  const [name, setName] = useState(item?.name ?? '');
  const [amount, setAmount] = useState(item?.amount ?? 0);
  const [day, setDay] = useState(String(item?.day ?? (type === 'entrada' ? 1 : 10)));
  const [until, setUntil] = useState(item?.until ?? '');

  const save = () => {
    update((d) => {
      const r: Recurring = {
        id: item?.id ?? uid(), name: name.trim() || (type === 'entrada' ? 'Entrada' : 'Conta'), type, amount,
        day: Math.min(31, Math.max(1, Number(day) || 1)), from: item?.from ?? monthOf(new Date()),
        until: until || undefined, overrides: item?.overrides ?? {},
      };
      const i = d.recurring.findIndex((x) => x.id === r.id);
      if (i >= 0) d.recurring[i] = r; else d.recurring.push(r);
    });
    onClose();
  };

  return (
    <Sheet title={item ? item.name : type === 'entrada' ? 'Nova entrada' : 'Nova conta fixa'} onClose={onClose}>
      {!item && <Seg value={type} onChange={setType} options={[['entrada', 'Entra'], ['saida', 'Sai']]} />}
      <TextInput label="Nome" value={name} onChange={setName} placeholder={type === 'entrada' ? 'Ex.: Salário' : 'Ex.: Internet'} />
      <MoneyInput label="Valor por mês" value={amount} onChange={setAmount} />
      <div class="fields-2">
        <TextInput label="Dia do mês" value={day} onChange={setDay} inputMode="numeric" />
        <TextInput label="Até (opcional)" value={until} onChange={setUntil} type="month" />
      </div>
      <div class="btns">
        <button class="btn" onClick={save}>Salvar</button>
        {item && <button class="btn plain" onClick={() => { update((d) => { d.recurring = d.recurring.filter((x) => x.id !== item.id); }); onClose(); }}>Apagar</button>}
      </div>
    </Sheet>
  );
}
