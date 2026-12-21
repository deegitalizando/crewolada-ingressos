const crypto = require('crypto');
const path = require('path');
const axios = require('axios');
const PDFDocument = require('pdfkit');
const store = require('./store');
const { normalizePhone } = require('./n8n');
const { describe: describeConvite } = require('./contato');

// ---------------------------------------------------------------------
// Orçamentos (quotes) for bookings of DJ Dee or a Festa Crewolada.
// Stored in data/db.json under `orcamentos` (by id), with a running
// sequence in `orcamentosSeq` and the editable defaults/contacts printed
// on every PDF in `orcamentosConfig`.
// ---------------------------------------------------------------------

const LOGO = path.join(__dirname, '..', 'public', 'img', 'logo.jpg');

// Crewolada palette: black, gold and the pink/blue of the mascot's glasses.
const C = {
  black: '#000000',
  ink: '#161616',
  gold: '#E5A71B',
  goldHi: '#F6C441',
  pink: '#EC1C8C',
  blue: '#1E8FE5',
  dim: '#6b6b6b',
  line: '#e6e0d4',
  zebra: '#faf6ec',
};

const MARCAS = {
  djdee: {
    id: 'djdee',
    label: 'DJ Dee',
    titulo: 'DJ DEE',
    subtitulo: 'Agenda · Apresentação de DJ',
    presets: [
      'Cachê DJ Dee',
      'Translado (passagens e transporte)',
      'Hospedagem',
      'Alimentação',
      'Hora adicional de apresentação',
    ],
  },
  crewolada: {
    id: 'crewolada',
    label: 'Festa Crewolada',
    titulo: 'FESTA CREWOLADA',
    subtitulo: 'Produção de evento · Experiência Crewolada',
    presets: [
      'Cachê Festa Crewolada (line-up + produção)',
      'Translado da equipe (passagens e transporte)',
      'Hospedagem da equipe',
      'Alimentação da equipe',
      'Cenografia e identidade visual Crewolada',
      'Ativações e brindes Crewolada',
    ],
  },
};

const STATUS = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
};

const DEFAULT_CONFIG = {
  responsavel: 'Dee',
  whatsapp: '',
  email: '',
  instagram: '@crewolada',
  site: 'crewolada.com',
  validadeDias: 15,
  condicoes: '50% na assinatura para reserva da data e 50% até 3 dias antes do evento, via Pix ou transferência.',
  observacoes: 'A data só fica reservada após a confirmação do sinal. Não fornecemos som e iluminação; se precisar, indicamos fornecedores parceiros.',
};

function getConfig(db) {
  return { ...DEFAULT_CONFIG, ...(db.orcamentosConfig || {}) };
}

function brl(value) {
  const n = Number(value || 0);
  return `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Accepts "1.500,00", "1500,5", "1500.50", "R$ 2.000".
function parseMoney(raw) {
  let s = String(raw == null ? '' : raw).replace(/[^\d,.-]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function toArray(v) {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function clean(v, max = 500) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function calcTotals(o) {
  const subtotal = (o.itens || []).reduce((s, it) => s + Number(it.qtd || 0) * Number(it.valor || 0), 0);
  const deslocamento = Number(o.deslocamento || 0);
  const desconto = Number(o.desconto || 0);
  const total = Math.max(0, subtotal + deslocamento - desconto);
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    deslocamento,
    desconto,
    total: Math.round(total * 100) / 100,
  };
}

function formatDateBr(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
function formatDateLong(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${formatDateBr(iso)} (${DIAS[d.getUTCDay()]})`;
}

function todayIsoBrasilia() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parts; // YYYY-MM-DD
}

function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Number(days || 0)));
  return dt.toISOString().slice(0, 10);
}

// Builds a quote object from the admin form body (urlencoded, items as
// parallel arrays item_descricao[] / item_qtd[] / item_valor[]).
function fromForm(body, existing) {
  const descricoes = toArray(body['item_descricao']);
  const qtds = toArray(body['item_qtd']);
  const valores = toArray(body['item_valor']);
  const detalhes = toArray(body['item_detalhe']);
  const itens = [];
  descricoes.forEach((desc, i) => {
    const descricao = clean(desc, 200);
    if (!descricao) return;
    const qtd = Math.max(0, Number(String(qtds[i] || '1').replace(',', '.')) || 0) || 1;
    itens.push({ descricao, detalhe: clean(detalhes[i], 300), qtd, valor: parseMoney(valores[i]) });
  });

  return {
    ...(existing || {}),
    marca: MARCAS[body.marca] ? body.marca : 'djdee',
    status: STATUS[body.status] ? body.status : (existing && existing.status) || 'rascunho',
    cliente: {
      nome: clean(body.cliente_nome, 120),
      empresa: clean(body.cliente_empresa, 120),
      documento: clean(body.cliente_documento, 30),
      email: clean(body.cliente_email, 160),
      whatsapp: clean(body.cliente_whatsapp, 30),
    },
    evento: {
      tipo: clean(body.evento_tipo, 120),
      data: /^\d{4}-\d{2}-\d{2}$/.test(body.evento_data || '') ? body.evento_data : '',
      inicio: clean(body.evento_inicio, 5),
      fim: clean(body.evento_fim, 5),
      local: clean(body.evento_local, 160),
      cidade: clean(body.evento_cidade, 80),
      convidados: clean(body.evento_convidados, 20),
    },
    itens,
    deslocamento: parseMoney(body.deslocamento),
    desconto: parseMoney(body.desconto),
    emissao: /^\d{4}-\d{2}-\d{2}$/.test(body.emissao || '') ? body.emissao : (existing && existing.emissao) || todayIsoBrasilia(),
    validadeDias: Math.max(1, Math.min(365, parseInt(body.validadeDias, 10) || 15)),
    condicoes: clean(body.condicoes, 1500),
    observacoes: clean(body.observacoes, 2000),
    mensagem: body.mensagem === undefined && existing ? existing.mensagem || '' : clean(body.mensagem, 600),
  };
}

function validate(o) {
  if (!o.cliente.nome) return 'Informe o nome do cliente.';
  if (!o.itens.length) return 'Adicione pelo menos um item ao orçamento.';
  return '';
}

function nextNumero(db, emissaoIso) {
  db.orcamentosSeq = (db.orcamentosSeq || 0) + 1;
  const year = String(emissaoIso || todayIsoBrasilia()).slice(0, 4);
  return `ORC-${year}-${String(db.orcamentosSeq).padStart(3, '0')}`;
}

function publicUrl(o) {
  return `${String(process.env.BASE_URL || '').replace(/\/$/, '')}/orcamento/${o.token}`;
}

function fileNameFor(o) {
  const nome = String(o.cliente.nome || 'cliente')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `orcamento-${o.numero}-${nome}.pdf`;
}

// ---------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------
function buildOrcamentoPdf(o, config) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `Orçamento ${o.numero}`, Author: 'Crewolada' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const marca = MARCAS[o.marca] || MARCAS.djdee;
    const totals = calcTotals(o);
    const W = doc.page.width;
    const H = doc.page.height;
    const L = 44;
    const CW = W - L * 2;
    const FOOTER_H = 60;
    const BOTTOM = H - FOOTER_H - 16;
    const validade = addDaysIso(o.emissao, o.validadeDias);

    function stripe(y, h = 5) {
      const third = W / 3;
      doc.rect(0, y, third, h).fill(C.pink);
      doc.rect(third, y, third, h).fill(C.gold);
      doc.rect(third * 2, y, W - third * 2, h).fill(C.blue);
    }

    function footer() {
      const y = H - FOOTER_H;
      stripe(y, 4);
      doc.rect(0, y + 4, W, FOOTER_H - 4).fill(C.black);
      const contatos = [
        config.whatsapp && `WhatsApp ${config.whatsapp}`,
        config.email,
        config.instagram,
        config.site,
      ].filter(Boolean).join('   ·   ');
      doc.fillColor(C.gold).font('Helvetica-Bold').fontSize(10)
        .text(marca.id === 'djdee' ? `${marca.titulo}  ·  CREWOLADA` : marca.titulo, L, y + 15, { width: CW, align: 'center', characterSpacing: 1.5 });
      doc.fillColor('#d9d9d9').font('Helvetica').fontSize(8.5)
        .text(contatos, L, y + 32, { width: CW, align: 'center' });
    }

    function smallHeader() {
      doc.rect(0, 0, W, 54).fill(C.black);
      doc.image(LOGO, L - 6, 3, { width: 48, height: 48 });
      doc.fillColor(C.gold).font('Helvetica-Bold').fontSize(13).text(`ORÇAMENTO ${o.numero}`, L, 20, { width: CW, align: 'right' });
      stripe(54, 3);
      return 80;
    }

    let y;
    function ensure(space) {
      if (y + space <= BOTTOM) return;
      footer();
      doc.addPage({ size: 'A4', margin: 0 });
      y = smallHeader();
    }

    // ---- header ----
    const HEAD_H = 150;
    doc.rect(0, 0, W, HEAD_H).fill(C.black);
    doc.image(LOGO, L - 12, 8, { width: 134, height: 134 });
    doc.fillColor(C.gold).font('Helvetica-Bold').fontSize(9)
      .text(marca.titulo, 220, 30, { width: W - 220 - L, align: 'right', characterSpacing: 3 });
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(34)
      .text('ORÇAMENTO', 220, 44, { width: W - 220 - L, align: 'right' });
    doc.fillColor('#bdbdbd').font('Helvetica').fontSize(9.5)
      .text(marca.subtitulo, 220, 84, { width: W - 220 - L, align: 'right' });
    doc.fillColor(C.goldHi).font('Helvetica-Bold').fontSize(10)
      .text(`Nº ${o.numero}`, 220, 104, { width: W - 220 - L, align: 'right' });
    doc.fillColor('#bdbdbd').font('Helvetica').fontSize(9)
      .text(`Emitido em ${formatDateBr(o.emissao)}  ·  Válido até ${formatDateBr(validade)}`, 220, 120, { width: W - 220 - L, align: 'right' });
    stripe(HEAD_H, 6);

    y = HEAD_H + 26;

    // ---- client / event boxes ----
    function infoBox(x, w, title, rows) {
      let yy = y;
      doc.fillColor(C.gold).font('Helvetica-Bold').fontSize(9).text(title, x, yy, { width: w, characterSpacing: 1.5 });
      yy += 14;
      doc.moveTo(x, yy).lineTo(x + w, yy).strokeColor(C.gold).lineWidth(1.2).stroke();
      yy += 8;
      rows.filter((r) => r[1]).forEach(([label, value]) => {
        doc.fillColor(C.dim).font('Helvetica').fontSize(8).text(label.toUpperCase(), x, yy, { width: w, characterSpacing: 0.6 });
        yy += 10;
        doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(10.5).text(value, x, yy, { width: w });
        yy += doc.heightOfString(value, { width: w }) + 6;
      });
      return yy;
    }

    const colW = (CW - 28) / 2;
    const cli = o.cliente;
    const ev = o.evento;
    const horario = ev.inicio ? `${ev.inicio}${ev.fim ? ` às ${ev.fim}` : ''}` : '';
    const yA = infoBox(L, colW, 'CLIENTE', [
      ['Nome', cli.nome],
      ['Empresa', cli.empresa],
      ['CPF / CNPJ', cli.documento],
      ['WhatsApp', cli.whatsapp],
      ['E-mail', cli.email],
    ]);
    const yB = infoBox(L + colW + 28, colW, 'EVENTO', [
      ['Tipo de evento', ev.tipo],
      ['Data', formatDateLong(ev.data)],
      ['Horário', horario],
      ['Local', [ev.local, ev.cidade].filter(Boolean).join(' - ')],
      ['Convidados', ev.convidados ? `${ev.convidados} pessoas (estimado)` : ''],
    ]);
    y = Math.max(yA, yB) + 12;

    // ---- items table ----
    const cols = [
      { key: 'descricao', label: 'DESCRIÇÃO', w: CW - 60 - 90 - 95, align: 'left' },
      { key: 'qtd', label: 'QTD', w: 60, align: 'center' },
      { key: 'valor', label: 'VALOR UNIT.', w: 90, align: 'right' },
      { key: 'total', label: 'TOTAL', w: 95, align: 'right' },
    ];
    function tableHead() {
      doc.rect(L, y, CW, 24).fill(C.black);
      let x = L;
      cols.forEach((c) => {
        doc.fillColor(C.gold).font('Helvetica-Bold').fontSize(8.5)
          .text(c.label, x + 10, y + 8, { width: c.w - 20, align: c.align, characterSpacing: 1 });
        x += c.w;
      });
      y += 24;
    }

    ensure(60);
    tableHead();
    o.itens.forEach((it, i) => {
      const descW = cols[0].w - 20;
      doc.font('Helvetica-Bold').fontSize(10);
      let h = doc.heightOfString(it.descricao, { width: descW });
      if (it.detalhe) {
        doc.font('Helvetica').fontSize(8.5);
        h += 3 + doc.heightOfString(it.detalhe, { width: descW });
      }
      const rowH = Math.max(28, h + 16);
      if (y + rowH > BOTTOM) {
        ensure(rowH + 30);
        tableHead();
      }
      if (i % 2 === 0) doc.rect(L, y, CW, rowH).fill(C.zebra);
      let x = L;
      doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(10).text(it.descricao, x + 10, y + 8, { width: descW });
      if (it.detalhe) {
        const dh = doc.heightOfString(it.descricao, { width: descW });
        doc.fillColor(C.dim).font('Helvetica').fontSize(8.5).text(it.detalhe, x + 10, y + 8 + dh + 3, { width: descW });
      }
      x += cols[0].w;
      const qtdLabel = Number.isInteger(it.qtd) ? String(it.qtd) : String(it.qtd).replace('.', ',');
      doc.fillColor(C.ink).font('Helvetica').fontSize(10).text(qtdLabel, x + 10, y + 8, { width: cols[1].w - 20, align: 'center' });
      x += cols[1].w;
      doc.text(brl(it.valor), x + 6, y + 8, { width: cols[2].w - 16, align: 'right' });
      x += cols[2].w;
      doc.font('Helvetica-Bold').text(brl(it.qtd * it.valor), x + 6, y + 8, { width: cols[3].w - 16, align: 'right' });
      y += rowH;
      doc.moveTo(L, y).lineTo(L + CW, y).strokeColor(C.line).lineWidth(0.6).stroke();
    });

    // ---- totals ----
    y += 14;
    const rows = [['Subtotal', brl(totals.subtotal)]];
    if (totals.deslocamento) rows.push(['Deslocamento / logística', brl(totals.deslocamento)]);
    if (totals.desconto) rows.push(['Desconto', `- ${brl(totals.desconto)}`]);
    ensure(rows.length * 18 + 60);
    const TX = L + CW - 250;
    // Left of the totals: validity note and signature (uses the empty space).
    const SW = TX - 12 - L - 24;
    const yTop = y;
    doc.fillColor(C.dim).font('Helvetica').fontSize(9)
      .text(`Válido até ${formatDateBr(validade)}. Para confirmar, é só responder aprovando que a sua data fica reservada.`, L, yTop, { width: SW, lineGap: 2 });
    if (config.responsavel) {
      const sy = Math.max(doc.y + 14, yTop + 40);
      doc.moveTo(L, sy).lineTo(L + Math.min(SW, 170), sy).strokeColor(C.gold).lineWidth(1).stroke();
      doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(11).text(config.responsavel, L, sy + 6, { width: SW });
      doc.fillColor(C.dim).font('Helvetica').fontSize(8.5).text(marca.id === 'djdee' ? `${marca.label} · Crewolada` : marca.label, L, doc.y + 1, { width: SW });
    }
    const ySign = doc.y;
    rows.forEach(([label, value]) => {
      doc.fillColor(C.dim).font('Helvetica').fontSize(10).text(label, TX, y, { width: 140 });
      doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(10).text(value, TX + 140, y, { width: 110, align: 'right' });
      y += 18;
    });
    y += 4;
    doc.rect(TX - 12, y, 262, 40).fill(C.black);
    doc.rect(TX - 12, y, 5, 40).fill(C.gold);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11).text('TOTAL', TX + 4, y + 14, { width: 100, characterSpacing: 2 });
    doc.fillColor(C.goldHi).font('Helvetica-Bold').fontSize(18).text(brl(totals.total), TX + 90, y + 11, { width: 150, align: 'right' });
    y = Math.max(y + 54, ySign + 20);

    // ---- text sections ----
    function textSection(title, text) {
      if (!text) return;
      doc.font('Helvetica').fontSize(9.5);
      const h = doc.heightOfString(text, { width: CW, lineGap: 3 });
      ensure(Math.min(h, 120) + 26);
      doc.fillColor(C.gold).font('Helvetica-Bold').fontSize(9).text(title, L, y, { width: CW, characterSpacing: 1.5 });
      y += 14;
      doc.moveTo(L, y).lineTo(L + CW, y).strokeColor(C.gold).lineWidth(1.2).stroke();
      y += 8;
      doc.fillColor(C.ink).font('Helvetica').fontSize(9.5).text(text, L, y, { width: CW, lineGap: 3 });
      y = doc.y + 14;
    }
    textSection('CONDIÇÕES DE PAGAMENTO', o.condicoes);
    textSection('OBSERVAÇÕES', o.observacoes);

    footer();
    doc.end();
  });
}

// ---------------------------------------------------------------------
// Messages and sending
// ---------------------------------------------------------------------
function buildMensagem(o) {
  const marca = MARCAS[o.marca] || MARCAS.djdee;
  const totals = calcTotals(o);
  const primeiro = String(o.cliente.nome || '').split(' ')[0] || 'tudo bem';
  const data = o.evento.data ? ` para o dia ${formatDateBr(o.evento.data)}` : '';
  return (
    `Oi ${primeiro}! Segue o orçamento ${marca.id === 'djdee' ? 'do DJ Dee' : 'da Festa Crewolada'}${data}.\n\n` +
    `Orçamento: ${o.numero}\n` +
    `Valor total: ${brl(totals.total)}\n` +
    `Válido até: ${formatDateBr(addDaysIso(o.emissao, o.validadeDias))}\n\n` +
    (o.mensagem ? `${o.mensagem}\n\n` : '') +
    `Ver o PDF: ${publicUrl(o)}\n\n` +
    'Qualquer dúvida é só chamar. Bora fazer essa festa acontecer! 🎧'
  );
}

function adminWhatsappLink(o) {
  const phone = o.cliente.whatsapp ? normalizePhone(o.cliente.whatsapp) : '';
  return `https://wa.me/${phone}?text=${encodeURIComponent(buildMensagem(o))}`;
}

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// WhatsApp: straight through the Evolution API chip (/admin/automacoes), with
// the PDF attached. The ticket n8n workflow used before answered 200 but only
// sends WhatsApp for ticket resends, so quotes were marked as sent and never left.
async function sendOrcamentoWhatsapp(o) {
  const automacoes = require('./automacoes');
  const cfg = automacoes.getState(store.load()).config.whatsapp;
  if (!cfg.evolutionUrl || !cfg.apiKey || !cfg.instancia) throw new Error('O WhatsApp (Evolution API) não está configurado em Automações.');
  const erro = (err) => (automacoes.apiError ? automacoes.apiError(err) : err.message);

  // A disconnected chip answers sends with a bare 500: say what is really wrong.
  let estado = '';
  try {
    const st = await automacoes.waRequest(cfg, 'get', 'instance/connectionState');
    estado = (st && ((st.instance && st.instance.state) || st.state)) || '';
  } catch (err) {
    throw new Error(`não consegui falar com a Evolution API (${erro(err)}). Confira o chip em Automações.`);
  }
  if (estado && estado !== 'open') throw new Error(`o chip do WhatsApp está "${estado}" (desconectado). Reconecte pelo QR Code em Automações e envie de novo.`);

  const number = normalizePhone(o.cliente.whatsapp);
  const texto = buildMensagem(o); // already carries the PDF link
  // PDF as a document fetched from its public link (same way the rest of the app
  // sends media through Evolution); if that fails, the text with the link alone.
  try {
    await automacoes.waRequest(cfg, 'post', 'message/sendMedia', {
      number,
      mediatype: 'document',
      mimetype: 'application/pdf',
      media: `${publicUrl(o)}.pdf`,
      fileName: fileNameFor(o),
      caption: texto,
    });
    return 'pdf';
  } catch (errMedia) {
    console.error(`Orçamento ${o.numero}: sendMedia falhou (${erro(errMedia)}), tentando só texto.`);
    try {
      await automacoes.waRequest(cfg, 'post', 'message/sendText', { number, text: texto });
      return 'texto';
    } catch (errText) {
      throw new Error(erro(errText));
    }
  }
}

// E-mail: the Gmail webhook used by the e-mail campaigns (it delivers HTML; the
// ticket workflow's e-mail was accepted but never arrived). The PDF goes as a link.
function whatsappConfigurado() {
  const c = require('./automacoes').getState(store.load()).config.whatsapp;
  return Boolean(c.evolutionUrl && c.apiKey && c.instancia);
}

const emailWebhookUrl = () => process.env.N8N_EMAIL_CAMPANHA_WEBHOOK_URL || 'https://n8n-n8n.wmbyj1.easypanel.host/webhook/crewolada-email-campanha';

function buildEmailHtml(o, config) {
  const marca = MARCAS[o.marca] || MARCAS.djdee;
  const totals = calcTotals(o);
  const base = String(process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
  const paras = buildMensagem(o).split(/\n\n+/).filter((p) => !/^Ver o PDF:/.test(p))
    .map((p) => `<p style="margin:0 0 14px;color:#e8e2d6;font-size:15px;line-height:1.55">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const itens = (o.itens || []).map((it) => `<tr><td style="padding:7px 0;color:#e8e2d6;font-size:14px;border-bottom:1px solid #2a2a2a">${esc(it.descricao)}</td><td align="right" style="padding:7px 0;color:#e8e2d6;font-size:14px;border-bottom:1px solid #2a2a2a;white-space:nowrap">${brl(Number(it.qtd || 1) * Number(it.valor || 0))}</td></tr>`).join('');
  const contato = [config.whatsapp && `WhatsApp ${esc(config.whatsapp)}`, config.instagram && esc(config.instagram), config.site && esc(config.site)].filter(Boolean).join(' · ');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Orçamento ${esc(o.numero)}</title></head>
<body style="margin:0;padding:0;background:#000"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#121212;border:1px solid #3a2e14;border-radius:14px;overflow:hidden;font-family:Segoe UI,Helvetica,Arial,sans-serif">
<tr><td align="center" style="padding:22px 20px 6px"><img src="${base}/img/logo.jpg" width="64" height="64" alt="Crewolada" style="border-radius:50%;display:block"></td></tr>
<tr><td align="center" style="padding:6px 28px 18px"><div style="color:#f4b942;font-size:12px;font-weight:800;letter-spacing:.12em">${esc(marca.titulo)}</div><div style="color:#fff;font-size:24px;font-weight:800">Orçamento ${esc(o.numero)}</div></td></tr>
<tr><td style="padding:0 28px">${paras}</td></tr>
<tr><td style="padding:4px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itens}
<tr><td style="padding:12px 0 0;color:#fff;font-size:16px;font-weight:800">TOTAL</td><td align="right" style="padding:12px 0 0;color:#f4b942;font-size:20px;font-weight:800">${brl(totals.total)}</td></tr></table></td></tr>
<tr><td align="center" style="padding:24px 28px 8px"><a href="${esc(publicUrl(o))}" style="display:inline-block;background:#f4b942;color:#1a1200;text-decoration:none;font-weight:800;font-size:15px;text-transform:uppercase;padding:15px 28px;border-radius:10px">Ver orçamento em PDF</a></td></tr>
<tr><td align="center" style="padding:14px 28px 24px;color:#77716a;font-size:12px">${contato}</td></tr>
</table></td></tr></table></body></html>`;
}

async function sendOrcamentoEmail(o, config) {
  const marca = MARCAS[o.marca] || MARCAS.djdee;
  let data;
  try {
    ({ data } = await axios.post(emailWebhookUrl(), {
      email: o.cliente.email,
      nome: o.cliente.nome,
      assunto: `Orçamento ${o.numero} - ${marca.label}`,
      html: buildEmailHtml(o, config),
      texto: buildMensagem(o),
    }, { timeout: 30000 }));
  } catch (err) {
    throw new Error(err.response ? `o Gmail (n8n) respondeu ${err.response.status}` : err.message);
  }
  if (data && data.ok === false) throw new Error(data.erro || "o n8n recusou o envio");
}

async function sendOrcamento(o, config, canal) {
  if (canal === 'email' && !o.cliente.email) throw new Error('O cliente não tem e-mail cadastrado.');
  if (canal === 'whatsapp' && !o.cliente.whatsapp) throw new Error('O cliente não tem WhatsApp cadastrado.');
  if (canal === 'whatsapp') return sendOrcamentoWhatsapp(o);
  return sendOrcamentoEmail(o, config);
}

// Sends through every channel the client has (or the ones asked for) and
// records each successful send in o.envios. Never throws: returns what was
// sent and what failed, so one broken channel doesn't block the other.
async function sendOrcamentoCanais(orcId, canais) {
  const db = store.load();
  const o = (db.orcamentos || {})[orcId];
  if (!o) return { enviados: [], falhas: [{ canal: '', erro: 'Orçamento não encontrado.' }] };
  const enviados = [];
  const falhas = [];
  for (const canal of canais) {
    try {
      await sendOrcamento(o, getConfig(db), canal);
      enviados.push(canal);
    } catch (err) {
      console.error(`Erro ao enviar orçamento ${o.numero} (${canal}):`, err.message);
      falhas.push({ canal, erro: err.message });
    }
  }
  if (enviados.length) {
    await store.withDb((d) => {
      const x = (d.orcamentos || {})[orcId];
      if (!x) return;
      x.envios = x.envios || [];
      enviados.forEach((canal) => x.envios.push({ canal, at: new Date().toISOString() }));
      if (x.status === 'rascunho') x.status = 'enviado';
      x.updatedAt = new Date().toISOString();
    });
  }
  return { enviados, falhas };
}

function canaisDoCliente(o) {
  return [o.cliente.whatsapp && 'whatsapp', o.cliente.email && 'email'].filter(Boolean);
}

const CANAL_LABEL = { whatsapp: 'WhatsApp', email: 'e-mail', 'whatsapp-manual': 'WhatsApp (manual)' };
function resumoEnvio({ enviados, falhas }) {
  const parts = [];
  if (enviados.length) parts.push(`Enviado por ${enviados.map((c) => CANAL_LABEL[c] || c).join(' e ')} ✅`);
  falhas.forEach((f) => parts.push(`Falhou no ${CANAL_LABEL[f.canal] || f.canal}: ${f.erro}`));
  return parts.join(' · ');
}

// ---------------------------------------------------------------------
// From an invitation (Convites, db.contatos) to a pre-filled quote
// ---------------------------------------------------------------------
function formatPhoneBr(digits) {
  const d = String(digits || '').replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

function endTime(inicio, duracao) {
  const m = String(inicio || '').match(/^(\d{2}):(\d{2})$/);
  const h = { 'Até 1 hora': 1, '2 horas': 2, '3 horas ou mais': 3 }[duracao];
  if (!m || !h) return '';
  const total = (Number(m[1]) + h) % 24;
  return `${String(total).padStart(2, '0')}:${m[2]}`;
}

function publicoLabel(publico) {
  const p = String(publico || '');
  if (!p) return '';
  return p.replace(/ pessoas$/, '').replace(/^Até /, 'até ').replace(/^Mais de /, 'mais de ');
}

function conviteLabel(c) {
  const quando = c.dataIndefinida || !c.data ? 'data a definir' : formatDateBr(c.data);
  return `${c.nome} · ${c.tipoEvento || 'evento'} · ${quando} · ${c.cidade}/${c.uf}`;
}

// Turns the answers of the /contato quiz into a draft quote: client, event,
// suggested items (based on who they invited, duration and the structure
// they already have) and notes. Prices stay at zero for the admin to fill.
function quoteFromConvite(c, base) {
  const marca = c.convidar === 'A festa Crewolada completa' ? 'crewolada' : 'djdee';
  const P = MARCAS[marca].presets;
  const duracao = c.duracao && c.duracao !== 'A combinar' ? c.duracao : '';
  const itens = [];

  // Fee first, then travel and lodging. Sound and lighting are not ours to
  // sell: when the client needs them, a note says we refer partners.
  itens.push({ descricao: P[0], detalhe: duracao ? `Apresentação de ${duracao.toLowerCase()}` : 'Duração a combinar', qtd: 1, valor: 0 });
  const contratanteCobre = c.deslocamento === 'Cobrimos transporte e hospedagem';
  const noRio = c.uf === 'RJ' || c.deslocamento === 'Evento no Rio de Janeiro';
  if (!contratanteCobre) {
    itens.push({ descricao: P[1], detalhe: '', qtd: 1, valor: 0 });
    if (!noRio) itens.push({ descricao: P[2], detalhe: '', qtd: 1, valor: 0 });
  }

  const obs = [base.observacoes];
  if (contratanteCobre) obs.push('Translado e hospedagem da equipe por conta do contratante, conforme combinado.');
  const precisaEstrutura = /^Sim/.test(c.precisaEstrutura || '') || c.estrutura === 'Não tem estrutura';
  if (precisaEstrutura && !/som e iluminação/i.test(base.observacoes || '')) obs.push('Não fornecemos som e iluminação; se precisar, indicamos fornecedores parceiros.');
  if (c.bilhetado === 'Sim, com venda de ingressos') obs.push('Evento com venda de ingressos: podemos divulgar e vender pela plataforma Crewolada.');

  return {
    ...base,
    marca,
    conviteId: c.id,
    cliente: {
      nome: c.nome || '',
      empresa: '',
      documento: '',
      email: c.email || '',
      whatsapp: formatPhoneBr(c.whatsapp),
    },
    evento: {
      tipo: c.tipoEvento === 'Outro' ? '' : (c.tipoEvento || ''),
      data: c.dataIndefinida ? '' : (c.data || ''),
      inicio: c.inicio || '',
      fim: endTime(c.inicio, c.duracao),
      local: c.local || '',
      cidade: [c.cidade, c.uf].filter(Boolean).join('/'),
      convidados: publicoLabel(c.publico),
    },
    itens,
    observacoes: obs.filter(Boolean).join(' '),
  };
}

// ---------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------
function registerOrcamentosRoutes(app, { requireAdminAuth, eventInfo, formatDatetimeBrasiliaDisplay }) {
  function view(o) {
    const totals = calcTotals(o);
    return {
      ...o,
      totals,
      totalLabel: brl(totals.total),
      marcaLabel: (MARCAS[o.marca] || MARCAS.djdee).label,
      statusLabel: STATUS[o.status] || o.status,
      dataLabel: formatDateBr(o.evento && o.evento.data),
      validadeLabel: formatDateBr(addDaysIso(o.emissao, o.validadeDias)),
      publicUrl: publicUrl(o),
      waLink: adminWhatsappLink(o),
      envios: (o.envios || []).map((e) => ({ ...e, atLabel: formatDatetimeBrasiliaDisplay(e.at) })),
    };
  }

  function renderForm(res, { o, isNew, error = '', ok = '', sendError = '' }) {
    const db = store.load();
    const convite = o.conviteId ? (db.contatos || {})[o.conviteId] : null;
    res.render('admin_orcamento_form', {
      convite: convite ? { id: convite.id, label: conviteLabel(convite), ...describeConvite(convite, formatDatetimeBrasiliaDisplay) } : null,
      eventInfo,
      o: view(o),
      isNew,
      error,
      ok,
      sendError,
      marcas: MARCAS,
      statusList: STATUS,
      config: getConfig(db),
      n8nOk: whatsappConfigurado(),
    });
  }

  function blank(db, marca) {
    const config = getConfig(db);
    return {
      id: '',
      numero: '',
      token: '',
      marca: MARCAS[marca] ? marca : 'djdee',
      status: 'rascunho',
      cliente: { nome: '', empresa: '', documento: '', email: '', whatsapp: '' },
      evento: { tipo: '', data: '', inicio: '', fim: '', local: '', cidade: '', convidados: '' },
      itens: [{ descricao: (MARCAS[marca] || MARCAS.djdee).presets[0], detalhe: '', qtd: 1, valor: 0 }],
      deslocamento: 0,
      desconto: 0,
      emissao: todayIsoBrasilia(),
      validadeDias: config.validadeDias,
      condicoes: config.condicoes,
      observacoes: config.observacoes,
      envios: [],
    };
  }

  app.get('/admin/orcamentos', requireAdminAuth, (req, res) => {
    const db = store.load();
    const all = Object.values(db.orcamentos || {})
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(view);
    const sum = (list) => list.reduce((s, o) => s + o.totals.total, 0);
    const stats = {
      total: all.length,
      abertos: all.filter((o) => o.status === 'enviado').length,
      aprovados: all.filter((o) => o.status === 'aprovado').length,
      valorAprovado: brl(sum(all.filter((o) => o.status === 'aprovado'))),
      valorAberto: brl(sum(all.filter((o) => o.status === 'enviado' || o.status === 'rascunho'))),
    };
    const convites = Object.values(db.contatos || {})
      .filter((c) => c.status !== 'descartado')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((c) => ({ id: c.id, label: conviteLabel(c), temOrcamento: all.some((o) => o.conviteId === c.id) }));
    res.render('admin_orcamentos', {
      eventInfo,
      convites,
      lista: all,
      stats,
      config: getConfig(db),
      statusList: STATUS,
      ok: req.query.ok || '',
    });
  });

  app.post('/admin/orcamentos/config', requireAdminAuth, async (req, res) => {
    const b = req.body;
    await store.withDb((db) => {
      db.orcamentosConfig = {
        responsavel: clean(b.responsavel, 80),
        whatsapp: clean(b.whatsapp, 30),
        email: clean(b.email, 160),
        instagram: clean(b.instagram, 60),
        site: clean(b.site, 80),
        validadeDias: Math.max(1, Math.min(365, parseInt(b.validadeDias, 10) || 15)),
        condicoes: clean(b.condicoes, 1500),
        observacoes: clean(b.observacoes, 2000),
      };
    });
    res.redirect('/admin/orcamentos?ok=config');
  });

  app.get('/admin/orcamentos/responder', requireAdminAuth, (req, res) => {
    const id = String(req.query.convite || '');
    if (!(store.load().contatos || {})[id]) return res.redirect('/admin/orcamentos');
    return res.redirect(`/admin/contatos/${encodeURIComponent(id)}/responder`);
  });

  app.get('/admin/orcamentos/novo', requireAdminAuth, (req, res) => {
    const db = store.load();
    const convite = req.query.convite ? (db.contatos || {})[req.query.convite] : null;
    const o = convite ? quoteFromConvite(convite, blank(db, 'djdee')) : blank(db, req.query.marca);
    renderForm(res, { o, isNew: true });
  });

  app.post('/admin/orcamentos/novo', requireAdminAuth, async (req, res) => {
    const db0 = store.load();
    const conviteId = req.body.conviteId && (db0.contatos || {})[req.body.conviteId] ? String(req.body.conviteId) : '';
    const o = fromForm(req.body, { ...blank(db0, req.body.marca), conviteId });
    const error = validate(o);
    if (error) return renderForm(res, { o, isNew: true, error });
    const id = crypto.randomUUID();
    await store.withDb((db) => {
      db.orcamentos = db.orcamentos || {};
      const conv = conviteId && db.contatos ? db.contatos[conviteId] : null;
      if (conv && (!conv.status || conv.status === 'novo')) conv.status = 'em-conversa';
      db.orcamentos[id] = {
        ...o,
        id,
        numero: nextNumero(db, o.emissao),
        token: crypto.randomBytes(16).toString('hex'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        envios: [],
      };
    });
    return res.redirect(`/admin/orcamentos/${id}?ok=criado`);
  });

  app.get('/admin/orcamentos/:id', requireAdminAuth, (req, res) => {
    const db = store.load();
    const o = (db.orcamentos || {})[req.params.id];
    if (!o) return res.redirect('/admin/orcamentos');
    const okMsg = { criado: 'Orçamento criado. Agora é só enviar!', salvo: 'Alterações salvas.', pdf: 'Orçamento criado. O PDF está pronto: use Ver PDF ou Baixar PDF.' }[req.query.ok] || '';
    const msg = String(req.query.msg || '').slice(0, 400);
    if (msg && req.query.falha) return renderForm(res, { o, isNew: false, sendError: msg });
    return renderForm(res, { o, isNew: false, ok: okMsg || msg });
  });

  app.post('/admin/orcamentos/:id', requireAdminAuth, async (req, res) => {
    const db0 = store.load();
    const existing = (db0.orcamentos || {})[req.params.id];
    if (!existing) return res.redirect('/admin/orcamentos');
    const o = fromForm(req.body, existing);
    const error = validate(o);
    if (error) return renderForm(res, { o, isNew: false, error });
    await store.withDb((db) => {
      if (!db.orcamentos || !db.orcamentos[req.params.id]) return;
      db.orcamentos[req.params.id] = { ...o, updatedAt: new Date().toISOString() };
    });
    return res.redirect(`/admin/orcamentos/${req.params.id}?ok=salvo`);
  });

  app.post('/admin/orcamentos/:id/status', requireAdminAuth, async (req, res) => {
    const status = STATUS[req.body.status] ? req.body.status : null;
    if (status) {
      await store.withDb((db) => {
        const o = (db.orcamentos || {})[req.params.id];
        if (o) { o.status = status; o.updatedAt = new Date().toISOString(); }
      });
    }
    res.redirect(req.body.voltar === 'lista' ? '/admin/orcamentos' : `/admin/orcamentos/${req.params.id}`);
  });

  app.post('/admin/orcamentos/:id/duplicar', requireAdminAuth, async (req, res) => {
    const id = crypto.randomUUID();
    let found = false;
    await store.withDb((db) => {
      const src = (db.orcamentos || {})[req.params.id];
      if (!src) return;
      found = true;
      const emissao = todayIsoBrasilia();
      db.orcamentos[id] = {
        ...JSON.parse(JSON.stringify(src)),
        id,
        numero: nextNumero(db, emissao),
        token: crypto.randomBytes(16).toString('hex'),
        status: 'rascunho',
        emissao,
        envios: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    });
    res.redirect(found ? `/admin/orcamentos/${id}?ok=criado` : '/admin/orcamentos');
  });

  app.post('/admin/orcamentos/:id/excluir', requireAdminAuth, async (req, res) => {
    await store.withDb((db) => {
      if (db.orcamentos) delete db.orcamentos[req.params.id];
    });
    res.redirect('/admin/orcamentos?ok=excluido');
  });

  async function sendPdf(res, o, disposition) {
    const db = store.load();
    const buffer = await buildOrcamentoPdf(o, getConfig(db));
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `${disposition}; filename="${fileNameFor(o)}"`);
    res.set('Cache-Control', 'no-store');
    return res.send(buffer);
  }

  app.get('/admin/orcamentos/:id/pdf', requireAdminAuth, async (req, res) => {
    const o = (store.load().orcamentos || {})[req.params.id];
    if (!o) return res.status(404).send('Orçamento não encontrado.');
    return sendPdf(res, o, req.query.download ? 'attachment' : 'inline');
  });

  // ---- Quick reply to a request from /contato: price, optional note, send.
  function quickView(res, c, o, { error = '' } = {}) {
    const db = store.load();
    const existentes = Object.values(db.orcamentos || {})
      .filter((x) => x.conviteId === c.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(view);
    res.render('admin_orcamento_rapido', {
      eventInfo,
      c: { ...c, ...describeConvite(c, formatDatetimeBrasiliaDisplay), whatsappLabel: formatPhoneBr(c.whatsapp) },
      o,
      existentes,
      marcas: MARCAS,
      error,
      n8nOk: whatsappConfigurado(),
    });
  }

  app.get('/admin/contatos/:id/responder', requireAdminAuth, (req, res) => {
    const db = store.load();
    const c = (db.contatos || {})[req.params.id];
    if (!c) return res.redirect('/admin/contatos');
    return quickView(res, c, quoteFromConvite(c, blank(db, 'djdee')));
  });

  app.post('/admin/contatos/:id/responder', requireAdminAuth, async (req, res) => {
    const db0 = store.load();
    const c = (db0.contatos || {})[req.params.id];
    if (!c) return res.redirect('/admin/contatos');
    // Client and event come from the request; only brand, items and note come from the form.
    const draft = quoteFromConvite(c, blank(db0, req.body.marca));
    const fromBody = fromForm({ ...req.body, status: 'rascunho' }, draft);
    const o = { ...draft, marca: fromBody.marca, itens: fromBody.itens, mensagem: clean(req.body.mensagem, 600) };
    if (!o.itens.length) return quickView(res, c, o, { error: 'Adicione pelo menos um item com valor.' });
    if (!o.itens.some((it) => it.valor > 0)) return quickView(res, c, o, { error: 'Informe o valor de pelo menos um item.' });
    const soPdf = req.body.acao === 'pdf';
    const canais = soPdf ? [] : toArray(req.body.canal).filter((x) => x === 'whatsapp' || x === 'email');
    const id = crypto.randomUUID();
    await store.withDb((db) => {
      db.orcamentos = db.orcamentos || {};
      const conv = db.contatos && db.contatos[c.id];
      if (conv && (!conv.status || conv.status === 'novo')) conv.status = 'em-conversa';
      db.orcamentos[id] = {
        ...o,
        id,
        conviteId: c.id,
        status: 'rascunho',
        numero: nextNumero(db, o.emissao),
        token: crypto.randomBytes(16).toString('hex'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        envios: [],
      };
    });
    const saved = store.load().orcamentos[id];
    const validos = canais.filter((k) => canaisDoCliente(saved).includes(k));
    const r = validos.length ? await sendOrcamentoCanais(id, validos) : { enviados: [], falhas: [] };
    if (soPdf) return res.redirect(`/admin/orcamentos/${id}?ok=pdf`);
    const msg = validos.length ? resumoEnvio(r) : 'Orçamento criado sem enviar.';
    return res.redirect(`/admin/orcamentos/${id}?msg=${encodeURIComponent(msg)}${r.falhas.length ? '&falha=1' : ''}`);
  });

  // Public link sent to the client (unguessable token, no admin login).
  app.get('/orcamento/:token', async (req, res) => {
    const token = String(req.params.token || '').replace(/\.pdf$/, '');
    if (!/^[a-f0-9]{32}$/.test(token)) return res.status(404).send('Orçamento não encontrado.');
    const o = Object.values(store.load().orcamentos || {}).find((x) => x.token === token);
    if (!o) return res.status(404).send('Orçamento não encontrado.');
    return sendPdf(res, o, 'inline');
  });

  app.post('/api/admin/orcamentos/:id/enviar', requireAdminAuth, async (req, res) => {
    const db = store.load();
    const o = (db.orcamentos || {})[req.params.id];
    if (!o) return res.status(404).json({ error: 'Orçamento não encontrado.' });
    if (req.body.canal === 'ambos') {
      const canais = canaisDoCliente(o);
      if (!canais.length) return res.status(400).json({ error: 'Cadastre o WhatsApp ou o e-mail do cliente.' });
      const r = await sendOrcamentoCanais(o.id, canais);
      return res.status(r.enviados.length ? 200 : 502).json({ ok: r.enviados.length > 0, ...r, resumo: resumoEnvio(r), error: r.enviados.length ? undefined : resumoEnvio(r) });
    }
    const canal = ['email', 'whatsapp', 'whatsapp-manual'].includes(req.body.canal) ? req.body.canal : 'email';

    if (canal !== 'whatsapp-manual') {
      try {
        await sendOrcamento(o, getConfig(db), canal);
      } catch (err) {
        console.error(`Erro ao enviar orçamento ${o.numero}:`, err.message);
        return res.status(/^O cliente/.test(err.message) ? 400 : 502).json({ error: err.message });
      }
    }

    await store.withDb((d) => {
      const x = (d.orcamentos || {})[o.id];
      if (!x) return;
      x.envios = x.envios || [];
      x.envios.push({ canal, at: new Date().toISOString() });
      if (x.status === 'rascunho') x.status = 'enviado';
    });
    return res.json({ ok: true });
  });
}

module.exports = {
  registerOrcamentosRoutes,
  STATUS,
  buildOrcamentoPdf,
  calcTotals,
  parseMoney,
  quoteFromConvite,
  MARCAS,
};
