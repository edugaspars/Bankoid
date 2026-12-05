import type { Cents } from '../lib/money';
import type { Month } from '../lib/month';

/**
 * corrente: dinheiro de uso (conta corrente)
 * contas: dinheiro separado para pagar contas do mês (ex.: cofrinho da fatura) — entra na projeção
 * reserva: reserva/investimento — nunca entra na projeção
 */
export type AccountGroup = 'corrente' | 'contas' | 'reserva';

export const GROUP_LABEL: Record<AccountGroup, string> = {
  corrente: 'Conta corrente',
  contas: 'Separado para contas',
  reserva: 'Reserva',
};

/** Um lugar onde há dinheiro: conta corrente, cofrinho, corretora... */
export interface Account {
  id: string;
  name: string;
  group: AccountGroup;
  balance: Cents;
  /** ISO datetime da última vez que o saldo foi informado ou importado */
  updatedAt: string;
  /** data (AAAA-MM-DD) a que o saldo se refere: último dia do extrato importado ou o dia em que foi digitado */
  balanceDate?: string;
  /** não contar saídas desta conta como gasto do dia a dia (ex.: conta só para pagar financiamento) */
  ignoreSpending?: boolean;
}

export interface Card {
  id: string;
  name: string;
  /** dia em que a fatura fecha */
  closingDay: number;
  /** dia em que a fatura vence */
  dueDay: number;
}

/** Entrada ou conta fixa que se repete todo mês (salário, luz, internet, dízimo...) */
export interface Recurring {
  id: string;
  name: string;
  type: 'entrada' | 'saida';
  /** valor padrão do mês */
  amount: Cents;
  /** dia do mês em que entra/sai */
  day: number;
  /** primeiro mês em que vale */
  from: Month;
  /** último mês em que vale (opcional) */
  until?: Month;
  /** valor diferente em meses específicos */
  overrides: Record<Month, Cents>;
  /** como aparece no extrato (chave do estabelecimento), para nunca contar de novo como dia a dia */
  match?: string;
}

/** Dívida com valor que pode mudar a cada mês (financiamento, empréstimo, acordo). */
export interface Debt {
  id: string;
  name: string;
  group: 'casa' | 'outra';
  day: number;
  /** valor a pagar em cada mês */
  payments: Record<Month, Cents>;
}

export interface BillItem {
  date: string; // AAAA-MM-DD
  description: string;
  amount: Cents; // positivo = compra; negativo = estorno/crédito
  installment?: { n: number; of: number };
  category?: string;
  /** compra pontual: não entra na média do dia a dia */
  oneOff?: boolean;
}

export interface CardBill {
  id: string;
  cardId: string;
  /** mês em que a fatura vence */
  dueMonth: Month;
  status: 'aberta' | 'fechada';
  total: Cents;
  items: BillItem[];
  /** parcelas que o banco já informa para a próxima fatura (valor exato, com nº da próxima parcela) */
  upcoming?: BillItem[];
  importedAt: string;
}

/** Lançamento de conta corrente vindo de extrato */
export interface Txn {
  id: string;
  accountId: string;
  date: string;
  description: string;
  amount: Cents; // negativo = saída
  key: string; // chave para não duplicar
  category?: string;
  /** tipo informado pelo banco (ex.: "PIX ENVIADO", "PAGAMENTO DE BOLETO") */
  memo?: string;
  /** compra pontual: não entra na média do dia a dia */
  oneOff?: boolean;
}

/** Compra parcelada planejada/salva pelo simulador */
export interface Plan {
  id: string;
  name: string;
  total: Cents;
  n: number;
  firstMonth: Month;
}

/** Lançamento feito à mão (provisório) até chegar o extrato/fatura da semana */
export interface Pending {
  id: string;
  date: string;
  description: string;
  /** positivo = gasto */
  amount: Cents;
  /** id da conta ou 'cartao' */
  target: string;
}

export interface Settings {
  /** projeção considera também a média do gasto do dia a dia (desligado por padrão) */
  includeDayToDay: boolean;
  months: number;
  theme: 'auto' | 'claro' | 'escuro';
  /** nome do titular lido do extrato, para reconhecer transferências para si mesmo (fica só no aparelho e no seu Drive) */
  ownerName?: string;
}

export interface Data {
  version: 1;
  accounts: Account[];
  cards: Card[];
  recurring: Recurring[];
  debts: Debt[];
  bills: CardBill[];
  txns: Txn[];
  plans: Plan[];
  pending: Pending[];
  settings: Settings;
  /** arquivos de "ajustes sugeridos" já aplicados ou descartados (id do arquivo no Drive e id interno), para não aparecerem de novo */
  adjustDone?: string[];
  /** ISO datetime da última alteração (usado na sincronização) */
  updatedAt: string;
}

export function emptyData(): Data {
  return {
    version: 1,
    accounts: [],
    cards: [],
    recurring: [],
    debts: [],
    bills: [],
    txns: [],
    plans: [],
    pending: [],
    settings: { includeDayToDay: false, months: 12, theme: 'auto' },
    updatedAt: new Date(0).toISOString(),
  };
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
