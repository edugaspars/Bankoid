# Bankoid

Suas finanças pessoais, claras. App web instalável no celular (PWA), sem anúncios, sem IA e sem servidor.

- **Início:** quanto você tem, separado em conta corrente, dinheiro separado para contas e reserva.
- **Projeção:** quanto sobra em cada mês e quanto fica na conta no fim do mês, com ou sem o gasto do dia a dia. Simulador "cabe parcelar?".
- **Economizar:** assinaturas e gastos por categoria, com quanto dá para economizar.
- **Importar:** PDF da fatura e do extrato (Itaú, Caixa), print da fatura aberta (lido no próprio aparelho) e planilha de financiamento. Confere com o total do banco e não duplica.

## Privacidade

Nenhum dado pessoal fica neste repositório. Os dados ficam no aparelho (IndexedDB) e, se você ligar o backup, numa pasta oculta do app no **seu** Google Drive (escopo `drive.appdata`: o app não vê seus outros arquivos). O app não chama nenhum servidor além do Google, e só para o backup.

## Rodar localmente

```bash
npm install
npm run dev
npm test
```

## Backup no Google Drive (para quem publicar sua cópia)

1. Em [console.cloud.google.com](https://console.cloud.google.com), crie um projeto e ative a **Google Drive API**.
2. Em *Google Auth Platform*, configure a tela de consentimento (tipo Externo) e adicione seu e-mail como usuário de teste.
3. Crie um **ID do cliente OAuth** do tipo *Aplicativo da Web*, com origem `https://SEU-USUARIO.github.io` e URI de redirecionamento `https://SEU-USUARIO.github.io/Bankoid/`.
4. No GitHub, em *Settings → Secrets and variables → Actions → Variables*, crie `GOOGLE_CLIENT_ID` com o ID gerado.
