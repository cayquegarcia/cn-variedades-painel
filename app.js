(() => {
  'use strict';

  const SUPABASE_URL = 'https://xhjzrdzaxnubjyqddyfb.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_IYgyL3ucwa9Z6qR09jwLFw_W3sGlwNN';
  const TENANT_ID = 'cn-variedades';
  const LOGO_URL = 'https://cnvariedades.com/logopng.png';

  const BANCOS_CN = [
    'Banco do Brasil · CN Variedades',
    'Sicredi · CN Variedades',
    'Itaú · CN Variedades',
    'Stone · CN Variedades (Cartão / Pix)',
    'Conta Farias (Varejo · Cartão / Pix)',
    'Dinheiro em Caixa (CN / Farias)',
  ];

  const FORMAS_PAG_CN = ['A prazo', 'Cartão (Stone)', 'Dinheiro', 'Pix', 'Link Cartão'];
  const FORMAS_PAG_FARIAS = ['Cartão de Crédito', 'Pix', 'Cartão de Débito', 'Dinheiro', 'A prazo'];
  const PRAZOS_PADRAO = [30, 45, 60];

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  const S = {
    session: null,
    perfil: null,
    loading: true,
    authMode: 'login', // login | signup
    authMsg: null,

    tab: 'dash', // dash | pdv | clientes | produtos | fin | rotas | wpp
    empresaFilter: 'ALL',

    empresas: [],
    categorias: [],
    produtos: [],
    clientes: [],
    vendas: [],
    vendaItensByVenda: {},
    pagamentos: [],
    contasPagar: [],
    rotas: [],
    automacoes: [],

    // PDV state
    pdvQuery: '',
    pdvCat: 'TODOS',
    pdvEmpresaId: '',
    pdvClientId: '',
    pdvCliQuery: '',
    pdvCliOpen: false,
    pdvCart: [], // { codigo, nome, preco, preco_minimo, qtd, foto_url }
    pdvForma: 'A prazo',
    pdvPrazoMode: '30', // '30' | '45' | '60' | 'custom'
    pdvPrazoCustom: 15,
    pdvDescPct: 0,
    pdvEntrega: 'Retira no balcão',
    pdvOverrideBy: '',
    pdvBusy: false,

    // Clientes state
    cliQuery: '',
    selectedClientId: null,
    cliSubTab: 'compras', // compras | pagamentos | aberto | cadastro

    // Produtos state
    prodQuery: '',
    prodCat: 'TODOS',
    prodFilter: 'TODOS', // TODOS | CONFERIR | BAIXO | ZERADO

    // Financeiro state
    finSubTab: 'receber', // receber | bancos | pagar
  };

  // ---------- Helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const onlyDigits = (v) => String(v ?? '').replace(/\D/g, '');
  const fmtMoney = (n) =>
    Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtInt = (n) => Number(n || 0).toLocaleString('pt-BR');

  function fmtDateBr(iso) {
    if (!iso) return '—';
    const d = String(iso).slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
    if (!m) return d;
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  function fmtDateTimeBr(iso) {
    if (!iso) return '—';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return fmtDateBr(iso);
    return dt.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function addDaysIso(days) {
    const dt = new Date();
    dt.setDate(dt.getDate() + Number(days || 0));
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function todayIso() {
    return addDaysIso(0);
  }

  function isToday(iso) {
    if (!iso) return false;
    return String(iso).slice(0, 10) === todayIso();
  }

  function formatDocMask(val) {
    const d = onlyDigits(val).slice(0, 14);
    if (d.length <= 11) {
      return d
        .replace(/^(\d{3})(\d)/, '$1.$2')
        .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
        .replace(/\.(\d{3})(\d)/, '.$1-$2');
    }
    return d
      .replace(/^(\d{2})(\d)/, '$1.$2')
      .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1/$2')
      .replace(/(\d{4})(\d)/, '$1-$2');
  }

  function formatCepMask(val) {
    const d = onlyDigits(val).slice(0, 8);
    return d.replace(/^(\d{5})(\d)/, '$1-$2');
  }

  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 3400);
  }

  function openModal(html) {
    const bg = $('#modalBg');
    const box = $('#modalBox');
    box.innerHTML = html;
    bg.classList.add('open');
    bg.setAttribute('aria-hidden', 'false');
  }

  function closeModal() {
    const bg = $('#modalBg');
    bg.classList.remove('open');
    bg.setAttribute('aria-hidden', 'true');
  }

  $('#modalBg').addEventListener('click', (e) => {
    if (e.target.id === 'modalBg') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  function getPrazoDiasAtual() {
    if (S.pdvForma !== 'A prazo') return 0;
    if (S.pdvPrazoMode === 'custom') return Math.max(1, parseInt(S.pdvPrazoCustom, 10) || 1);
    return parseInt(S.pdvPrazoMode, 10) || 30;
  }

  function getEmpresaAtiva() {
    if (S.empresaFilter !== 'ALL') {
      const f = S.empresas.find((e) => e.id === S.empresaFilter);
      if (f) return f;
    }
    return S.empresas[0] || { id: null, nome_fantasia: 'CN Variedades', razao_social: 'CN Variedades de Confecções Ltda', cnpj: '09.556.968/0001-73' };
  }

  function getEmpresaPdv() {
    if (S.pdvEmpresaId) {
      const f = S.empresas.find((e) => e.id === S.pdvEmpresaId);
      if (f) return f;
    }
    return getEmpresaAtiva();
  }

  function isFariasEmpresa(emp) {
    return String(emp?.nome_fantasia || '').toLowerCase().includes('farias');
  }

  function getSemaforo(cli) {
    if (!cli) return { cls: 'sem-g', bdg: 'b-n', label: 'Balcão', desc: 'Venda à vista ou selecione cliente' };
    if (cli.bloqueado) return { cls: 'sem-r', bdg: 'b-r', label: 'Bloqueado', desc: 'Cadastro bloqueado — requer liberação do dono' };
    const venc = Number(cli.valor_vencido || 0);
    const lim = Number(cli.limite_credito || 0);
    const usado = Number(cli.valor_usado || 0);
    const disp = Math.max(0, lim - usado);
    if (venc > 0) {
      return {
        cls: 'sem-r',
        bdg: 'b-r',
        label: 'Atraso',
        desc: `Vencido ${fmtMoney(venc)} · Disponível ${fmtMoney(disp)}`,
      };
    }
    if (lim > 0 && usado / lim >= 0.8) {
      return {
        cls: 'sem-a',
        bdg: 'b-a',
        label: 'Atenção',
        desc: `Usando ${Math.round((usado / lim) * 100)}% do limite · Disp. ${fmtMoney(disp)}`,
      };
    }
    if (lim === 0) {
      return { cls: 'sem-a', bdg: 'b-n', label: 'Sem limite a prazo', desc: 'Somente à vista ou defina um limite' };
    }
    return {
      cls: 'sem-g',
      bdg: 'b-g',
      label: 'Liberado',
      desc: `Disponível ${fmtMoney(disp)} de ${fmtMoney(lim)} · Prazo ${cli.prazo_padrao_dias || 30}d`,
    };
  }

  // ---------- Icons (crisp minimalist SVGs) ----------
  const ICONS = {
    dash: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>',
    pdv: '<svg viewBox="0 0 24 24"><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.6L21 8H7"/></svg>',
    clientes: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    produtos: '<svg viewBox="0 0 24 24"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M12 12 4 7.5"/><path d="M12 12l8-4.5"/><path d="M12 12v9"/></svg>',
    fin: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/></svg>',
    rotas: '<svg viewBox="0 0 24 24"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    wpp: '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 20l1.2-5.1A8.5 8.5 0 1 1 21 11.5Z"/></svg>',
  };

  // ---------- Auth & Data Loading ----------
  async function ensurePerfil(user) {
    const { data: existing } = await sb
      .from('usuarios_painel')
      .select('*')
      .eq('cliente_id', TENANT_ID)
      .eq('auth_user_id', user.id)
      .maybeSingle();

    if (existing) {
      S.perfil = existing;
      return;
    }

    const { count } = await sb
      .from('usuarios_painel')
      .select('id', { count: 'exact', head: true })
      .eq('cliente_id', TENANT_ID);

    const nome =
      (user.user_metadata && user.user_metadata.nome) ||
      (user.email ? user.email.split('@')[0] : 'Equipe CN');
    const papel = count === 0 ? 'dono' : 'vendedor';

    const { data: inserted } = await sb
      .from('usuarios_painel')
      .insert({
        cliente_id: TENANT_ID,
        auth_user_id: user.id,
        nome,
        email: user.email || '',
        papel,
      })
      .select('*')
      .single();

    S.perfil = inserted || { nome, email: user.email, papel };
  }

  async function loadAllData() {
    S.loading = true;
    render();
    try {
      const [
        empRes,
        catRes,
        prodRes,
        cliRes,
        venRes,
        itensRes,
        pagRes,
        cpRes,
        rotRes,
        autRes,
      ] = await Promise.all([
        sb.from('empresas').select('*').eq('cliente_id', TENANT_ID).eq('ativa', true).order('criado_em'),
        sb.from('categorias').select('*').eq('cliente_id', TENANT_ID).order('ordem'),
        sb.from('produtos').select('*').eq('cliente_id', TENANT_ID).order('nome').limit(1000),
        sb.from('clientes').select('*').eq('cliente_id', TENANT_ID).order('nome').limit(1000),
        sb.from('vendas').select('*').eq('cliente_id', TENANT_ID).order('fechada_em', { ascending: false }).limit(500),
        sb.from('venda_itens').select('*').limit(2000),
        sb.from('pagamentos_clientes').select('*').eq('cliente_id', TENANT_ID).order('data_pagamento', { ascending: false }).limit(500),
        sb.from('contas_pagar').select('*').eq('cliente_id', TENANT_ID).order('vencimento').limit(500),
        sb.from('rotas').select('*').eq('cliente_id', TENANT_ID).order('nome'),
        sb.from('config_automacoes').select('*').eq('cliente_id', TENANT_ID).order('chave'),
      ]);

      S.empresas = empRes.data || [];
      S.categorias = catRes.data || [];
      S.produtos = prodRes.data || [];
      S.clientes = cliRes.data || [];
      S.vendas = venRes.data || [];
      S.pagamentos = pagRes.data || [];
      S.contasPagar = cpRes.data || [];
      S.rotas = rotRes.data || [];
      S.automacoes = autRes.data || [];

      const byVenda = {};
      for (const it of itensRes.data || []) {
        if (!byVenda[it.venda_id]) byVenda[it.venda_id] = [];
        byVenda[it.venda_id].push(it);
      }
      S.vendaItensByVenda = byVenda;

      if (!S.pdvEmpresaId && S.empresas.length) {
        const cnMain = S.empresas.find((e) => !isFariasEmpresa(e)) || S.empresas[0];
        S.pdvEmpresaId = cnMain.id;
      }
      if (!S.pdvClientId && S.clientes.length) {
        S.pdvClientId = S.clientes[0].id;
      }
    } catch (err) {
      console.error(err);
      toast('Erro ao carregar dados do banco. Tente atualizar.');
    } finally {
      S.loading = false;
      render();
    }
  }

  async function initAuth() {
    const { data } = await sb.auth.getSession();
    S.session = data.session;
    if (S.session && S.session.user) {
      await ensurePerfil(S.session.user);
      await loadAllData();
    } else {
      S.loading = false;
      render();
    }

    sb.auth.onAuthStateChange(async (_event, session) => {
      const prevId = S.session?.user?.id;
      S.session = session;
      if (session?.user && session.user.id !== prevId) {
        await ensurePerfil(session.user);
        await loadAllData();
      } else if (!session) {
        S.perfil = null;
        S.loading = false;
        render();
      }
    });
  }

  // ---------- Receipt ½ A4 Horizontal (A5 Landscape) + PDF + WhatsApp ----------
  function buildReceiptHtml(venda) {
    const itens = S.vendaItensByVenda[venda.id] || [];
    const emp =
      S.empresas.find((e) => e.id === venda.empresa_id) || getEmpresaAtiva();
    const cli = S.clientes.find((c) => c.id === venda.cliente_ref_id);
    const prazoTxt =
      venda.forma_pagamento === 'A prazo' && Number(venda.prazo_dias) > 0
        ? `A prazo · ${venda.prazo_dias} dias (Venc.: ${fmtDateBr(venda.data_vencimento)})`
        : venda.forma_pagamento;

    const rowsHtml = itens.length
      ? itens
          .map(
            (it) => `
        <tr>
          <td>${esc(it.produto_codigo)}</td>
          <td><strong>${esc(it.produto_nome)}</strong></td>
          <td class="r">${fmtInt(it.qtd)}</td>
          <td class="r">${fmtMoney(it.preco_unit)}</td>
          <td class="r"><strong>${fmtMoney(it.subtotal)}</strong></td>
        </tr>`
          )
          .join('')
      : '<tr><td colspan="5" style="text-align:center;color:#777">Sem itens detalhados</td></tr>';

    return `
      <div class="a5-preview" id="a5Sheet">
        <div class="a5-ribbon">
          <span>FORMATO DE IMPRESSÃO: ½ A4 HORIZONTAL (A5 PAISAGEM · 210 × 148 mm)</span>
          <span>${esc(venda.status)}</span>
        </div>
        <div class="a5-head">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="${LOGO_URL}" alt="CN Variedades" crossorigin="anonymous" />
            <div>
              <div style="font-weight:800;font-size:13px;color:#3A1620">${esc(emp.nome_fantasia)}${isFariasEmpresa(emp) ? ' · Loja Varejo' : ' · Principal'}</div>
              <div style="font-size:9.5px;color:#555">${esc(emp.razao_social)}${emp.cnpj ? ' · CNPJ ' + esc(emp.cnpj) : ''}</div>
              <div style="font-size:9.5px;color:#555">Governador Valadares - MG · Catálogo: cnvariedades.com</div>
            </div>
          </div>
          <div style="text-align:right">
            <div style="font-weight:800;font-size:13.5px;color:#C41230">${esc(venda.numero_pedido)}</div>
            <div style="font-size:10px;color:#444">Data: ${fmtDateTimeBr(venda.fechada_em)}</div>
            <div style="font-size:10px;color:#444">Vendedor: ${esc(venda.vendedor_nome)}</div>
          </div>
        </div>

        <div class="a5-meta">
          <div>
            <div><strong>Cliente:</strong> ${esc(venda.cliente_nome)}</div>
            ${cli?.cpf_cnpj ? `<div><strong>CPF/CNPJ:</strong> ${esc(cli.cpf_cnpj)}</div>` : ''}
            ${cli?.cidade ? `<div><strong>Cidade / Rota:</strong> ${esc(cli.cidade)}${cli.rota ? ' · ' + esc(cli.rota) : ''}</div>` : ''}
            ${cli?.whatsapp ? `<div><strong>WhatsApp:</strong> ${esc(cli.whatsapp)}</div>` : ''}
          </div>
          <div>
            <div><strong>Pagamento:</strong> ${esc(prazoTxt)}</div>
            <div><strong>Entrega:</strong> ${esc(venda.entrega_tipo || 'Retira no balcão')}</div>
            ${venda.abaixo_minimo_autorizado_por ? `<div><strong>Liberação:</strong> ${esc(venda.abaixo_minimo_autorizado_por)}</div>` : ''}
          </div>
        </div>

        <table class="a5-tbl">
          <thead>
            <tr>
              <th style="width:12%">Cód.</th>
              <th>Descrição do produto</th>
              <th class="r" style="width:10%">Qtd</th>
              <th class="r" style="width:18%">Valor Unit.</th>
              <th class="r" style="width:19%">Subtotal</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>

        <div class="a5-foot">
          <div>
            <div class="a5-sign">Assinatura do Cliente / Recebedor</div>
          </div>
          <div style="text-align:right;min-width:190px">
            <div style="font-size:10px;color:#555">Subtotal: ${fmtMoney(venda.subtotal)}</div>
            ${Number(venda.desconto_valor) > 0 ? `<div style="font-size:10px;color:#16803C">Desconto (${venda.desconto_pct}%): -${fmtMoney(venda.desconto_valor)}</div>` : ''}
            <div style="font-size:14.5px;font-weight:800;color:#C41230;margin-top:2px">TOTAL: ${fmtMoney(venda.total)}</div>
          </div>
        </div>
      </div>`;
  }

  function buildWhatsappText(venda) {
    const itens = S.vendaItensByVenda[venda.id] || [];
    const prazoTxt =
      venda.forma_pagamento === 'A prazo' && Number(venda.prazo_dias) > 0
        ? `A prazo (${venda.prazo_dias} dias · venc. ${fmtDateBr(venda.data_vencimento)})`
        : venda.forma_pagamento;
    const linhas = itens.map(
      (it) => `• ${it.qtd}x ${it.produto_nome} (${fmtMoney(it.preco_unit)} un.) = ${fmtMoney(it.subtotal)}`
    );
    return [
      `*CN VARIEDADES · PEDIDO ${venda.numero_pedido}*`,
      `Data: ${fmtDateTimeBr(venda.fechada_em)}`,
      `Cliente: ${venda.cliente_nome}`,
      `Pagamento: ${prazoTxt}`,
      `Entrega: ${venda.entrega_tipo || 'Retira no balcão'}`,
      ``,
      `*Itens do pedido:*`,
      ...linhas,
      ``,
      Number(venda.desconto_valor) > 0 ? `Desconto: -${fmtMoney(venda.desconto_valor)}` : null,
      `*TOTAL: ${fmtMoney(venda.total)}*`,
      ``,
      `Qualquer dúvida, estamos à disposição!`,
    ]
      .filter((x) => x !== null)
      .join('\n');
  }

  function openReceiptModal(vendaId) {
    const venda = S.vendas.find((v) => v.id === vendaId);
    if (!venda) return;
    const cli = S.clientes.find((c) => c.id === venda.cliente_ref_id);
    const waText = buildWhatsappText(venda);
    const phoneDigits = onlyDigits(cli?.whatsapp || cli?.telefone || '');
    const waUrl = phoneDigits
      ? `https://wa.me/55${phoneDigits.replace(/^55/, '')}?text=${encodeURIComponent(waText)}`
      : `https://wa.me/?text=${encodeURIComponent(waText)}`;

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Pedido ${esc(venda.numero_pedido)} · Impressão ½ A4 e WhatsApp</div>
          <div class="csub">Layout pronto para folha A5 horizontal (metade de uma A4), PDF e envio rápido</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>

      ${buildReceiptHtml(venda)}

      <div class="fbar" style="margin-top:12px">
        <button class="btn bp" id="btnPrintA5">Imprimir ½ A4 horizontal</button>
        <button class="btn bbl" id="btnPdfA5">Baixar PDF (para WhatsApp)</button>
        <a class="btn bwa" href="${waUrl}" target="_blank" rel="noopener">Enviar no WhatsApp</a>
        <button class="btn bs" id="btnCopyWa">Copiar texto</button>
      </div>

      <div style="margin-top:12px">
        <div class="klbl" style="margin-bottom:5px">Prévia da mensagem de WhatsApp</div>
        <div class="wabub">${esc(waText)}</div>
      </div>
    `);

    $('#btnPrintA5')?.addEventListener('click', () => {
      $('#printArea').innerHTML = buildReceiptHtml(venda);
      window.print();
    });

    $('#btnPdfA5')?.addEventListener('click', async () => {
      const sheet = $('#a5Sheet');
      if (!sheet) return;
      if (typeof window.html2pdf === 'function') {
        toast('Gerando PDF ½ A4 horizontal...');
        const opt = {
          margin: 6,
          filename: `CN-${venda.numero_pedido}.pdf`,
          image: { type: 'jpeg', quality: 0.96 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: 'mm', format: 'a5', orientation: 'landscape' },
        };
        try {
          await window.html2pdf().set(opt).from(sheet).save();
          toast(`PDF CN-${venda.numero_pedido}.pdf baixado! Anexe no WhatsApp do cliente.`);
          return;
        } catch (err) {
          console.warn('html2pdf fallback to print', err);
        }
      }
      $('#printArea').innerHTML = buildReceiptHtml(venda);
      toast('Abrindo impressão: escolha "Salvar como PDF" (já está em ½ A4 horizontal).');
      window.print();
    });

    $('#btnCopyWa')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(waText);
        toast('Texto do pedido copiado!');
      } catch {
        toast('Não foi possível copiar automaticamente.');
      }
    });
  }

  // ---------- Fast Client Add Modal (Live CNPJ / CEP / CPF Edge Function) ----------
  function openNewClientModal(onCreated) {
    const rotasOpts = S.rotas
      .map((r) => `<option value="${esc(r.nome)}">${esc(r.nome)} (${esc(r.dia_semana)})</option>`)
      .join('');

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Cadastro rápido de cliente</div>
          <div class="csub">Digite CPF (11 dígitos) ou CNPJ (14 dígitos) e CEP para puxar os dados automaticamente</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>

      <form id="frmNovoCliente" style="display:flex;flex-direction:column;gap:11px">
        <div class="fgrid2">
          <div class="field">
            <label>CPF ou CNPJ *</label>
            <div style="display:flex;gap:6px">
              <input class="inp" id="ncDoc" placeholder="000.000.000-00 ou 00.000.000/0001-00" autocomplete="off" />
              <button type="button" class="btn bp bsm" id="btnBuscarDoc">Buscar</button>
            </div>
          </div>
          <div class="field">
            <label>Data de nascimento / abertura</label>
            <input class="inp" id="ncData" type="date" />
          </div>
        </div>

        <div id="ncLookupStatus" style="display:none"></div>

        <div class="fgrid2">
          <div class="field">
            <label>Nome / Nome Fantasia *</label>
            <input class="inp" id="ncNome" required placeholder="Ex: Maria da Silva ou Bazar Central" />
          </div>
          <div class="field">
            <label>Razão Social (se empresa)</label>
            <input class="inp" id="ncRazao" placeholder="Opcional para PF" />
          </div>
        </div>

        <div class="fgrid3">
          <div class="field">
            <label>WhatsApp</label>
            <input class="inp" id="ncWpp" placeholder="(33) 99999-0000" />
          </div>
          <div class="field">
            <label>CEP (auto-preenche endereço)</label>
            <div style="display:flex;gap:5px">
              <input class="inp" id="ncCep" placeholder="35000-000" />
              <button type="button" class="btn bs bsm" id="btnBuscarCep">CEP</button>
            </div>
          </div>
          <div class="field">
            <label>Cidade</label>
            <input class="inp" id="ncCidade" value="Governador Valadares" />
          </div>
        </div>

        <div class="field">
          <label>Endereço completo</label>
          <input class="inp" id="ncEnd" placeholder="Rua, número, bairro" />
        </div>

        <div class="fgrid3">
          <div class="field">
            <label>Prazo padrão (a prazo)</label>
            <select class="inp" id="ncPrazo">
              <option value="30">30 dias</option>
              <option value="45">45 dias</option>
              <option value="60">60 dias</option>
              <option value="15">15 dias</option>
              <option value="0">Somente à vista</option>
            </select>
          </div>
          <div class="field">
            <label>Limite de crédito (R$)</label>
            <input class="inp" id="ncLimite" type="number" step="0.01" min="0" value="1500" />
          </div>
          <div class="field">
            <label>Rota / Vendedor</label>
            <select class="inp" id="ncRota">
              <option value="Balcão / Cidade">Balcão / Cidade</option>
              ${rotasOpts}
            </select>
          </div>
        </div>

        <div class="fbar" style="justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp" id="btnSalvarCliente">Salvar cliente no banco</button>
        </div>
      </form>
    `);

    const docEl = $('#ncDoc');
    const cepEl = $('#ncCep');
    const statusEl = $('#ncLookupStatus');

    function showLookup(kind, text) {
      statusEl.style.display = 'block';
      statusEl.className = `auth-msg ${kind}`;
      statusEl.textContent = text;
    }

    async function lookupDoc() {
      const digits = onlyDigits(docEl.value);
      if (digits.length !== 11 && digits.length !== 14) {
        showLookup('err', 'Digite 11 dígitos para CPF ou 14 dígitos para CNPJ.');
        return;
      }
      const tipo = digits.length === 14 ? 'cnpj' : 'cpf';
      showLookup('ok', `Consultando ${tipo.toUpperCase()}...`);
      try {
        const { data, error } = await sb.functions.invoke('consulta-documento', {
          body: { tipo, valor: digits, data_nascimento: $('#ncData').value || '' },
        });
        if (error) throw error;
        if (data?.ok && data.dados) {
          const d = data.dados;
          if (d.nome) $('#ncNome').value = d.nome;
          if (d.razao_social) $('#ncRazao').value = d.razao_social;
          if (d.data_ref) $('#ncData').value = d.data_ref;
          if (d.cep) $('#ncCep').value = d.cep;
          if (d.endereco) $('#ncEnd').value = d.endereco;
          if (d.cidade) $('#ncCidade').value = d.uf ? `${d.cidade} - ${d.uf}` : d.cidade;
          if (d.telefone && !$('#ncWpp').value) $('#ncWpp').value = d.telefone;
          showLookup('ok', `Dados preenchidos automaticamente via ${data.fonte}${d.situacao ? ' · Situação: ' + d.situacao : ''}.`);
        } else {
          showLookup(data?.valido ? 'ok' : 'err', data?.message || 'Não encontrado.');
        }
      } catch (err) {
        console.error(err);
        showLookup('err', 'Erro ao consultar documento. Você pode preencher manualmente.');
      }
    }

    async function lookupCep() {
      const digits = onlyDigits(cepEl.value);
      if (digits.length !== 8) {
        showLookup('err', 'Digite 8 dígitos no CEP.');
        return;
      }
      showLookup('ok', 'Consultando CEP...');
      try {
        const { data, error } = await sb.functions.invoke('consulta-documento', {
          body: { tipo: 'cep', valor: digits },
        });
        if (error) throw error;
        if (data?.ok && data.dados) {
          if (data.dados.endereco) $('#ncEnd').value = data.dados.endereco;
          if (data.dados.cidade) $('#ncCidade').value = data.dados.uf ? `${data.dados.cidade} - ${data.dados.uf}` : data.dados.cidade;
          showLookup('ok', `Endereço preenchido via ${data.fonte}.`);
        } else {
          showLookup('err', data?.message || 'CEP não encontrado.');
        }
      } catch {
        showLookup('err', 'Falha na consulta de CEP.');
      }
    }

    docEl.addEventListener('input', () => {
      docEl.value = formatDocMask(docEl.value);
      const d = onlyDigits(docEl.value);
      if (d.length === 14) lookupDoc();
    });
    cepEl.addEventListener('input', () => {
      cepEl.value = formatCepMask(cepEl.value);
      if (onlyDigits(cepEl.value).length === 8) lookupCep();
    });
    $('#btnBuscarDoc').addEventListener('click', lookupDoc);
    $('#btnBuscarCep').addEventListener('click', lookupCep);

    $('#frmNovoCliente').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnSalvarCliente');
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      const digits = onlyDigits(docEl.value);
      const payload = {
        cliente_id: TENANT_ID,
        tipo: digits.length === 14 ? 'PJ' : 'PF',
        nome: $('#ncNome').value.trim(),
        razao_social: $('#ncRazao').value.trim(),
        cpf_cnpj: docEl.value.trim(),
        data_nascimento: $('#ncData').value || '',
        whatsapp: $('#ncWpp').value.trim(),
        cep: $('#ncCep').value.trim(),
        endereco: $('#ncEnd').value.trim(),
        cidade: $('#ncCidade').value.trim() || 'Governador Valadares',
        rota: $('#ncRota').value,
        vendedor_nome: S.perfil?.nome || 'Equipe CN',
        prazo_padrao_dias: parseInt($('#ncPrazo').value, 10) || 0,
        limite_credito: parseFloat($('#ncLimite').value) || 0,
        tabela_preco: digits.length === 14 ? 'Atacado' : 'Varejo',
      };
      try {
        const { data, error } = await sb.from('clientes').insert(payload).select('*').single();
        if (error) throw error;
        S.clientes.unshift(data);
        closeModal();
        toast(`Cliente "${data.nome}" cadastrado!`);
        if (typeof onCreated === 'function') onCreated(data);
        else render();
      } catch (err) {
        console.error(err);
        showLookup('err', `Erro ao salvar: ${err.message}`);
        btn.disabled = false;
        btn.textContent = 'Salvar cliente no banco';
      }
    });
  }

  // ---------- Payment / Baixa Modal (with Bank Selection) ----------
  function openPaymentModal({ clienteId, venda = null }) {
    const cli = S.clientes.find((c) => c.id === clienteId);
    const defaultVal = venda ? Number(venda.total) : Number(cli?.valor_usado || 0);
    const defaultRef = venda ? `Pagamento ${venda.numero_pedido}` : 'Pagamento de conta em aberto';

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Registrar pagamento recebido</div>
          <div class="csub">${esc(cli?.nome || venda?.cliente_nome || 'Cliente')} · Informe em qual banco o valor entrou</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>

      <form id="frmPag" style="display:flex;flex-direction:column;gap:11px">
        <div class="fgrid2">
          <div class="field">
            <label>Valor recebido (R$) *</label>
            <input class="inp" id="pgValor" type="number" step="0.01" min="0.01" required value="${defaultVal.toFixed(2)}" />
          </div>
          <div class="field">
            <label>Forma de pagamento</label>
            <select class="inp" id="pgForma">
              <option value="Pix">Pix</option>
              <option value="TED / Depósito">TED / Depósito</option>
              <option value="Boleto">Boleto</option>
              <option value="Cartão">Cartão</option>
              <option value="Dinheiro">Dinheiro</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label>Em qual banco o cliente depositou? *</label>
          <select class="inp" id="pgBanco">
            ${BANCOS_CN.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('')}
          </select>
        </div>

        <div class="field">
          <label>Referência / Observação</label>
          <input class="inp" id="pgRef" value="${esc(defaultRef)}" />
        </div>

        <div class="fbar" style="justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bwa" id="btnConfirmPag">Confirmar recebimento</button>
        </div>
      </form>
    `);

    $('#frmPag').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnConfirmPag');
      btn.disabled = true;
      btn.textContent = 'Registrando...';
      try {
        const { error } = await sb.rpc('registrar_pagamento_cliente_cn', {
          p_cliente_ref_id: clienteId || null,
          p_venda_id: venda ? venda.id : null,
          p_referencia: $('#pgRef').value.trim(),
          p_valor: parseFloat($('#pgValor').value) || 0,
          p_forma: $('#pgForma').value,
          p_banco_depositado: $('#pgBanco').value,
        });
        if (error) throw error;
        closeModal();
        toast('Pagamento registrado e limite do cliente atualizado!');
        await loadAllData();
      } catch (err) {
        console.error(err);
        toast(`Erro ao registrar pagamento: ${err.message}`);
        btn.disabled = false;
        btn.textContent = 'Confirmar recebimento';
      }
    });
  }

  // ---------- Product Edit / New Modal ----------
  function openProductModal(prod = null) {
    const isNew = !prod;
    const catOpts = S.categorias
      .map(
        (c) =>
          `<option value="${esc(c.nome)}" ${prod?.categoria_nome === c.nome ? 'selected' : ''}>${esc(c.nome)}</option>`
      )
      .join('');

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">${isNew ? 'Novo produto' : 'Editar produto · Cód. ' + esc(prod.codigo)}</div>
          <div class="csub">Alterações salvam direto no banco de dados da CN Variedades</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>

      ${
        !isNew && prod.foto_url
          ? `<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;padding:10px;background:#FAF7F6;border-radius:11px;border:1px solid var(--bd)">
              <img src="${esc(prod.foto_url)}" alt="" class="thumblg" />
              <div style="min-width:0">
                <div style="font-weight:700">${esc(prod.nome)}</div>
                ${prod.conferir_obs ? `<span class="bdg b-a" style="margin-top:4px">${esc(prod.conferir_obs)}</span>` : '<span class="bdg b-g" style="margin-top:4px">Cadastro conferido</span>'}
              </div>
            </div>`
          : ''
      }

      <form id="frmProd" style="display:flex;flex-direction:column;gap:10px">
        <div class="fgrid2">
          <div class="field">
            <label>Código *</label>
            <input class="inp" id="prCod" required value="${esc(prod?.codigo || '')}" ${isNew ? '' : 'readonly'} />
          </div>
          <div class="field">
            <label>Categoria *</label>
            <select class="inp" id="prCat">${catOpts}</select>
          </div>
        </div>
        <div class="field">
          <label>Nome do produto *</label>
          <input class="inp" id="prNome" required value="${esc(prod?.nome || '')}" />
        </div>
        <div class="fgrid3">
          <div class="field">
            <label>Preço venda (R$) *</label>
            <input class="inp" id="prPreco" type="number" step="0.01" min="0" required value="${Number(prod?.preco || 0).toFixed(2)}" />
          </div>
          <div class="field">
            <label>Preço mínimo (R$)</label>
            <input class="inp" id="prMin" type="number" step="0.01" min="0" value="${Number(prod?.preco_minimo || 0).toFixed(2)}" />
          </div>
          <div class="field">
            <label>Desc. máx. (%)</label>
            <input class="inp" id="prDesc" type="number" step="0.5" min="0" max="50" value="${Number(prod?.desc_max_pct ?? 10)}" />
          </div>
        </div>
        <div class="fgrid3">
          <div class="field">
            <label>Estoque atual</label>
            <input class="inp" id="prEst" type="number" min="0" value="${Number(prod?.estoque ?? 0)}" />
          </div>
          <div class="field">
            <label>Unidade</label>
            <select class="inp" id="prUn">
              ${['UN', 'DZ', 'KIT', 'CX', 'PC'].map((u) => `<option value="${u}" ${(prod?.unidade || 'UN') === u ? 'selected' : ''}>${u}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Qtd p/ embalagem</label>
            <input class="inp" id="prEmb" type="number" min="1" value="${Number(prod?.qtd_embalagem ?? 1)}" />
          </div>
        </div>
        <div class="field">
          <label>URL da foto</label>
          <input class="inp" id="prFoto" value="${esc(prod?.foto_url || '')}" placeholder="https://cnvariedades.com/uploads/..." />
        </div>
        <div class="field">
          <label>Pendência de conferência (deixe vazio ao confirmar)</label>
          <input class="inp" id="prObs" value="${esc(prod?.conferir_obs || '')}" placeholder="Deixe em branco para marcar como conferido" />
        </div>
        <div class="fbar" style="justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp" id="btnSalvarProd">Salvar produto</button>
        </div>
      </form>
    `);

    $('#frmProd').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnSalvarProd');
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      const catNome = $('#prCat').value;
      const catObj = S.categorias.find((c) => c.nome === catNome);
      const preco = parseFloat($('#prPreco').value) || 0;
      const minVal = parseFloat($('#prMin').value) || Number((preco * 0.9).toFixed(2));
      const payload = {
        cliente_id: TENANT_ID,
        codigo: $('#prCod').value.trim(),
        nome: $('#prNome').value.trim(),
        categoria_nome: catNome,
        categoria_id: catObj ? catObj.id : null,
        preco,
        preco_minimo: minVal,
        desc_max_pct: parseFloat($('#prDesc').value) || 10,
        estoque: parseInt($('#prEst').value, 10) || 0,
        unidade: $('#prUn').value,
        qtd_embalagem: Math.max(1, parseInt($('#prEmb').value, 10) || 1),
        foto_url: $('#prFoto').value.trim(),
        conferir_obs: $('#prObs').value.trim(),
        atualizado_em: new Date().toISOString(),
      };
      try {
        if (isNew) {
          const { error } = await sb.from('produtos').insert(payload);
          if (error) throw error;
          toast('Produto cadastrado!');
        } else {
          const { error } = await sb.from('produtos').update(payload).eq('id', prod.id);
          if (error) throw error;
          toast('Produto atualizado no banco!');
        }
        closeModal();
        await loadAllData();
      } catch (err) {
        console.error(err);
        toast(`Erro ao salvar produto: ${err.message}`);
        btn.disabled = false;
        btn.textContent = 'Salvar produto';
      }
    });
  }

  // ---------- Conta a Pagar Modal ----------
  function openNewContaPagarModal() {
    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Nova conta a pagar</div>
          <div class="csub">Lance fornecedores, aluguel, frete ou despesas fixas</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <form id="frmCp" style="display:flex;flex-direction:column;gap:10px">
        <div class="fgrid2">
          <div class="field">
            <label>Fornecedor / Beneficiário *</label>
            <input class="inp" id="cpForn" required placeholder="Ex: Distribuidora Minas Sul" />
          </div>
          <div class="field">
            <label>Categoria</label>
            <select class="inp" id="cpCat">
              <option>Fornecedores</option>
              <option>Frete / Logística</option>
              <option>Aluguel / Energia</option>
              <option>Impostos</option>
              <option>Outros</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>Descrição</label>
          <input class="inp" id="cpDesc" placeholder="Ex: Reposição de panelas e mantas" />
        </div>
        <div class="fgrid2">
          <div class="field">
            <label>Valor (R$) *</label>
            <input class="inp" id="cpVal" type="number" step="0.01" min="0.01" required />
          </div>
          <div class="field">
            <label>Vencimento *</label>
            <input class="inp" id="cpVenc" type="date" required value="${addDaysIso(7)}" />
          </div>
        </div>
        <div class="fbar" style="justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp" id="btnSalvarCp">Salvar conta</button>
        </div>
      </form>
    `);

    $('#frmCp').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnSalvarCp');
      btn.disabled = true;
      try {
        const { error } = await sb.from('contas_pagar').insert({
          cliente_id: TENANT_ID,
          empresa_id: getEmpresaAtiva().id,
          fornecedor: $('#cpForn').value.trim(),
          categoria: $('#cpCat').value,
          descricao: $('#cpDesc').value.trim(),
          valor: parseFloat($('#cpVal').value) || 0,
          vencimento: $('#cpVenc').value,
          status: 'Aberta',
        });
        if (error) throw error;
        closeModal();
        toast('Conta a pagar salva!');
        await loadAllData();
      } catch (err) {
        toast(`Erro: ${err.message}`);
        btn.disabled = false;
      }
    });
  }

  // ---------- PDV Actions ----------
  function addToCart(codigo, qty = 1, { replace = false } = {}) {
    const prod = S.produtos.find((p) => p.codigo === codigo);
    if (!prod) return;
    const qtd = Math.max(1, parseInt(qty, 10) || 1);
    const existing = S.pdvCart.find((x) => x.codigo === codigo);
    if (existing) {
      existing.qtd = replace ? qtd : existing.qtd + qtd;
    } else {
      S.pdvCart.push({
        codigo: prod.codigo,
        nome: prod.nome,
        preco: Number(prod.preco),
        preco_minimo: Number(prod.preco_minimo || prod.preco * 0.9),
        desc_max_pct: Number(prod.desc_max_pct ?? 10),
        qtd,
        foto_url: prod.foto_url,
      });
    }
    render();
  }

  function openAddQtyModal(codigo, { editMode = false } = {}) {
    const prod = S.produtos.find((p) => p.codigo === codigo);
    if (!prod) return;
    const existing = S.pdvCart.find((x) => x.codigo === codigo);
    const empPdv = getEmpresaPdv();
    const isAtacado = !isFariasEmpresa(empPdv);
    const initialQty = editMode && existing ? existing.qtd : isAtacado ? 6 : 1;
    const preco = Number(prod.preco || 0);
    const estoque = Number(prod.estoque || 0);

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">${editMode ? 'Alterar quantidade no pedido' : 'Informar quantidade · Atacado'}</div>
          <div class="csub">Digite a quantidade ou toque nos atalhos de lote e pressione Enter</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>

      <div style="display:flex;align-items:center;gap:12px;padding:10px 12px;background:#FAF7F6;border:1px solid var(--bd);border-radius:12px;margin-bottom:13px">
        <img src="${esc(prod.foto_url)}" alt="" class="thumblg" />
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="bdg b-n">Cód. ${esc(prod.codigo)}</span>
            <span class="bdg b-o">${esc(prod.categoria_nome)}</span>
            <span class="bdg ${estoque === 0 ? 'b-r' : 'b-g'}">Estoque: ${fmtInt(estoque)}</span>
          </div>
          <div style="font-weight:700;font-size:13.5px;margin-top:4px">${esc(prod.nome)}</div>
          <div style="font-family:var(--disp);font-weight:800;font-size:16px;color:var(--red);margin-top:2px">
            ${fmtMoney(preco)} <span style="font-size:11px;font-weight:600;color:var(--mut)">por ${esc(prod.unidade || 'UN')}${Number(prod.qtd_embalagem) > 1 ? ' (' + prod.qtd_embalagem + ' pçs)' : ''}</span>
          </div>
          ${existing && !editMode ? `<div class="csub" style="margin-top:2px;color:var(--burg)">Já tem <strong>${fmtInt(existing.qtd)}</strong> no carrinho (vamos somar a nova quantidade).</div>` : ''}
        </div>
      </div>

      <form id="frmAddQty" style="display:flex;flex-direction:column;gap:12px">
        <div>
          <div class="klbl" style="margin-bottom:6px">Quantidade desejada</div>
          <div style="display:flex;align-items:center;gap:8px">
            <button type="button" class="btn bs" id="aqMinus" style="width:44px;height:44px;font-size:18px;font-weight:800">−</button>
            <input
              class="inp"
              id="aqInput"
              type="number"
              inputmode="numeric"
              min="1"
              step="1"
              required
              value="${initialQty}"
              style="text-align:center;font-family:var(--disp);font-size:22px;font-weight:800;height:44px"
            />
            <button type="button" class="btn bs" id="aqPlus" style="width:44px;height:44px;font-size:18px;font-weight:800">+</button>
          </div>
        </div>

        <div>
          <div class="klbl" style="margin-bottom:6px">Atalhos rápidos de atacado (define a quantidade)</div>
          <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px">
            ${[1, 6, 12, 24, 50, 100]
              .map(
                (n) =>
                  `<button type="button" class="pbtn" data-aq-set="${n}" style="padding:8px 4px;font-size:12px">${n}${n === 12 ? ' (1dz)' : ''}</button>`
              )
              .join('')}
          </div>
        </div>

        <div>
          <div class="klbl" style="margin-bottom:6px">Somar ao valor digitado</div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
            ${[1, 6, 12, 24]
              .map(
                (n) =>
                  `<button type="button" class="btn bs bsm" data-aq-add="${n}">+${n}</button>`
              )
              .join('')}
          </div>
        </div>

        <div id="aqSummary" style="background:#FBF6F2;border:1px solid rgba(92,36,48,.18);border-radius:11px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div>
            <div class="klbl">Subtotal deste item</div>
            <div id="aqWarn" class="csub" style="color:var(--a);display:none">Quantidade acima do estoque cadastrado (${fmtInt(estoque)}). Você ainda pode confirmar.</div>
          </div>
          <div id="aqSubVal" style="font-family:var(--disp);font-size:20px;font-weight:800;color:var(--red)">${fmtMoney(preco * initialQty)}</div>
        </div>

        <div class="fbar" style="justify-content:space-between;margin-top:2px">
          <div>
            ${editMode && existing ? '<button type="button" class="btn bg" id="aqRemove">Remover item</button>' : ''}
          </div>
          <div class="fbar">
            <button type="button" class="btn bs" data-close-modal>Cancelar</button>
            <button type="submit" class="btn bp" id="aqConfirm" style="padding:9px 18px">
              ${editMode ? 'Atualizar quantidade' : 'Adicionar ao pedido'}
            </button>
          </div>
        </div>
      </form>
    `);

    const inp = $('#aqInput');
    const subEl = $('#aqSubVal');
    const warnEl = $('#aqWarn');

    function syncPreview() {
      const q = Math.max(1, parseInt(inp.value, 10) || 1);
      subEl.textContent = fmtMoney(preco * q);
      if (warnEl) warnEl.style.display = q > estoque ? 'block' : 'none';
    }

    inp.addEventListener('input', syncPreview);
    $('#aqMinus')?.addEventListener('click', () => {
      inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) - 1);
      syncPreview();
    });
    $('#aqPlus')?.addEventListener('click', () => {
      inp.value = (parseInt(inp.value, 10) || 0) + 1;
      syncPreview();
    });
    document.querySelectorAll('[data-aq-set]').forEach((b) => {
      b.addEventListener('click', () => {
        inp.value = b.dataset.aqSet;
        syncPreview();
        inp.focus();
      });
    });
    document.querySelectorAll('[data-aq-add]').forEach((b) => {
      b.addEventListener('click', () => {
        inp.value = (parseInt(inp.value, 10) || 0) + parseInt(b.dataset.aqAdd, 10);
        syncPreview();
        inp.focus();
      });
    });
    $('#aqRemove')?.addEventListener('click', () => {
      S.pdvCart = S.pdvCart.filter((x) => x.codigo !== codigo);
      closeModal();
      toast(`"${prod.nome}" removido do pedido.`);
      render();
    });

    $('#frmAddQty')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = Math.max(1, parseInt(inp.value, 10) || 1);
      addToCart(codigo, q, { replace: editMode });
      closeModal();
      toast(editMode ? `Quantidade atualizada para ${q}x ${prod.nome}` : `+${q}x ${prod.nome} adicionados ao pedido!`);
    });

    syncPreview();
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 30);
  }

  function changeCartQty(codigo, delta) {
    const idx = S.pdvCart.findIndex((x) => x.codigo === codigo);
    if (idx < 0) return;
    S.pdvCart[idx].qtd += delta;
    if (S.pdvCart[idx].qtd <= 0) S.pdvCart.splice(idx, 1);
    render();
  }

  async function fecharVenda() {
    if (!S.pdvCart.length || S.pdvBusy) return;
    const cli = S.clientes.find((c) => c.id === S.pdvClientId);
    const subtotal = S.pdvCart.reduce((acc, it) => acc + it.preco * it.qtd, 0);
    const descPct = Math.max(0, Number(S.pdvDescPct) || 0);
    const total = Math.max(0, subtotal * (1 - descPct / 100));

    const maxDescItem = Math.min(...S.pdvCart.map((it) => it.desc_max_pct));
    const needsDescOverride = descPct > maxDescItem;
    const needsCreditOverride =
      S.pdvForma === 'A prazo' &&
      cli &&
      (cli.bloqueado ||
        Number(cli.valor_vencido) > 0 ||
        Number(cli.valor_usado) + total > Number(cli.limite_credito));

    if ((needsDescOverride || needsCreditOverride) && !S.pdvOverrideBy) {
      toast('Essa venda precisa de liberação do dono antes de fechar.');
      return;
    }

    S.pdvBusy = true;
    render();
    try {
      const emp = getEmpresaPdv();
      const { data, error } = await sb.rpc('fechar_venda_cn', {
        p_empresa_id: emp.id || null,
        p_cliente_ref_id: cli ? cli.id : null,
        p_cliente_nome: cli ? cli.nome : 'Consumidor Final',
        p_vendedor_nome: S.perfil?.nome || 'Balcão',
        p_forma_pagamento: S.pdvForma,
        p_prazo_dias: getPrazoDiasAtual(),
        p_desconto_pct: descPct,
        p_entrega_tipo: S.pdvEntrega,
        p_autorizado_por: S.pdvOverrideBy || null,
        p_itens: S.pdvCart.map((it) => ({ codigo: it.codigo, qtd: it.qtd })),
      });
      if (error) throw error;

      S.pdvCart = [];
      S.pdvDescPct = 0;
      S.pdvOverrideBy = '';
      toast(`Venda ${data.numero_pedido} fechada! Estoque atualizado.`);
      await loadAllData();
      if (data?.id) openReceiptModal(data.id);
    } catch (err) {
      console.error(err);
      toast(`Erro ao fechar venda: ${err.message}`);
    } finally {
      S.pdvBusy = false;
      render();
    }
  }

  // ---------- Views ----------
  function renderAuth() {
    const isLogin = S.authMode === 'login';
    return `
      <div class="auth-wrap">
        <div class="auth-card">
          <div class="auth-head">
            <img src="${LOGO_URL}" alt="CN Variedades" />
            <h1>Painel CN Variedades</h1>
            <p>Vendas, Clientes, Estoque (311 produtos reais) e Financeiro</p>
          </div>
          <div class="auth-tabs">
            <button type="button" class="${isLogin ? 'on' : ''}" data-auth-mode="login">Entrar</button>
            <button type="button" class="${!isLogin ? 'on' : ''}" data-auth-mode="signup">Criar primeiro acesso</button>
          </div>
          ${S.authMsg ? `<div class="auth-msg ${S.authMsg.kind}">${esc(S.authMsg.text)}</div>` : ''}
          <form id="frmAuth" style="display:flex;flex-direction:column;gap:11px">
            ${
              !isLogin
                ? `<div class="field">
                    <label>Seu nome</label>
                    <input class="inp" id="auNome" required placeholder="Ex: Cayque, Leoneide, Andreza" />
                  </div>`
                : ''
            }
            <div class="field">
              <label>E-mail</label>
              <input class="inp" id="auEmail" type="email" required placeholder="seu@email.com" autocomplete="email" />
            </div>
            <div class="field">
              <label>Senha</label>
              <input class="inp" id="auPass" type="password" required minlength="6" placeholder="Mínimo 6 caracteres" autocomplete="${isLogin ? 'current-password' : 'new-password'}" />
            </div>
            <button type="submit" class="btn bp bblock" id="btnAuthSubmit" style="padding:10px">
              ${isLogin ? 'Entrar no painel' : 'Criar conta e entrar'}
            </button>
          </form>
          <p style="font-size:11px;color:var(--mut);text-align:center">
            Conectado com segurança ao banco <strong>tino-painel</strong> (Supabase).
          </p>
        </div>
      </div>`;
  }

  function renderDash() {
    const vendas =
      S.empresaFilter === 'ALL'
        ? S.vendas
        : S.vendas.filter((v) => v.empresa_id === S.empresaFilter);

    const vendasHoje = vendas.filter((v) => isToday(v.fechada_em));
    const totalHoje = vendasHoje.reduce((s, v) => s + Number(v.total || 0), 0);
    const emAbertoVendas = vendas.filter((v) => v.status === 'Em aberto');
    const totalAberto = emAbertoVendas.reduce((s, v) => s + Number(v.total || 0), 0);
    const totalRecebidoPags = S.pagamentos.reduce((s, p) => s + Number(p.valor || 0), 0);
    const totalVista = vendas
      .filter((v) => v.forma_pagamento !== 'A prazo')
      .reduce((s, v) => s + Number(v.total || 0), 0);
    const caixaTotal = totalRecebidoPags + totalVista;

    const aConferir = S.produtos.filter((p) => (p.conferir_obs || '').trim().length > 0).length;
    const alertasEst = S.produtos
      .filter((p) => Number(p.estoque) <= Number(p.estoque_minimo || 5))
      .sort((a, b) => Number(a.estoque) - Number(b.estoque))
      .slice(0, 6);

    return `
      <div class="kgrid">
        <div class="kcard">
          <div class="klbl">Vendas hoje</div>
          <div class="kval" style="color:var(--red)">${fmtMoney(totalHoje)}</div>
          <div class="kmeta"><span class="bdg b-g">${vendasHoje.length} pedidos hoje</span></div>
        </div>
        <div class="kcard">
          <div class="klbl">A receber (A prazo)</div>
          <div class="kval">${fmtMoney(totalAberto)}</div>
          <div class="kmeta"><span class="bdg ${emAbertoVendas.length ? 'b-a' : 'b-g'}">${emAbertoVendas.length} notas abertas</span></div>
        </div>
        <div class="kcard">
          <div class="klbl">Recebido (Caixa + Bancos)</div>
          <div class="kval" style="color:var(--g)">${fmtMoney(caixaTotal)}</div>
          <div class="kmeta">${S.pagamentos.length} baixas em banco registradas</div>
        </div>
        <div class="kcard">
          <div class="klbl">Produtos no catálogo</div>
          <div class="kval">${fmtInt(S.produtos.length)}</div>
          <div class="kmeta"><span class="bdg b-a">${aConferir} a conferir</span> · ${S.categorias.length} categorias</div>
        </div>
      </div>

      <div class="card">
        <div class="chead">
          <div>
            <div class="ctitle">Atalhos rápidos</div>
            <div class="csub">Comece uma venda, cadastre cliente por CPF/CNPJ ou revise o estoque</div>
          </div>
        </div>
        <div class="fbar">
          <button class="btn bp" data-go-tab="pdv">+ Nova venda (PDV)</button>
          <button class="btn bs" id="btnDashNovoCli">+ Novo cliente (CPF/CNPJ)</button>
          <button class="btn bs" id="btnDashConferir">Revisar ${aConferir} itens a conferir</button>
          <button class="btn bs" data-go-tab="fin">Ver entradas por banco</button>
        </div>
      </div>

      <div class="g2">
        <div class="card">
          <div class="chead">
            <div>
              <div class="ctitle">Últimas vendas</div>
              <div class="csub">Clique em ½ A4 para imprimir ou enviar o PDF no WhatsApp</div>
            </div>
            <button class="btn bs bsm" data-go-tab="pdv">Abrir PDV</button>
          </div>
          ${
            vendas.length
              ? vendas
                  .slice(0, 8)
                  .map(
                    (v) => `
                  <div class="lrow">
                    <div>
                      <div style="font-weight:700">${esc(v.numero_pedido)} · ${esc(v.cliente_nome)}</div>
                      <div class="csub">${fmtDateTimeBr(v.fechada_em)} · ${esc(v.forma_pagamento)}${v.prazo_dias > 0 ? ' (' + v.prazo_dias + 'd · venc. ' + fmtDateBr(v.data_vencimento) + ')' : ''}</div>
                    </div>
                    <div class="fbar">
                      <span class="bdg ${v.status === 'Pago' ? 'b-g' : 'b-a'}">${esc(v.status)}</span>
                      <strong>${fmtMoney(v.total)}</strong>
                      <button class="btn bs bsm" data-receipt="${v.id}">½ A4 / WPP</button>
                    </div>
                  </div>`
                  )
                  .join('')
              : `<div class="empty">Nenhuma venda registrada ainda. Clique em <strong>+ Nova venda (PDV)</strong> para lançar o primeiro pedido real!</div>`
          }
        </div>

        <div class="card">
          <div class="chead">
            <div>
              <div class="ctitle">Alertas de estoque (dados reais)</div>
              <div class="csub">Itens com 5 unidades ou menos no catálogo</div>
            </div>
            <button class="btn bs bsm" id="btnDashVerBaixo">Ver todos</button>
          </div>
          ${
            alertasEst.length
              ? alertasEst
                  .map(
                    (p) => `
                  <div class="lrow">
                    <div style="display:flex;align-items:center;gap:9px;min-width:0">
                      <img src="${esc(p.foto_url)}" class="thumb" loading="lazy" alt="" />
                      <div style="min-width:0">
                        <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.nome)}</div>
                        <div class="csub">Cód. ${esc(p.codigo)} · ${esc(p.categoria_nome)} · ${fmtMoney(p.preco)}</div>
                      </div>
                    </div>
                    <span class="bdg ${Number(p.estoque) === 0 ? 'b-r' : 'b-a'}">${fmtInt(p.estoque)} un</span>
                  </div>`
                  )
                  .join('')
              : '<div class="empty">Nenhum produto com estoque baixo.</div>'
          }
        </div>
      </div>`;
  }

  function renderPdvProductsHtml() {
    const q = S.pdvQuery.trim().toLowerCase();
    const filtered = S.produtos
      .filter((p) => {
        if (S.pdvCat !== 'TODOS' && p.categoria_nome !== S.pdvCat) return false;
        if (!q) return true;
        return (
          p.nome.toLowerCase().includes(q) ||
          p.codigo.toLowerCase().includes(q) ||
          p.categoria_nome.toLowerCase().includes(q)
        );
      })
      .slice(0, 60);

    return filtered.length
      ? filtered
          .map(
            (p) => `
          <div class="mcard" data-add-cart="${esc(p.codigo)}">
            <img src="${esc(p.foto_url)}" loading="lazy" alt="" />
            <div style="font-size:9.5px;color:var(--mut);font-weight:700">Cód. ${esc(p.codigo)} · Est. ${fmtInt(p.estoque)}</div>
            <div style="font-size:11px;font-weight:600;line-height:1.25;min-height:28px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(p.nome)}</div>
            <div style="font-family:var(--disp);font-weight:800;font-size:13.5px;color:var(--red)">${fmtMoney(p.preco)}</div>
          </div>`
          )
          .join('')
      : '<div class="empty" style="grid-column:1/-1">Nenhum produto encontrado para essa busca.</div>';
  }

  function renderPdvCliResultsHtml() {
    const q = S.pdvCliQuery.trim().toLowerCase();
    const qDigits = onlyDigits(q);
    const list = S.clientes
      .filter((c) => {
        if (!q) return true;
        return (
          c.nome.toLowerCase().includes(q) ||
          (c.razao_social || '').toLowerCase().includes(q) ||
          (c.cpf_cnpj || '').toLowerCase().includes(q) ||
          (qDigits && onlyDigits(c.cpf_cnpj || '').includes(qDigits)) ||
          (c.cidade || '').toLowerCase().includes(q) ||
          (c.whatsapp || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 25);

    if (!list.length) {
      return '<div class="csub" style="padding:10px;text-align:center">Nenhum cliente encontrado. Toque em <strong>+ Novo cliente</strong>.</div>';
    }
    return list
      .map((c) => {
        const sem = getSemaforo(c);
        return `
          <button type="button" class="cli-picker-item ${c.id === S.pdvClientId ? 'on' : ''}" data-pick-pdv-cli="${c.id}">
            <div style="min-width:0;flex:1">
              <div style="font-weight:700;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.nome)}</div>
              <div class="csub">${c.cpf_cnpj ? esc(c.cpf_cnpj) + ' · ' : ''}${esc(c.cidade || 'GV')}${c.prazo_padrao_dias > 0 ? ' · ' + c.prazo_padrao_dias + 'd' : ''}</div>
            </div>
            <span class="bdg ${sem.bdg}">${esc(sem.label)}</span>
          </button>`;
      })
      .join('');
  }

  function renderPdv() {
    const empPdv = getEmpresaPdv();
    const isFarias = isFariasEmpresa(empPdv);
    const formasPdv = isFarias ? FORMAS_PAG_FARIAS : FORMAS_PAG_CN;
    const cli = S.clientes.find((c) => c.id === S.pdvClientId);
    const sem = getSemaforo(cli);
    const subtotal = S.pdvCart.reduce((s, it) => s + it.preco * it.qtd, 0);
    const descPct = Math.max(0, Number(S.pdvDescPct) || 0);
    const descVal = subtotal * (descPct / 100);
    const total = Math.max(0, subtotal - descVal);

    const maxDesc = S.pdvCart.length ? Math.min(...S.pdvCart.map((it) => it.desc_max_pct)) : 10;
    const descBlocked = S.pdvCart.length > 0 && descPct > maxDesc;
    const creditBlocked =
      S.pdvForma === 'A prazo' &&
      cli &&
      (cli.bloqueado ||
        Number(cli.valor_vencido) > 0 ||
        Number(cli.valor_usado) + total > Number(cli.limite_credito));
    const needsOverride = descBlocked || creditBlocked;
    const prazoDias = getPrazoDiasAtual();

    return `
      <div class="pdvgrid">
        <div class="card">
          <div class="chead">
            <div>
              <div class="ctitle">1. Escolha os produtos (${fmtInt(S.produtos.length)} no banco)</div>
              <div class="csub">${isFarias ? 'Toque para adicionar 1 un. (clique na qtd do carrinho para alterar)' : 'Modo Atacado: toque no produto ou aperte Enter na busca para informar a quantidade'}</div>
            </div>
          </div>
          <div class="fbar" style="margin-bottom:9px">
            <input class="inp" id="pdvSearch" type="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Buscar por nome ou código (ex: panela, 1808, manta)..." value="${esc(S.pdvQuery)}" />
          </div>
          <div class="chips" style="margin-bottom:10px">
            <button class="chip ${S.pdvCat === 'TODOS' ? 'on' : ''}" data-pdv-cat="TODOS">Todos</button>
            ${S.categorias
              .map(
                (c) =>
                  `<button class="chip ${S.pdvCat === c.nome ? 'on' : ''}" data-pdv-cat="${esc(c.nome)}">${esc(c.nome)}</button>`
              )
              .join('')}
          </div>
          <div class="pdvlist" id="pdvListWrap">
            ${renderPdvProductsHtml()}
          </div>
        </div>

        <div class="cart">
          <div>
            <div class="klbl" style="margin-bottom:5px">Empresa da venda (CNPJ)</div>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px">
              ${S.empresas
                .map((e) => {
                  const active = e.id === empPdv.id;
                  const farias = isFariasEmpresa(e);
                  return `<button type="button" class="pbtn ${active ? 'on' : ''}" data-pdv-emp="${e.id}" style="padding:7px 6px;text-align:left">
                    <div style="font-weight:700;font-size:11.5px">${esc(e.nome_fantasia)}</div>
                    <div style="font-size:9.5px;opacity:.85">${farias ? 'Varejo · Crédito e Pix' : 'Principal · Prazo e Stone'}</div>
                  </button>`;
                })
                .join('')}
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;border-top:1px solid var(--bd);padding-top:9px">
            <div class="ctitle">2. Cliente e Pagamento</div>
            <button class="btn bg bsm" id="btnPdvNovoCli">+ Novo cliente</button>
          </div>

          <div>
            <div style="display:flex;gap:6px;align-items:center">
              <input
                class="inp"
                id="pdvCliSearch"
                type="search"
                autocomplete="off"
                autocorrect="off"
                spellcheck="false"
                placeholder="Procurar cliente por nome, CPF ou cidade..."
                value="${esc(S.pdvCliQuery)}"
              />
              <button type="button" class="btn bs bsm" id="btnTogglePdvCli" style="height:38px">
                ${S.pdvCliOpen ? 'Fechar' : 'Lista'}
              </button>
            </div>
            <div id="pdvCliResults" class="cli-picker-list" style="display:${S.pdvCliOpen || S.pdvCliQuery.trim() ? 'flex' : 'none'}">
              ${renderPdvCliResultsHtml()}
            </div>
          </div>

          <div class="sem ${sem.cls}">
            <div>
              <div style="font-weight:700">${esc(cli ? cli.nome : 'Consumidor Final')} · ${esc(sem.label)}</div>
              <div style="font-size:10.5px;opacity:.9">${esc(sem.desc)}</div>
            </div>
          </div>

          <div style="border-top:1px solid var(--bd);padding-top:9px">
            <div class="klbl" style="margin-bottom:5px">Itens no pedido (${S.pdvCart.length})</div>
            ${
              S.pdvCart.length
                ? S.pdvCart
                    .map(
                      (it) => `
                  <div class="lrow" style="padding:6px 0">
                    <div style="min-width:0;flex:1">
                      <div style="font-size:11.5px;font-weight:600">${esc(it.nome)}</div>
                      <div class="csub">${fmtMoney(it.preco)} un. · Sub ${fmtMoney(it.preco * it.qtd)}</div>
                    </div>
                    <div class="qty">
                      <button type="button" data-qty-dec="${esc(it.codigo)}">−</button>
                      <button type="button" data-qty-edit="${esc(it.codigo)}" title="Clique para digitar quantidade" style="min-width:32px;padding:0 6px;width:auto;font-weight:800;color:var(--burg)">${it.qtd}</button>
                      <button type="button" data-qty-inc="${esc(it.codigo)}">+</button>
                    </div>
                  </div>`
                    )
                    .join('')
                : '<div class="csub" style="padding:8px 0">Toque nos produtos ao lado para montar o pedido.</div>'
            }
          </div>

          <div style="border-top:1px solid var(--bd);padding-top:9px">
            <div class="klbl" style="margin-bottom:5px">Forma de pagamento · ${isFarias ? 'Farias (Varejo)' : 'CN Variedades (Stone / Prazo)'}</div>
            <div class="pgridpay">
              ${formasPdv.map(
                (f) =>
                  `<button type="button" class="pbtn ${S.pdvForma === f ? 'on' : ''}" data-pdv-forma="${esc(f)}">${esc(f)}</button>`
              ).join('')}
            </div>

            ${
              S.pdvForma === 'A prazo'
                ? `<div class="prazo-box" style="margin-top:8px">
                    <div style="display:flex;justify-content:space-between;align-items:center">
                      <span class="klbl" style="color:var(--burg)">Prazo para cliente a prazo</span>
                      <span class="bdg b-o">Venc.: ${fmtDateBr(addDaysIso(prazoDias))}</span>
                    </div>
                    <div class="prazo-pills">
                      ${PRAZOS_PADRAO.map(
                        (d) =>
                          `<button type="button" class="pbtn ${S.pdvPrazoMode === String(d) ? 'on' : ''}" data-prazo-mode="${d}">${d} dias</button>`
                      ).join('')}
                      <button type="button" class="pbtn ${S.pdvPrazoMode === 'custom' ? 'on' : ''}" data-prazo-mode="custom">Custom.</button>
                    </div>
                    ${
                      S.pdvPrazoMode === 'custom'
                        ? `<div style="display:flex;align-items:center;gap:7px;margin-top:7px">
                            <span style="font-size:11px;font-weight:600">Dias:</span>
                            <input class="inp inp-sm" id="pdvPrazoCustomInp" type="number" min="1" max="365" value="${S.pdvPrazoCustom}" style="width:90px" />
                            <span class="csub">→ vence em ${fmtDateBr(addDaysIso(prazoDias))}</span>
                          </div>`
                        : ''
                    }
                  </div>`
                : ''
            }
          </div>

          <div class="fgrid2">
            <div class="field">
              <label>Desconto (%)</label>
              <input class="inp inp-sm" id="pdvDescInp" type="number" min="0" max="50" step="0.5" value="${S.pdvDescPct}" />
            </div>
            <div class="field">
              <label>Entrega</label>
              <select class="inp inp-sm" id="pdvEntregaSel">
                ${['Retira no balcão', 'Rota de entrega', 'Entrega local']
                  .map((e) => `<option value="${esc(e)}" ${S.pdvEntrega === e ? 'selected' : ''}>${esc(e)}</option>`)
                  .join('')}
              </select>
            </div>
          </div>

          ${
            needsOverride
              ? `<div class="guard">
                  <strong>Trava de segurança ativa:</strong>
                  ${descBlocked ? `Desconto (${descPct}%) acima do permitido (${maxDesc}%). ` : ''}
                  ${creditBlocked ? 'Cliente sem limite disponível, bloqueado ou com título vencido.' : ''}
                  <div style="margin-top:6px">
                    ${
                      S.pdvOverrideBy
                        ? `<span class="bdg b-g">Liberado por ${esc(S.pdvOverrideBy)}</span>`
                        : `<button type="button" class="btn bs bsm" id="btnLiberarDono">Liberar como Dono (${esc(S.perfil?.nome || 'Gestor')})</button>`
                    }
                  </div>
                </div>`
              : ''
          }

          <div style="border-top:1px solid var(--bd);padding-top:9px;display:flex;justify-content:space-between;align-items:baseline">
            <span class="klbl">Total do pedido</span>
            <span style="font-family:var(--disp);font-size:21px;font-weight:800;color:var(--red)">${fmtMoney(total)}</span>
          </div>

          <button type="button" class="btn bp bblock" id="btnFecharVenda" style="padding:11px;font-size:13px" ${!S.pdvCart.length || S.pdvBusy ? 'disabled' : ''}>
            ${S.pdvBusy ? 'Gravando pedido...' : '3. Fechar venda + Imprimir ½ A4 / WhatsApp'}
          </button>
        </div>
      </div>`;
  }

  function renderClientDetail(cli) {
    const sem = getSemaforo(cli);
    const lim = Number(cli.limite_credito || 0);
    const usado = Number(cli.valor_usado || 0);
    const disp = Math.max(0, lim - usado);

    const vendasCli = S.vendas.filter((v) => v.cliente_ref_id === cli.id);
    const abertasCli = vendasCli.filter((v) => v.status === 'Em aberto');
    const pagsCli = S.pagamentos.filter((p) => p.cliente_ref_id === cli.id);

    const phoneDigits = onlyDigits(cli.whatsapp || cli.telefone || '');
    const cobrancaTxt = `Olá ${cli.nome}, aqui é da CN Variedades! Passando para lembrar do saldo em aberto de ${fmtMoney(usado)}. Se precisar de segunda via ou chave Pix, é só avisar!`;
    const waCobranca = phoneDigits
      ? `https://wa.me/55${phoneDigits.replace(/^55/, '')}?text=${encodeURIComponent(cobrancaTxt)}`
      : `https://wa.me/?text=${encodeURIComponent(cobrancaTxt)}`;

    let tabBody = '';
    if (S.cliSubTab === 'compras') {
      tabBody = vendasCli.length
        ? vendasCli
            .map((v) => {
              const its = S.vendaItensByVenda[v.id] || [];
              return `
                <div class="lrow">
                  <div>
                    <div style="font-weight:700">${esc(v.numero_pedido)} · ${fmtDateTimeBr(v.fechada_em)}</div>
                    <div class="csub">${esc(v.forma_pagamento)}${v.prazo_dias > 0 ? ' · ' + v.prazo_dias + ' dias (venc. ' + fmtDateBr(v.data_vencimento) + ')' : ''} · ${its.length} ${its.length === 1 ? 'item' : 'itens'}</div>
                    ${its.length ? `<div class="csub">${its.map((i) => `${i.qtd}x ${esc(i.produto_nome)}`).join(', ')}</div>` : ''}
                  </div>
                  <div class="fbar">
                    <span class="bdg ${v.status === 'Pago' ? 'b-g' : 'b-a'}">${esc(v.status)}</span>
                    <strong>${fmtMoney(v.total)}</strong>
                    <button class="btn bs bsm" data-receipt="${v.id}">½ A4 / PDF / WPP</button>
                    <button class="btn bg bsm" data-repeat-venda="${v.id}">Repetir</button>
                  </div>
                </div>`;
            })
            .join('')
        : '<div class="empty">Este cliente ainda não possui pedidos registrados.</div>';
    } else if (S.cliSubTab === 'pagamentos') {
      tabBody = pagsCli.length
        ? pagsCli
            .map(
              (p) => `
              <div class="lrow">
                <div>
                  <div style="font-weight:700">${esc(p.referencia || 'Pagamento recebido')}</div>
                  <div class="csub" style="margin-top:3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <span>${fmtDateBr(p.data_pagamento)} · ${esc(p.forma)}</span>
                    <span class="bank-pill">Banco: ${esc(p.banco_depositado)}</span>
                  </div>
                </div>
                <strong style="color:var(--g);font-size:14px">+ ${fmtMoney(p.valor)}</strong>
              </div>`
            )
            .join('')
        : '<div class="empty">Nenhum pagamento registrado para este cliente ainda.</div>';
    } else if (S.cliSubTab === 'aberto') {
      tabBody = abertasCli.length
        ? abertasCli
            .map(
              (v) => `
              <div class="lrow">
                <div>
                  <div style="font-weight:700">${esc(v.numero_pedido)} · Vence em ${fmtDateBr(v.data_vencimento)}</div>
                  <div class="csub">Compra em ${fmtDateBr(v.fechada_em)} · Prazo ${v.prazo_dias} dias</div>
                </div>
                <div class="fbar">
                  <strong>${fmtMoney(v.total)}</strong>
                  <button class="btn bwa bsm" data-pay-venda="${v.id}" data-pay-cli="${cli.id}">Dar baixa (escolher banco)</button>
                </div>
              </div>`
            )
            .join('')
        : '<div class="empty">Nenhuma nota em aberto para este cliente. Tudo em dia!</div>';
    } else {
      tabBody = `
        <form id="frmEditCli" style="display:flex;flex-direction:column;gap:10px">
          <div class="fgrid2">
            <div class="field"><label>Nome</label><input class="inp" id="ecNome" value="${esc(cli.nome)}" required /></div>
            <div class="field"><label>CPF / CNPJ</label><input class="inp" id="ecDoc" value="${esc(cli.cpf_cnpj || '')}" /></div>
          </div>
          <div class="fgrid3">
            <div class="field"><label>WhatsApp</label><input class="inp" id="ecWpp" value="${esc(cli.whatsapp || '')}" /></div>
            <div class="field"><label>Data nasc. / abertura</label><input class="inp" id="ecData" type="date" value="${esc(cli.data_nascimento || '')}" /></div>
            <div class="field"><label>Cidade</label><input class="inp" id="ecCidade" value="${esc(cli.cidade || '')}" /></div>
          </div>
          <div class="field"><label>Endereço</label><input class="inp" id="ecEnd" value="${esc(cli.endereco || '')}" /></div>
          <div class="fgrid3">
            <div class="field">
              <label>Prazo padrão (dias)</label>
              <input class="inp" id="ecPrazo" type="number" min="0" max="365" value="${Number(cli.prazo_padrao_dias || 30)}" />
            </div>
            <div class="field">
              <label>Limite de crédito (R$)</label>
              <input class="inp" id="ecLim" type="number" step="0.01" min="0" value="${Number(cli.limite_credito || 0)}" />
            </div>
            <div class="field">
              <label>Situação</label>
              <select class="inp" id="ecBloq">
                <option value="false" ${!cli.bloqueado ? 'selected' : ''}>Ativo / Liberado</option>
                <option value="true" ${cli.bloqueado ? 'selected' : ''}>Bloqueado para prazo</option>
              </select>
            </div>
          </div>
          <div class="fbar" style="justify-content:flex-end">
            <button type="submit" class="btn bp">Salvar alterações do cliente</button>
          </div>
        </form>`;
    }

    return `
      <div class="fbar" style="justify-content:space-between">
        <button class="btn bs" id="btnVoltarClientes">← Voltar para lista de clientes</button>
        <div class="fbar">
          <button class="btn bp" id="btnVenderParaCli" data-cid="${cli.id}">+ Vender para este cliente</button>
          <button class="btn bwa" id="btnPagAvulsoCli" data-cid="${cli.id}">Registrar pagamento</button>
          <a class="btn bs" href="${waCobranca}" target="_blank" rel="noopener">WhatsApp</a>
        </div>
      </div>

      <div class="card">
        <div class="chead">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h2 style="font-family:var(--disp);font-size:19px;font-weight:800">${esc(cli.nome)}</h2>
              <span class="bdg ${sem.bdg}">${esc(sem.label)}</span>
              <span class="bdg b-o">Prazo padrão: ${cli.prazo_padrao_dias || 0} dias</span>
            </div>
            <div class="csub" style="margin-top:3px">
              ${cli.cpf_cnpj ? esc(cli.cpf_cnpj) + ' · ' : ''}${esc(cli.cidade || 'GV')}${cli.rota ? ' · ' + esc(cli.rota) : ''}${cli.whatsapp ? ' · WPP ' + esc(cli.whatsapp) : ''}
            </div>
          </div>
        </div>

        <div class="kgrid">
          <div class="kcard">
            <div class="klbl">Limite de crédito</div>
            <div class="kval">${fmtMoney(lim)}</div>
          </div>
          <div class="kcard">
            <div class="klbl">Em aberto (usado)</div>
            <div class="kval" style="color:${usado > 0 ? 'var(--a)' : 'var(--txt)'}">${fmtMoney(usado)}</div>
          </div>
          <div class="kcard">
            <div class="klbl">Disponível agora</div>
            <div class="kval" style="color:var(--g)">${fmtMoney(disp)}</div>
          </div>
          <div class="kcard">
            <div class="klbl">Total de pedidos</div>
            <div class="kval">${vendasCli.length}</div>
            <div class="kmeta">${pagsCli.length} pagamentos registrados</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="chead">
          <div class="subtabs">
            <button class="${S.cliSubTab === 'compras' ? 'on' : ''}" data-cli-sub="compras">Últimas compras (${vendasCli.length})</button>
            <button class="${S.cliSubTab === 'pagamentos' ? 'on' : ''}" data-cli-sub="pagamentos">Últimos pagamentos e bancos (${pagsCli.length})</button>
            <button class="${S.cliSubTab === 'aberto' ? 'on' : ''}" data-cli-sub="aberto">Em aberto (${abertasCli.length})</button>
            <button class="${S.cliSubTab === 'cadastro' ? 'on' : ''}" data-cli-sub="cadastro">Cadastro</button>
          </div>
        </div>
        ${tabBody}
      </div>`;
  }

  function renderClientesListHtml() {
    const q = S.cliQuery.trim().toLowerCase();
    const qDigits = onlyDigits(q);
    const list = S.clientes.filter((c) => {
      if (!q) return true;
      return (
        c.nome.toLowerCase().includes(q) ||
        (c.razao_social || '').toLowerCase().includes(q) ||
        (c.cpf_cnpj || '').toLowerCase().includes(q) ||
        (qDigits && onlyDigits(c.cpf_cnpj || '').includes(qDigits)) ||
        (c.cidade || '').toLowerCase().includes(q) ||
        (c.whatsapp || '').toLowerCase().includes(q)
      );
    });

    return list.length
      ? list
          .map((c) => {
            const sem = getSemaforo(c);
            const lim = Number(c.limite_credito || 0);
            const usado = Number(c.valor_usado || 0);
            const pct = lim > 0 ? Math.min(100, Math.round((usado / lim) * 100)) : 0;
            const fillCol = pct >= 85 || c.valor_vencido > 0 ? 'var(--red)' : pct >= 60 ? 'var(--a)' : 'var(--g)';
            return `
              <div class="crow" data-open-cli="${c.id}">
                <div style="flex:1;min-width:180px">
                  <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                    <strong>${esc(c.nome)}</strong>
                    <span class="bdg ${sem.bdg}">${esc(sem.label)}</span>
                    <span class="bdg b-n">Prazo ${c.prazo_padrao_dias || 0}d</span>
                  </div>
                  <div class="csub">${c.cpf_cnpj ? esc(c.cpf_cnpj) + ' · ' : ''}${esc(c.cidade || '')}${c.rota ? ' · ' + esc(c.rota) : ''}</div>
                  ${
                    lim > 0
                      ? `<div class="track" style="max-width:260px"><div class="fill" style="width:${pct}%;background:${fillCol}"></div></div>`
                      : ''
                  }
                </div>
                <div style="text-align:right">
                  <div style="font-weight:700">${fmtMoney(usado)} <span class="csub">/ ${fmtMoney(lim)}</span></div>
                  <div class="csub">Abrir detalhes →</div>
                </div>
              </div>`;
          })
          .join('')
      : '<div class="empty">Nenhum cliente encontrado.</div>';
  }

  function renderClientes() {
    if (S.selectedClientId) {
      const cli = S.clientes.find((c) => c.id === S.selectedClientId);
      if (cli) return renderClientDetail(cli);
      S.selectedClientId = null;
    }

    return `
      <div class="card">
        <div class="chead">
          <div>
            <div class="ctitle">Carteira de clientes (${S.clientes.length})</div>
            <div class="csub">Toque em um cliente para abrir a área completa (compras, pagamentos por banco e notas em aberto)</div>
          </div>
          <button class="btn bp" id="btnCliNovo">+ Novo cliente (CPF / CNPJ)</button>
        </div>
        <div class="fbar" style="margin-bottom:12px">
          <input class="inp" id="cliSearch" type="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Buscar por nome, CPF/CNPJ, cidade ou WhatsApp..." value="${esc(S.cliQuery)}" />
        </div>
        <div id="cliListWrap">
          ${renderClientesListHtml()}
        </div>
      </div>`;
  }

  function getFilteredProdutos() {
    const q = S.prodQuery.trim().toLowerCase();
    return S.produtos.filter((p) => {
      if (S.prodCat !== 'TODOS' && p.categoria_nome !== S.prodCat) return false;
      if (S.prodFilter === 'CONFERIR' && !(p.conferir_obs || '').trim()) return false;
      if (S.prodFilter === 'BAIXO' && Number(p.estoque) > Number(p.estoque_minimo || 5)) return false;
      if (S.prodFilter === 'ZERADO' && Number(p.estoque) !== 0) return false;
      if (!q) return true;
      return (
        p.nome.toLowerCase().includes(q) ||
        p.codigo.toLowerCase().includes(q) ||
        p.categoria_nome.toLowerCase().includes(q)
      );
    });
  }

  function renderProdutosGridHtml(list) {
    const cards = list.length
      ? list
          .slice(0, 120)
          .map(
            (p) => `
          <div class="pcard" data-edit-prod="${p.id}">
            <div class="pimg">
              <img src="${esc(p.foto_url)}" loading="lazy" alt="" />
              <span class="ptag">${esc(p.codigo)}</span>
              <span class="pst">
                ${
                  Number(p.estoque) === 0
                    ? '<span class="bdg b-r">Zerado</span>'
                    : p.conferir_obs
                    ? '<span class="bdg b-a">Conferir</span>'
                    : `<span class="bdg b-g">${fmtInt(p.estoque)}</span>`
                }
              </span>
            </div>
            <div class="pbody">
              <div class="pcat">${esc(p.categoria_nome)}</div>
              <div class="pname">${esc(p.nome)}</div>
              <div class="pprice">${fmtMoney(p.preco)}</div>
              <div class="csub">Mín. ${fmtMoney(p.preco_minimo || p.preco * 0.9)} · ${p.qtd_embalagem} ${esc(p.unidade || 'UN')}</div>
            </div>
          </div>`
          )
          .join('')
      : '<div class="empty" style="grid-column:1/-1">Nenhum produto encontrado nesse filtro.</div>';

    return `
      <div class="pgrid">${cards}</div>
      ${
        list.length > 120
          ? `<p class="csub" style="margin-top:10px;text-align:center">Mostrando os primeiros 120 de ${list.length} itens. Use a busca ou escolha uma categoria para refinar.</p>`
          : ''
      }`;
  }

  function renderProdutos() {
    const aConferirCount = S.produtos.filter((p) => (p.conferir_obs || '').trim().length > 0).length;
    const baixoCount = S.produtos.filter((p) => Number(p.estoque) <= Number(p.estoque_minimo || 5)).length;
    const list = getFilteredProdutos();

    return `
      <div class="card">
        <div class="chead">
          <div>
            <div class="ctitle" id="prodCountLbl">Produtos e Estoque (${fmtInt(list.length)} exibidos de ${fmtInt(S.produtos.length)})</div>
            <div class="csub">Fotos e preços reais importados do catálogo · Clique em qualquer item para editar</div>
          </div>
          <button class="btn bp" id="btnNovoProd">+ Novo produto</button>
        </div>

        <div class="fbar" style="margin-bottom:9px">
          <input class="inp" id="prodSearch" type="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Buscar produto por nome ou código..." value="${esc(S.prodQuery)}" style="flex:1;min-width:200px" />
          <div class="subtabs">
            <button class="${S.prodFilter === 'TODOS' ? 'on' : ''}" data-prod-f="TODOS">Todos (${S.produtos.length})</button>
            <button class="${S.prodFilter === 'CONFERIR' ? 'on' : ''}" data-prod-f="CONFERIR">A conferir (${aConferirCount})</button>
            <button class="${S.prodFilter === 'BAIXO' ? 'on' : ''}" data-prod-f="BAIXO">Estoque baixo (${baixoCount})</button>
          </div>
        </div>

        <div class="chips" style="margin-bottom:12px">
          <button class="chip ${S.prodCat === 'TODOS' ? 'on' : ''}" data-prod-cat="TODOS">Todas (${S.categorias.length})</button>
          ${S.categorias
            .map(
              (c) =>
                `<button class="chip ${S.prodCat === c.nome ? 'on' : ''}" data-prod-cat="${esc(c.nome)}">${esc(c.nome)}</button>`
            )
            .join('')}
        </div>

        <div id="prodListWrap">
          ${renderProdutosGridHtml(list)}
        </div>
      </div>`;
  }

  function renderFin() {
    const abertas = S.vendas.filter((v) => v.status === 'Em aberto');
    const totalReceber = abertas.reduce((s, v) => s + Number(v.total || 0), 0);
    const totalPags = S.pagamentos.reduce((s, p) => s + Number(p.valor || 0), 0);
    const totalPagarAberto = S.contasPagar
      .filter((c) => c.status !== 'Paga')
      .reduce((s, c) => s + Number(c.valor || 0), 0);

    // Group payments by bank
    const porBanco = {};
    for (const p of S.pagamentos) {
      const b = p.banco_depositado || 'Não informado';
      if (!porBanco[b]) porBanco[b] = { total: 0, qtd: 0 };
      porBanco[b].total += Number(p.valor || 0);
      porBanco[b].qtd += 1;
    }

    let body = '';
    if (S.finSubTab === 'receber') {
      body = abertas.length
        ? abertas
            .map(
              (v) => `
              <div class="lrow">
                <div>
                  <div style="font-weight:700">${esc(v.numero_pedido)} · ${esc(v.cliente_nome)}</div>
                  <div class="csub">Prazo ${v.prazo_dias}d · Vencimento: <strong>${fmtDateBr(v.data_vencimento)}</strong></div>
                </div>
                <div class="fbar">
                  <strong>${fmtMoney(v.total)}</strong>
                  <button class="btn bwa bsm" data-pay-venda="${v.id}" data-pay-cli="${v.cliente_ref_id || ''}">Dar baixa (banco)</button>
                  <button class="btn bs bsm" data-receipt="${v.id}">½ A4</button>
                </div>
              </div>`
            )
            .join('')
        : '<div class="empty">Nenhuma nota a receber em aberto no momento.</div>';
    } else if (S.finSubTab === 'bancos') {
      const entries = Object.entries(porBanco).sort((a, b) => b[1].total - a[1].total);
      body = `
        ${
          entries.length
            ? entries
                .map(
                  ([banco, info]) => `
                <div class="lrow">
                  <div>
                    <span class="bank-pill">${esc(banco)}</span>
                    <div class="csub" style="margin-top:3px">${info.qtd} ${info.qtd === 1 ? 'depósito registrado' : 'depósitos registrados'}</div>
                  </div>
                  <strong style="color:var(--g);font-size:15px">${fmtMoney(info.total)}</strong>
                </div>`
                )
                .join('')
            : '<div class="empty">Nenhum depósito bancário registrado ainda. Quando você der baixa em uma venda a prazo, o banco aparece aqui.</div>'
        }`;
    } else {
      body = `
        <div class="fbar" style="justify-content:flex-end;margin-bottom:10px">
          <button class="btn bp bsm" id="btnNovaCp">+ Nova conta a pagar</button>
        </div>
        ${
          S.contasPagar.length
            ? S.contasPagar
                .map(
                  (c) => `
                <div class="lrow">
                  <div>
                    <div style="font-weight:700">${esc(c.fornecedor)} · <span class="bdg b-n">${esc(c.categoria)}</span></div>
                    <div class="csub">${esc(c.descricao || '')} · Venc.: ${fmtDateBr(c.vencimento)}</div>
                  </div>
                  <div class="fbar">
                    <span class="bdg ${c.status === 'Paga' ? 'b-g' : 'b-a'}">${esc(c.status)}</span>
                    <strong>${fmtMoney(c.valor)}</strong>
                    ${c.status !== 'Paga' ? `<button class="btn bs bsm" data-pagar-cp="${c.id}">Marcar paga</button>` : ''}
                  </div>
                </div>`
                )
                .join('')
            : '<div class="empty">Nenhuma conta a pagar lançada ainda.</div>'
        }`;
    }

    return `
      <div class="kgrid">
        <div class="kcard">
          <div class="klbl">A receber (A prazo)</div>
          <div class="kval" style="color:var(--a)">${fmtMoney(totalReceber)}</div>
          <div class="kmeta">${abertas.length} notas abertas</div>
        </div>
        <div class="kcard">
          <div class="klbl">Recebido nos bancos</div>
          <div class="kval" style="color:var(--g)">${fmtMoney(totalPags)}</div>
          <div class="kmeta">${Object.keys(porBanco).length} bancos com entradas</div>
        </div>
        <div class="kcard">
          <div class="klbl">Contas a pagar</div>
          <div class="kval" style="color:var(--red)">${fmtMoney(totalPagarAberto)}</div>
          <div class="kmeta">${S.contasPagar.filter((c) => c.status !== 'Paga').length} pendentes</div>
        </div>
        <div class="kcard">
          <div class="klbl">Saldo projetado</div>
          <div class="kval">${fmtMoney(totalPags + totalReceber - totalPagarAberto)}</div>
          <div class="kmeta">Recebido + a receber − a pagar</div>
        </div>
      </div>

      <div class="card">
        <div class="chead">
          <div class="subtabs">
            <button class="${S.finSubTab === 'receber' ? 'on' : ''}" data-fin-sub="receber">A receber (${abertas.length})</button>
            <button class="${S.finSubTab === 'bancos' ? 'on' : ''}" data-fin-sub="bancos">Entradas por banco</button>
            <button class="${S.finSubTab === 'pagar' ? 'on' : ''}" data-fin-sub="pagar">Contas a pagar (${S.contasPagar.length})</button>
          </div>
        </div>
        ${body}
      </div>`;
  }

  function renderRotas() {
    return `
      <div class="card">
        <div class="chead">
          <div>
            <div class="ctitle">Rotas regionais de entrega (${S.rotas.length})</div>
            <div class="csub">Cidades atendidas, dia da semana e pedido mínimo</div>
          </div>
        </div>
        <div class="geq">
          ${S.rotas
            .map((r) => {
              const clisRota = S.clientes.filter((c) => c.rota === r.nome);
              return `
                <div class="card" style="background:#FAF7F6">
                  <div class="chead">
                    <div class="ctitle">${esc(r.nome)}</div>
                    <span class="bdg b-o">${esc(r.dia_semana)}</span>
                  </div>
                  <div class="csub" style="margin-bottom:8px">Cidades: <strong>${esc((r.cidades || []).join(', '))}</strong></div>
                  <div class="fbar" style="justify-content:space-between">
                    <span class="bdg b-n">Mínimo: ${fmtMoney(r.pedido_minimo)}</span>
                    <span class="bdg b-b">${clisRota.length} clientes vinculados</span>
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      </div>`;
  }

  function renderWpp() {
    const vendasHoje = S.vendas.filter((v) => isToday(v.fechada_em));
    const totalHoje = vendasHoje.reduce((s, v) => s + Number(v.total || 0), 0);
    const totalAberto = S.vendas
      .filter((v) => v.status === 'Em aberto')
      .reduce((s, v) => s + Number(v.total || 0), 0);
    const zerados = S.produtos.filter((p) => Number(p.estoque) === 0).length;

    const resumoTxt = [
      `*CN VARIEDADES · RESUMO DO DIA (${fmtDateBr(todayIso())})*`,
      `Vendas hoje: ${vendasHoje.length} pedidos · *${fmtMoney(totalHoje)}*`,
      `Notas em aberto (A prazo): *${fmtMoney(totalAberto)}*`,
      `Produtos cadastrados: ${S.produtos.length} (${zerados} zerados)`,
      `Painel conectado ao banco tino-painel.`,
    ].join('\n');

    return `
      <div class="g2">
        <div class="card">
          <div class="chead">
            <div>
              <div class="ctitle">Automações do WhatsApp</div>
              <div class="csub">Configurações salvas no banco · Ative quando conectar o WhatsApp Business</div>
            </div>
          </div>
          ${S.automacoes
            .map(
              (a) => `
              <div class="lrow">
                <div style="flex:1">
                  <div style="font-weight:700">${esc(a.titulo)}</div>
                  <div class="csub">${esc(a.descricao)}</div>
                </div>
                <button type="button" class="tog ${a.ativo ? 'on' : ''}" data-tog-auto="${a.id}" aria-label="${esc(a.titulo)}"></button>
              </div>`
            )
            .join('')}
        </div>

        <div class="card">
          <div class="chead">
            <div>
              <div class="ctitle">Prévia do Resumo das 18h</div>
              <div class="csub">Calculado agora com os números reais do banco</div>
            </div>
            <a class="btn bwa bsm" href="https://wa.me/?text=${encodeURIComponent(resumoTxt)}" target="_blank" rel="noopener">Enviar agora</a>
          </div>
          <div class="wabub">${esc(resumoTxt)}</div>
        </div>
      </div>`;
  }

  // ---------- Main Shell Render ----------
  const NAV_ITEMS = [
    { id: 'dash', label: 'Visão Geral', title: 'Painel CN Variedades', sub: 'Resumo em tempo real da operação' },
    { id: 'pdv', label: 'Vender (PDV)', title: 'Vender em 3 toques', sub: 'Prazo 30/45/60/customizado, baixa de estoque e ½ A4' },
    { id: 'clientes', label: 'Clientes', title: 'Clientes e Crédito', sub: 'Área completa do cliente, compras, bancos e cadastro CPF/CNPJ' },
    { id: 'produtos', label: 'Produtos', title: 'Produtos e Estoque', sub: '311 itens reais sincronizados do catálogo' },
    { id: 'fin', label: 'Financeiro', title: 'Financeiro e Bancos', sub: 'Contas a receber, depósitos por banco e contas a pagar' },
    { id: 'rotas', label: 'Rotas', title: 'Rotas de Entrega', sub: 'Entregas regionais do Vale do Rio Doce' },
    { id: 'wpp', label: 'WhatsApp', title: 'WhatsApp e Automações', sub: 'Resumo diário das 18h e avisos automáticos' },
  ];

  function renderApp() {
    const cur = NAV_ITEMS.find((n) => n.id === S.tab) || NAV_ITEMS[0];
    let viewHtml = '';
    if (S.loading) {
      viewHtml = '<div class="card" style="text-align:center;padding:40px"><div class="boot-spinner" style="margin:0 auto 10px"></div>Carregando dados do banco...</div>';
    } else if (S.tab === 'dash') viewHtml = renderDash();
    else if (S.tab === 'pdv') viewHtml = renderPdv();
    else if (S.tab === 'clientes') viewHtml = renderClientes();
    else if (S.tab === 'produtos') viewHtml = renderProdutos();
    else if (S.tab === 'fin') viewHtml = renderFin();
    else if (S.tab === 'rotas') viewHtml = renderRotas();
    else if (S.tab === 'wpp') viewHtml = renderWpp();

    const empOptions = `
      <option value="ALL" ${S.empresaFilter === 'ALL' ? 'selected' : ''}>Todas as empresas (${S.empresas.length})</option>
      ${S.empresas
        .map(
          (e) =>
            `<option value="${e.id}" ${S.empresaFilter === e.id ? 'selected' : ''}>${esc(e.nome_fantasia)}</option>`
        )
        .join('')}`;

    return `
      <div class="shell">
        <aside class="side">
          <div class="lights">
            <div class="dots"><span class="dr"></span><span class="dy"></span><span class="dg"></span></div>
            <span class="bdg b-o">AO VIVO</span>
          </div>
          <div class="bcard">
            <img src="${LOGO_URL}" alt="CN Variedades" />
            <div>
              <div class="bcard-title">CN Variedades</div>
              <div class="bcard-sub">Painel de Gestão</div>
            </div>
          </div>

          <div>
            <div class="ngrp">Operação</div>
            <div class="nlist">
              ${NAV_ITEMS.slice(0, 4)
                .map(
                  (n) => `
                  <button class="nitem ${S.tab === n.id ? 'on' : ''}" data-go-tab="${n.id}">
                    <span class="nleft">${ICONS[n.id]}<span>${n.label}</span></span>
                    ${n.id === 'produtos' ? `<span class="nbadge">${S.produtos.length}</span>` : ''}
                    ${n.id === 'pdv' && S.pdvCart.length ? `<span class="nbadge">${S.pdvCart.length}</span>` : ''}
                  </button>`
                )
                .join('')}
            </div>
          </div>

          <div>
            <div class="ngrp">Gestão</div>
            <div class="nlist">
              ${NAV_ITEMS.slice(4)
                .map(
                  (n) => `
                  <button class="nitem ${S.tab === n.id ? 'on' : ''}" data-go-tab="${n.id}">
                    <span class="nleft">${ICONS[n.id]}<span>${n.label}</span></span>
                  </button>`
                )
                .join('')}
            </div>
          </div>

          <div class="sfoot">
            <div><span class="sdot"></span><strong>${esc(S.perfil?.nome || 'Usuário')}</strong> (${esc(S.perfil?.papel || 'equipe')})</div>
            <div style="font-size:10px;word-break:break-all">${esc(S.session?.user?.email || '')}</div>
            <button class="btn bs bsm bblock" id="btnLogout">Sair da conta</button>
          </div>
        </aside>

        <div class="main">
          <!-- Desktop macOS Topbar -->
          <header class="tbar">
            <div>
              <h1>${cur.title}</h1>
              <div class="sub">${cur.sub}</div>
            </div>
            <div class="tact">
              <select class="sel" id="selEmpresa">${empOptions}</select>
              <button class="btn bs" id="btnSync">Atualizar</button>
              <button class="btn bp" data-go-tab="pdv">+ Nova venda</button>
            </div>
          </header>

          <!-- Mobile iOS Header -->
          <header class="ios-top">
            <div style="display:flex;align-items:center;gap:8px">
              <img src="${LOGO_URL}" alt="CN" style="height:24px;object-fit:contain" />
              <h1>${cur.label}</h1>
            </div>
            <div class="fbar">
              <button class="btn bs bsm" id="btnSyncMob">↻</button>
              <button class="btn bs bsm" id="btnLogoutMob">Sair</button>
            </div>
          </header>

          <main class="cont">${viewHtml}</main>
        </div>

        <!-- Mobile iOS Bottom Tab Bar -->
        <nav class="ios-tabs" aria-label="Navegação principal">
          ${['dash', 'pdv', 'clientes', 'produtos', 'fin']
            .map((id) => {
              const item = NAV_ITEMS.find((n) => n.id === id);
              return `
                <button class="itab ${S.tab === id ? 'on' : ''}" data-go-tab="${id}">
                  ${ICONS[id]}
                  <span>${item.label.replace(' (PDV)', '')}</span>
                </button>`;
            })
            .join('')}
        </nav>
      </div>`;
  }

  // ---------- Render & Event Binding ----------
  function render(focusInfo = null) {
    const root = $('#app');
    if (!S.session) {
      root.innerHTML = renderAuth();
      bindAuthEvents();
      return;
    }
    root.innerHTML = renderApp();
    bindAppEvents();

    if (focusInfo && focusInfo.id) {
      const el = document.getElementById(focusInfo.id);
      if (el) {
        el.focus();
        if (typeof el.setSelectionRange === 'function' && typeof focusInfo.pos === 'number') {
          el.setSelectionRange(focusInfo.pos, focusInfo.pos);
        }
      }
    }
  }

  function bindAuthEvents() {
    document.querySelectorAll('[data-auth-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        S.authMode = b.dataset.authMode;
        S.authMsg = null;
        render();
      });
    });

    $('#frmAuth')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnAuthSubmit');
      btn.disabled = true;
      btn.textContent = 'Aguarde...';
      S.authMsg = null;

      const email = $('#auEmail').value.trim();
      const password = $('#auPass').value;
      const nome = $('#auNome')?.value.trim() || '';

      try {
        if (S.authMode === 'login') {
          const { error } = await sb.auth.signInWithPassword({ email, password });
          if (error) throw error;
        } else {
          const { data, error } = await sb.auth.signUp({
            email,
            password,
            options: { data: { nome } },
          });
          if (error) throw error;
          if (!data.session) {
            S.authMsg = {
              kind: 'ok',
              text: 'Conta criada! Confira seu e-mail para confirmar o cadastro e depois clique em Entrar.',
            };
            S.authMode = 'login';
            render();
            return;
          }
        }
      } catch (err) {
        let msg = err.message || 'Erro na autenticação.';
        if (msg.includes('Invalid login')) msg = 'E-mail ou senha incorretos.';
        else if (msg.includes('Email not confirmed')) msg = 'Confirme o link enviado no seu e-mail antes de entrar.';
        S.authMsg = { kind: 'err', text: msg };
        render();
      }
    });
  }

  function bindAppEvents() {
    document.querySelectorAll('[data-go-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        S.tab = el.dataset.goTab;
        if (S.tab !== 'clientes') S.selectedClientId = null;
        render();
      });
    });

    $('#selEmpresa')?.addEventListener('change', (e) => {
      S.empresaFilter = e.target.value;
      render();
    });

    const doSync = () => {
      toast('Sincronizando com o banco...');
      loadAllData();
    };
    $('#btnSync')?.addEventListener('click', doSync);
    $('#btnSyncMob')?.addEventListener('click', doSync);

    const doLogout = async () => {
      await sb.auth.signOut();
      toast('Você saiu da conta.');
    };
    $('#btnLogout')?.addEventListener('click', doLogout);
    $('#btnLogoutMob')?.addEventListener('click', doLogout);

    // Dashboard shortcuts
    $('#btnDashNovoCli')?.addEventListener('click', () =>
      openNewClientModal((c) => {
        S.tab = 'clientes';
        S.selectedClientId = c.id;
        render();
      })
    );
    $('#btnDashConferir')?.addEventListener('click', () => {
      S.tab = 'produtos';
      S.prodFilter = 'CONFERIR';
      render();
    });
    $('#btnDashVerBaixo')?.addEventListener('click', () => {
      S.tab = 'produtos';
      S.prodFilter = 'BAIXO';
      render();
    });

    // Receipt modals
    document.querySelectorAll('[data-receipt]').forEach((b) => {
      b.addEventListener('click', () => openReceiptModal(b.dataset.receipt));
    });

    // PDV bindings
    document.querySelectorAll('[data-pdv-emp]').forEach((b) => {
      b.addEventListener('click', () => {
        S.pdvEmpresaId = b.dataset.pdvEmp;
        S.pdvOverrideBy = '';
        const emp = getEmpresaPdv();
        if (isFariasEmpresa(emp)) {
          S.pdvForma = 'Cartão de Crédito';
          const balcao = S.clientes.find((c) => c.nome.toLowerCase().includes('consumidor final'));
          if (balcao) S.pdvClientId = balcao.id;
        } else {
          S.pdvForma = 'A prazo';
        }
        render();
      });
    });
    const bindPdvProductCards = (root = document) => {
      root.querySelectorAll('[data-add-cart]').forEach((el) => {
        el.addEventListener('click', () => {
          if (isFariasEmpresa(getEmpresaPdv())) addToCart(el.dataset.addCart, 1);
          else openAddQtyModal(el.dataset.addCart);
        });
      });
    };

    const bindPdvCliItems = (root = document) => {
      root.querySelectorAll('[data-pick-pdv-cli]').forEach((b) => {
        b.addEventListener('click', () => {
          S.pdvClientId = b.dataset.pickPdvCli;
          S.pdvCliQuery = '';
          S.pdvCliOpen = false;
          S.pdvOverrideBy = '';
          const cli = S.clientes.find((c) => c.id === S.pdvClientId);
          if (cli && cli.prazo_padrao_dias > 0) {
            if ([30, 45, 60].includes(Number(cli.prazo_padrao_dias))) {
              S.pdvPrazoMode = String(cli.prazo_padrao_dias);
            } else {
              S.pdvPrazoMode = 'custom';
              S.pdvPrazoCustom = Number(cli.prazo_padrao_dias);
            }
          }
          render();
        });
      });
    };

    $('#pdvSearch')?.addEventListener('input', (e) => {
      S.pdvQuery = e.target.value;
      const wrap = $('#pdvListWrap');
      if (wrap) {
        wrap.innerHTML = renderPdvProductsHtml();
        bindPdvProductCards(wrap);
      }
    });
    $('#pdvSearch')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const q = S.pdvQuery.trim().toLowerCase();
      if (!q) return;
      e.preventDefault();
      const exact = S.produtos.find((p) => p.codigo.toLowerCase() === q);
      const first =
        exact ||
        S.produtos.find(
          (p) =>
            (S.pdvCat === 'TODOS' || p.categoria_nome === S.pdvCat) &&
            (p.nome.toLowerCase().includes(q) || p.codigo.toLowerCase().includes(q))
        );
      if (first) openAddQtyModal(first.codigo);
    });
    document.querySelectorAll('[data-pdv-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        S.pdvCat = b.dataset.pdvCat;
        render();
      });
    });
    bindPdvProductCards(document);
    bindPdvCliItems(document);
    $('#pdvCliSearch')?.addEventListener('focus', () => {
      const box = $('#pdvCliResults');
      if (box && box.style.display === 'none') {
        S.pdvCliOpen = true;
        box.style.display = 'flex';
        box.innerHTML = renderPdvCliResultsHtml();
        bindPdvCliItems(box);
        const btn = $('#btnTogglePdvCli');
        if (btn) btn.textContent = 'Fechar';
      }
    });
    $('#pdvCliSearch')?.addEventListener('input', (e) => {
      S.pdvCliQuery = e.target.value;
      S.pdvCliOpen = true;
      const box = $('#pdvCliResults');
      if (box) {
        box.style.display = 'flex';
        box.innerHTML = renderPdvCliResultsHtml();
        bindPdvCliItems(box);
      }
      const btn = $('#btnTogglePdvCli');
      if (btn) btn.textContent = 'Fechar';
    });
    $('#btnTogglePdvCli')?.addEventListener('click', () => {
      S.pdvCliOpen = !S.pdvCliOpen;
      const box = $('#pdvCliResults');
      if (box) {
        box.style.display = S.pdvCliOpen ? 'flex' : 'none';
        if (S.pdvCliOpen) {
          box.innerHTML = renderPdvCliResultsHtml();
          bindPdvCliItems(box);
        }
      }
      const btn = $('#btnTogglePdvCli');
      if (btn) btn.textContent = S.pdvCliOpen ? 'Fechar' : 'Lista';
    });
    document.querySelectorAll('[data-qty-edit]').forEach((b) => {
      b.addEventListener('click', () => openAddQtyModal(b.dataset.qtyEdit, { editMode: true }));
    });
    document.querySelectorAll('[data-qty-inc]').forEach((b) => {
      b.addEventListener('click', () => changeCartQty(b.dataset.qtyInc, 1));
    });
    document.querySelectorAll('[data-qty-dec]').forEach((b) => {
      b.addEventListener('click', () => changeCartQty(b.dataset.qtyDec, -1));
    });
    $('#btnPdvNovoCli')?.addEventListener('click', () =>
      openNewClientModal((c) => {
        S.pdvClientId = c.id;
        render();
      })
    );
    document.querySelectorAll('[data-pdv-forma]').forEach((b) => {
      b.addEventListener('click', () => {
        S.pdvForma = b.dataset.pdvForma;
        S.pdvOverrideBy = '';
        render();
      });
    });
    document.querySelectorAll('[data-prazo-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        S.pdvPrazoMode = b.dataset.prazoMode;
        render();
      });
    });
    $('#pdvPrazoCustomInp')?.addEventListener('input', (e) => {
      S.pdvPrazoCustom = Math.max(1, parseInt(e.target.value, 10) || 1);
      render({ id: 'pdvPrazoCustomInp', pos: e.target.selectionStart });
    });
    $('#pdvDescInp')?.addEventListener('input', (e) => {
      S.pdvDescPct = Math.max(0, parseFloat(e.target.value) || 0);
      S.pdvOverrideBy = '';
      render({ id: 'pdvDescInp', pos: e.target.selectionStart });
    });
    $('#pdvEntregaSel')?.addEventListener('change', (e) => {
      S.pdvEntrega = e.target.value;
    });
    $('#btnLiberarDono')?.addEventListener('click', () => {
      S.pdvOverrideBy = S.perfil?.email || S.perfil?.nome || 'Gestor CN';
      toast('Venda liberada e registrada na auditoria.');
      render();
    });
    $('#btnFecharVenda')?.addEventListener('click', fecharVenda);

    // Clients bindings (partial DOM update so mobile keyboard never closes)
    const bindClientRows = (root = document) => {
      root.querySelectorAll('[data-open-cli]').forEach((el) => {
        el.addEventListener('click', () => {
          S.selectedClientId = el.dataset.openCli;
          S.cliSubTab = 'compras';
          render();
        });
      });
    };
    bindClientRows(document);
    $('#cliSearch')?.addEventListener('input', (e) => {
      S.cliQuery = e.target.value;
      const wrap = $('#cliListWrap');
      if (wrap) {
        wrap.innerHTML = renderClientesListHtml();
        bindClientRows(wrap);
      }
    });
    $('#btnCliNovo')?.addEventListener('click', () =>
      openNewClientModal((c) => {
        S.selectedClientId = c.id;
        render();
      })
    );
    $('#btnVoltarClientes')?.addEventListener('click', () => {
      S.selectedClientId = null;
      render();
    });
    document.querySelectorAll('[data-cli-sub]').forEach((b) => {
      b.addEventListener('click', () => {
        S.cliSubTab = b.dataset.cliSub;
        render();
      });
    });
    $('#btnVenderParaCli')?.addEventListener('click', (e) => {
      S.pdvClientId = e.currentTarget.dataset.cid;
      S.tab = 'pdv';
      render();
    });
    $('#btnPagAvulsoCli')?.addEventListener('click', (e) => {
      openPaymentModal({ clienteId: e.currentTarget.dataset.cid });
    });
    document.querySelectorAll('[data-pay-venda]').forEach((b) => {
      b.addEventListener('click', () => {
        const venda = S.vendas.find((v) => v.id === b.dataset.payVenda);
        openPaymentModal({ clienteId: b.dataset.payCli || venda?.cliente_ref_id, venda });
      });
    });
    document.querySelectorAll('[data-repeat-venda]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = S.vendas.find((x) => x.id === b.dataset.repeatVenda);
        const its = S.vendaItensByVenda[b.dataset.repeatVenda] || [];
        S.pdvCart = [];
        for (const it of its) {
          const p = S.produtos.find((x) => x.codigo === it.produto_codigo);
          if (p) {
            S.pdvCart.push({
              codigo: p.codigo,
              nome: p.nome,
              preco: Number(p.preco),
              preco_minimo: Number(p.preco_minimo || p.preco * 0.9),
              desc_max_pct: Number(p.desc_max_pct ?? 10),
              qtd: Number(it.qtd),
              foto_url: p.foto_url,
            });
          }
        }
        if (v?.cliente_ref_id) S.pdvClientId = v.cliente_ref_id;
        S.tab = 'pdv';
        toast('Itens carregados no PDV!');
        render();
      });
    });
    $('#frmEditCli')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cli = S.clientes.find((c) => c.id === S.selectedClientId);
      if (!cli) return;
      const { error } = await sb
        .from('clientes')
        .update({
          nome: $('#ecNome').value.trim(),
          cpf_cnpj: $('#ecDoc').value.trim(),
          whatsapp: $('#ecWpp').value.trim(),
          data_nascimento: $('#ecData').value || '',
          cidade: $('#ecCidade').value.trim(),
          endereco: $('#ecEnd').value.trim(),
          prazo_padrao_dias: parseInt($('#ecPrazo').value, 10) || 0,
          limite_credito: parseFloat($('#ecLim').value) || 0,
          bloqueado: $('#ecBloq').value === 'true',
          atualizado_em: new Date().toISOString(),
        })
        .eq('id', cli.id);
      if (error) toast(`Erro: ${error.message}`);
      else {
        toast('Cadastro do cliente atualizado!');
        await loadAllData();
      }
    });

    // Products bindings (partial DOM update so mobile keyboard never closes)
    const bindProductCards = (root = document) => {
      root.querySelectorAll('[data-edit-prod]').forEach((el) => {
        el.addEventListener('click', () => {
          const p = S.produtos.find((x) => x.id === el.dataset.editProd);
          if (p) openProductModal(p);
        });
      });
    };
    bindProductCards(document);
    $('#prodSearch')?.addEventListener('input', (e) => {
      S.prodQuery = e.target.value;
      const list = getFilteredProdutos();
      const wrap = $('#prodListWrap');
      if (wrap) {
        wrap.innerHTML = renderProdutosGridHtml(list);
        bindProductCards(wrap);
      }
      const lbl = $('#prodCountLbl');
      if (lbl) lbl.textContent = `Produtos e Estoque (${fmtInt(list.length)} exibidos de ${fmtInt(S.produtos.length)})`;
    });
    document.querySelectorAll('[data-prod-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        S.prodCat = b.dataset.prodCat;
        render();
      });
    });
    document.querySelectorAll('[data-prod-f]').forEach((b) => {
      b.addEventListener('click', () => {
        S.prodFilter = b.dataset.prodF;
        render();
      });
    });
    $('#btnNovoProd')?.addEventListener('click', () => openProductModal(null));

    // Financeiro bindings
    document.querySelectorAll('[data-fin-sub]').forEach((b) => {
      b.addEventListener('click', () => {
        S.finSubTab = b.dataset.finSub;
        render();
      });
    });
    $('#btnNovaCp')?.addEventListener('click', openNewContaPagarModal);
    document.querySelectorAll('[data-pagar-cp]').forEach((b) => {
      b.addEventListener('click', async () => {
        const { error } = await sb
          .from('contas_pagar')
          .update({ status: 'Paga', pago_em: new Date().toISOString() })
          .eq('id', b.dataset.pagarCp);
        if (error) toast(`Erro: ${error.message}`);
        else {
          toast('Conta marcada como paga!');
          await loadAllData();
        }
      });
    });

    // Automacoes toggle
    document.querySelectorAll('[data-tog-auto]').forEach((b) => {
      b.addEventListener('click', async () => {
        const a = S.automacoes.find((x) => x.id === b.dataset.togAuto);
        if (!a) return;
        const novo = !a.ativo;
        a.ativo = novo;
        render();
        const { error } = await sb
          .from('config_automacoes')
          .update({ ativo: novo, atualizado_em: new Date().toISOString() })
          .eq('id', a.id);
        if (error) {
          a.ativo = !novo;
          toast(`Erro ao salvar: ${error.message}`);
          render();
        } else {
          toast(`${a.titulo}: ${novo ? 'ativado' : 'desativado'}.`);
        }
      });
    });
  }

  // Global modal close delegate
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-modal]')) closeModal();
  });

  // Register Service Worker for PWA
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  initAuth();
})();
