# Crewolada - Ingressos

Sistema de venda de ingressos por lotes, com QR code, numeracao para sorteio, PDF do ingresso, checkout embutido via Mercado Pago, validador de entrada e painel de vendas com lembretes automaticos.

## Como rodar

```bash
npm install
cp .env.example .env
```

Edite o `.env` com seus dados (veja abaixo) e depois:

```bash
npm start
```

O site sobe em `http://localhost:3000`.

## Variaveis de ambiente

| Variavel | Descricao |
|---|---|
| `BASE_URL` | URL publica do site (sem barra no final). Precisa ser HTTPS publico para o Mercado Pago conseguir chamar o webhook. |
| `EVENT_NAME`, `EVENT_DATE_LABEL`, `EVENT_VENUE` | Textos exibidos na pagina de venda e no PDF do ingresso. |
| `MAX_QTY_PER_ORDER` | Limite de ingressos por pedido. |
| `MP_ACCESS_TOKEN` | Access token do Mercado Pago. Use um token `TEST-...` para testar em sandbox. |
| `MP_PUBLIC_KEY` | Public Key da mesma aplicacao Mercado Pago, usada no navegador pelo Payment Brick (checkout embutido). |
| `MP_WEBHOOK_SECRET` | Chave secreta do webhook (Mercado Pago > Suas integracoes > Webhooks). Recomendado em producao. |
| `N8N_WEBHOOK_URL` | Webhook do n8n que envia o ingresso (PDF) por WhatsApp e e-mail. |
| `N8N_BROADCAST_WEBHOOK_URL` | Webhook do n8n usado pelo painel `/admin` para disparo em massa. |
| `N8N_REMINDER_WEBHOOK_URL` | Webhook do n8n usado pelos lembretes/campanhas agendados em `/admin/mensagens`. |
| `VALIDATOR_PASSWORD` | Senha de acesso do validador (`/validador`). |
| `ADMIN_LOGIN`, `ADMIN_PASSWORD` | Login e senha do painel administrativo (`/admin`). |
| `DEFAULT_COUNTRY_CODE` | DDI usado para normalizar o telefone (Brasil = `55`). |

Os **lotes** (quantidade e preco de cada faixa) sao editaveis direto no painel `/admin/lotes` (persistidos em `data/db.json`). [src/lotes.js](src/lotes.js) so guarda os valores padrao usados na primeira vez que o app roda.

## Fluxo de compra

1. Comprador acessa `/`, ve o preco do lote atual e escolhe a quantidade (+/-). Ao clicar em "Garantir meu ingresso" vai para `/checkout/dados`.
2. Preenche nome, e-mail, WhatsApp e CPF, clica em "Continuar para o pagamento" — so entao o Payment Brick do Mercado Pago e criado, ja com e-mail/CPF pre-preenchidos (evita pedir os mesmos dados duas vezes). Paga com cartao ou Pix sem sair do site.
3. O pagamento e criado via `POST /api/pagamentos`. Se aprovado na hora (cartao), os ingressos ja saem gerados. Se ficar pendente (Pix), o Mercado Pago chama `POST /api/webhooks/mercadopago` quando o status mudar.
4. Cada ingresso recebe um **numero sequencial de sorteio** (nunca se repete, cresce a cada ingresso vendido — util para sorteios no evento), QR code e PDF, enviados por WhatsApp e e-mail via n8n.
5. O comprador acompanha em `/pedido/:id` (atualiza sozinho) e ve cada ingresso em `/ingresso/:codigo`, com botoes para imprimir ou compartilhar o PDF.
6. Na entrada do evento, a equipe acessa `/validador` (nao ha link publico para essa pagina — precisa digitar a URL), entra com `VALIDATOR_PASSWORD` e escaneia o QR code. A cada validacao toca um bipe e uma voz anuncia o horario exato (Brasilia) em que o ingresso foi lido.

## Painel administrativo (`/admin`)

Login com `ADMIN_LOGIN` / `ADMIN_PASSWORD`. Tres abas:

### Vendas
Faturamento, ingressos vendidos por lote e a lista de compradores/leads (nome, e-mail, WhatsApp, CPF, status). Disparo em massa de WhatsApp para todos os contatos da Evolution API, reaproveitando o recurso de variacao de mensagens via IA (para reduzir risco de bloqueio por spam).

### Lotes (`/admin/lotes`)
Edita nome, quantidade e preco de cada lote. O preco cobrado segue a ordem da lista: o lote 1 vale ate sua quantidade se esgotar (com base no total de ingressos ja emitidos), depois passa pro lote 2, e assim por diante. Da pra adicionar/remover lotes livremente.

### E-mail e WhatsApp (`/admin/mensagens`)
- Mensagem personalizada opcional para a confirmacao de compra (substitui o texto padrao enviado com o ingresso).
- Data/hora de inicio do evento (horario de Brasilia) — usada para calcular os lembretes abaixo.
- Quatro lembretes automaticos fixos, enviados uma unica vez para todos os compradores pagos: **5 dias antes**, **1 dia antes**, **no dia do evento** (09h) e **1 hora antes**.
- **Campanhas agendadas**: mensagens avulsas (WhatsApp + e-mail) com data/hora livre, pra disparar pra todos os compradores pagos numa hora especifica (ex: um lembrete extra, uma novidade do evento). Cada campanha so dispara uma vez; da pra cancelar enquanto estiver pendente.

Use `{{nome}}` em qualquer uma dessas mensagens para personalizar com o nome do comprador. O envio e verificado a cada 5 minutos pelo processo do servidor.

`/vendas` e `/vendas/mensagens` continuam funcionando como redirecionamento para `/admin` e `/admin/mensagens`, por compatibilidade com links antigos.

### Orçamentos (`/admin/orcamentos`)
Gerador de orçamentos para a agenda do **DJ Dee** ou para uma **Festa Crewolada**, com PDF na identidade visual da Crewolada (logo, preto/dourado e a faixa rosa/dourado/azul dos óculos do mascote).

- Cliente, dados do evento, itens (com atalhos prontos para cada marca), deslocamento, desconto, condições de pagamento, observações e validade. Numeração automática `ORC-AAAA-NNN`.
- **Enviar por e-mail** e **Enviar PDF no WhatsApp** saem pelo mesmo webhook do n8n dos ingressos (`N8N_WEBHOOK_URL`) com o PDF anexado (`origem: "orcamento"`, `canal: "email"` ou `"whatsapp"`, `assunto` preenchido).
- **Abrir no meu WhatsApp** abre a conversa (wa.me) com a mensagem pronta e o link público do PDF (`/orcamento/<token>`, não precisa de login). **Compartilhar PDF** usa o compartilhamento do celular para mandar o arquivo direto.
- **A partir de um convite**: em Orçamentos, escolha o convite na lista "Ou a partir de um convite recebido" (ou clique em **Gerar orçamento** no card do convite, em Convites). Cliente, data, horário (término calculado pela duração), local, cidade, público e marca (DJ Dee ou Festa Crewolada) já vêm preenchidos, com itens sugeridos conforme a estrutura que o contratante tem. As respostas do convite ficam visíveis no topo do orçamento, o convite passa para "Em conversa" e o card dele mostra os orçamentos gerados.
- Status (rascunho, enviado, aprovado, recusado), duplicar e histórico de envios. Contatos do rodapé e textos padrão em "Dados padrão do PDF".

### Automações do WhatsApp (`/admin/automacoes`)
O Instagram tem uma automação única, em `/admin/instagram` (abaixo). Esta aba cuida só do WhatsApp (Evolution API):

- **Respostas automáticas** por palavra-chave (ou resposta padrão), com simulador, limite por pessoa e variações com `|||`.
- **Disparos WhatsApp** para compradores, contatos ou lista colada, com fila, intervalo, janela de horário, limite diário e descadastro **SAIR** (VOLTAR reativa).
- **Sem resposta (varredura)**: lê as conversas recentes da instância e lista as que terminam com mensagem do cliente sem resposta há mais de X horas. Quem pediu ingresso recebe a mesma resposta do bot (`/api/n8n/ingresso-por-telefone`: PDF + "Encontrei…", ou pedido de CPF/e-mail); os outros, uma mensagem geral editável. Envio de um em um, no ritmo da Proteção do WhatsApp.
- **Conexões**: URL, API key e instância da Evolution API e a URL do webhook (`MESSAGES_UPSERT`, "Webhook by events" desligado), com repasse opcional ao n8n.

### Proteção do WhatsApp (`/admin/mensagens`)
Lembretes e campanhas entram numa fila (`src/waFila.js`): uma mensagem a cada 2 min por padrão (±20% aleatório), das 9h às 21h, até 150 por dia, tudo editável no painel. Cada destinatário recebe uma versão diferente do texto (5 versões: as escritas com `|||` + geradas por IA no webhook n8n `crewolada-variacoes` / `N8N_VARIACOES_WEBHOOK_URL`, com reescrita automática se a IA falhar). Botão **Gerar versões** em cada mensagem, pausar/retomar/cancelar a fila e reenviar falhas. Quem não tem WhatsApp recebe o e-mail na hora.

## Integracao com n8n (ja configurada)

O workflow **"WORKFLOW CREWOLADA"** no n8n tem 4 gatilhos (webhooks):

- `crewolada-whatsapp` — recebe a confirmacao de compra e envia o PDF do ingresso (WhatsApp + e-mail).
- `crewolada-admin-comando` — comando de broadcast enviado pelo WhatsApp do admin.
- `crewolada-broadcast-painel` — broadcast disparado pelo painel `/admin`.
- `crewolada-lembrete` — lembretes agendados (texto simples, sem PDF) enviados pelo agendador do app.

## Respostas automáticas do Instagram (`/admin/instagram`)

Respostas automaticas do @festacrewolada por palavra-chave, na mesma estrutura do Metodo Seta (@consorcioparaleigos): o site guarda as automacoes e o n8n conversa com a Graph API do Instagram.

- Painel em Comunicação > Instagram (`/admin/instagram`; `/manychat` redireciona para lá): liga/desliga, automacoes (palavras-chave, canais, posts especificos, resposta publica com variacoes, mensagem no Direct com ate 3 botoes), simulador e historico.
- Ja vem com 5 automacoes da festa: Ingressos, Data e local, Comunidade, Meu ingresso e Contratar. Data, local, preco do lote, ingressos restantes e situacao das vendas saem do evento atual na hora (`{evento}`, `{data}`, `{local}`, `{preco}`, `{link}`, `{situacao}`...).
- Comentarios e respostas a story: dispara quando o texto **contem** a palavra-chave. Direct: por padrao so quando a mensagem **e exatamente** a palavra-chave (da para trocar por "contem" em cada automacao); o resto segue para o Agente de IA (`/bot`).
- **Qualquer comentario**: a automacao dispara com qualquer texto, em todos os posts ou so nos escolhidos. Palavra-chave tem prioridade sobre ela. Opcao "cada pessoa so uma vez" (30 dias).
- **Webhook da Meta (resposta na hora, Direct e stories sem n8n):** `https://SEU_BASE_URL/api/webhooks/instagram`, com a assinatura conferida pela chave secreta do app (painel ou `INSTAGRAM_APP_SECRET`). O que nenhuma automacao responde e repassado ao endereco do n8n configurado no painel. Passo a passo na propria pagina.
- Envio que falha por limite ou instabilidade da Meta e tentado de novo (ate 3 vezes). Token `IGAA...` colado no painel e renovado sozinho toda semana.
- **Conectar com um clique:** botao "Conectar Instagram" no painel (login oficial do Instagram, basta permitir). Configuracao unica: ID e chave secreta do app do Instagram (painel ou `INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET`) e `https://SEU_BASE_URL/admin/instagram/retorno` nas URIs de redirecionamento do OAuth do app.
- **Conexao por token (alternativa):** cole o token do Instagram do @festacrewolada (ou defina `INSTAGRAM_ACCESS_TOKEN`; o conectado pelo painel tem prioridade). Ao conectar, o site responde na hora os comentarios com palavra-chave do ultimo post e depois verifica os 3 ultimos posts e os posts escolhidos nas automacoes a cada 2 min (`INSTAGRAM_POLL_SECONDS`), ate 25 respostas por vez. Primeiro manda o Direct (resposta privada da Meta, ate 7 dias depois do comentario) e so entao responde em publico. Pula comentarios que a conta ja respondeu. Aceita token `IGAA...` (Instagram Login) ou `EAA...` (Facebook/Pagina).
- n8n (Direct e stories): para cada comentario/Direct/story chame `POST /api/n8n/manychat` (header `X-Callback-Secret`) com `{ tipo, texto, usuario, nome, sender_id, comment_id, media_id }`. Com `match: true` a resposta traz `graph.responderComentario` e `graph.enviarDm` prontos (caminho + corpo) para enviar em `graph.instagram.com`. Sem match no Direct, segue para o agente.
- O site ignora a propria conta (`INSTAGRAM_USERNAME`), nao responde duas vezes o mesmo comentario e espera 10 min antes de repetir a mesma automacao para a mesma pessoa.

## Configurando o webhook no Mercado Pago

No painel do Mercado Pago (Suas integracoes > sua aplicacao > Webhooks), cadastre:

```
https://SEU_BASE_URL/api/webhooks/mercadopago
```

com o evento **Pagamentos (legacy)**. Copie a "Chave secreta" gerada e coloque em `MP_WEBHOOK_SECRET`.

## Observacoes

- Os dados (pedidos, ingressos, templates de mensagem) sao persistidos em `data/db.json`. Em producao, monte um volume persistente nesse caminho (ex: EasyPanel > Armazenamento > Montagem de Volume em `/app/data`).
- As sessoes do validador e do painel de vendas ficam em memoria: reiniciar o servidor derruba o login (basta logar de novo).
- O scanner de QR code roda no navegador (camera do celular) via `html5-qrcode`, com fallback de digitacao manual do codigo.
- O CPF e validado (digito verificador) antes de seguir para o pagamento e e enviado ao Mercado Pago como identificacao do pagador.

## Sorteio (`/sorteio`)

Link público para divulgar: `https://SEU_BASE_URL/sorteio` (dá pra marcar a origem com `?o=stories`, `?o=grupo`...).

- A pessoa informa nome, e-mail e WhatsApp e recebe na hora um **número da sorte** sequencial (001, 002...). Cada WhatsApp/e-mail participa uma vez; se tentar de novo, vê o mesmo número.
- **Painel `/admin/sorteio`**: título, prêmio, regulamento, abrir/encerrar inscrições, lista de inscritos (busca, exclusão, CSV), ganhadores (com link pro WhatsApp) e "Arquivar e começar novo sorteio".
- **Roleta `/admin/sorteio/roleta`**: tela cheia pra transmitir ao vivo. O ganhador é escolhido no servidor (aleatório criptográfico) e a roleta para exatamente nele. Na tela aparece só o número e o primeiro nome + inicial (sem telefone/e-mail). Atalho: barra de espaço gira/continua. Novas inscrições entram na roleta sozinhas entre um giro e outro. Por padrão quem já ganhou não é sorteado de novo (dá pra mudar nas configurações; "Remover" um ganhador o devolve à roleta, útil se ele não aparecer).
