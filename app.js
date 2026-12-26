(() => {
  'use strict';

  const SUPABASE_URL = 'https://xhjzrdzaxnubjyqddyfb.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_IYgyL3ucwa9Z6qR09jwLFw_W3sGlwNN';
  const TENANT_ID = 'cn-variedades';
  const FUSO_LOJA = 'America/Sao_Paulo';
  const LOGO_URL = 'https://cnvariedades.com/logopng.png';

  const DINHEIRO_EM_CAIXA = 'Dinheiro em Caixa (CN / Farias)';
  const BANCOS_CN = [
    'Banco do Brasil · CN Variedades',
    'Sicredi · CN Variedades',
    'Itaú · CN Variedades',
    'Stone · CN Variedades (Cartão / Pix)',
    'Conta Farias (Varejo · Cartão / Pix)',
  ];

  const FORMAS_PAG_CN = ['A prazo', 'Cartão (Stone)', 'Dinheiro', 'Pix', 'Cheque', 'Link Cartão'];
  const FORMAS_PAG_FARIAS = ['Cartão de Crédito', 'Pix', 'Cartão de Débito', 'Dinheiro', 'Cheque', 'A prazo'];
  const PRAZOS_PADRAO = [30, 45, 60];
  // A trava do limite de crédito tem uma chave só, no banco (sql/24). O painel lê ao carregar.
  let TRAVAR_LIMITE_CREDITO = false;
  const PRAZO_SEM_APROVACAO = 60; // dias; acima disso, só com aprovação de gerente ou dono (igual ao banco)
  const PRIMEIRO_LIMITE_VENDEDOR = 2000; // teto do primeiro limite dado por vendedor (igual ao banco)
  const BANCOS_CHEQUE = ['Banco do Brasil', 'Sicredi', 'Itaú', 'Sicoob', 'Bradesco', 'Caixa', 'Santander', 'Outro'];

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  // A gaveta do menu lembra se a pessoa preferiu deixar fechada neste aparelho
  function lerGavetaFechada() {
    try { return localStorage.getItem('cn-gaveta-fechada') === '1'; } catch { return false; }
  }

  const S = {
    session: null,
    perfil: null,
    loading: true,
    authMsg: null,
    conviteCodigo: new URLSearchParams(location.search).get('convite') || '', // link de cadastro da equipe
    authModo: 'convite', // convite | login (só vale quando o link tem convite)
    conviteEquipe: { dados: null, carregado: false, erro: false },

    tab: 'dash', // dash | pdv | clientes | produtos | fin | fornecedores | rotas | wpp | equipe
    empresaFilter: 'ALL',

    empresas: [],
    categorias: [],
    produtos: [],
    clientes: [],
    vendas: [],
    vendasReceber: [],
    resumoReceber: {},
    creditosClientes: [],
    creditoMovimentos: [],
    vendaItensByVenda: {},
    pagamentos: [],
    contasPagar: [],
    fornecedores: [],
    entradas: [],
    pagamentosFornecedores: [],
    cheques: [],
    pixDoDia: [],
    rotas: [],
    automacoes: [],

    // PDV state
    pdvQuery: '',
    pdvCat: 'TODOS',
    pdvEmpresaId: '',
    pdvClientId: '',
    pdvCliNomeLivre: '',
    pdvCliQuery: '',
    pdvCliOpen: false,
    pdvCatQuick: 'TODOS',
    pdvCatalogOpen: false,
    gavetaFechada: lerGavetaFechada(),
    pdvCart: [], // { codigo, nome, preco, preco_minimo, qtd, foto_url }
    pdvCheques: [], // cheques anexados na venda atual quando forma === 'Cheque'
    pdvPixAtual: null,
    pdvPixCarregando: false,
    pdvForma: '',
    pdvPrazoMode: '30', // '30' | '45' | '60' | 'custom'
    pdvPrazoCustom: 15,
    pdvDescPct: 0,
    pdvEntrega: 'Retira no balcão',
    pdvOverrideBy: '',
    pdvBusy: false,
    pdvSalvando: false,
    pdvRascunho: null,
    pdvRascunhos: [],
    pdvStep: 'itens', // itens | pagar
    pdvPick: 0,
    pdvLast: null, // { codigo, nome, foto_url, preco, added, canUndo }
    pdvWantFocus: false,
    pdvPrecosCliente: {},
    pdvPrecosCarregando: false,
    equipe: [],
    vendasDiaPorVendedor: {},

    // Clientes state
    cliQuery: '',
    selectedClientId: null,
    cliSubTab: 'compras', // compras | pagamentos | aberto | precos | cadastro
    cliPrecos: { clienteId: null, itens: [], carregando: false },

    // Produtos state
    prodQuery: '',
    prodCat: 'TODOS',
    prodFilter: 'TODOS', // TODOS | CONFERIR | BAIXO | ZERADO | MAIS_VENDIDOS
    prodModo: 'grade',
    prodFotos: true,
    prodVendidos: {},

    // Financeiro state
    finSubTab: 'caixa', // caixa | receber | pagar | cheques | pix_dia | vendas | integracoes
    finPrazo: 'total',
    receberBusca: '',
    finPagarFiltro: 'abertas', // abertas | vencidas | pagas | todas
    finPagarBusca: '',
    finCaixaData: '',
    finCaixaEmpresaId: 'ALL',
    finCaixa: { dados: null, carregando: false, erro: '' },
    finVendasPrazo: '30',
    finVendasDias: 30,
    finVendas: { dados: [], carregando: false, erro: false },
    mostrarValores: false,

    // Dashboard Mais Vendidos & Margem (dono) state
    dashMaisVendidosDias: 30, // 1 | 7 | 30 | 90 | 0 (tudo)
    dashMaisVendidos: { itens: [], carregando: false, erro: false },
    dashMargemDias: 30, // 1 | 7 | 30 | 90 | 0
    dashMargem: { dados: null, carregando: false, erro: false },
    // Cartão "Contas vencidas" do Início (só gestão)
    vencFiltro: 'todas', // todas | 60 | 30 | 15 | hoje | periodo
    vencDe: '',
    vencAte: '',
    vencLimite: 20,
    ultimaCompraByCli: {}, // { [clienteId]: { ultima_compra, total_compras, valor_ultima } }

    // Fornecedores, Entrada & Cheques state
    fornSubTab: 'lista', // lista | entrada
    fornSoAberto: false,
    selectedFornecedorId: null,
    fornBusca: '',

    // Rotas state
    selectedRotaId: null,
    rotaCliQuery: '',
    rotaCliTab: 'sugeridos',
    rotaCliView: 'todos', // todos | inativos
    rotaInativosDias: 30, // 30 | 60 | 90 | 'nunca'
    rotaBusy: false,
    viagensStatus: 'ok', // ok | inativo (SQL 16 não aplicado) | erro (falha ao carregar)
    viagens: [],
    viagemDespesas: [],
    manutencoes: [],
    chequeBusca: '',
    chequeFiltro: '', // '' | 'Em caixa' | 'Repassado' | 'Compensado' | 'Devolvido'
    entradaFornId: '',
    entradaNota: '',
    entradaData: '',
    entradaVenc: '',
    entradaObs: '',
    entradaProdQuery: '',
    entradaItens: [], // { produto_id, codigo, nome, qtd, custo_unitario }
    entradaBusy: false,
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
  const isGestao = () => ['gerente', 'dono'].includes(S.perfil?.papel);
  const isDono = () => S.perfil?.papel === 'dono';
  const diaDaLoja = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO_LOJA, year: 'numeric', month: '2-digit', day: '2-digit',
  });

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
      timeZone: FUSO_LOJA,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function addDaysIso(days) {
    const [d, m, y] = diaDaLoja.format().split('/').map(Number);
    return new Date(Date.UTC(y, m - 1, d + Number(days || 0))).toISOString().slice(0, 10);
  }

  function isToday(iso) {
    if (!iso) return false;
    const instante = new Date(iso);
    return Number.isFinite(instante.getTime()) && diaDaLoja.format(instante) === diaDaLoja.format();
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

  let modalCleanup = null;

  function openModal(html) {
    if (typeof modalCleanup === 'function') {
      modalCleanup();
      modalCleanup = null;
    }
    const bg = $('#modalBg');
    const box = $('#modalBox');
    bg.classList.remove('mbg-qty');
    bg.style.removeProperty('--vv-h');
    bg.style.removeProperty('--vv-top');
    box.classList.remove('mbox-sheet', 'mbox-qty');
    box.innerHTML = html;
    bg.classList.add('open');
    bg.setAttribute('aria-hidden', 'false');
  }

  function closeModal() {
    if (typeof modalCleanup === 'function') {
      modalCleanup();
      modalCleanup = null;
    }
    const bg = $('#modalBg');
    const box = $('#modalBox');
    bg.classList.remove('open', 'mbg-qty');
    bg.style.removeProperty('--vv-h');
    bg.style.removeProperty('--vv-top');
    box.classList.remove('mbox-qty');
    bg.setAttribute('aria-hidden', 'true');
  }

  $('#modalBg').addEventListener('click', (e) => {
    if (e.target.id === 'modalBg') {
      focusPdvSearchNow();
      closeModal();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const bg = $('#modalBg');
    if (!bg.classList.contains('open')) return;
    focusPdvSearchNow();
    closeModal();
  });

  function normalizarPrazoCustom(valor) {
    const n = parseInt(valor, 10);
    return Number.isFinite(n) && n >= 1 ? n : 1;
  }

  function normalizarDescPct(valor) {
    const txt = String(valor ?? '').trim().replace(',', '.');
    if (!/^(\d+(\.\d*)?|\.\d+)?$/.test(txt)) return 0;
    const n = Number(txt);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function aplicarMinimosPagamentoPdv() {
    S.pdvPrazoCustom = normalizarPrazoCustom(S.pdvPrazoCustom);
    S.pdvDescPct = normalizarDescPct(S.pdvDescPct);
  }

  function getPrazoDiasAtual() {
    if (S.pdvForma !== 'A prazo') return 0;
    if (S.pdvPrazoMode === 'custom') return normalizarPrazoCustom(S.pdvPrazoCustom);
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
      return { cls: 'sem-a', bdg: 'b-n', label: 'Sem limite a prazo',
        desc: TRAVAR_LIMITE_CREDITO ? 'Somente à vista ou defina um limite' : 'Limite não definido (não trava a venda)' };
    }
    return {
      cls: 'sem-g',
      bdg: 'b-g',
      label: 'Liberado',
      desc: `Disponível ${fmtMoney(disp)} de ${fmtMoney(lim)} · Prazo ${cli.prazo_padrao_dias || 30}d`,
    };
  }

  // ---------- Ícones (Phosphor 2.1.1, licença MIT, embutidos para funcionar sem internet) ----------
  const ICONS = {
    dash: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M216,120v96H152V152H104v64H40V120a8,8,0,0,1,2.34-5.66l80-80a8,8,0,0,1,11.32,0l80,80A8,8,0,0,1,216,120Z" opacity="0.2"/><path d="M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z"/></svg>',
    pdv: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,56V200a8,8,0,0,1-8,8H40a8,8,0,0,1-8-8V56a8,8,0,0,1,8-8H216A8,8,0,0,1,224,56Z" opacity="0.2"/><path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40Zm0,160H40V56H216V200ZM176,88a48,48,0,0,1-96,0,8,8,0,0,1,16,0,32,32,0,0,0,64,0,8,8,0,0,1,16,0Z"/></svg>',
    clientes: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M136,108A52,52,0,1,1,84,56,52,52,0,0,1,136,108Z" opacity="0.2"/><path d="M117.25,157.92a60,60,0,1,0-66.5,0A95.83,95.83,0,0,0,3.53,195.63a8,8,0,1,0,13.4,8.74,80,80,0,0,1,134.14,0,8,8,0,0,0,13.4-8.74A95.83,95.83,0,0,0,117.25,157.92ZM40,108a44,44,0,1,1,44,44A44.05,44.05,0,0,1,40,108Zm210.14,98.7a8,8,0,0,1-11.07-2.33A79.83,79.83,0,0,0,172,168a8,8,0,0,1,0-16,44,44,0,1,0-16.34-84.87,8,8,0,1,1-5.94-14.85,60,60,0,0,1,55.53,105.64,95.83,95.83,0,0,1,47.22,37.71A8,8,0,0,1,250.14,206.7Z"/></svg>',
    produtos: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M128,129.09V232a8,8,0,0,1-3.84-1l-88-48.18a8,8,0,0,1-4.16-7V80.18a8,8,0,0,1,.7-3.25Z" opacity="0.2"/><path d="M223.68,66.15,135.68,18a15.88,15.88,0,0,0-15.36,0l-88,48.17a16,16,0,0,0-8.32,14v95.64a16,16,0,0,0,8.32,14l88,48.17a15.88,15.88,0,0,0,15.36,0l88-48.17a16,16,0,0,0,8.32-14V80.18A16,16,0,0,0,223.68,66.15ZM128,32l80.34,44-29.77,16.3-80.35-44ZM128,120,47.66,76l33.9-18.56,80.34,44ZM40,90l80,43.78v85.79L40,175.82Zm176,85.78h0l-80,43.79V133.82l32-17.51V152a8,8,0,0,0,16,0V107.55L216,90v85.77Z"/></svg>',
    fin: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,80V192a8,8,0,0,1-8,8H56a16,16,0,0,1-16-16V56A16,16,0,0,0,56,72H216A8,8,0,0,1,224,80Z" opacity="0.2"/><path d="M216,64H56a8,8,0,0,1,0-16H192a8,8,0,0,0,0-16H56A24,24,0,0,0,32,56V184a24,24,0,0,0,24,24H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64Zm0,128H56a8,8,0,0,1-8-8V78.63A23.84,23.84,0,0,0,56,80H216Zm-48-60a12,12,0,1,1,12,12A12,12,0,0,1,168,132Z"/></svg>',
    fornecedores: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M216,136v80H40V88l64,48V88l64,48Z" opacity="0.2"/><path d="M116,176a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16h28A8,8,0,0,1,116,176Zm60-8H148a8,8,0,0,0,0,16h28a8,8,0,0,0,0-16Zm64,48a8,8,0,0,1-8,8H24a8,8,0,0,1,0-16h8V88a8,8,0,0,1,12.8-6.4L96,120V88a8,8,0,0,1,12.8-6.4l38.74,29.05L159.1,29.74A16.08,16.08,0,0,1,174.94,16h18.12A16.08,16.08,0,0,1,208.9,29.74l15,105.13s.08.78.08,1.13v72h8A8,8,0,0,1,240,216Zm-77.86-94.4,8.53,6.4h36.11L193.06,32H174.94ZM48,208H208V144H168a8,8,0,0,1-4.8-1.6l-14.4-10.8,0,0L112,104v32a8,8,0,0,1-12.8,6.4L48,104Z"/></svg>',
    rotas: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M248,120v64a8,8,0,0,1-8,8H216a24,24,0,0,0-48,0H104a24,24,0,0,0-48,0H32a8,8,0,0,1-8-8V144H184V120Z" opacity="0.2"/><path d="M255.42,117l-14-35A15.93,15.93,0,0,0,226.58,72H192V64a8,8,0,0,0-8-8H32A16,16,0,0,0,16,72V184a16,16,0,0,0,16,16H49a32,32,0,0,0,62,0h50a32,32,0,0,0,62,0h17a16,16,0,0,0,16-16V120A7.94,7.94,0,0,0,255.42,117ZM192,88h34.58l9.6,24H192ZM32,72H176v64H32ZM80,208a16,16,0,1,1,16-16A16,16,0,0,1,80,208Zm81-24H111a32,32,0,0,0-62,0H32V152H176v12.31A32.11,32.11,0,0,0,161,184Zm31,24a16,16,0,1,1,16-16A16,16,0,0,1,192,208Zm48-24H223a32.06,32.06,0,0,0-31-24V128h48Z"/></svg>',
    wpp: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M128,32A96,96,0,0,0,44.89,176.07L32.42,213.46a8,8,0,0,0,10.12,10.12l37.39-12.47A96,96,0,1,0,128,32Zm24,152a80,80,0,0,1-80-80,32,32,0,0,1,32-32l16,32-12.32,18.47a48.19,48.19,0,0,0,25.85,25.85L152,136l32,16A32,32,0,0,1,152,184Z" opacity="0.2"/><path d="M187.58,144.84l-32-16a8,8,0,0,0-8,.5l-14.69,9.8a40.55,40.55,0,0,1-16-16l9.8-14.69a8,8,0,0,0,.5-8l-16-32A8,8,0,0,0,104,64a40,40,0,0,0-40,40,88.1,88.1,0,0,0,88,88,40,40,0,0,0,40-40A8,8,0,0,0,187.58,144.84ZM152,176a72.08,72.08,0,0,1-72-72A24,24,0,0,1,99.29,80.46l11.48,23L101,118a8,8,0,0,0-.73,7.51,56.47,56.47,0,0,0,30.15,30.15A8,8,0,0,0,138,155l14.62-9.74,23,11.48A24,24,0,0,1,152,176ZM128,24A104,104,0,0,0,36.18,176.88L24.83,210.93a16,16,0,0,0,20.24,20.24l34.05-11.35A104,104,0,1,0,128,24Zm0,192a87.87,87.87,0,0,1-44.06-11.81,8,8,0,0,0-6.54-.67L40,216,52.47,178.6a8,8,0,0,0-.66-6.54A88,88,0,1,1,128,216Z"/></svg>',
    equipe: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M168,144a40,40,0,1,1-40-40A40,40,0,0,1,168,144ZM64,56A32,32,0,1,0,96,88,32,32,0,0,0,64,56Zm128,0a32,32,0,1,0,32,32A32,32,0,0,0,192,56Z" opacity="0.2"/><path d="M244.8,150.4a8,8,0,0,1-11.2-1.6A51.6,51.6,0,0,0,192,128a8,8,0,0,1,0-16,24,24,0,1,0-23.24-30,8,8,0,1,1-15.5-4A40,40,0,1,1,219,117.51a67.94,67.94,0,0,1,27.43,21.68A8,8,0,0,1,244.8,150.4ZM190.92,212a8,8,0,1,1-13.85,8,57,57,0,0,0-98.15,0,8,8,0,1,1-13.84-8,72.06,72.06,0,0,1,33.74-29.92,48,48,0,1,1,58.36,0A72.06,72.06,0,0,1,190.92,212ZM128,176a32,32,0,1,0-32-32A32,32,0,0,0,128,176ZM72,120a8,8,0,0,0-8-8A24,24,0,1,1,87.24,82a8,8,0,1,0,15.5-4A40,40,0,1,0,37,117.51,67.94,67.94,0,0,0,9.6,139.19a8,8,0,1,0,12.8,9.61A51.6,51.6,0,0,1,64,128,8,8,0,0,0,72,120Z"/></svg>',
    draft: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M219.31,72,184,36.69A15.86,15.86,0,0,0,172.69,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V83.31A15.86,15.86,0,0,0,219.31,72ZM168,208H88V152h80Zm40,0H184V152a16,16,0,0,0-16-16H88a16,16,0,0,0-16,16v56H48V48H172.69L208,83.31ZM160,72a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h56A8,8,0,0,1,160,72Z"/></svg>',
    truck: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M248,120v64a8,8,0,0,1-8,8H216a24,24,0,0,0-48,0H104a24,24,0,0,0-48,0H32a8,8,0,0,1-8-8V144H184V120Z" opacity="0.2"/><path d="M255.42,117l-14-35A15.93,15.93,0,0,0,226.58,72H192V64a8,8,0,0,0-8-8H32A16,16,0,0,0,16,72V184a16,16,0,0,0,16,16H49a32,32,0,0,0,62,0h50a32,32,0,0,0,62,0h17a16,16,0,0,0,16-16V120A7.94,7.94,0,0,0,255.42,117ZM192,88h34.58l9.6,24H192ZM32,72H176v64H32ZM80,208a16,16,0,1,1,16-16A16,16,0,0,1,80,208Zm81-24H111a32,32,0,0,0-62,0H32V152H176v12.31A32.11,32.11,0,0,0,161,184Zm31,24a16,16,0,1,1,16-16A16,16,0,0,1,192,208Zm48-24H223a32.06,32.06,0,0,0-31-24V128h48Z"/></svg>',
    pin: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M128,24a80,80,0,0,0-80,80c0,72,80,128,80,128s80-56,80-128A80,80,0,0,0,128,24Zm0,112a32,32,0,1,1,32-32A32,32,0,0,1,128,136Z" opacity="0.2"/><path d="M128,64a40,40,0,1,0,40,40A40,40,0,0,0,128,64Zm0,64a24,24,0,1,1,24-24A24,24,0,0,1,128,128Zm0-112a88.1,88.1,0,0,0-88,88c0,31.4,14.51,64.68,42,96.25a254.19,254.19,0,0,0,41.45,38.3,8,8,0,0,0,9.18,0A254.19,254.19,0,0,0,174,200.25c27.45-31.57,42-64.85,42-96.25A88.1,88.1,0,0,0,128,16Zm0,206c-16.53-13-72-60.75-72-118a72,72,0,0,1,144,0C200,161.23,144.53,209,128,222Z"/></svg>',
    bell: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M208,192H48a8,8,0,0,1-6.88-12C47.71,168.6,56,139.81,56,104a72,72,0,0,1,144,0c0,35.82,8.3,64.6,14.9,76A8,8,0,0,1,208,192Z" opacity="0.2"/><path d="M221.8,175.94C216.25,166.38,208,139.33,208,104a80,80,0,1,0-160,0c0,35.34-8.26,62.38-13.81,71.94A16,16,0,0,0,48,200H88.81a40,40,0,0,0,78.38,0H208a16,16,0,0,0,13.8-24.06ZM128,216a24,24,0,0,1-22.62-16h45.24A24,24,0,0,1,128,216ZM48,184c7.7-13.24,16-43.92,16-80a64,64,0,1,1,128,0c0,36.05,8.28,66.73,16,80Z"/></svg>',
    trend: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M232,56v64L168,56Z" opacity="0.2"/><path d="M232,48H168a8,8,0,0,0-5.66,13.66L188.69,88,136,140.69l-34.34-34.35a8,8,0,0,0-11.32,0l-72,72a8,8,0,0,0,11.32,11.32L96,123.31l34.34,34.35a8,8,0,0,0,11.32,0L200,99.31l26.34,26.35A8,8,0,0,0,240,120V56A8,8,0,0,0,232,48Zm-8,52.69L187.31,64H224Z"/></svg>',
    search: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/></svg>',
    print: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M214.67,72H200V40a8,8,0,0,0-8-8H64a8,8,0,0,0-8,8V72H41.33C27.36,72,16,82.77,16,96v80a8,8,0,0,0,8,8H56v32a8,8,0,0,0,8,8H192a8,8,0,0,0,8-8V184h32a8,8,0,0,0,8-8V96C240,82.77,228.64,72,214.67,72ZM72,48H184V72H72ZM184,208H72V160H184Zm40-40H200V152a8,8,0,0,0-8-8H64a8,8,0,0,0-8,8v16H32V96c0-4.41,4.19-8,9.33-8H214.67c5.14,0,9.33,3.59,9.33,8Zm-24-52a12,12,0,1,1-12-12A12,12,0,0,1,200,116Z"/></svg>',
    repeat: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M24,128A72.08,72.08,0,0,1,96,56H204.69L194.34,45.66a8,8,0,0,1,11.32-11.32l24,24a8,8,0,0,1,0,11.32l-24,24a8,8,0,0,1-11.32-11.32L204.69,72H96a56.06,56.06,0,0,0-56,56,8,8,0,0,1-16,0Zm200-8a8,8,0,0,0-8,8,56.06,56.06,0,0,1-56,56H51.31l10.35-10.34a8,8,0,0,0-11.32-11.32l-24,24a8,8,0,0,0,0,11.32l24,24a8,8,0,0,0,11.32-11.32L51.31,200H160a72.08,72.08,0,0,0,72-72A8,8,0,0,0,224,120Z"/></svg>',
    eye: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.47,133.47,0,0,1,25,128,133.33,133.33,0,0,1,48.07,97.25C70.33,75.19,97.22,64,128,64s57.67,11.19,79.93,33.25A133.46,133.46,0,0,1,231.05,128C223.84,141.46,192.43,192,128,192Zm0-112a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z"/></svg>',
    olhoFechado: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M53.92,34.62A8,8,0,1,0,42.08,45.38L61.32,66.55C25,88.84,9.38,123.2,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208a127.11,127.11,0,0,0,52.07-10.83l22,24.21a8,8,0,1,0,11.84-10.76Zm47.33,75.84,41.67,45.85a32,32,0,0,1-41.67-45.85ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.16,133.16,0,0,1,25,128c4.69-8.79,19.66-33.39,47.35-49.38l18,19.75a48,48,0,0,0,63.66,70l14.73,16.2A112,112,0,0,1,128,192Zm6-95.43a8,8,0,0,1,3-15.72,48.16,48.16,0,0,1,38.77,42.64,8,8,0,0,1-7.22,8.71,6.39,6.39,0,0,1-.75,0,8,8,0,0,1-8-7.26A32.09,32.09,0,0,0,134,96.57Zm113.28,34.69c-.42.94-10.55,23.37-33.36,43.8a8,8,0,1,1-10.67-11.92A132.77,132.77,0,0,0,231.05,128a133.15,133.15,0,0,0-23.12-30.77C185.67,75.19,158.78,64,128,64a118.37,118.37,0,0,0-19.36,1.57A8,8,0,1,1,106,49.79,134,134,0,0,1,128,48c34.88,0,66.57,13.26,91.66,38.35,18.83,18.83,27.3,37.62,27.65,38.41A8,8,0,0,1,247.31,131.26Z"/></svg>',
    sync: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,48V96a8,8,0,0,1-8,8H168a8,8,0,0,1,0-16h28.69L182.06,73.37a79.56,79.56,0,0,0-56.13-23.43h-.45A79.52,79.52,0,0,0,69.59,72.71,8,8,0,0,1,58.41,61.27a96,96,0,0,1,135,.79L208,76.69V48a8,8,0,0,1,16,0ZM186.41,183.29a80,80,0,0,1-112.47-.66L59.31,168H88a8,8,0,0,0,0-16H40a8,8,0,0,0-8,8v48a8,8,0,0,0,16,0V179.31l14.63,14.63A95.43,95.43,0,0,0,130,222.06h.53a95.36,95.36,0,0,0,67.07-27.33,8,8,0,0,0-11.18-11.44Z"/></svg>',
    logout: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M120,216a8,8,0,0,1-8,8H48a8,8,0,0,1-8-8V40a8,8,0,0,1,8-8h64a8,8,0,0,1,0,16H56V208h56A8,8,0,0,1,120,216Zm109.66-93.66-40-40a8,8,0,0,0-11.32,11.32L204.69,120H112a8,8,0,0,0,0,16h92.69l-26.35,26.34a8,8,0,0,0,11.32,11.32l40-40A8,8,0,0,0,229.66,122.34Z"/></svg>',
    plus: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z"/></svg>',
    more: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM40,72H216a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z"/></svg>',
    chev: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z"/></svg>',
    desce: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z"/></svg>',
    back: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z"/></svg>',
    segue: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M221.66,133.66l-72,72a8,8,0,0,1-11.32-11.32L196.69,136H40a8,8,0,0,1,0-16H196.69L138.34,61.66a8,8,0,0,1,11.32-11.32l72,72A8,8,0,0,1,221.66,133.66Z"/></svg>',
    store: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M232,96a7.89,7.89,0,0,0-.3-2.2L217.35,43.6A16.07,16.07,0,0,0,202,32H54A16.07,16.07,0,0,0,38.65,43.6L24.31,93.8A7.89,7.89,0,0,0,24,96h0v16a40,40,0,0,0,16,32v72a8,8,0,0,0,8,8H208a8,8,0,0,0,8-8V144a40,40,0,0,0,16-32V96ZM54,48H202l11.42,40H42.61Zm50,56h48v8a24,24,0,0,1-48,0Zm-16,0v8a24,24,0,0,1-35.12,21.26,7.88,7.88,0,0,0-1.82-1.06A24,24,0,0,1,40,112v-8ZM200,208H56V151.2a40.57,40.57,0,0,0,8,.8,40,40,0,0,0,32-16,40,40,0,0,0,64,0,40,40,0,0,0,32,16,40.57,40.57,0,0,0,8-.8Zm4.93-75.8a8.08,8.08,0,0,0-1.8,1.05A24,24,0,0,1,168,112v-8h48v8A24,24,0,0,1,204.93,132.2Z"/></svg>',
    gaveta: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM40,56H80V200H40ZM216,200H96V56H216V200Z"/></svg>',
    lixo: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM96,40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96Zm96,168H64V64H192ZM112,104v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Z"/></svg>',
    check: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z"/></svg>',
    zap: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M187.58,144.84l-32-16a8,8,0,0,0-8,.5l-14.69,9.8a40.55,40.55,0,0,1-16-16l9.8-14.69a8,8,0,0,0,.5-8l-16-32A8,8,0,0,0,104,64a40,40,0,0,0-40,40,88.1,88.1,0,0,0,88,88,40,40,0,0,0,40-40A8,8,0,0,0,187.58,144.84ZM152,176a72.08,72.08,0,0,1-72-72A24,24,0,0,1,99.29,80.46l11.48,23L101,118a8,8,0,0,0-.73,7.51,56.47,56.47,0,0,0,30.15,30.15A8,8,0,0,0,138,155l14.61-9.74,23,11.48A24,24,0,0,1,152,176ZM128,24A104,104,0,0,0,36.18,176.88L24.83,210.93a16,16,0,0,0,20.24,20.24l34.05-11.35A104,104,0,1,0,128,24Zm0,192a87.87,87.87,0,0,1-44.06-11.81,8,8,0,0,0-6.54-.67L40,216,52.47,178.6a8,8,0,0,0-.66-6.54A88,88,0,1,1,128,216Z"/></svg>',
    arquivo: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M208,88H152V32Z" opacity="0.2"/><path d="M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,51.31,188.69,80H160ZM200,216H56V40h88V88a8,8,0,0,0,8,8h48V216Zm-32-80a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,136Zm0,32a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,168Z"/></svg>',
    novoCli: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M168,100a60,60,0,1,1-60-60A60,60,0,0,1,168,100Z" opacity="0.2"/><path d="M256,136a8,8,0,0,1-8,8H232v16a8,8,0,0,1-16,0V144H200a8,8,0,0,1,0-16h16V112a8,8,0,0,1,16,0v16h16A8,8,0,0,1,256,136Zm-57.87,58.85a8,8,0,0,1-12.26,10.3C165.75,181.19,138.09,168,108,168s-57.75,13.19-77.87,37.15a8,8,0,0,1-12.25-10.3c14.94-17.78,33.52-30.41,54.17-37.17a68,68,0,1,1,71.9,0C164.6,164.44,183.18,177.07,198.13,194.85ZM108,152a52,52,0,1,0-52-52A52.06,52.06,0,0,0,108,152Z"/></svg>',
    receber: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M16,152H48v56H16a8,8,0,0,1-8-8V160A8,8,0,0,1,16,152ZM204,56a28,28,0,0,0-12,2.71h0A28,28,0,1,0,176,85.29h0A28,28,0,1,0,204,56Z" opacity="0.2"/><path d="M230.33,141.06a24.43,24.43,0,0,0-21.24-4.23l-41.84,9.62A28,28,0,0,0,140,112H89.94a31.82,31.82,0,0,0-22.63,9.37L44.69,144H16A16,16,0,0,0,0,160v40a16,16,0,0,0,16,16H120a7.93,7.93,0,0,0,1.94-.24l64-16a6.94,6.94,0,0,0,1.19-.4L226,182.82l.44-.2a24.6,24.6,0,0,0,3.93-41.56ZM16,160H40v40H16Zm203.43,8.21-38,16.18L119,200H56V155.31l22.63-22.62A15.86,15.86,0,0,1,89.94,128H140a12,12,0,0,1,0,24H112a8,8,0,0,0,0,16h32a8.32,8.32,0,0,0,1.79-.2l67-15.41.31-.08a8.6,8.6,0,0,1,6.3,15.9ZM164,96a36,36,0,0,0,5.9-.48,36,36,0,1,0,28.22-47A36,36,0,1,0,164,96Zm60-12a20,20,0,1,1-20-20A20,20,0,0,1,224,84ZM164,40a20,20,0,0,1,19.25,14.61,36,36,0,0,0-15,24.93A20.42,20.42,0,0,1,164,80a20,20,0,0,1,0-40Z"/></svg>',
    conferir: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M208,48V216a8,8,0,0,1-8,8H56a8,8,0,0,1-8-8V48a8,8,0,0,1,8-8H96a39.83,39.83,0,0,0-8,24v8h80V64a39.83,39.83,0,0,0-8-24h40A8,8,0,0,1,208,48Z" opacity="0.2"/><path d="M168,152a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,152Zm-8-40H96a8,8,0,0,0,0,16h64a8,8,0,0,0,0-16Zm56-64V216a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V48A16,16,0,0,1,56,32H92.26a47.92,47.92,0,0,1,71.48,0H200A16,16,0,0,1,216,48ZM96,64h64a32,32,0,0,0-64,0ZM200,48H173.25A47.93,47.93,0,0,1,176,64v8a8,8,0,0,1-8,8H88a8,8,0,0,1-8-8V64a47.93,47.93,0,0,1,2.75-16H56V216H200Z"/></svg>',
    vencidas: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,128a96,96,0,1,1-96-96A96,96,0,0,1,224,128Z" opacity="0.2"/><path d="M232,136.66A104.12,104.12,0,1,1,119.34,24,8,8,0,0,1,120.66,40,88.12,88.12,0,1,0,216,135.34,8,8,0,0,1,232,136.66ZM120,72v56a8,8,0,0,0,8,8h56a8,8,0,0,0,0-16H136V72a8,8,0,0,0-16,0Zm40-24a12,12,0,1,0-12-12A12,12,0,0,0,160,48Zm36,24a12,12,0,1,0-12-12A12,12,0,0,0,196,72Zm24,36a12,12,0,1,0-12-12A12,12,0,0,0,220,108Z"/></svg>',
    acesso: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M168,100a60,60,0,1,1-60-60A60,60,0,0,1,168,100Z" opacity="0.2"/><path d="M144,157.68a68,68,0,1,0-71.9,0c-20.65,6.76-39.23,19.39-54.17,37.17a8,8,0,0,0,12.25,10.3C50.25,181.19,77.91,168,108,168s57.75,13.19,77.87,37.15a8,8,0,0,0,12.25-10.3C183.18,177.07,164.6,164.44,144,157.68ZM56,100a52,52,0,1,1,52,52A52.06,52.06,0,0,1,56,100Zm197.66,33.66-32,32a8,8,0,0,1-11.32,0l-16-16a8,8,0,0,1,11.32-11.32L216,148.69l26.34-26.35a8,8,0,0,1,11.32,11.32Z"/></svg>',
    caixa: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M232,160H24L46.49,70.06A8,8,0,0,1,54.25,64h147.5a8,8,0,0,1,7.76,6.06Z" opacity="0.2"/><path d="M239.76,158.06,217.28,68.12A16,16,0,0,0,201.75,56H136V40a16,16,0,0,0-16-16H80A16,16,0,0,0,64,40V56H54.25A16,16,0,0,0,38.72,68.12L16.24,158.06A7.93,7.93,0,0,0,16,160v32a16,16,0,0,0,16,16H224a16,16,0,0,0,16-16V160A7.93,7.93,0,0,0,239.76,158.06ZM80,40h40V56H80ZM54.25,72h147.5l20,80H34.25ZM32,192V168H224v24ZM64,96a8,8,0,0,1,8-8H88a8,8,0,0,1,0,16H72A8,8,0,0,1,64,96Zm48,0a8,8,0,0,1,8-8h16a8,8,0,0,1,0,16H120A8,8,0,0,1,112,96Zm48,0a8,8,0,0,1,8-8h16a8,8,0,0,1,0,16H168A8,8,0,0,1,160,96ZM64,128a8,8,0,0,1,8-8H88a8,8,0,0,1,0,16H72A8,8,0,0,1,64,128Zm48,0a8,8,0,0,1,8-8h16a8,8,0,0,1,0,16H120A8,8,0,0,1,112,128Zm48,0a8,8,0,0,1,8-8h16a8,8,0,0,1,0,16H168A8,8,0,0,1,160,128Z"/></svg>',
    conta: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,56V208l-32-16-32,16-32-16L96,208,64,192,32,208V56a8,8,0,0,1,8-8H216A8,8,0,0,1,224,56Z" opacity="0.2"/><path d="M72,104a8,8,0,0,1,8-8h96a8,8,0,0,1,0,16H80A8,8,0,0,1,72,104Zm8,40h96a8,8,0,0,0,0-16H80a8,8,0,0,0,0,16ZM232,56V208a8,8,0,0,1-11.58,7.15L192,200.94l-28.42,14.21a8,8,0,0,1-7.16,0L128,200.94,99.58,215.15a8,8,0,0,1-7.16,0L64,200.94,35.58,215.15A8,8,0,0,1,24,208V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56Zm-16,0H40V195.06l20.42-10.22a8,8,0,0,1,7.16,0L96,199.06l28.42-14.22a8,8,0,0,1,7.16,0L160,199.06l28.42-14.22a8,8,0,0,1,7.16,0L216,195.06Z"/></svg>',
    dinheiro: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M160,128a32,32,0,1,1-32-32A32,32,0,0,1,160,128Zm40-64a48.85,48.85,0,0,0,40,40V64Zm0,128h40V152A48.85,48.85,0,0,0,200,192ZM16,152v40H56A48.85,48.85,0,0,0,16,152Zm0-48A48.85,48.85,0,0,0,56,64H16Z" opacity="0.2"/><path d="M128,88a40,40,0,1,0,40,40A40,40,0,0,0,128,88Zm0,64a24,24,0,1,1,24-24A24,24,0,0,1,128,152ZM240,56H16a8,8,0,0,0-8,8V192a8,8,0,0,0,8,8H240a8,8,0,0,0,8-8V64A8,8,0,0,0,240,56ZM24,72H45.37A40.81,40.81,0,0,1,24,93.37Zm0,112V162.63A40.81,40.81,0,0,1,45.37,184Zm208,0H210.63A40.81,40.81,0,0,1,232,162.63Zm0-38.35A56.78,56.78,0,0,0,193.65,184H62.35A56.78,56.78,0,0,0,24,145.65v-35.3A56.78,56.78,0,0,0,62.35,72h131.3A56.78,56.78,0,0,0,232,110.35Zm0-52.28A40.81,40.81,0,0,1,210.63,72H232Z"/></svg>',
    pix: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M229.67,133.62l-96,96a7.94,7.94,0,0,1-11.24,0l-96-96a7.94,7.94,0,0,1,0-11.24l96.05-96a7.94,7.94,0,0,1,11.24,0l96,96.05A7.94,7.94,0,0,1,229.67,133.62Z" opacity="0.2"/><path d="M235.34,116.72,139.28,20.66a16,16,0,0,0-22.56,0L20.66,116.72a16,16,0,0,0,0,22.56l96.06,96.06a16,16,0,0,0,22.56,0l96.06-96.06A16,16,0,0,0,235.34,116.72ZM128,32,184,88H160a8,8,0,0,0-5.66,2.34L128,116.68,101.66,90.34A8,8,0,0,0,96,88H72ZM56,104H92.68l24,24-24,24H56L32,128Zm72,120L72,168H96a8,8,0,0,0,5.66-2.34L128,139.31l26.34,26.35A8,8,0,0,0,160,168h24Zm72-72H163.32l-24-24,24-24H200l24,24Z"/></svg>',
    banco: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M232,96H24L128,32Z" opacity="0.2"/><path d="M24,104H48v64H32a8,8,0,0,0,0,16H224a8,8,0,0,0,0-16H208V104h24a8,8,0,0,0,4.19-14.81l-104-64a8,8,0,0,0-8.38,0l-104,64A8,8,0,0,0,24,104Zm40,0H96v64H64Zm80,0v64H112V104Zm48,64H160V104h32ZM128,41.39,203.74,88H52.26ZM248,208a8,8,0,0,1-8,8H16a8,8,0,0,1,0-16H240A8,8,0,0,1,248,208Z"/></svg>',
    integracao: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M185,127,127,185a24,24,0,0,1-33.94,0L71,162.91A24,24,0,0,1,71,129L129,71a24,24,0,0,1,33.94,0L185,93.09A24,24,0,0,1,185,127Z" opacity="0.2"/><path d="M237.66,18.34a8,8,0,0,0-11.32,0l-52.4,52.41-5.37-5.38a32.05,32.05,0,0,0-45.26,0L100,88.69l-6.34-6.35A8,8,0,0,0,82.34,93.66L88.69,100,65.37,123.31a32,32,0,0,0,0,45.26l5.38,5.37-52.41,52.4a8,8,0,0,0,11.32,11.32l52.4-52.41,5.37,5.38a32.06,32.06,0,0,0,45.26,0L156,167.31l6.34,6.35a8,8,0,0,0,11.32-11.32L167.31,156l23.32-23.31a32,32,0,0,0,0-45.26l-5.38-5.37,52.41-52.4A8,8,0,0,0,237.66,18.34Zm-116.29,161a16,16,0,0,1-22.62,0L76.69,157.25a16,16,0,0,1,0-22.62L100,111.31,144.69,156Zm57.94-57.94h0L156,144.69,111.31,100l23.32-23.31a16,16,0,0,1,22.62,0l22.06,22a16,16,0,0,1,0,22.63ZM88.57,35A8,8,0,0,1,103.43,29l8,20A8,8,0,0,1,96.57,55ZM24.57,93A8,8,0,0,1,35,88.57l20,8A8,8,0,0,1,49,111.43l-20-8A8,8,0,0,1,24.57,93ZM231.43,163a8,8,0,0,1-10.4,4.46l-20-8A8,8,0,1,1,207,144.57l20,8A8,8,0,0,1,231.43,163Zm-64,58.06A8,8,0,0,1,152.57,227l-8-20A8,8,0,0,1,159.43,201Z"/></svg>',
    cartao: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M232,96v96a8,8,0,0,1-8,8H32a8,8,0,0,1-8-8V96Z" opacity="0.2"/><path d="M224,48H32A16,16,0,0,0,16,64V192a16,16,0,0,0,16,16H224a16,16,0,0,0,16-16V64A16,16,0,0,0,224,48Zm0,16V88H32V64Zm0,128H32V104H224v88Zm-16-24a8,8,0,0,1-8,8H168a8,8,0,0,1,0-16h32A8,8,0,0,1,208,168Zm-64,0a8,8,0,0,1-8,8H120a8,8,0,0,1,0-16h16A8,8,0,0,1,144,168Z"/></svg>',
    calendario: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M216,48V88H40V48a8,8,0,0,1,8-8H208A8,8,0,0,1,216,48Z" opacity="0.2"/><path d="M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z"/></svg>',
    link: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M218.34,119.6,183.6,154.34a46.58,46.58,0,0,1-44.31,12.26c-.31.34-.62.67-.95,1L103.6,202.34A46.63,46.63,0,1,1,37.66,136.4L72.4,101.66A46.6,46.6,0,0,1,116.71,89.4c.31-.34.62-.67,1-1L152.4,53.66a46.63,46.63,0,0,1,65.94,65.94Z" opacity="0.2"/><path d="M240,88.23a54.43,54.43,0,0,1-16,37L189.25,160a54.27,54.27,0,0,1-38.63,16h-.05A54.63,54.63,0,0,1,96,119.84a8,8,0,0,1,16,.45A38.62,38.62,0,0,0,150.58,160h0a38.39,38.39,0,0,0,27.31-11.31l34.75-34.75a38.63,38.63,0,0,0-54.63-54.63l-11,11A8,8,0,0,1,135.7,59l11-11A54.65,54.65,0,0,1,224,48,54.86,54.86,0,0,1,240,88.23ZM109,185.66l-11,11A38.41,38.41,0,0,1,70.6,208h0a38.63,38.63,0,0,1-27.29-65.94L78,107.31A38.63,38.63,0,0,1,144,135.71a8,8,0,0,0,7.78,8.22H152a8,8,0,0,0,8-7.78A54.86,54.86,0,0,0,144,96a54.65,54.65,0,0,0-77.27,0L32,130.75A54.62,54.62,0,0,0,70.56,224h0a54.28,54.28,0,0,0,38.64-16l11-11A8,8,0,0,0,109,185.66Z"/></svg>',
    trofeu: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M200,48v63.1c0,39.7-31.75,72.6-71.45,72.9A72,72,0,0,1,56,112V48Z" opacity="0.2"/><path d="M232,64H208V48a8,8,0,0,0-8-8H56a8,8,0,0,0-8,8V64H24A16,16,0,0,0,8,80V96a40,40,0,0,0,40,40h3.65A80.13,80.13,0,0,0,120,191.61V216H96a8,8,0,0,0,0,16h64a8,8,0,0,0,0-16H136V191.58c31.94-3.23,58.44-25.64,68.08-55.58H208a40,40,0,0,0,40-40V80A16,16,0,0,0,232,64ZM48,120A24,24,0,0,1,24,96V80H48v32q0,4,.39,8Zm144-8.9c0,35.52-29,64.64-64,64.9a64,64,0,0,1-64-64V56H192ZM232,96a24,24,0,0,1-24,24h-.5a81.81,81.81,0,0,0,.5-8.9V80h24Z"/></svg>',
    repor: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M232,128v64H168Z" opacity="0.2"/><path d="M235.06,120.61a8,8,0,0,0-8.72,1.73L200,148.69,141.66,90.34a8,8,0,0,0-11.32,0L96,124.69,29.66,58.34A8,8,0,0,0,18.34,69.66l72,72a8,8,0,0,0,11.32,0L136,107.31,188.69,160l-26.35,26.34A8,8,0,0,0,168,200h64a8,8,0,0,0,8-8V128A8,8,0,0,0,235.06,120.61ZM224,184H187.31L224,147.31Z"/></svg>',
    cadastro: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M208,32H64a8,8,0,0,0-8,8V216a8,8,0,0,0,8,8H208a8,8,0,0,0,8-8V40A8,8,0,0,0,208,32ZM136,144a32,32,0,1,1,32-32A32,32,0,0,1,136,144Z" opacity="0.2"/><path d="M83.19,174.4a8,8,0,0,0,11.21-1.6,52,52,0,0,1,83.2,0,8,8,0,1,0,12.8-9.6A67.88,67.88,0,0,0,163,141.51a40,40,0,1,0-53.94,0A67.88,67.88,0,0,0,81.6,163.2,8,8,0,0,0,83.19,174.4ZM112,112a24,24,0,1,1,24,24A24,24,0,0,1,112,112Zm96-88H64A16,16,0,0,0,48,40V64H32a8,8,0,0,0,0,16H48v40H32a8,8,0,0,0,0,16H48v40H32a8,8,0,0,0,0,16H48v24a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V40A16,16,0,0,0,208,24Zm0,192H64V40H208Z"/></svg>',
    entrada: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M216,48V160H179.31a8,8,0,0,0-5.66,2.34l-19.31,19.32a8,8,0,0,1-5.66,2.34H107.31a8,8,0,0,1-5.66-2.34L82.34,162.34A8,8,0,0,0,76.68,160H40V48a8,8,0,0,1,8-8H208A8,8,0,0,1,216,48Z" opacity="0.2"/><path d="M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32Zm0,16V152h-28.7A15.86,15.86,0,0,0,168,156.69L148.69,176H107.31L88,156.68A15.89,15.89,0,0,0,76.69,152H48V48Zm0,160H48V168H76.69L96,187.32A15.89,15.89,0,0,0,107.31,192h41.38A15.86,15.86,0,0,0,160,187.31L179.31,168H208v40ZM90.34,125.66a8,8,0,0,1,11.32-11.32L120,132.69V72a8,8,0,0,1,16,0v60.69l18.34-18.35a8,8,0,0,1,11.32,11.32l-32,32a8,8,0,0,1-11.32,0Z"/></svg>',
    grade: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M112,56v48a8,8,0,0,1-8,8H56a8,8,0,0,1-8-8V56a8,8,0,0,1,8-8h48A8,8,0,0,1,112,56Zm88-8H152a8,8,0,0,0-8,8v48a8,8,0,0,0,8,8h48a8,8,0,0,0,8-8V56A8,8,0,0,0,200,48Zm-96,96H56a8,8,0,0,0-8,8v48a8,8,0,0,0,8,8h48a8,8,0,0,0,8-8V152A8,8,0,0,0,104,144Zm96,0H152a8,8,0,0,0-8,8v48a8,8,0,0,0,8,8h48a8,8,0,0,0,8-8V152A8,8,0,0,0,200,144Z" opacity="0.2"/><path d="M200,136H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,200,136Zm0,64H152V152h48v48ZM104,40H56A16,16,0,0,0,40,56v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,104,40Zm0,64H56V56h48v48Zm96-64H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,200,40Zm0,64H152V56h48v48Zm-96,32H56a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,104,136Zm0,64H56V152h48v48Z"/></svg>',
  };
  // Versão cheia: item do menu em que a pessoa está
  const ICONS_ON = {
    dash: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,120v96a8,8,0,0,1-8,8H160a8,8,0,0,1-8-8V164a4,4,0,0,0-4-4H108a4,4,0,0,0-4,4v52a8,8,0,0,1-8,8H40a8,8,0,0,1-8-8V120a16,16,0,0,1,4.69-11.31l80-80a16,16,0,0,1,22.62,0l80,80A16,16,0,0,1,224,120Z"/></svg>',
    pdv: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40Zm-88,96A48.05,48.05,0,0,1,80,88a8,8,0,0,1,16,0,32,32,0,0,0,64,0,8,8,0,0,1,16,0A48.05,48.05,0,0,1,128,136Z"/></svg>',
    clientes: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M164.47,195.63a8,8,0,0,1-6.7,12.37H10.23a8,8,0,0,1-6.7-12.37,95.83,95.83,0,0,1,47.22-37.71,60,60,0,1,1,66.5,0A95.83,95.83,0,0,1,164.47,195.63Zm87.91-.15a95.87,95.87,0,0,0-47.13-37.56A60,60,0,0,0,144.7,54.59a4,4,0,0,0-1.33,6A75.83,75.83,0,0,1,147,150.53a4,4,0,0,0,1.07,5.53,112.32,112.32,0,0,1,29.85,30.83,23.92,23.92,0,0,1,3.65,16.47,4,4,0,0,0,3.95,4.64h60.3a8,8,0,0,0,7.73-5.93A8.22,8.22,0,0,0,252.38,195.48Z"/></svg>',
    produtos: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M223.68,66.15,135.68,18a15.88,15.88,0,0,0-15.36,0l-88,48.17a16,16,0,0,0-8.32,14v95.64a16,16,0,0,0,8.32,14l88,48.17a15.88,15.88,0,0,0,15.36,0l88-48.17a16,16,0,0,0,8.32-14V80.18A16,16,0,0,0,223.68,66.15ZM128,32l80.35,44L178.57,92.29l-80.35-44Zm0,88L47.65,76,81.56,57.43l80.35,44Zm88,55.85h0l-80,43.79V133.83l32-17.51V152a8,8,0,0,0,16,0V107.56l32-17.51v85.76Z"/></svg>',
    fin: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M216,64H56a8,8,0,0,1,0-16H192a8,8,0,0,0,0-16H56A24,24,0,0,0,32,56V184a24,24,0,0,0,24,24H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64Zm-36,80a12,12,0,1,1,12-12A12,12,0,0,1,180,144Z"/></svg>',
    fornecedores: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M232,208h-8V136c0-.05,0-.09,0-.14s0-.29,0-.43,0-.28,0-.41a.76.76,0,0,0,0-.15l-15-105.13A16.08,16.08,0,0,0,193.06,16H174.94A16.08,16.08,0,0,0,159.1,29.74l-11.56,80.91L108.8,81.6A8,8,0,0,0,96,88v32L44.8,81.6A8,8,0,0,0,32,88V208H24a8,8,0,0,0,0,16H232a8,8,0,0,0,0-16ZM108,184H80a8,8,0,0,1,0-16h28a8,8,0,0,1,0,16Zm68,0H148a8,8,0,0,1,0-16h28a8,8,0,0,1,0,16Zm-5.33-56-8.53-6.4L174.94,32h18.12l13.72,96Z"/></svg>',
    rotas: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M255.43,117l-14-35A15.93,15.93,0,0,0,226.58,72H192V64a8,8,0,0,0-8-8H32A16,16,0,0,0,16,72V184a16,16,0,0,0,16,16H49a32,32,0,0,0,62,0h50a32,32,0,0,0,62,0h17a16,16,0,0,0,16-16V120A8.13,8.13,0,0,0,255.43,117ZM80,208a16,16,0,1,1,16-16A16,16,0,0,1,80,208ZM32,136V72H176v64Zm160,72a16,16,0,1,1,16-16A16,16,0,0,1,192,208Zm0-96V88h34.58l9.6,24Z"/></svg>',
    wpp: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M152.58,145.23l23,11.48A24,24,0,0,1,152,176a72.08,72.08,0,0,1-72-72A24,24,0,0,1,99.29,80.46l11.48,23L101,118a8,8,0,0,0-.73,7.51,56.47,56.47,0,0,0,30.15,30.15A8,8,0,0,0,138,155ZM232,128A104,104,0,0,1,79.12,219.82L45.07,231.17a16,16,0,0,1-20.24-20.24l11.35-34.05A104,104,0,1,1,232,128Zm-40,24a8,8,0,0,0-4.42-7.16l-32-16a8,8,0,0,0-8,.5l-14.69,9.8a40.55,40.55,0,0,1-16-16l9.8-14.69a8,8,0,0,0,.5-8l-16-32A8,8,0,0,0,104,64a40,40,0,0,0-40,40,88.1,88.1,0,0,0,88,88A40,40,0,0,0,192,152Z"/></svg>',
    equipe: '<svg class="ph" viewBox="0 0 256 256" aria-hidden="true"><path d="M64.12,147.8a4,4,0,0,1-4,4.2H16a8,8,0,0,1-7.8-6.17,8.35,8.35,0,0,1,1.62-6.93A67.79,67.79,0,0,1,37,117.51a40,40,0,1,1,66.46-35.8,3.94,3.94,0,0,1-2.27,4.18A64.08,64.08,0,0,0,64,144C64,145.28,64,146.54,64.12,147.8Zm182-8.91A67.76,67.76,0,0,0,219,117.51a40,40,0,1,0-66.46-35.8,3.94,3.94,0,0,0,2.27,4.18A64.08,64.08,0,0,1,192,144c0,1.28,0,2.54-.12,3.8a4,4,0,0,0,4,4.2H240a8,8,0,0,0,7.8-6.17A8.33,8.33,0,0,0,246.17,138.89Zm-89,43.18a48,48,0,1,0-58.37,0A72.13,72.13,0,0,0,65.07,212,8,8,0,0,0,72,224H184a8,8,0,0,0,6.93-12A72.15,72.15,0,0,0,157.19,182.07Z"/></svg>',
  };

  function iniciais(nome) {
    const partes = String(nome || 'U').trim().split(/\s+/).filter(Boolean);
    return ((partes[0]?.[0] || 'U') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
  }


  // ---------- Auth & Data Loading ----------
  // desde: traz só clientes com atualizado_em >= desde (recarga leve). Sem desde, traz todos.
  async function fetchAllClientes(desde = null) {
    const todos = [];
    const pageSize = 1000;
    for (let from = 0; from < 10000; from += pageSize) {
      let consulta = sb.from('clientes').select('*').eq('cliente_id', TENANT_ID);
      if (desde) consulta = consulta.gte('atualizado_em', desde);
      const { data, error } = await consulta
        .order('nome')
        .order('id')
        .range(from, from + pageSize - 1);
      if (error) return { data: todos, error };
      if (!data || !data.length) break;
      todos.push(...data);
      if (data.length < pageSize) break;
    }
    return { data: todos, error: null };
  }

  // ---------- Recarga leve ----------
  const CLIENTES_MARGEM_MS = 10 * 60 * 1000; // folga para aparelho com relógio atrasado
  const CLIENTES_COMPLETO_MAX_MS = 6 * 60 * 60 * 1000; // de tempos em tempos busca a lista inteira de novo
  const RECARGA_AO_VOLTAR_MS = 2 * 60 * 1000;
  let cargaSeq = 0; // só a carga mais nova grava o resultado
  let cargaAtual = null;
  let cargasEmAndamento = 0;
  let ultimaCargaOk = 0; // relógio do aparelho, usado só para medir "faz mais de 2 minutos"
  let clientesCompletos = false; // a lista inteira de clientes já veio?
  let clientesCompletosEm = 0;
  let clientesMaxAtualizado = null; // maior atualizado_em já visto (carimbo gravado no banco)
  const itensVendaCarregados = new Set();
  const ordemNome = new Intl.Collator('pt');

  function cursorClientes() {
    const t = Date.parse(clientesMaxAtualizado || '');
    return Number.isFinite(t) ? new Date(t - CLIENTES_MARGEM_MS).toISOString() : null;
  }

  function anotarMaxClientes(lista) {
    for (const c of lista) {
      const t = Date.parse(c.atualizado_em || '');
      if (Number.isFinite(t) && !(t <= Date.parse(clientesMaxAtualizado || ''))) clientesMaxAtualizado = c.atualizado_em;
    }
  }

  // Junta os clientes alterados na lista já carregada (por id), mantendo a ordem por nome
  function mesclarClientes(alterados) {
    for (const novo of alterados) {
      const i = S.clientes.findIndex((c) => c.id === novo.id);
      if (i >= 0 && S.clientes[i].nome === novo.nome) {
        S.clientes[i] = novo;
        continue;
      }
      if (i >= 0) S.clientes.splice(i, 1);
      const pos = S.clientes.findIndex((c) => ordemNome.compare(String(c.nome || ''), String(novo.nome || '')) > 0);
      if (pos < 0) S.clientes.push(novo);
      else S.clientes.splice(pos, 0, novo);
    }
  }

  // Itens das vendas carregadas, em lotes. Antes vinha um corte fixo de 2000 linhas sem ordem
  // e os itens das vendas recentes ficavam de fora. Falha de um lote não derruba o resto da carga.
  async function carregarItensVendas(vendaIds) {
    const porVenda = {};
    const carregados = [];
    const lotes = [];
    for (let i = 0; i < vendaIds.length; i += 100) lotes.push(vendaIds.slice(i, i + 100));
    await Promise.all(lotes.map(async (lote) => {
      try {
        const linhas = [];
        for (let from = 0; from < 50000; from += 1000) {
          const { data, error } = await sb.from('venda_itens').select('*').in('venda_id', lote)
            .order('venda_id').order('produto_codigo').order('id').range(from, from + 999);
          if (error) throw error;
          linhas.push(...(data || []));
          if (!data || data.length < 1000) break;
        }
        for (const it of linhas) {
          if (!porVenda[it.venda_id]) porVenda[it.venda_id] = [];
          porVenda[it.venda_id].push(it);
        }
        carregados.push(...lote);
      } catch (err) {
        console.error(err);
      }
    }));
    return { porVenda, carregados };
  }

  // Redesenha sem tirar a pessoa do lugar (foco e rolagem da página)
  function renderMantendoLugar() {
    const el = document.activeElement;
    const foco = el && el.id && $('#app').contains(el)
      ? { id: el.id, pos: /^(INPUT|TEXTAREA)$/.test(el.tagName) ? el.selectionStart : null }
      : null;
    const x = window.scrollX;
    const y = window.scrollY;
    render(foco);
    window.scrollTo(x, y);
  }

  // silencioso: não mostra "Carregando dados do banco..." e busca só os clientes alterados.
  // Sem opções (primeira carga, troca de login e botão Atualizar): carga completa e visível.
  function loadAllData(opcoes = {}) {
    const seq = ++cargaSeq;
    const carga = executarCarga(seq, opcoes);
    cargaAtual = carga;
    // Se outra carga começou depois, espera a mais nova (quem chamou continua com dados frescos)
    return carga.then(() => (seq === cargaSeq ? undefined : cargaAtual));
  }

  async function executarCarga(seq, { silencioso = false, semAviso = false } = {}) {
    const atual = () => seq === cargaSeq;
    cargasEmAndamento += 1;
    if (!silencioso) {
      clientesCompletos = false;
      S.loading = true;
      render();
    }
    try {
      const { data: perfil, error: perfilError } = await sb.from('usuarios_painel')
        .select('*').eq('cliente_id', TENANT_ID).eq('auth_user_id', S.session.user.id).maybeSingle();
      if (perfilError) throw perfilError;
      if (!atual() || !S.session) return;
      S.perfil = perfil;
      if (!S.perfil?.ativo) {
        ultimaCargaOk = Date.now();
        return;
      }
      const desdeClientes = clientesCompletos && Date.now() - clientesCompletosEm < CLIENTES_COMPLETO_MAX_MS
        ? cursorClientes() : null;
      const [
        empRes,
        catRes,
        prodRes,
        cliRes,
        venRes,
        pagRes,
        cpRes,
        rotRes,
        autRes,
        draftRes,
        equipeRes,
        metaRes,
        receberRes,
        resumoReceberRes,
        fornRes,
        entRes,
        pagFornRes,
        chqRes,
        pixDiaRes,
        ultCompraRes,
        creditosRes,
        creditoMovRes,
        viagensRes,
        despViagemRes,
        manutRes,
        travaRes,
      ] = await Promise.all([
        sb.from('empresas').select('*').eq('cliente_id', TENANT_ID).eq('ativa', true).order('criado_em'),
        sb.from('categorias').select('*').eq('cliente_id', TENANT_ID).order('ordem'),
        isGestao()
          ? sb.from('produtos').select('*').eq('cliente_id', TENANT_ID).order('nome').limit(1000)
          : sb.rpc('catalogo_venda_cn'),
        fetchAllClientes(desdeClientes),
        sb.from('vendas').select('*').eq('cliente_id', TENANT_ID).order('fechada_em', { ascending: false }).limit(500),
        sb.from('pagamentos_clientes').select('*').eq('cliente_id', TENANT_ID).order('data_pagamento', { ascending: false }).limit(500),
        isGestao() ? sb.from('contas_pagar').select('*').eq('cliente_id', TENANT_ID).order('vencimento').limit(500) : {},
        sb.from('rotas').select('*').eq('cliente_id', TENANT_ID).order('nome'),
        sb.from('config_automacoes').select('*').eq('cliente_id', TENANT_ID).order('chave'),
        sb.from('venda_rascunhos_cn').select('*').order('atualizado_em', { ascending: false }),
        isGestao() ? sb.from('usuarios_painel').select('*').eq('cliente_id', TENANT_ID).order('nome') : {},
        sb.rpc('resumo_vendas_dia_cn'),
        isGestao() ? sb.from('vendas').select('*').eq('cliente_id', TENANT_ID)
          .in('status', ['Em aberto', 'Vencido']).order('data_vencimento').limit(1000) : {},
        isGestao() ? sb.rpc('resumo_receber_cn') : {},
        isGestao() ? sb.from('fornecedores').select('*').eq('cliente_id', TENANT_ID).eq('ativo', true).order('nome').limit(500) : {},
        isGestao() ? sb.from('entradas_mercadoria').select('*').eq('cliente_id', TENANT_ID).order('data_entrada', { ascending: false }).limit(200) : {},
        isGestao() ? sb.from('pagamentos_fornecedores').select('*').eq('cliente_id', TENANT_ID).order('criado_em', { ascending: false }).limit(500) : {},
        isGestao() ? sb.from('cheques').select('*').eq('cliente_id', TENANT_ID).order('data_cheque').limit(1000) : {},
        isDono() ? sb.from('pix_do_dia').select('*').eq('cliente_id', TENANT_ID).eq('data_ref', addDaysIso(0)).order('prioridade').order('criado_em') : {},
        isGestao() ? sb.rpc('ultima_compra_clientes_cn') : {},
        isGestao() ? sb.from('creditos_clientes').select('*').eq('cliente_id', TENANT_ID).gt('saldo', 0).limit(1000) : {},
        isGestao() ? sb.from('credito_cliente_movimentos').select('*').eq('cliente_id', TENANT_ID).order('criado_em', { ascending: false }).limit(500) : {},
        isGestao() ? sb.from('viagens_cn').select('*').eq('cliente_id', TENANT_ID).order('criado_em', { ascending: false }).limit(300) : {},
        isGestao() ? sb.from('viagem_despesas_cn').select('*').eq('cliente_id', TENANT_ID).order('criado_em', { ascending: false }).limit(1000) : {},
        isGestao() ? sb.from('manutencoes_cn').select('*').eq('cliente_id', TENANT_ID).order('data', { ascending: false }).limit(300) : {},
        sb.rpc('trava_limite_credito_cn'),
      ]);

      if (!atual()) return;
      if (venRes.error) throw venRes.error;
      const idsVendas = [...new Set([...(venRes.data || []), ...(receberRes.data || [])].map((v) => v.id))];
      const itensRes = await carregarItensVendas(
        silencioso ? idsVendas.filter((id) => !itensVendaCarregados.has(id)) : idsVendas);
      if (!atual()) return;
      S.empresas = empRes.data || [];
      S.categorias = catRes.data || [];
      if (!travaRes.error) TRAVAR_LIMITE_CREDITO = travaRes.data === true;
      S.produtos = prodRes.data || [];
      if (desdeClientes) {
        if (!cliRes.error) mesclarClientes(cliRes.data || []);
      } else if (!cliRes.error || !S.clientes.length) {
        S.clientes = cliRes.data || [];
        clientesMaxAtualizado = null;
        clientesCompletos = !cliRes.error;
        clientesCompletosEm = Date.now();
      }
      if (!cliRes.error) anotarMaxClientes(cliRes.data || []);
      S.vendas = venRes.data || [];
      S.pagamentos = pagRes.data || [];
      S.contasPagar = cpRes.data || [];
      S.fornecedores = fornRes.data || [];
      S.entradas = entRes.data || [];
      S.pagamentosFornecedores = pagFornRes.data || [];
      S.cheques = chqRes.data || [];
      S.pixDoDia = pixDiaRes.data || [];
      S.rotas = rotRes.data || [];
      S.automacoes = autRes.data || [];
      S.equipe = equipeRes.data || [];
      S.vendasDiaPorVendedor = metaRes.data || {};
      S.vendasReceber = receberRes.data || [];
      S.resumoReceber = resumoReceberRes.data || {};
      // Tabelas novas da CN-1: se a migração ainda não existir no banco, segue sem crédito
      S.creditosClientes = creditosRes?.error ? [] : creditosRes?.data || [];
      S.creditoMovimentos = creditoMovRes?.error ? [] : creditoMovRes?.data || [];
      aplicarCargaViagens([viagensRes, despViagemRes, manutRes]);
      const ultMap = {};
      for (const row of ultCompraRes?.data || []) {
        if (row.cliente_ref_id) ultMap[row.cliente_ref_id] = row;
      }
      S.ultimaCompraByCli = ultMap;
      if (!draftRes.error) S.pdvRascunhos = draftRes.data || [];
      if (!S.entradaData) S.entradaData = addDaysIso(0);
      if (!S.entradaVenc) S.entradaVenc = addDaysIso(30);
      if (!isGestao()) S.tab = 'pdv';

      if (silencioso) {
        Object.assign(S.vendaItensByVenda, itensRes.porVenda);
      } else {
        S.vendaItensByVenda = itensRes.porVenda;
        itensVendaCarregados.clear();
      }
      itensRes.carregados.forEach((id) => itensVendaCarregados.add(id));

      if (!S.pdvEmpresaId && S.empresas.length) {
        const cnMain = S.empresas.find((e) => !isFariasEmpresa(e)) || S.empresas[0];
        S.pdvEmpresaId = cnMain.id;
      }
      if (!S.finCaixaData) S.finCaixaData = addDaysIso(0);
      if (isGestao() && S.tab === 'dash') {
        void carregarDashMaisVendidos();
        if (isDono()) void carregarDashMargem();
      }
      if (isGestao() && (S.tab === 'produtos' || S.tab === 'pdv')) void carregarMaisVendidos();
      if (isGestao() && S.tab === 'fin' && S.finSubTab === 'vendas') void carregarVendasFinanceiro();
      if (isGestao() && S.tab === 'fin' && S.finSubTab === 'caixa') void carregarCaixaDia();
      if (isDono() && S.tab === 'equipe') void carregarConviteEquipe();
      ultimaCargaOk = Date.now();
      recuperarPedidoLocalPdv();
    } catch (err) {
      console.error(err);
      if (atual() && !semAviso) toast('Erro ao carregar dados do banco. Tente atualizar.');
    } finally {
      cargasEmAndamento -= 1;
      if (atual()) {
        S.loading = false;
        if (silencioso) renderMantendoLugar();
        else render();
      }
    }
  }

  // Campo da tela preenchido e ainda não salvo? (evita recarregar por cima do que a pessoa digitou)
  function temCampoAlterado() {
    return [...document.querySelectorAll('#app input, #app textarea, #app select')].some((el) => {
      if (el.tagName === 'SELECT') {
        const padrao = [...el.options].findIndex((o) => o.defaultSelected);
        return el.selectedIndex !== (padrao < 0 ? 0 : padrao);
      }
      if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
      return el.value !== el.defaultValue;
    });
  }

  // Ao voltar para o app (celular desbloqueado, troca de aba), atualiza sem piscar a tela
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') {
      salvarPedidoLocalPdv();
      return;
    }
    if (!S.session || cargasEmAndamento > 0) return;
    if (Date.now() - ultimaCargaOk < RECARGA_AO_VOLTAR_MS) return;
    if ($('#modalBg').classList.contains('open') || S.pdvBusy || S.pdvSalvando) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    if (temCampoAlterado()) return;
    void loadAllData({ silencioso: true, semAviso: true });
  });

  async function initAuth() {
    const { data } = await sb.auth.getSession();
    S.session = data.session;
    if (S.session && S.session.user) {
      await loadAllData();
    } else {
      S.loading = false;
      render();
    }

    sb.auth.onAuthStateChange((_event, session) => {
      const prevId = S.session?.user?.id;
      S.session = session;
      if (session?.user?.id !== prevId) {
        pdvLocalPronto = false; // o pedido guardado no aparelho é de cada login
        clientesCompletos = false;
        ultimaCargaOk = 0;
        S.conviteEquipe = { dados: null, carregado: false, erro: false };
        resetPdvPedido();
        S.pdvRascunhos = [];
        S.pdvClientId = '';
        S.mostrarValores = false;
        S.prodVendidos = {};
        S.finVendas = { dados: [], carregando: false, erro: false };
        S.finCaixa = { dados: null, carregando: false, erro: '' };
        S.cliPrecos = { clienteId: null, itens: [], carregando: false };
      }
      if (session?.user && session.user.id !== prevId) {
        setTimeout(() => {
          if (S.session?.user?.id === session.user.id) void loadAllData();
        }, 0);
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

  async function openReceiptModal(vendaId) {
    const venda = S.vendas.find((v) => v.id === vendaId) || S.vendasReceber.find((v) => v.id === vendaId);
    if (!venda) return;
    if (!S.vendaItensByVenda[vendaId]) {
      const { data, error } = await sb.from('venda_itens').select('*').eq('venda_id', vendaId);
      if (error) {
        toast('Não foi possível carregar os itens da nota.');
        return;
      }
      S.vendaItensByVenda[vendaId] = data || [];
    }
    const cli = S.clientes.find((c) => c.id === venda.cliente_ref_id);
    const waText = buildWhatsappText(venda);
    const phoneDigits = onlyDigits(cli?.whatsapp || cli?.telefone || '');
    const waUrl = phoneDigits
      ? `https://wa.me/55${phoneDigits.replace(/^55/, '')}?text=${encodeURIComponent(waText)}`
      : `https://wa.me/?text=${encodeURIComponent(waText)}`;

    // Botão "Mandar notinha ao cliente": só com venda gravada (id + número do pedido).
    const podeCompartilhar = !!(venda.id && venda.numero_pedido);
    const nomeArquivoPdf = `CN-${venda.numero_pedido}.pdf`;
    const opcoesPdf = {
      margin: 6,
      filename: nomeArquivoPdf,
      image: { type: 'jpeg', quality: 0.96 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'mm', format: 'a5', orientation: 'landscape' },
    };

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
        ${podeCompartilhar ? `<button class="btn bwa btn-share-a5" id="btnShareA5" disabled>Preparando notinha...</button>` : ''}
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
        const opt = opcoesPdf;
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

    // ---- "Mandar notinha ao cliente": PDF pré-gerado em segundo plano + compartilhar do celular ----
    // O PDF é gerado UMA vez, assim que a janela abre. Ao tocar, o compartilhar abre na hora
    // (iPhone/Safari exige que o share saia logo após o toque). Nada é enviado sozinho.
    const btnShare = $('#btnShareA5');
    if (!btnShare) return;
    const rotuloShare = 'Mandar notinha ao cliente';
    let estadoShare = 'preparando'; // preparando | pronto | falhou
    let pdfBlob = null;
    let pdfFile = null;
    let janelaFechada = false;
    modalCleanup = () => {
      janelaFechada = true;
      pdfBlob = null;
      pdfFile = null;
    };
    const botaoVivo = () => !janelaFechada && $('#btnShareA5') === btnShare;

    function baixarBlobPdf(blob) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nomeArquivoPdf;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    // Plano B (computador, navegador sem suporte, erro): baixa o PDF e abre o WhatsApp com o texto.
    async function mandarPeloFluxoAntigo() {
      try {
        window.open(waUrl, '_blank', 'noopener,noreferrer');
      } catch (err) {
        console.warn('Não abriu o WhatsApp', err);
      }
      if (pdfBlob) {
        try {
          baixarBlobPdf(pdfBlob);
          toast('PDF baixado. Anexe no WhatsApp.');
          return;
        } catch (err) {
          console.warn('Não baixou o PDF pré-gerado', err);
        }
      }
      // PDF não ficou pronto: mesmo caminho do botão "Baixar PDF" (inclui o plano de imprimir).
      $('#btnPdfA5')?.click();
    }

    function preGerarPdf() {
      if (typeof window.html2pdf !== 'function') return Promise.reject(new Error('html2pdf indisponível'));
      const sheet = $('#a5Sheet');
      if (!sheet) return Promise.reject(new Error('Notinha não encontrada'));
      const gerar = window.html2pdf().set(opcoesPdf).from(sheet).outputPdf('blob');
      const limite = new Promise((_, rej) => setTimeout(() => rej(new Error('Tempo esgotado ao gerar o PDF')), 30000));
      return Promise.race([gerar, limite]);
    }

    let pdfPronto;
    try {
      pdfPronto = preGerarPdf();
    } catch (err) {
      pdfPronto = Promise.reject(err);
    }
    pdfPronto
      .then((blob) => {
        if (!botaoVivo()) return; // janela fechada durante a geração: descarta
        if (!blob || !blob.size) throw new Error('PDF vazio');
        pdfBlob = blob;
        try {
          pdfFile = new File([blob], nomeArquivoPdf, { type: 'application/pdf' });
        } catch {
          pdfFile = null;
        }
        estadoShare = 'pronto';
        btnShare.disabled = false;
        btnShare.textContent = rotuloShare;
      })
      .catch((err) => {
        console.warn('Pré-geração do PDF falhou', err);
        if (!botaoVivo()) return;
        estadoShare = 'falhou';
        btnShare.disabled = false;
        btnShare.textContent = rotuloShare;
      });

    btnShare.addEventListener('click', async () => {
      if (estadoShare === 'preparando') return;
      if (btnShare.dataset.ocupado) return;
      btnShare.dataset.ocupado = '1';
      try {
        const podeShareArquivo =
          estadoShare === 'pronto' &&
          pdfFile &&
          typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          (() => {
            try {
              return !!navigator.canShare({ files: [pdfFile] });
            } catch {
              return false;
            }
          })();
        if (podeShareArquivo) {
          try {
            await navigator.share({ files: [pdfFile], text: waText, title: `Notinha CN ${venda.numero_pedido}` });
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return; // vendedor cancelou: sem erro
            console.warn('Compartilhar falhou', err);
            if (!botaoVivo()) return;
            toast('Não deu para abrir o compartilhar. Vou baixar o PDF e abrir o WhatsApp.');
          }
        }
        if (!botaoVivo()) return;
        await mandarPeloFluxoAntigo();
      } finally {
        delete btnShare.dataset.ocupado;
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
            <input class="inp" id="ncLimite" type="number" step="0.01" min="0" value="${isGestao() ? 1500 : 0}" ${isGestao() ? '' : 'disabled'} />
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
    const defaultRef = venda ? `Pagamento ${venda.numero_pedido}` : 'Pagamento de conta em aberto';
    const FIFO = '__fifo__';

    // Empresa do pagamento: a da nota; no avulso, a do filtro do topo ou a única com notas abertas
    const abertasTodas = clienteId ? notasAbertasCliente(clienteId) : [];
    const empresasComNota = [...new Set(abertasTodas.map((v) => v.empresa_id || ''))];
    let empresaSel = venda
      ? venda.empresa_id || ''
      : S.empresaFilter !== 'ALL' && S.empresas.some((e) => e.id === S.empresaFilter)
        ? S.empresaFilter
        : empresasComNota.length >= 1 ? empresasComNota[0] : getEmpresaAtiva().id || '';
    const opcoesEmpresa = [...new Set([...empresasComNota, ...S.empresas.map((e) => e.id)])];

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Registrar pagamento recebido</div>
          <div class="csub">${esc(cli?.nome || venda?.cliente_nome || 'Cliente')}</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>

      <form id="frmPag" style="display:flex;flex-direction:column;gap:11px">
        <div class="fgrid2">
          <div class="field">
            <label for="pgEmpresa">Empresa</label>
            <select class="inp" id="pgEmpresa" ${venda ? 'disabled' : ''}>
              ${opcoesEmpresa.map((id) => `<option value="${esc(id)}" ${id === empresaSel ? 'selected' : ''}>${esc(nomeEmpresa(id || null))}${empresasComNota.includes(id) ? '' : ' (sem notas abertas)'}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="pgDestino">Abater de</label>
            <select class="inp" id="pgDestino"></select>
          </div>
        </div>

        <div class="fgrid2">
          <div class="field">
            <label>Valor recebido (R$) *</label>
            <input class="inp" id="pgValor" type="number" step="0.01" min="0.01" required value="0.00" />
          </div>
          <div class="field">
            <label>Forma de pagamento</label>
            <select class="inp" id="pgForma">
              <option value="Pix">Pix</option>
              <option value="TED / Depósito">TED / Depósito</option>
              <option value="Boleto">Boleto</option>
              <option value="Cartão">Cartão</option>
              <option value="Dinheiro">Dinheiro</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>
        </div>

        <div class="field" id="pgBancoField">
          <label for="pgBanco">Banco de recebimento *</label>
          <select class="inp" id="pgBanco" required>
            ${BANCOS_CN.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('')}
          </select>
        </div>

        <div class="csub" id="pgChequeHint" style="display:none;padding:9px 11px;border-radius:10px;background:#FFF8F0;border:1px solid #F0D9B5">
          Ao confirmar, você vai informar os dados do cheque (digitando ou tirando foto de até 4 cheques) e ele entrará automaticamente em <strong>Cheques em caixa</strong>.
        </div>

        <div class="pag-aviso" id="pgAviso" role="status" aria-live="polite" style="display:none"></div>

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

    const forma = $('#pgForma');
    const banco = $('#pgBanco');
    const bancoField = $('#pgBancoField');
    const chequeHint = $('#pgChequeHint');
    function atualizarCampoBanco() {
      const semBanco = forma.value === 'Dinheiro' || forma.value === 'Cheque';
      bancoField.style.display = semBanco ? 'none' : '';
      banco.disabled = semBanco;
      if (chequeHint) chequeHint.style.display = forma.value === 'Cheque' ? '' : 'none';
    }
    forma.addEventListener('change', atualizarCampoBanco);
    atualizarCampoBanco();

    const selEmpresa = $('#pgEmpresa');
    const selDestino = $('#pgDestino');
    const inpValor = $('#pgValor');
    const aviso = $('#pgAviso');
    // Uma chave por tentativa: repetir o clique (ou a rede reenviar) não duplica a baixa.
    // Muda só quando o usuário altera o que vai ser lançado.
    let chave = novaChaveIdempotencia();
    const novaTentativa = () => { chave = novaChaveIdempotencia(); };

    const notasEmpresa = () => (clienteId ? notasAbertasCliente(clienteId, empresaSel || null) : venda ? [venda] : []);
    const dividaEmpresa = () => centavos(notasEmpresa().reduce((s, v) => s + vendaRestante(v), 0));
    const notaEscolhida = () => (selDestino.value === FIFO ? null : notasEmpresa().find((v) => v.id === selDestino.value) || (venda && venda.id === selDestino.value ? venda : null));

    function montarDestinos(preferida) {
      const notas = notasEmpresa();
      const opcoes = notas.map((v) => `<option value="${esc(v.id)}">${esc(v.numero_pedido)} · vence ${fmtDateBr(v.data_vencimento)} · restante ${fmtMoney(vendaRestante(v))}${vendaParcial(v) ? ' (parcial)' : ''}</option>`);
      if (clienteId) opcoes.push(`<option value="${FIFO}">Abater automaticamente das mais antigas (FIFO)</option>`);
      selDestino.innerHTML = opcoes.join('') || `<option value="${FIFO}">Sem notas abertas nesta empresa</option>`;
      selDestino.value = preferida && notas.some((v) => v.id === preferida) ? preferida : clienteId ? FIFO : notas[0]?.id || FIFO;
    }

    function valorSugerido() {
      const nota = notaEscolhida();
      return nota ? vendaRestante(nota) : dividaEmpresa();
    }

    function atualizarAviso() {
      const val = centavos(parseFloat(inpValor.value) || 0);
      const nota = notaEscolhida();
      const divida = dividaEmpresa();
      const partes = [];
      if (nota && val > vendaRestante(nota)) {
        partes.push(`O valor passa ${fmtMoney(val - vendaRestante(nota))} do restante da nota ${esc(nota.numero_pedido)} (${fmtMoney(vendaRestante(nota))}). A sobra abate as próximas notas mais antigas de ${esc(nomeEmpresa(empresaSel || null))}.`);
      }
      if (val > divida) {
        partes.push(`O valor passa ${fmtMoney(val - divida)} de toda a dívida aberta em ${esc(nomeEmpresa(empresaSel || null))} (${fmtMoney(divida)}). Essa sobra vira <strong>crédito do cliente</strong> nesta empresa (fica só registrado).`);
      }
      aviso.innerHTML = partes.join('<br>');
      aviso.style.display = partes.length ? '' : 'none';
    }

    montarDestinos(venda?.id);
    inpValor.value = valorSugerido().toFixed(2);
    atualizarAviso();

    selEmpresa.addEventListener('change', () => {
      empresaSel = selEmpresa.value;
      montarDestinos(null);
      inpValor.value = valorSugerido().toFixed(2);
      novaTentativa();
      atualizarAviso();
    });
    selDestino.addEventListener('change', () => {
      inpValor.value = valorSugerido().toFixed(2);
      novaTentativa();
      atualizarAviso();
    });
    inpValor.addEventListener('input', () => { novaTentativa(); atualizarAviso(); });
    forma.addEventListener('change', novaTentativa);

    $('#frmPag').addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = parseFloat($('#pgValor').value) || 0;
      const ref = $('#pgRef').value.trim();
      const nota = notaEscolhida();
      const vendaId = nota ? nota.id : null;
      const empresaId = nota ? nota.empresa_id || null : empresaSel || null;
      if (!vendaId && !clienteId) {
        toast('Escolha uma nota para registrar o pagamento.');
        return;
      }
      if (forma.value === 'Cheque') {
        const chaveCheque = chave;
        openChequeCaptureModal({
          mode: 'manual',
          clienteId: clienteId || null,
          clienteNome: cli?.nome || venda?.cliente_nome || '',
          defaultValor: val,
          onSave: async (listaCheques) => {
            const totalCheques = listaCheques.reduce((s, c) => s + Number(c.valor || 0), 0);
            const { error: errPag } = await sb.rpc('registrar_pagamento_cliente_v2_cn', {
              p_cliente_ref_id: clienteId || null,
              p_venda_id: vendaId,
              p_referencia: ref || 'Cheque(s) recebido(s)',
              p_valor: totalCheques > 0 ? totalCheques : val,
              p_forma: 'Cheque',
              p_banco_depositado: 'Cheques em Caixa',
              p_cheques: listaCheques,
              p_empresa_id: empresaId,
              p_idempotency_key: chaveCheque,
            });
            if (errPag) throw errPag;
            closeModal();
            toast(`${listaCheques.length} ${listaCheques.length === 1 ? 'cheque registrado' : 'cheques registrados'} em caixa e pagamento baixado!`);
            await loadAllData({ silencioso: true });
          },
        });
        return;
      }
      const btn = $('#btnConfirmPag');
      btn.disabled = true;
      btn.textContent = 'Registrando...';
      try {
        const { error } = await sb.rpc('registrar_pagamento_cliente_v2_cn', {
          p_cliente_ref_id: clienteId || null,
          p_venda_id: vendaId,
          p_referencia: ref,
          p_valor: val,
          p_forma: forma.value,
          p_banco_depositado: forma.value === 'Dinheiro' ? DINHEIRO_EM_CAIXA : banco.value,
          p_cheques: null,
          p_empresa_id: empresaId,
          p_idempotency_key: chave,
        });
        if (error) throw error;
        closeModal();
        toast('Pagamento registrado e limite do cliente atualizado!');
        await loadAllData({ silencioso: true });
      } catch (err) {
        console.error(err);
        toast(`Erro ao registrar pagamento: ${err.message}`);
        btn.disabled = false;
        btn.textContent = 'Confirmar recebimento';
      }
    });
  }

  // ---------- Cancelar / Estornar Venda Modal ----------
  function openCancelarVendaModal(venda) {
    if (!isGestao() || !venda || venda.status === 'Cancelado') return;
    const isSaldoAnt = venda.origem === 'saldo_anterior';
    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Cancelar ${isSaldoAnt ? 'saldo em aberto' : 'venda'} ${esc(venda.numero_pedido)}</div>
          <div class="csub">${esc(venda.cliente_nome)} · ${fmtMoney(venda.total)} · ${esc(venda.forma_pagamento)}</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <div class="guard" style="margin-bottom:12px">
        <strong>O que o painel vai desfazer automaticamente:</strong>
        <div class="csub" style="margin-top:4px;color:inherit">
          ${isSaldoAnt ? '• Retirar este valor do saldo em aberto e do limite usado do cliente.' : '• Devolver todas as peças deste pedido ao estoque.'}
          ${venda.forma_pagamento === 'A prazo' && !isSaldoAnt ? '<br>• Liberar o limite de crédito usado pelo cliente.' : ''}
          ${venda.forma_pagamento === 'Cheque' ? '<br>• Cancelar os cheques desta venda que ainda estiverem em caixa.' : ''}
          ${venda.forma_pagamento === 'Pix' ? '<br>• Estornar o valor abatido na fila do Pix do dia (quando vinculada).' : ''}
          <br>• Registrar o cancelamento no histórico de auditoria com seu nome e o motivo.
        </div>
      </div>
      <form id="frmCancelVenda" style="display:flex;flex-direction:column;gap:11px">
        <div class="field">
          <label for="cvMotivo">Motivo do cancelamento *</label>
          <input class="inp" id="cvMotivo" required maxlength="240" placeholder="Ex.: cliente desistiu, forma de pagamento lançada errada, venda de teste..." />
        </div>
        <div class="fbar" style="justify-content:flex-end">
          <button type="button" class="btn bs" data-close-modal>Voltar</button>
          <button type="submit" class="btn bp" id="btnConfirmCancelVenda">Confirmar cancelamento</button>
        </div>
      </form>
    `);
    setTimeout(() => $('#cvMotivo')?.focus(), 30);
    $('#frmCancelVenda')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const motivo = $('#cvMotivo').value.trim();
      if (!motivo) return;
      const btn = $('#btnConfirmCancelVenda');
      btn.disabled = true;
      btn.textContent = 'Cancelando...';
      try {
        const { data, error } = await sb.rpc('cancelar_venda_cn', {
          p_venda_id: venda.id,
          p_motivo: motivo,
        });
        if (error) throw error;
        closeModal();
        const extra = [];
        if (data?.pecas_devolvidas > 0) extra.push(`${data.pecas_devolvidas} peça(s) devolvida(s) ao estoque`);
        if (data?.cheques_cancelados > 0) extra.push(`${data.cheques_cancelados} cheque(s) cancelado(s)`);
        toast(`Pedido ${venda.numero_pedido} cancelado${extra.length ? ' (' + extra.join(' · ') + ')' : ''}.`);
        await loadAllData({ silencioso: true });
      } catch (err) {
        console.error(err);
        toast(`Não foi possível cancelar: ${err.message}`);
        btn.disabled = false;
        btn.textContent = 'Confirmar cancelamento';
      }
    });
  }

  // ---------- Lançar Saldo Anterior a Receber (Frente 3) ----------
  function openSaldoReceberModal(clienteIdPre = '') {
    if (!isGestao()) return;
    let selectedCliId = clienteIdPre || '';
    const cliPre = selectedCliId ? S.clientes.find((c) => c.id === selectedCliId) : null;
    const empPadrao = S.empresas.find((e) => !isFariasEmpresa(e)) || S.empresas[0];

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Lançar saldo em aberto (sistema antigo)</div>
          <div class="csub">Registra o que o cliente já devia antes do painel, sem alterar estoque nem vendas do dia</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <form id="frmSaldoRec" style="display:flex;flex-direction:column;gap:11px">
        <div class="field">
          <label for="srCliBusca">Cliente *</label>
          <input class="inp" id="srCliBusca" autocomplete="off" placeholder="Digite o nome ou CPF/CNPJ do cliente..." value="${esc(cliPre?.nome || '')}" />
          <div id="srCliSelTag" class="csub" style="margin-top:4px">
            ${cliPre ? `Selecionado: <strong>${esc(cliPre.nome)}</strong>${cliPre.cpf_cnpj ? ' · ' + esc(cliPre.cpf_cnpj) : ''}` : 'Escolha o cliente na lista abaixo'}
          </div>
          <div id="srCliLista" class="entrada-suggest" style="display:none"></div>
        </div>
        <div class="fgrid2">
          <div class="field">
            <label for="srEmpresa">Empresa</label>
            <select class="inp" id="srEmpresa">
              ${S.empresas.map((e) => `<option value="${esc(e.id)}" ${e.id === empPadrao?.id ? 'selected' : ''}>${esc(e.nome_fantasia)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="srValor">Valor em aberto (R$) *</label>
            <input class="inp" id="srValor" type="number" step="0.01" min="0.01" required placeholder="0.00" />
          </div>
        </div>
        <div class="fgrid2">
          <div class="field">
            <label for="srVenc">Data de vencimento *</label>
            <input class="inp" id="srVenc" type="date" required value="${addDaysIso(30)}" />
            <span class="csub">Se a data já passou, entra automaticamente como Vencido.</span>
          </div>
          <div class="field">
            <label for="srRef">Referência / Observação</label>
            <input class="inp" id="srRef" maxlength="160" placeholder="Ex.: NF 412, caderno antigo, saldo março..." />
          </div>
        </div>
        <div class="fbar" style="justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp" id="btnSalvarSaldoRec">Lançar em Contas a receber</button>
        </div>
      </form>
    `);

    const buscaInp = $('#srCliBusca');
    const listaEl = $('#srCliLista');
    const tagEl = $('#srCliSelTag');
    const renderSugestoes = () => {
      const q = buscaInp.value.trim().toLowerCase();
      const qDig = onlyDigits(q);
      if (!q) {
        listaEl.style.display = 'none';
        listaEl.innerHTML = '';
        return;
      }
      const matches = S.clientes
        .filter((c) =>
          c.nome.toLowerCase().includes(q) ||
          (c.razao_social || '').toLowerCase().includes(q) ||
          (qDig && onlyDigits(c.cpf_cnpj || '').includes(qDig))
        )
        .slice(0, 8);
      if (!matches.length) {
        listaEl.style.display = 'block';
        listaEl.innerHTML = '<div class="csub" style="padding:8px 10px">Nenhum cliente encontrado.</div>';
        return;
      }
      listaEl.style.display = 'block';
      listaEl.innerHTML = matches
        .map((c) => `
          <button type="button" data-sr-pick="${esc(c.id)}">
            <span><strong>${esc(c.nome)}</strong>${c.cidade ? ` <span class="csub">· ${esc(c.cidade)}</span>` : ''}</span>
            <span class="csub">${esc(c.cpf_cnpj || '')}</span>
          </button>`)
        .join('');
      listaEl.querySelectorAll('[data-sr-pick]').forEach((b) => {
        b.addEventListener('click', () => {
          const picked = S.clientes.find((x) => x.id === b.dataset.srPick);
          if (!picked) return;
          selectedCliId = picked.id;
          buscaInp.value = picked.nome;
          tagEl.innerHTML = `Selecionado: <strong>${esc(picked.nome)}</strong>${picked.cpf_cnpj ? ' · ' + esc(picked.cpf_cnpj) : ''}`;
          listaEl.style.display = 'none';
        });
      });
    };
    buscaInp?.addEventListener('input', () => {
      selectedCliId = '';
      tagEl.textContent = 'Escolha o cliente na lista abaixo';
      renderSugestoes();
    });

    $('#frmSaldoRec')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!selectedCliId) {
        toast('Selecione um cliente na lista antes de salvar.');
        buscaInp?.focus();
        return;
      }
      const btn = $('#btnSalvarSaldoRec');
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      try {
        const { data, error } = await sb.rpc('lancar_saldo_receber_cn', {
          p_empresa_id: $('#srEmpresa').value || null,
          p_cliente_ref_id: selectedCliId,
          p_valor: parseFloat($('#srValor').value) || 0,
          p_data_vencimento: $('#srVenc').value,
          p_referencia: $('#srRef').value.trim(),
        });
        if (error) throw error;
        closeModal();
        toast(`Saldo anterior ${data?.numero_pedido || ''} lançado (${data?.status || 'Em aberto'})!`);
        await loadAllData({ silencioso: true });
      } catch (err) {
        console.error(err);
        toast(`Erro ao lançar saldo: ${err.message}`);
        btn.disabled = false;
        btn.textContent = 'Lançar em Contas a receber';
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
        ${isDono() ? `
        <div class="fgrid2">
          <div class="field">
            <label>Custo unitário (R$) · só dono</label>
            <input class="inp" id="prCusto" type="number" step="0.01" min="0" value="${Number(prod?.custo || 0).toFixed(2)}" />
            <span class="csub">Usado na margem bruta estimada (também atualiza nas Entradas de mercadoria)</span>
          </div>
          <div class="field">
            <label>Margem estimada</label>
            <div class="inp" style="background:#FAF7F6;display:flex;align-items:center;font-weight:700;color:var(--g)">
              ${Number(prod?.preco || 0) > 0 && Number(prod?.custo || 0) > 0
                ? `${(((Number(prod.preco) - Number(prod.custo)) / Number(prod.preco)) * 100).toFixed(1)}% (${fmtMoney(Number(prod.preco) - Number(prod.custo))}/un)`
                : 'Informe o custo para calcular'}
            </div>
          </div>
        </div>` : ''}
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
        <div class="field foto-field">
          <label>Foto do produto</label>
          <div class="foto-row">
            <div class="foto-prev" id="prFotoPrev" aria-hidden="true"><span>Sem foto</span></div>
            <div class="foto-acoes">
              <button type="button" class="btn bs" id="btnTirarFoto">Tirar foto</button>
              <input type="file" accept="image/*" id="prFotoArq" hidden />
              <div class="foto-msg" id="prFotoMsg" role="status" aria-live="polite">No celular, abre a câmera ou a galeria.</div>
            </div>
          </div>
          <details class="foto-avancado">
            <summary>Opções avançadas</summary>
            <label for="prFoto">Endereço (URL) da foto</label>
            <input class="inp" id="prFoto" value="${esc(prod?.foto_url || '')}" placeholder="https://cnvariedades.com/uploads/..." />
          </details>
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

    const fotoEnvio = { atual: null }; // envio de foto em andamento (o Salvar espera, sem travar antes)
    ligarFotoProduto(fotoEnvio);

    $('#frmProd').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnSalvarProd');
      btn.disabled = true;
      if (fotoEnvio.atual) {
        // foto ainda subindo: espera terminar (com sucesso ou erro) para não salvar sem o endereço dela
        btn.textContent = 'Enviando foto...';
        await fotoEnvio.atual.catch(() => {});
      }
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
        ...(isDono() && $('#prCusto') ? { custo: Math.max(0, parseFloat($('#prCusto').value) || 0) } : {}),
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
        await loadAllData({ silencioso: true });
      } catch (err) {
        console.error(err);
        toast(`Erro ao salvar produto: ${err.message}`);
        btn.disabled = false;
        btn.textContent = 'Salvar produto';
      }
    });
  }

  // ---------- Foto do produto (tirar foto / galeria -> Supabase Storage) ----------
  const FOTO_BUCKET = 'produtos-fotos';
  const FOTO_LADO_MAX = 1000;
  const FOTO_QUALIDADE = 0.8;

  // Reduz a imagem no aparelho: lado maior no máximo 1000 px, JPEG qualidade 0,8 (fundo branco p/ PNG transparente)
  async function reduzirFotoParaJpeg(arquivo) {
    let fonte;
    let largura;
    let altura;
    let urlTemp = '';
    if (typeof createImageBitmap === 'function') {
      try {
        fonte = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
      } catch (_) {
        fonte = null;
      }
    }
    if (fonte) {
      largura = fonte.width;
      altura = fonte.height;
    } else {
      urlTemp = URL.createObjectURL(arquivo);
      fonte = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('imagem inválida'));
        img.src = urlTemp;
      });
      largura = fonte.naturalWidth;
      altura = fonte.naturalHeight;
    }
    try {
      if (!largura || !altura) throw new Error('imagem inválida');
      const escala = Math.min(1, FOTO_LADO_MAX / Math.max(largura, altura));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(largura * escala));
      cv.height = Math.max(1, Math.round(altura * escala));
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(fonte, 0, 0, cv.width, cv.height);
      const blob = await new Promise((resolve) => cv.toBlob(resolve, 'image/jpeg', FOTO_QUALIDADE));
      if (!blob) throw new Error('não consegui reduzir a imagem');
      return blob;
    } finally {
      if (typeof fonte.close === 'function') fonte.close();
      if (urlTemp) URL.revokeObjectURL(urlTemp);
    }
  }

  function nomeArquivoFoto(codigo) {
    const base = String(codigo || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'novo';
    return `${TENANT_ID}/${base}-${Date.now()}.jpg`;
  }

  function mensagemErroFoto(err) {
    const txt = `${err?.message || ''} ${err?.error || ''} ${err?.statusCode || ''}`.toLowerCase();
    if (txt.includes('bucket not found') || txt.includes('not found') || txt.includes('404')) {
      return 'O envio de fotos ainda não foi ativado. Você pode salvar o produto sem foto por enquanto.';
    }
    if (txt.includes('row-level security') || txt.includes('unauthorized') || txt.includes('403') || txt.includes('permission')) {
      return 'Sem permissão para enviar fotos. Você pode salvar o produto sem foto.';
    }
    return 'Não consegui enviar a foto. Tente de novo.';
  }

  async function enviarFotoProduto(blob, codigo) {
    const caminho = nomeArquivoFoto(codigo);
    const envio = sb.storage.from(FOTO_BUCKET).upload(caminho, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    const limite = new Promise((_, reject) => setTimeout(() => reject(new Error('tempo esgotado')), 60000));
    const { error } = await Promise.race([envio, limite]);
    if (error) throw error;
    const { data } = sb.storage.from(FOTO_BUCKET).getPublicUrl(caminho);
    const url = data?.publicUrl;
    if (!url) throw new Error('sem endereço público');
    return url;
  }

  function ligarFotoProduto(fotoEnvio) {
    const btnFoto = $('#btnTirarFoto');
    const arq = $('#prFotoArq');
    const campo = $('#prFoto');
    const prev = $('#prFotoPrev');
    const msg = $('#prFotoMsg');
    if (!btnFoto || !arq || !campo || !prev || !msg) return;
    let urlLocal = '';

    const mostrar = (texto, tipo = '') => {
      msg.textContent = texto;
      msg.className = `foto-msg ${tipo}`.trim();
    };
    const desenharPrev = (src, srcReserva = '') => {
      prev.textContent = '';
      if (!src) {
        const sp = document.createElement('span');
        sp.textContent = 'Sem foto';
        prev.appendChild(sp);
        return;
      }
      const img = document.createElement('img');
      img.alt = 'Prévia da foto do produto';
      img.addEventListener('error', () => {
        if (srcReserva && img.src !== srcReserva) {
          img.src = srcReserva;
        } else {
          prev.textContent = '';
          const sp = document.createElement('span');
          sp.textContent = 'Não abriu';
          prev.appendChild(sp);
        }
      });
      img.src = src;
      prev.appendChild(img);
    };
    desenharPrev(campo.value.trim());
    campo.addEventListener('input', () => desenharPrev(campo.value.trim()));

    btnFoto.addEventListener('click', () => {
      if (fotoEnvio.atual) return;
      arq.click();
    });

    arq.addEventListener('change', () => {
      const arquivo = arq.files && arq.files[0];
      arq.value = '';
      if (!arquivo) return;
      const trabalho = (async () => {
        btnFoto.disabled = true;
        mostrar('Enviando foto...', 'enviando');
        try {
          const blob = await reduzirFotoParaJpeg(arquivo);
          if (urlLocal) URL.revokeObjectURL(urlLocal);
          urlLocal = URL.createObjectURL(blob);
          desenharPrev(urlLocal);
          const url = await enviarFotoProduto(blob, $('#prCod')?.value);
          campo.value = url;
          desenharPrev(url, urlLocal);
          mostrar('Foto enviada!', 'ok');
        } catch (err) {
          console.error('Falha ao enviar foto do produto', err);
          desenharPrev(campo.value.trim());
          mostrar(mensagemErroFoto(err), 'erro');
        } finally {
          btnFoto.disabled = false;
        }
      })();
      fotoEnvio.atual = trabalho;
      void trabalho.finally(() => {
        if (fotoEnvio.atual === trabalho) fotoEnvio.atual = null;
      });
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
        await loadAllData({ silencioso: true });
      } catch (err) {
        toast(`Erro: ${err.message}`);
        btn.disabled = false;
      }
    });
  }

  // ---------- Fornecedores, Cheques & Baixas Modals ----------
  function compressImageToBase64(file, maxSide = 1600) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Formato de imagem inválido.'));
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          resolve({ dataUrl, mime: 'image/jpeg' });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function openChequeCaptureModal({
    mode = 'manual',
    clienteId = null,
    clienteNome = '',
    defaultValor = 0,
    onSave = null,
  } = {}) {
    let tab = mode === 'foto' ? 'foto' : 'manual';
    let fotoUrl = '';
    let fotoStatus = '';
    let lendoFoto = false;
    let selectedCliId = clienteId || '';
    let selectedCliNome = clienteNome || (S.clientes.find((c) => c.id === selectedCliId)?.nome || '');
    let linhas = [
      {
        banco: 'Sicredi',
        numero: '',
        titular: selectedCliNome || '',
        valor: defaultValor > 0 ? Number(defaultValor).toFixed(2) : '',
        data_cheque: addDaysIso(30),
        observacoes: '',
      },
    ];

    function renderChequeModal() {
      const cliOpts = S.clientes
        .map((c) => `<option value="${c.id}" ${c.id === selectedCliId ? 'selected' : ''}>${esc(c.nome)}</option>`)
        .join('');
      const totalSoma = linhas.reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);

      openModal(`
        <div class="chead">
          <div>
            <div class="ctitle">Cadastrar cheques (até 4 por vez)</div>
            <div class="csub">Digite manualmente ou tire uma foto com até 4 cheques juntos</div>
          </div>
          <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
        </div>

        <div class="subtabs" style="margin-bottom:12px">
          <button type="button" class="${tab === 'manual' ? 'on' : ''}" id="chqTabManual">Digitar manualmente</button>
          <button type="button" class="${tab === 'foto' ? 'on' : ''}" id="chqTabFoto">Foto de até 4 cheques</button>
        </div>

        <form id="frmChequesCapture" style="display:flex;flex-direction:column;gap:11px">
          ${!clienteId ? `
            <div class="fgrid2">
              <div class="field">
                <label>Recebido de (cliente)</label>
                <select class="inp" id="chqCliSel">
                  <option value="">Outro / digitar titular</option>
                  ${cliOpts}
                </select>
              </div>
              <div class="field">
                <label>Nome do cliente (se avulso)</label>
                <input class="inp" id="chqCliNome" value="${esc(selectedCliNome)}" placeholder="Ex: Loja Acácia" />
              </div>
            </div>` : `<div class="csub">Cliente vinculado: <strong>${esc(selectedCliNome || 'Cliente')}</strong></div>`}

          ${tab === 'foto' ? `
            <div class="cheque-row-card" style="background:#FFF8F9;border-style:dashed">
              <div class="field">
                <label>Tirar foto ou escolher imagem (1 a 4 cheques na mesma foto)</label>
                <input class="inp" id="chqFotoInp" type="file" accept="image/*" capture="environment" />
              </div>
              ${fotoUrl ? `<img src="${fotoUrl}" alt="Foto dos cheques" class="cheque-foto-preview" />` : ''}
              ${lendoFoto ? '<div class="csub">Lendo dados dos cheques na foto...</div>' : ''}
              ${fotoStatus ? `<div class="csub" style="color:var(--ink)">${esc(fotoStatus)}</div>` : ''}
            </div>` : ''}

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <strong style="font-size:13px">Cheques (${linhas.length}/4) · Soma: ${fmtMoney(totalSoma)}</strong>
            ${linhas.length < 4 ? '<button type="button" class="btn bs bsm" id="btnAddLinhaCheque">+ Outro cheque (até 4)</button>' : ''}
          </div>

          <div style="display:flex;flex-direction:column;gap:9px" id="chqLinhasWrap">
            ${linhas.map((l, idx) => `
              <div class="cheque-row-card" data-chq-idx="${idx}">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong style="font-size:14px">Cheque ${idx + 1}</strong>
                  ${linhas.length > 1 ? `<button type="button" class="btn bs bsm" data-rm-chq-linha="${idx}">Remover</button>` : ''}
                </div>
                <div class="fgrid2">
                  <div class="field">
                    <label>Banco *</label>
                    <input class="inp" list="bancosChequeList" data-chq-f="banco" data-idx="${idx}" value="${esc(l.banco)}" required placeholder="Ex: Sicredi, Itaú, BB" />
                  </div>
                  <div class="field">
                    <label>Número do cheque *</label>
                    <input class="inp" data-chq-f="numero" data-idx="${idx}" value="${esc(l.numero)}" required placeholder="Ex: 004218" />
                  </div>
                </div>
                <div class="fgrid3">
                  <div class="field">
                    <label>Titular / Dono *</label>
                    <input class="inp" data-chq-f="titular" data-idx="${idx}" value="${esc(l.titular)}" required placeholder="Nome no cheque" />
                  </div>
                  <div class="field">
                    <label>Valor (R$) *</label>
                    <input class="inp" type="number" step="0.01" min="0.01" data-chq-f="valor" data-idx="${idx}" value="${esc(l.valor)}" required />
                  </div>
                  <div class="field">
                    <label>Data / Prazo *</label>
                    <input class="inp" type="date" data-chq-f="data_cheque" data-idx="${idx}" value="${esc(l.data_cheque)}" required />
                  </div>
                </div>
              </div>`).join('')}
          </div>
          <datalist id="bancosChequeList">
            ${BANCOS_CHEQUE.map((b) => `<option value="${esc(b)}"></option>`).join('')}
          </datalist>

          <div class="fbar" style="justify-content:flex-end;margin-top:4px">
            <button type="button" class="btn bs" data-close-modal>Cancelar</button>
            <button type="submit" class="btn bp" id="btnSalvarCheques">Confirmar ${linhas.length === 1 ? 'cheque' : `${linhas.length} cheques`}</button>
          </div>
        </form>
      `);

      $('#chqTabManual')?.addEventListener('click', () => { tab = 'manual'; renderChequeModal(); });
      $('#chqTabFoto')?.addEventListener('click', () => { tab = 'foto'; renderChequeModal(); });
      $('#chqCliSel')?.addEventListener('change', (e) => {
        selectedCliId = e.target.value;
        const c = S.clientes.find((x) => x.id === selectedCliId);
        if (c) {
          selectedCliNome = c.nome;
          linhas.forEach((l) => { if (!l.titular) l.titular = c.nome; });
        }
        renderChequeModal();
      });
      $('#chqCliNome')?.addEventListener('input', (e) => { selectedCliNome = e.target.value; });

      document.querySelectorAll('[data-chq-f]').forEach((inp) => {
        inp.addEventListener('input', (e) => {
          const idx = Number(e.target.dataset.idx);
          const f = e.target.dataset.chqF;
          if (linhas[idx]) linhas[idx][f] = e.target.value;
        });
      });

      $('#btnAddLinhaCheque')?.addEventListener('click', () => {
        if (linhas.length >= 4) return;
        const base = linhas[linhas.length - 1] || {};
        linhas.push({
          banco: base.banco || 'Sicredi',
          numero: '',
          titular: base.titular || selectedCliNome || '',
          valor: '',
          data_cheque: addDaysIso(30 * (linhas.length + 1)),
          observacoes: '',
        });
        renderChequeModal();
      });

      document.querySelectorAll('[data-rm-chq-linha]').forEach((b) => {
        b.addEventListener('click', () => {
          linhas.splice(Number(b.dataset.rmChqLinha), 1);
          renderChequeModal();
        });
      });

      $('#chqFotoInp')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          lendoFoto = true;
          fotoStatus = '';
          const { dataUrl, mime } = await compressImageToBase64(file);
          fotoUrl = dataUrl;
          renderChequeModal();
          const { data, error } = await sb.functions.invoke('ler-cheques-cn', {
            body: { image_base64: dataUrl, mime_type: mime },
          });
          lendoFoto = false;
          if (error) {
            fotoStatus = 'Foto anexada. Preencha ou confira os dados dos cheques abaixo.';
          } else if (Array.isArray(data?.cheques) && data.cheques.length) {
            linhas = data.cheques.slice(0, 4).map((c) => ({
              banco: c.banco || '',
              numero: String(c.numero || ''),
              titular: c.titular || selectedCliNome || '',
              valor: c.valor ? Number(c.valor).toFixed(2) : '',
              data_cheque: c.data_cheque || addDaysIso(30),
              observacoes: '',
            }));
            fotoStatus = `${linhas.length} ${linhas.length === 1 ? 'cheque lido' : 'cheques lidos'} da foto. Confira os campos antes de salvar.`;
          } else {
            fotoStatus = data?.message || 'Foto carregada! Preencha até 4 cheques abaixo olhando a imagem.';
          }
          renderChequeModal();
        } catch (err) {
          lendoFoto = false;
          fotoStatus = `Não foi possível ler a imagem: ${err.message}`;
          renderChequeModal();
        }
      });

      $('#frmChequesCapture')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = linhas.map((l) => ({
          banco: String(l.banco || '').trim(),
          numero: String(l.numero || '').trim(),
          titular: String(l.titular || '').trim(),
          valor: Number(parseFloat(l.valor) || 0),
          data_cheque: l.data_cheque || addDaysIso(0),
          observacoes: String(l.observacoes || '').trim(),
        }));
        if (payload.some((c) => !c.banco || !c.numero || !c.titular || c.valor <= 0)) {
          toast('Preencha banco, número, titular e valor em todos os cheques.');
          return;
        }
        const btn = $('#btnSalvarCheques');
        btn.disabled = true;
        btn.textContent = 'Salvando...';
        try {
          if (onSave) {
            await onSave(payload, { clienteId: selectedCliId || null, clienteNome: selectedCliNome });
          } else {
            const { error } = await sb.rpc('registrar_cheques_cn', {
              p_cheques: payload,
              p_cliente_ref_id: selectedCliId || null,
              p_cliente_nome: selectedCliNome || payload[0].titular,
              p_venda_id: null,
              p_empresa_id: getEmpresaAtiva().id,
            });
            if (error) throw error;
            closeModal();
            toast(`${payload.length} ${payload.length === 1 ? 'cheque registrado' : 'cheques registrados'} em caixa!`);
            await loadAllData({ silencioso: true });
          }
        } catch (err) {
          console.error(err);
          toast(`Erro ao salvar cheque: ${err.message}`);
          btn.disabled = false;
          btn.textContent = `Confirmar ${linhas.length === 1 ? 'cheque' : `${linhas.length} cheques`}`;
        }
      });
    }

    renderChequeModal();
  }

  function openChequesCaixaModal() {
    let prazo = '15';
    let customDias = 45;

    function renderCaixaModal() {
      const dias = prazo === 'outro' ? Math.max(1, parseInt(customDias, 10) || 1) : Number(prazo);
      const limite = addDaysIso(dias);
      const emCaixa = S.cheques
        .filter((c) => c.status === 'Em caixa' && (!c.data_cheque || c.data_cheque <= limite))
        .sort((a, b) => String(a.data_cheque || '').localeCompare(String(b.data_cheque || '')));
      const soma = emCaixa.reduce((s, c) => s + Number(c.valor || 0), 0);

      openModal(`
        <div class="chead">
          <div>
            <div class="ctitle">Cheques em caixa por prazo</div>
            <div class="csub">Valores disponíveis com data até o fim do prazo escolhido (inclui vencidos)</div>
          </div>
          <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
        </div>

        <div class="prazo-caixa-btns" role="group" aria-label="Prazo dos cheques em caixa">
          ${['15', '30', '60', 'outro'].map((p) => `
            <button type="button" class="btn bs bsm" data-caixa-prazo="${p}" aria-pressed="${p === prazo}">
              ${p === 'outro' ? 'Outro prazo' : `Até ${p} dias`}
            </button>`).join('')}
        </div>

        ${prazo === 'outro' ? `
          <div class="field" style="max-width:180px;margin-bottom:10px">
            <label>Prazo em dias</label>
            <input class="inp" id="inpCaixaDias" type="number" min="1" max="3650" value="${customDias}" />
          </div>` : ''}

        <div class="card" style="background:#EEF8F2;border-color:#CBEAD7;margin-bottom:12px;padding:12px">
          <div class="klbl">Total em caixa até ${dias} dias (${fmtDateBr(limite)})</div>
          <div class="kval" style="color:var(--g)">${fmtMoney(soma)} · ${emCaixa.length} ${emCaixa.length === 1 ? 'cheque' : 'cheques'}</div>
        </div>

        ${emCaixa.length ? emCaixa.map((c) => `
          <div class="lrow">
            <div>
              <div style="font-weight:700">${esc(c.banco)} · Nº ${esc(c.numero)}</div>
              <div class="csub">Titular: ${esc(c.titular)} · Cliente: ${esc(c.cliente_nome || '—')} · Data: ${fmtDateBr(c.data_cheque)}</div>
            </div>
            <strong>${fmtMoney(c.valor)}</strong>
          </div>`).join('') : '<div class="empty">Nenhum cheque em caixa dentro deste prazo.</div>'}
      `);

      document.querySelectorAll('[data-caixa-prazo]').forEach((b) => {
        b.addEventListener('click', () => {
          prazo = b.dataset.caixaPrazo;
          renderCaixaModal();
          if (prazo === 'outro') $('#inpCaixaDias')?.focus();
        });
      });
      $('#inpCaixaDias')?.addEventListener('input', (e) => {
        customDias = Math.max(1, parseInt(e.target.value, 10) || 1);
        renderCaixaModal();
        const inp = $('#inpCaixaDias');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      });
    }

    renderCaixaModal();
  }

  function openNovoFornecedorModal(onCreated = null) {
    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Novo fornecedor</div>
          <div class="csub">Cadastre fornecedores para lançar entradas de mercadoria e contas</div>
        </div>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <form id="frmNovoForn" style="display:flex;flex-direction:column;gap:11px">
        <div class="field">
          <label>Nome fantasia / Apelido *</label>
          <input class="inp" id="fnNome" required placeholder="Ex: Atacado Horizonte" />
        </div>
        <div class="fgrid2">
          <div class="field">
            <label>Razão social</label>
            <input class="inp" id="fnRazao" placeholder="Opcional" />
          </div>
          <div class="field">
            <label>CNPJ / CPF</label>
            <input class="inp" id="fnDoc" placeholder="Opcional" />
          </div>
        </div>
        <div class="fgrid2">
          <div class="field">
            <label>WhatsApp / Telefone</label>
            <input class="inp" id="fnWpp" placeholder="(33) 99999-9999" />
          </div>
          <div class="field">
            <label>Cidade</label>
            <input class="inp" id="fnCidade" placeholder="Ex: São Paulo / GV" />
          </div>
        </div>
        <div class="field">
          <label>Observações</label>
          <input class="inp" id="fnObs" placeholder="Prazo combinado, chave Pix, contato..." />
        </div>
        <div class="fbar" style="justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp" id="btnSalvarForn">Salvar fornecedor</button>
        </div>
      </form>
    `);

    $('#frmNovoForn')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnSalvarForn');
      btn.disabled = true;
      try {
        const { data, error } = await sb.from('fornecedores').insert({
          cliente_id: TENANT_ID,
          nome: $('#fnNome').value.trim(),
          razao_social: $('#fnRazao').value.trim(),
          cpf_cnpj: $('#fnDoc').value.trim(),
          whatsapp: $('#fnWpp').value.trim(),
          cidade: $('#fnCidade').value.trim(),
          observacoes: $('#fnObs').value.trim(),
        }).select().single();
        if (error) throw error;
        closeModal();
        toast('Fornecedor cadastrado!');
        await loadAllData({ silencioso: true });
        if (onCreated && data) onCreated(data);
      } catch (err) {
        toast(`Erro ao cadastrar fornecedor: ${err.message}`);
        btn.disabled = false;
      }
    });
  }

  function openBaixaFornecedorModal(conta) {
    if (!conta) return;
    const saldo = Math.max(0, Number(conta.valor || 0) - Number(conta.valor_pago || 0));
    const chequesCaixa = S.cheques.filter((c) => c.status === 'Em caixa');

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Registrar pagamento parcial ou total</div>
          <div class="csub">${esc(conta.fornecedor)} · ${esc(conta.descricao || 'Conta a pagar')}</div>
        </div>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <div class="card" style="background:#FAF7F6;padding:11px;margin-bottom:12px">
        <div style="display:flex;justify-content:space-between;gap:8px;font-size:13px">
          <span>Total da conta: <strong>${fmtMoney(conta.valor)}</strong></span>
          <span>Já pago: <strong>${fmtMoney(conta.valor_pago || 0)}</strong></span>
          <span>Em aberto: <strong style="color:var(--bad)">${fmtMoney(saldo)}</strong></span>
        </div>
      </div>
      <form id="frmBaixaForn" style="display:flex;flex-direction:column;gap:11px">
        <div class="fgrid2">
          <div class="field">
            <label>Forma de pagamento *</label>
            <select class="inp" id="bfForma">
              <option value="Cheque" ${chequesCaixa.length ? '' : ''}>Cheque recebido de cliente</option>
              <option value="Pix" ${chequesCaixa.length ? '' : 'selected'}>Pix</option>
              <option value="Dinheiro">Dinheiro</option>
              <option value="Transferência">Transferência / TED</option>
            </select>
          </div>
          <div class="field">
            <label>Valor desta baixa (R$) *</label>
            <input class="inp" id="bfValor" type="number" step="0.01" min="0.01" value="${saldo.toFixed(2)}" required />
          </div>
        </div>

        <div class="field" id="bfChequeWrap">
          <label>Cheque em caixa *</label>
          ${chequesCaixa.length ? `
            <select class="inp" id="bfChequeSel">
              ${chequesCaixa.map((c) => `<option value="${c.id}" data-val="${c.valor}">${esc(c.banco)} · Nº ${esc(c.numero)} · ${esc(c.titular)} · ${fmtMoney(c.valor)} (${fmtDateBr(c.data_cheque)})</option>`).join('')}
            </select>` : '<div class="csub" style="color:var(--bad)">Nenhum cheque disponível em caixa. Cadastre um cheque ou escolha Pix/Dinheiro.</div>'}
        </div>

        <div class="field" id="bfBancoWrap">
          <label>Conta / Banco de saída</label>
          <select class="inp" id="bfBanco">
            ${BANCOS_CN.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('')}
          </select>
        </div>

        <div class="fgrid2">
          <div class="field">
            <label>Data do pagamento</label>
            <input class="inp" id="bfData" type="date" value="${addDaysIso(0)}" required />
          </div>
          <div class="field">
            <label>Observação</label>
            <input class="inp" id="bfObs" placeholder="Ex: 1ª parcela, comprovante..." />
          </div>
        </div>

        <div class="csub" id="bfPreview" style="padding:9px 11px;border-radius:10px;background:#EEF8F2;color:var(--g)"></div>

        <div class="fbar" style="justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp" id="btnConfirmBaixaForn">Confirmar baixa</button>
        </div>
      </form>
    `);

    const formaEl = $('#bfForma');
    const valEl = $('#bfValor');
    const chqWrap = $('#bfChequeWrap');
    const chqSel = $('#bfChequeSel');
    const bancoWrap = $('#bfBancoWrap');
    const preview = $('#bfPreview');

    function syncBaixa() {
      const emCheque = formaEl.value === 'Cheque';
      const emDinheiro = formaEl.value === 'Dinheiro';
      chqWrap.style.display = emCheque ? '' : 'none';
      bancoWrap.style.display = emCheque || emDinheiro ? 'none' : '';
      valEl.readOnly = emCheque;
      if (emCheque && chqSel) {
        const opt = chqSel.selectedOptions[0];
        valEl.value = opt ? Number(opt.dataset.val || 0).toFixed(2) : '0.00';
      }
      const v = parseFloat(valEl.value) || 0;
      const depois = Math.max(0, saldo - v);
      preview.textContent = depois <= 0.005
        ? 'Esta baixa quita a conta completamente.'
        : `Baixa parcial · Saldo restante depois desta baixa: ${fmtMoney(depois)}`;
    }
    formaEl.addEventListener('change', syncBaixa);
    chqSel?.addEventListener('change', syncBaixa);
    valEl.addEventListener('input', syncBaixa);
    syncBaixa();

    $('#frmBaixaForn')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const forma = formaEl.value;
      if (forma === 'Cheque' && !chqSel?.value) {
        toast('Selecione um cheque em caixa.');
        return;
      }
      const btn = $('#btnConfirmBaixaForn');
      btn.disabled = true;
      btn.textContent = 'Registrando...';
      try {
        const { data, error } = await sb.rpc('dar_baixa_fornecedor_cn', {
          p_conta_pagar_id: conta.id,
          p_forma: forma,
          p_valor: parseFloat(valEl.value) || 0,
          p_cheque_id: forma === 'Cheque' ? chqSel.value : null,
          p_banco_origem: forma === 'Dinheiro' ? DINHEIRO_EM_CAIXA : (forma === 'Cheque' ? 'Cheque em caixa' : ($('#bfBanco')?.value || '')),
          p_data_pagamento: $('#bfData').value || addDaysIso(0),
          p_observacoes: $('#bfObs').value.trim(),
        });
        if (error) throw error;
        closeModal();
        toast(data?.status === 'Paga'
          ? 'Conta quitada com sucesso!'
          : `Baixa parcial registrada! Saldo restante: ${fmtMoney(data?.saldo_restante || 0)}`);
        await loadAllData({ silencioso: true });
      } catch (err) {
        toast(`Erro ao registrar pagamento: ${err.message}`);
        btn.disabled = false;
        btn.textContent = 'Confirmar baixa';
      }
    });
  }

  function openVincularChequeModal(cheque) {
    if (!cheque || cheque.status !== 'Em caixa') return;
    const contasAbertas = S.contasPagar.filter((c) => c.status !== 'Paga');
    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Vincular cheque a conta de fornecedor</div>
          <div class="csub">${esc(cheque.banco)} · Nº ${esc(cheque.numero)} · ${fmtMoney(cheque.valor)} (${fmtDateBr(cheque.data_cheque)})</div>
        </div>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      ${contasAbertas.length ? `
        <form id="frmVincularChq" style="display:flex;flex-direction:column;gap:11px">
          <div class="field">
            <label>Escolha a conta do fornecedor *</label>
            <select class="inp" id="vcContaSel" required>
              ${contasAbertas.map((c) => {
                const rest = Math.max(0, Number(c.valor || 0) - Number(c.valor_pago || 0));
                return `<option value="${c.id}">${esc(c.fornecedor)} · ${esc(c.descricao || 'Conta')} · Em aberto: ${fmtMoney(rest)} (Venc. ${fmtDateBr(c.vencimento)})</option>`;
              }).join('')}
            </select>
          </div>
          <div class="field">
            <label>Observação</label>
            <input class="inp" id="vcObs" placeholder="Opcional" />
          </div>
          <div class="fbar" style="justify-content:flex-end;margin-top:4px">
            <button type="button" class="btn bs" data-close-modal>Cancelar</button>
            <button type="submit" class="btn bp" id="btnConfirmVincChq">Vincular e registrar pagamento</button>
          </div>
        </form>` : `
        <div class="empty">Nenhuma conta aberta de fornecedor para vincular. Lance uma entrada de mercadoria ou conta a pagar primeiro.</div>
        <div class="fbar" style="justify-content:flex-end;margin-top:10px">
          <button type="button" class="btn bs" data-close-modal>Fechar</button>
        </div>`}
    `);

    $('#frmVincularChq')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnConfirmVincChq');
      btn.disabled = true;
      try {
        const { error } = await sb.rpc('dar_baixa_fornecedor_cn', {
          p_conta_pagar_id: $('#vcContaSel').value,
          p_forma: 'Cheque',
          p_valor: Number(cheque.valor),
          p_cheque_id: cheque.id,
          p_banco_origem: 'Cheque em caixa',
          p_data_pagamento: addDaysIso(0),
          p_observacoes: $('#vcObs').value.trim(),
        });
        if (error) throw error;
        closeModal();
        toast('Cheque vinculado ao fornecedor e baixa registrada!');
        await loadAllData({ silencioso: true });
      } catch (err) {
        toast(`Erro ao vincular cheque: ${err.message}`);
        btn.disabled = false;
      }
    });
  }

  // ---------- PDV search (nome aproximado, sem acento, palavras fora de ordem) ----------
  function foldText(v) {
    return String(v ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function parseQuickAdd(raw) {
    const m = String(raw ?? '').trim().match(/^(\d+)\s*[*xX×]\s*(.+)$/);
    if (!m) return null;
    const qty = Math.max(1, parseInt(m[1], 10) || 1);
    const rest = m[2].trim();
    if (!rest) return null;
    return { qty, rest };
  }

  function scoreProduto(p, raw) {
    const q = foldText(raw).trim();
    if (!q) return 0;
    const nome = foldText(p.nome);
    const cod = foldText(p.codigo);
    const cat = foldText(p.categoria_nome);
    const blob = `${cod} ${nome} ${cat}`;
    const compact = blob.replace(/[^a-z0-9]/g, '');
    if (cod === q) return 1000;
    if (cod.startsWith(q)) return 820;
    if (nome === q) return 780;
    if (nome.startsWith(q)) return 700;
    const words = q.split(/\s+/).filter(Boolean);
    const wordHits = (w) => {
      const plain = w.replace(/[^a-z0-9]/g, '');
      return blob.includes(w) || (plain.length > 0 && compact.includes(plain));
    };
    if (!words.length || !words.every(wordHits)) return 0;
    let score = 420;
    if (nome.includes(q)) score += 80;
    words.forEach((w) => {
      if (nome.startsWith(w)) score += 36;
      else if (nome.includes(w)) score += 12;
      if (cod.includes(w)) score += 24;
    });
    return score;
  }

  function rankProdutos(raw, limit = 8) {
    const q = String(raw ?? '').trim();
    if (!q) return [];
    return S.produtos
      .map((p) => ({ p, s: scoreProduto(p, q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || String(a.p.nome).localeCompare(String(b.p.nome), 'pt'))
      .slice(0, limit)
      .map((x) => x.p);
  }

  function pdvTotals() {
    const cli = S.clientes.find((c) => c.id === S.pdvClientId);
    const subtotal = S.pdvCart.reduce((s, it) => s + it.preco * it.qtd, 0);
    const descPct = normalizarDescPct(S.pdvDescPct);
    const descVal = subtotal * (descPct / 100);
    const total = Math.max(0, subtotal - descVal);
    const maxDesc = S.pdvCart.length ? Math.min(...S.pdvCart.map((it) => it.desc_max_pct)) : 10;
    const descBlocked = S.pdvCart.length > 0 && descPct > maxDesc;
    const precoBloqueado = S.pdvCart.some((it) => Math.round(it.preco * (100 - descPct)) < Math.round(it.preco_minimo * 100));
    // CN-1 (decisão 1B): cada motivo separado, para o aviso dizer exatamente o que trava
    const aPrazo = S.pdvForma === 'A prazo' && !!cli;
    const venc = aPrazo ? vencidoCliente(cli) : { valor: 0, qtd: 0 };
    const cliBloqueado = aPrazo && !!cli.bloqueado;
    const vencidoBlocked = aPrazo && venc.valor > 0;
    const limiteEstourado = aPrazo && Number(cli.valor_usado) + total > Number(cli.limite_credito);
    const limiteBlocked = TRAVAR_LIMITE_CREDITO && limiteEstourado; // por enquanto o limite só avisa
    const prazoBlocked = aPrazo && getPrazoDiasAtual() > PRAZO_SEM_APROVACAO;
    const creditBlocked = cliBloqueado || vencidoBlocked || limiteBlocked || prazoBlocked;
    return { cli, subtotal, descPct, descVal, total, maxDesc, descBlocked, precoBloqueado, creditBlocked,
      cliBloqueado, vencidoBlocked, limiteBlocked, limiteEstourado, prazoBlocked, venc, needsOverride: descBlocked || precoBloqueado || creditBlocked };
  }

  // Valor vencido real do cliente: o cadastro pode estar desatualizado (nota "Em aberto" que já venceu),
  // então soma o restante das notas abertas com vencimento passado; usa o maior entre isso e o cadastro.
  function vencidoCliente(cli) {
    if (!cli) return { valor: 0, qtd: 0 };
    const hoje = addDaysIso(0);
    const notas = notasAbertasCliente(cli.id).filter((v) =>
      v.status === 'Vencido' || (v.data_vencimento && String(v.data_vencimento).slice(0, 10) < hoje));
    const somaNotas = centavos(notas.reduce((s, v) => s + vendaRestante(v), 0));
    const cadastro = centavos(cli.valor_vencido);
    return { valor: Math.max(somaNotas, cadastro), qtd: notas.length };
  }

  function textoVencido(venc) {
    return `Cliente com ${fmtMoney(venc.valor)} vencido${venc.qtd > 0 ? ` em ${venc.qtd} nota(s)` : ''}`;
  }

  // ---------- PDV Actions ----------
  let precosPedido = 0;

  function precoPdv(produto) {
    return Number(S.pdvPrecosCliente[produto.codigo] ?? produto.preco);
  }

  async function carregarPrecosCliente(reprecificar = false) {
    const pedido = ++precosPedido;
    const cliente = S.clientes.find((c) => c.id === S.pdvClientId);
    S.pdvPrecosCliente = {};
    S.pdvPrecosCarregando = Boolean(cliente && !cliente.nome.toLowerCase().includes('consumidor final'));
    if (reprecificar) {
      for (const item of S.pdvCart) {
        const produto = S.produtos.find((p) => p.codigo === item.codigo);
        if (produto) item.preco = Number(produto.preco);
      }
      S.pdvLast = null;
    }
    if (!S.pdvPrecosCarregando) return;
    try {
      const { data, error } = await sb.rpc('precos_cliente_cn', { p_cliente: cliente.id });
      if (pedido !== precosPedido) return;
      if (error) throw error;
      S.pdvPrecosCliente = data || {};
      if (reprecificar) {
        for (const item of S.pdvCart) {
          if (Object.hasOwn(S.pdvPrecosCliente, item.codigo)) item.preco = Number(S.pdvPrecosCliente[item.codigo]);
        }
      }
    } catch {
      if (pedido === precosPedido) toast('Não consegui consultar o último preço. Confira antes de finalizar.');
    } finally {
      if (pedido === precosPedido) {
        S.pdvPrecosCarregando = false;
        if (S.tab === 'pdv') {
          const busca = document.activeElement?.id === 'pdvSearch' ? document.activeElement : null;
          render(busca ? { id: busca.id, pos: busca.selectionStart } : null);
        }
      }
    }
  }

  function resetPdvPedido() {
    precosPedido++;
    S.pdvCart = [];
    S.pdvCheques = [];
    S.pdvPixAtual = null;
    S.pdvPixCarregando = false;
    S.pdvRascunho = null;
    S.pdvForma = '';
    S.pdvPrazoMode = '30';
    S.pdvPrazoCustom = 15;
    S.pdvDescPct = 0;
    S.pdvEntrega = 'Retira no balcão';
    S.pdvOverrideBy = '';
    S.pdvLast = null;
    S.pdvQuery = '';
    S.pdvCliQuery = '';
    S.pdvCliNomeLivre = '';
    S.pdvCliOpen = false;
    S.pdvPick = 0;
    S.pdvStep = 'itens';
    S.pdvPrecosCliente = {};
    S.pdvPrecosCarregando = false;
    salvarPedidoLocalPdv(); // pedido zerado: apaga na hora a cópia guardada no aparelho
  }

  // O pedido no formato dos rascunhos: o mesmo para o banco (rascunho) e para a cópia no aparelho
  function pedidoPdvAtual() {
    return {
      empresaId: getEmpresaPdv().id,
      clienteId: S.pdvClientId,
      clienteNomeLivre: S.pdvCliNomeLivre || '',
      itens: S.pdvCart,
      forma: S.pdvForma,
      prazoMode: S.pdvPrazoMode,
      prazoCustom: S.pdvPrazoCustom,
      desconto: S.pdvDescPct,
      entrega: S.pdvEntrega,
      ...(rotaIdDoRascunhoAberto() ? { rotaId: rotaIdDoRascunhoAberto() } : {}),
    };
  }

  function rotaIdDoRascunhoAberto() {
    return S.pdvRascunho?.pedido?.rotaId || S.pdvRascunho?.rotaId || '';
  }

  // ---------- Pedido em andamento guardado no aparelho (não vai para o banco) ----------
  const PEDIDO_LOCAL_HORAS = 24;
  let pdvLocalPronto = false; // só grava/apaga depois da primeira carga (e da tentativa de recuperar)
  let pdvLocalUltimo = null; // último conteúdo gravado ('' = nada guardado, null = não sei)

  function chavePedidoLocalPdv() {
    const id = S.session?.user?.id;
    return id ? `cn-pdv-pedido:${id}` : '';
  }

  function apagarPedidoLocalPdv() {
    pdvLocalUltimo = '';
    try {
      const chave = chavePedidoLocalPdv();
      if (chave) localStorage.removeItem(chave);
    } catch (err) { /* aparelho sem armazenamento: segue sem a cópia */ }
  }

  function conteudoPedidoLocalPdv() {
    return JSON.stringify({
      pedido: pedidoPdvAtual(),
      rascunho: S.pdvRascunho ? { id: S.pdvRascunho.id, versao: S.pdvRascunho.versao, rotaId: rotaIdDoRascunhoAberto() } : null,
      enviando: !!S.pdvBusy, // a venda estava sendo enviada: ao recuperar, avisa para conferir
    });
  }

  function salvarPedidoLocalPdv() {
    const chave = chavePedidoLocalPdv();
    if (!pdvLocalPronto || !chave) return;
    if (!S.pdvCart.length) {
      if (pdvLocalUltimo !== '') apagarPedidoLocalPdv();
      return;
    }
    try {
      const conteudo = conteudoPedidoLocalPdv();
      if (conteudo === pdvLocalUltimo) return;
      localStorage.setItem(chave, JSON.stringify({ v: 1, usuario: S.session.user.id, salvoEm: Date.now(), ...JSON.parse(conteudo) }));
      pdvLocalUltimo = conteudo;
    } catch (err) { /* armazenamento cheio ou bloqueado: segue sem a cópia */ }
  }

  // Depois da primeira carga: se o carrinho está vazio e há pedido deste login com menos de 24 h, traz de volta
  function recuperarPedidoLocalPdv() {
    if (pdvLocalPronto) return;
    const chave = chavePedidoLocalPdv();
    if (!chave) return;
    let salvo = null;
    try {
      salvo = JSON.parse(localStorage.getItem(chave) || 'null');
    } catch (err) {
      salvo = null;
    }
    const valido = salvo && salvo.usuario === S.session.user.id
      && Date.now() - Number(salvo.salvoEm) < PEDIDO_LOCAL_HORAS * 3600 * 1000
      && Array.isArray(salvo.pedido?.itens) && salvo.pedido.itens.length > 0;
    if (!valido || S.pdvCart.length) {
      pdvLocalPronto = true;
      pdvLocalUltimo = null;
      if (!valido) apagarPedidoLocalPdv();
      return;
    }
    // Mantém a ligação com o rascunho do banco (mesmo id e versão) para não criar rascunho repetido
    const vinculo = salvo.rascunho?.id ? salvo.rascunho : null;
    const noBanco = vinculo && S.pdvRascunhos.find((r) => r.id === vinculo.id && r.versao === vinculo.versao);
    try {
      aplicarPedidoPdv(salvo.pedido, noBanco || (vinculo ? { id: vinculo.id, versao: vinculo.versao, pedido: salvo.pedido } : null));
    } catch (err) {
      // cópia estragada: descarta e segue com o PDV vazio
      console.error(err);
      resetPdvPedido();
      pdvLocalPronto = true;
      apagarPedidoLocalPdv();
      return;
    }
    pdvLocalPronto = true;
    pdvLocalUltimo = conteudoPedidoLocalPdv(); // igual ao guardado: mantém a hora em que foi salvo
    carregarPrecosCliente();
    toast(salvo.enviando
      ? 'Pedido recuperado. Antes de finalizar, confira se esta venda já não foi registrada.'
      : vinculo && !noBanco
        ? 'Pedido recuperado. O rascunho dele mudou em outra tela: confira em "Rascunhos".'
        : S.tab === 'pdv' ? 'Pedido recuperado' : 'Pedido recuperado. Ele está em "Vender".');
  }

  async function salvarRascunhoPdv() {
    if (!S.pdvCart.length || S.pdvSalvando || S.pdvBusy) return false;
    aplicarMinimosPagamentoPdv();
    const usuarioId = S.session?.user?.id;
    const atual = S.pdvRascunho;
    const pedido = pedidoPdvAtual();
    S.pdvSalvando = true;
    render();
    try {
      if (atual) {
        const { data: noBanco } = await sb.from('venda_rascunhos_cn').select('pedido').eq('id', atual.id).maybeSingle();
        if (noBanco?.pedido?.rotaId) pedido.rotaId = noBanco.pedido.rotaId;
      }
      const tabela = sb.from('venda_rascunhos_cn');
      const operacao = atual
        ? tabela.update({ pedido, versao: atual.versao + 1, atualizado_em: new Date().toISOString() })
            .eq('id', atual.id).eq('versao', atual.versao)
        : tabela.insert({ pedido });
      const { data, error } = await operacao.select('*').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('O rascunho mudou em outra tela. Reabra a lista.');
      if (S.session?.user?.id !== usuarioId) return false;
      S.pdvRascunhos = [data, ...S.pdvRascunhos.filter((r) => r.id !== data.id)];
      resetPdvPedido();
      S.pdvClientId = '';
      toast('Rascunho salvo. Você pode continuar depois.');
      return true;
    } catch (err) {
      toast(`Não foi possível salvar o rascunho. ${err.message}`);
      return false;
    } finally {
      S.pdvSalvando = false;
      render();
    }
  }

  // Coloca um pedido salvo (rascunho do banco ou cópia do aparelho) de volta no PDV
  function aplicarPedidoPdv(pedido, rascunho) {
    resetPdvPedido();
    S.pdvRascunho = rascunho;
    S.pdvEmpresaId = pedido.empresaId || '';
    S.pdvClientId = pedido.clienteId || '';
    S.pdvCliNomeLivre = pedido.clienteNomeLivre || '';
    S.pdvCart = pedido.itens.map((item) => {
      const produto = S.produtos.find((p) => p.codigo === item.codigo);
      return produto ? {
        ...item,
        nome: produto.nome,
        preco: Number(item.preco ?? produto.preco),
        preco_minimo: Number(produto.preco_minimo || produto.preco * 0.9),
        desc_max_pct: Number(produto.desc_max_pct ?? 10),
        foto_url: produto.foto_url,
      } : { ...item };
    });
    const formas = isFariasEmpresa(getEmpresaPdv()) ? FORMAS_PAG_FARIAS : FORMAS_PAG_CN;
    S.pdvForma = formas.includes(pedido.forma) ? pedido.forma : '';
    S.pdvPrazoMode = pedido.prazoMode;
    S.pdvPrazoCustom = pedido.prazoCustom;
    S.pdvDescPct = pedido.desconto;
    S.pdvEntrega = pedido.entrega;
  }

  function editarRascunhoPdv(rascunho) {
    aplicarPedidoPdv(rascunho.pedido, rascunho);
    S.tab = 'pdv';
    carregarPrecosCliente();
    closeModal();
    render({ id: 'pdvSearch', pos: 0 });
  }

  function totalRascunho(r) {
    return (r.pedido?.itens || []).reduce((s, it) => s + Number(it.preco || 0) * Number(it.qtd || 0), 0);
  }

  function rotaDoRascunho(r) {
    if (r.pedido?.rotaId) return S.rotas.find((x) => x.id === r.pedido.rotaId) || null;
    const cli = S.clientes.find((c) => c.id === r.pedido?.clienteId);
    return (cli && S.rotas.find((x) => x.nome === cli.rota)) || null;
  }

  async function mudarRotaRascunho(r, rotaId) {
    const { data, error } = await sb.from('venda_rascunhos_cn')
      .update({ pedido: { ...r.pedido, rotaId } })
      .eq('id', r.id).eq('versao', r.versao).select('*').maybeSingle();
    if (error || !data) return false;
    S.pdvRascunhos = S.pdvRascunhos.map((x) => (x.id === data.id ? data : x));
    return true;
  }

  async function incluirRascunhosNaRota(rota, rascunhos, dataSaida) {
    const incluidos = [];
    for (const r of rascunhos) if (await mudarRotaRascunho(r, rota.id)) incluidos.push(r);
    const avisos = [];
    if (incluidos.length < rascunhos.length) avisos.push(`${rascunhos.length - incluidos.length} mudaram em outra tela e ficaram de fora`);
    if (incluidos.length) {
      const ids = [...new Set(incluidos.map((r) => r.pedido.clienteId).filter(Boolean))]
        .filter((id) => S.clientes.find((c) => c.id === id)?.rota !== rota.nome);
      if (ids.length) {
        const { error } = await sb.from('clientes')
          .update({ rota: rota.nome, rota_parada: null, atualizado_em: new Date().toISOString() }).in('id', ids);
        if (error) avisos.push('os clientes não foram cadastrados na rota');
      }
    }
    if (incluidos.length && dataSaida && dataSaida !== rota.data_proxima_saida) {
      const { error } = await sb.from('rotas')
        .update({ data_proxima_saida: dataSaida, atualizado_em: new Date().toISOString() }).eq('id', rota.id);
      if (error) avisos.push('a data de saída não foi salva');
    }
    return { qtd: incluidos.length, avisos };
  }

  async function abrirRascunhosPdv({ rotaId = '' } = {}) {
    const usuarioId = S.session?.user?.id;
    const tela = S.tab;
    const { data, error } = await sb.from('venda_rascunhos_cn').select('*')
      .order('atualizado_em', { ascending: false });
    if (S.session?.user?.id !== usuarioId || S.tab !== tela) return;
    if (error) {
      toast('Não foi possível carregar os rascunhos. Tente novamente.');
      return;
    }
    S.pdvRascunhos = data || [];
    const outros = S.pdvRascunhos.filter((r) => r.id !== S.pdvRascunho?.id);
    const podeRota = isGestao() && S.rotas.length > 0 && outros.length > 0;
    const rotaInicial = S.rotas.find((x) => x.id === rotaId) || null;
    openModal(`
      <div class="chead">
        <div class="ctitle">Rascunhos de venda</div>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      ${podeRota ? `
        <label class="rasc-marca rasc-todos"><input type="checkbox" id="rascTodos" /> Marcar todas que não estão em outra rota</label>` : ''}
      ${outros.map((r) => {
        const cliente = S.clientes.find((c) => c.id === r.pedido.clienteId);
        const nomeCli = cliente?.nome || r.pedido.clienteNomeLivre || 'Cliente não preenchido';
        const itens = r.pedido.itens.length;
        const rota = rotaDoRascunho(r);
        return `
          <div class="lrow">
            ${podeRota ? `<label class="rasc-marca"><input type="checkbox" data-marca-rascunho="${esc(r.id)}" aria-label="Selecionar nota de ${esc(nomeCli)}" ${cliente ? '' : 'disabled'} /></label>` : ''}
            <div style="flex:1;min-width:0">
              <strong>${esc(nomeCli)}</strong>
              <div class="csub">${itens} ${itens === 1 ? 'item' : 'itens'} · ${fmtMoney(totalRascunho(r))} · ${fmtDateTimeBr(r.atualizado_em)}${r.usuario_id !== S.session?.user?.id ? ' · ' + esc(S.equipe.find((u) => u.auth_user_id === r.usuario_id)?.nome || 'Vendedor') : ''}</div>
              ${rota ? `<div class="rasc-rota"><span class="bdg b-b">${esc(rota.nome)}</span>${isGestao() ? `<button type="button" class="btn bs bsm" data-tirar-rota="${esc(r.id)}">Tirar da rota</button>` : ''}</div>` : ''}
            </div>
            <button type="button" class="btn btn-draft bsm" data-editar-rascunho="${esc(r.id)}">${S.pdvCart.length ? 'Guardar atual e abrir' : 'Continuar venda'}</button>
          </div>`;
      }).join('') || '<div class="empty">Nenhum outro rascunho salvo.</div>'}
      ${podeRota ? `
        <form id="frmRascRota" class="rasc-rota-form">
          <div class="klbl">Incluir as notas marcadas em uma rota</div>
          <div class="fgrid2">
            <div class="field"><label for="rascRota">Rota *</label>
              <select class="inp" id="rascRota" required>
                <option value="">Escolha a rota</option>
                ${S.rotas.map((x) => `<option value="${esc(x.id)}" ${rotaInicial?.id === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}
              </select></div>
            <div class="field"><label for="rascData">Previsão de saída do caminhão</label>
              <input class="inp" id="rascData" type="date" min="${addDaysIso(0)}" value="${esc(dataSaidaValida(rotaInicial))}" /></div>
          </div>
          <div class="csub">O cliente de cada nota marcada passa a fazer parte desta rota, para a venda continuar na carga depois de finalizada. Nota sem cliente cadastrado não pode ser marcada.</div>
          <button type="submit" class="btn bp" id="btnRascIncluir" disabled>Marque as notas acima</button>
        </form>` : ''}
    `);
    const marcas = [...document.querySelectorAll('[data-marca-rascunho]')];
    const atualizarBotao = () => {
      const n = marcas.filter((m) => m.checked).length;
      const btn = $('#btnRascIncluir');
      if (!btn) return;
      btn.disabled = !n;
      btn.textContent = n ? `Incluir ${n} ${n === 1 ? 'nota' : 'notas'} na rota` : 'Marque as notas acima';
    };
    marcas.forEach((m) => m.addEventListener('change', atualizarBotao));
    $('#rascTodos')?.addEventListener('change', (e) => {
      // 1: "todas" nunca puxa nota que já está em outra rota
      const destino = $('#rascRota').value;
      marcas.forEach((m) => {
        const atual = rotaDoRascunho(S.pdvRascunhos.find((r) => r.id === m.dataset.marcaRascunho));
        m.checked = e.target.checked && !m.disabled && (!atual || atual.id === destino);
      });
      atualizarBotao();
    });
    $('#rascRota')?.addEventListener('change', (e) => {
      $('#rascData').value = dataSaidaValida(S.rotas.find((x) => x.id === e.target.value));
    });
    $('#frmRascRota')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rota = S.rotas.find((x) => x.id === $('#rascRota').value);
      const ids = new Set(marcas.filter((m) => m.checked).map((m) => m.dataset.marcaRascunho));
      if (!rota || !ids.size) return;
      const mudam = S.pdvRascunhos.filter((r) => ids.has(r.id))
        .map((r) => S.clientes.find((c) => c.id === r.pedido.clienteId))
        .filter((c) => c && c.rota !== rota.nome && S.rotas.some((x) => x.nome === c.rota));
      if (mudam.length && !window.confirm(`Estes clientes saem da rota atual e passam para ${rota.nome}:\n${[...new Set(mudam.map((c) => `${c.nome} (${c.rota})`))].join('\n')}\n\nContinuar?`)) return;
      $('#btnRascIncluir').disabled = true;
      const { qtd, avisos } = await incluirRascunhosNaRota(rota, S.pdvRascunhos.filter((r) => ids.has(r.id)),
        $('#rascData').value);
      closeModal();
      toast(`${qtd} ${qtd === 1 ? 'nota incluída' : 'notas incluídas'} na ${rota.nome}.${avisos.length ? ` Atenção: ${avisos.join('; ')}.` : ''}`);
      await loadAllData({ silencioso: true });
    });
    document.querySelectorAll('[data-tirar-rota]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rascunho = S.pdvRascunhos.find((r) => r.id === btn.dataset.tirarRota);
        if (!rascunho) return;
        btn.disabled = true;
        const ok = await mudarRotaRascunho(rascunho, 'nenhuma');
        toast(ok ? 'Nota tirada da rota. O rascunho continua salvo.' : 'O rascunho mudou em outra tela. Abra a lista de novo.');
        await abrirRascunhosPdv({ rotaId });
        render();
      });
    });
    document.querySelectorAll('[data-editar-rascunho]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (S.pdvSalvando || S.pdvBusy) return;
        const rascunho = S.pdvRascunhos.find((r) => r.id === btn.dataset.editarRascunho);
        if (!rascunho) return;
        if (S.pdvCart.length && !await salvarRascunhoPdv()) return;
        editarRascunhoPdv(rascunho);
      });
    });
    render();
  }

  function addToCart(codigo, qty = 1, { replace = false, preco = null } = {}) {
    const prod = S.produtos.find((p) => p.codigo === codigo);
    if (!prod || S.pdvPrecosCarregando) return;
    S.pdvOverrideBy = '';
    const qtd = Math.max(1, parseInt(qty, 10) || 1);
    const existing = S.pdvCart.find((x) => x.codigo === codigo);
    const unitario = preco ?? existing?.preco ?? precoPdv(prod);
    if (existing) {
      existing.qtd = replace ? qtd : existing.qtd + qtd;
      existing.preco = unitario;
    } else {
      S.pdvCart.push({
        codigo: prod.codigo,
        nome: prod.nome,
        preco: unitario,
        preco_minimo: Number(prod.preco_minimo || prod.preco * 0.9),
        desc_max_pct: Number(prod.desc_max_pct ?? 10),
        qtd,
        foto_url: prod.foto_url,
      });
    }
    S.pdvLast = {
      codigo: prod.codigo,
      nome: prod.nome,
      foto_url: prod.foto_url,
      preco: unitario,
      added: qtd,
      canUndo: !replace,
    };
    S.pdvQuery = '';
    S.pdvPick = 0;
    S.pdvStep = 'itens';
    render({ id: 'pdvSearch', pos: 0 });
  }

  function undoLastAdd() {
    const last = S.pdvLast;
    if (!last?.canUndo) return;
    S.pdvOverrideBy = '';
    const it = S.pdvCart.find((x) => x.codigo === last.codigo);
    if (it) {
      it.qtd -= last.added || 0;
      if (it.qtd <= 0) S.pdvCart = S.pdvCart.filter((x) => x.codigo !== last.codigo);
    }
    S.pdvLast = null;
    toast('Último item desfeito.');
    render({ id: 'pdvSearch', pos: 0 });
  }

  function openAddQtyModal(codigo, { editMode = false } = {}) {
    const prod = S.produtos.find((p) => p.codigo === codigo);
    if (!prod) return;
    const existing = S.pdvCart.find((x) => x.codigo === codigo);
    const empPdv = getEmpresaPdv();
    const isAtacado = !isFariasEmpresa(empPdv);
    const initialQty = editMode && existing ? existing.qtd : isAtacado ? '' : 1;
    if (S.pdvPrecosCarregando) return;
    const preco = existing?.preco ?? precoPdv(prod);
    const estoque = Number(prod.estoque || 0);

    openModal(`
      <div class="chead aq-head">
        <div>
          <div class="ctitle">${editMode ? 'Alterar quantidade no pedido' : 'Quantas peças?'}</div>
          <div class="csub">Digite a quantidade e toque em <strong>↵ ${editMode ? 'Salvar' : 'Adicionar'}</strong> (ou aperte Enter). A busca volta pronta para o próximo produto.</div>
        </div>
        <button class="btn bs bsm" data-close-modal>Fechar</button>
      </div>

      <div class="aq-prod">
        <img src="${esc(prod.foto_url)}" alt="" class="thumblg" />
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="bdg b-n">Cód. ${esc(prod.codigo)}</span>
            <span class="bdg b-o">${esc(prod.categoria_nome)}</span>
            <span class="bdg ${estoque === 0 ? 'b-r' : 'b-g'}">Estoque: ${fmtInt(estoque)}</span>
          </div>
          <div style="font-weight:700;font-size:13.5px;margin-top:4px">${esc(prod.nome)}</div>
          <div style="font-family:var(--disp);font-weight:800;font-size:16px;color:var(--bad);margin-top:2px">
            ${fmtMoney(preco)} <span style="font-size:13px;font-weight:600;color:var(--mut)">por ${esc(prod.unidade || 'UN')}${Number(prod.qtd_embalagem) > 1 ? ' (' + prod.qtd_embalagem + ' pçs)' : ''}</span>
          </div>
          ${existing && !editMode ? `<div class="csub" style="margin-top:2px;color:var(--burg)">Já tem <strong>${fmtInt(existing.qtd)}</strong> no carrinho (vamos somar a nova quantidade).</div>` : ''}
        </div>
      </div>

      <form id="frmAddQty" style="display:flex;flex-direction:column;gap:12px">
        ${editMode ? `<div class="field">
          <label for="aqPreco">Preço por peça</label>
          <input class="inp" id="aqPreco" type="number" inputmode="decimal" step="0.01" min="0.01" max="9999999999.99" value="${preco}" required />
          <span class="csub">Mínimo ${fmtMoney(existing.preco_minimo)}. Abaixo disso, precisa de aprovação.</span>
        </div>` : ''}
        <div>
          <div class="aq-qty-top">
            <div class="klbl" style="margin:0">Quantidade desejada</div>
            <div id="aqSubInline" class="aq-sub-inline">${fmtMoney(preco * (Number(initialQty) || 1))}</div>
          </div>
          <div class="aq-input-row">
            <button type="button" class="btn bs aq-step" id="aqMinus" aria-label="Diminuir quantidade">−</button>
            <input
              class="inp aq-input"
              id="aqInput"
              type="number"
              inputmode="numeric"
              enterkeyhint="done"
              min="1"
              step="1"
              required
              placeholder="Qtd"
              value="${initialQty}"
            />
            <button type="button" class="btn bs aq-step" id="aqPlus" aria-label="Aumentar quantidade">+</button>
            <button type="submit" class="btn bp aq-enter-btn" id="aqQuickSubmit" aria-label="${editMode ? 'Salvar quantidade' : 'Adicionar ao pedido'}">
              <span class="aq-enter-key" aria-hidden="true">↵</span>
              <span>${editMode ? 'Salvar' : 'Adicionar'}</span>
            </button>
          </div>
        </div>

        <div>
          <div class="klbl" style="margin-bottom:6px">Atalhos rápidos de atacado (define a quantidade)</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(72px,1fr));gap:6px">
            ${[1, 6, 12, 24, 50, 100]
              .map(
                (n) =>
                  `<button type="button" class="pbtn" data-aq-set="${n}" style="padding:8px 4px;font-size:14px">${n}${n === 12 ? ' (1dz)' : ''}</button>`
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
          <div id="aqSubVal" style="font-family:var(--disp);font-size:20px;font-weight:800;color:var(--bad)">${fmtMoney(preco * initialQty)}</div>
        </div>

        <div class="fbar" style="justify-content:space-between;margin-top:2px">
          <div>
            ${editMode && existing ? '<button type="button" class="btn bg" id="aqRemove">Remover item</button>' : ''}
          </div>
          <div class="fbar">
            <button type="button" class="btn bs" data-close-modal>Cancelar</button>
            <button type="submit" class="btn bp" id="aqConfirm" style="padding:9px 18px">
              ${editMode ? 'Atualizar item' : 'Adicionar ao pedido'}
            </button>
          </div>
        </div>
      </form>
    `);

    const bg = $('#modalBg');
    const box = $('#modalBox');
    bg.classList.add('mbg-qty');
    box.classList.add('mbox-qty');
    if (window.visualViewport) {
      const syncVv = () => {
        bg.style.setProperty('--vv-h', `${Math.round(window.visualViewport.height)}px`);
        bg.style.setProperty('--vv-top', `${Math.max(0, Math.round(window.visualViewport.offsetTop))}px`);
      };
      syncVv();
      window.visualViewport.addEventListener('resize', syncVv);
      window.visualViewport.addEventListener('scroll', syncVv);
      modalCleanup = () => {
        window.visualViewport.removeEventListener('resize', syncVv);
        window.visualViewport.removeEventListener('scroll', syncVv);
      };
    }

    const inp = $('#aqInput');
    const precoInp = $('#aqPreco');
    const subEl = $('#aqSubVal');
    const subInlineEl = $('#aqSubInline');
    const warnEl = $('#aqWarn');

    function syncPreview() {
      const q = Math.max(1, parseInt(inp.value, 10) || 1);
      const subTxt = fmtMoney((precoInp ? Number(precoInp.value) : preco) * q);
      subEl.textContent = subTxt;
      if (subInlineEl) subInlineEl.textContent = subTxt;
      if (warnEl) warnEl.style.display = q > estoque ? 'block' : 'none';
    }

    const keepFocusOnPress = (el) => {
      el?.addEventListener('pointerdown', (ev) => ev.preventDefault());
      el?.addEventListener('mousedown', (ev) => ev.preventDefault());
    };
    keepFocusOnPress($('#aqQuickSubmit'));
    keepFocusOnPress($('#aqMinus'));
    keepFocusOnPress($('#aqPlus'));
    document.querySelectorAll('[data-aq-set], [data-aq-add]').forEach(keepFocusOnPress);

    inp.addEventListener('input', syncPreview);
    precoInp?.addEventListener('input', syncPreview);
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
      S.pdvOverrideBy = '';
      closeModal();
      toast(`"${prod.nome}" removido do pedido.`);
      render();
    });

    $('#frmAddQty')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const rawQty = parseInt(inp.value, 10);
      if (!Number.isFinite(rawQty) || rawQty < 1) {
        inp.focus();
        inp.reportValidity?.();
        return;
      }
      const q = Math.max(1, rawQty);
      // Ordem importa no iPhone: a busca recebe o foco (dentro do mesmo toque) antes de o modal sumir.
      addToCart(codigo, q, { replace: editMode, preco: precoInp ? Number(precoInp.value) : null });
      if (document.activeElement?.id !== 'pdvSearch') focusPdvSearchNow();
      closeModal();
      toast(editMode ? `Quantidade atualizada para ${q}x ${prod.nome}` : `+${q}x ${prod.nome} adicionados ao pedido!`);
    });

    syncPreview();
    inp.focus();
    inp.select();
  }

  function changeCartQty(codigo, delta) {
    const idx = S.pdvCart.findIndex((x) => x.codigo === codigo);
    if (idx < 0) return;
    S.pdvOverrideBy = '';
    S.pdvCart[idx].qtd += delta;
    if (S.pdvCart[idx].qtd <= 0) S.pdvCart.splice(idx, 1);
    render();
  }

  async function carregarPixDoMomento() {
    if (S.pdvForma !== 'Pix') return;
    S.pdvPixCarregando = true;
    render();
    try {
      const { total } = pdvTotals();
      const { data, error } = await sb.rpc('pix_atual_venda_cn', { p_valor: Number(total || 0) });
      if (!error) S.pdvPixAtual = data || null;
    } catch (err) {
      console.error(err);
    } finally {
      S.pdvPixCarregando = false;
      render();
    }
  }

  // ---------- Primeiro limite de crédito (pergunta ao finalizar venda a prazo) ----------
  const LIMITE_CREDITO_MAXIMO = 1000000; // mesmo teto de public.definir_primeiro_limite_cn no banco
  const ESPERA_GRAVAR_LIMITE_MS = 12000; // internet ruim: passou disso, desiste do limite e segue a venda

  // Entende "500", "500,00", "1.500,00" e "1500.50". Devolve NaN quando não dá para entender.
  function parseValorReais(texto) {
    let s = String(texto ?? '').replace(/R\$/i, '').replace(/\s/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d+(\.\d{0,2})?$/.test(s)) return NaN;
    return Number(s);
  }

  // Cliente sem limite (0) numa venda a prazo: oferece cadastrar o primeiro limite antes de fechar.
  // Esta pergunta nunca impede a venda: "Agora não" e qualquer falha ao gravar seguem para a venda;
  // fechar a janela (Fechar, Esc ou toque fora) volta ao carrinho como estava, sem finalizar.
  function openPrimeiroLimiteModal(cli, opcoes) {
    const cliId = cli.id;
    let aberto = true; // vira false quando a janela fecha
    let gravando = false;
    const estiloBotao = 'min-height:48px;font-size:15px';

    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Limite de crédito</div>
          <div class="csub">${esc(cli.nome)}</div>
        </div>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <div id="plPergunta" style="display:flex;flex-direction:column;gap:8px">
        <div style="font-size:15px;font-weight:600;margin-bottom:4px">Este cliente ainda não tem limite de crédito. Quer cadastrar agora?</div>
        <button type="button" class="btn bp bblock" id="plSim" style="${estiloBotao}">Sim</button>
        <button type="button" class="btn bs bblock" id="plAgoraNao" style="${estiloBotao}">Agora não</button>
        <div class="csub" style="text-align:center">"Agora não" finaliza a venda sem limite. "Fechar" volta ao pedido.</div>
      </div>
      <form id="plForm" style="display:none;flex-direction:column;gap:8px">
        <div class="field">
          <label for="plValor">Quanto este cliente pode comprar a prazo?</label>
          <input class="inp" id="plValor" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" maxlength="14" placeholder="Ex.: 500,00" style="font-size:18px;min-height:48px" />
          <span class="csub" id="plDica">Valor em R$, maior que zero.</span>
        </div>
        <button type="submit" class="btn bp bblock" id="plConfirmar" style="${estiloBotao}">Gravar limite e finalizar venda</button>
        <button type="button" class="btn bs bblock" id="plAgoraNao2" style="${estiloBotao}">Agora não</button>
      </form>
    `);

    // No celular a janela acompanha a área visível (mesmo ajuste da janela de quantidade),
    // para o teclado numérico não cobrir o campo nem os botões.
    const bg = $('#modalBg');
    $('#modalBox').classList.add('mbox-qty');
    bg.classList.add('mbg-qty');
    let syncVv = null;
    if (window.visualViewport) {
      syncVv = () => {
        bg.style.setProperty('--vv-h', `${Math.round(window.visualViewport.height)}px`);
        bg.style.setProperty('--vv-top', `${Math.max(0, Math.round(window.visualViewport.offsetTop))}px`);
      };
      syncVv();
      window.visualViewport.addEventListener('resize', syncVv);
      window.visualViewport.addEventListener('scroll', syncVv);
    }
    modalCleanup = () => {
      aberto = false;
      if (syncVv) {
        window.visualViewport.removeEventListener('resize', syncVv);
        window.visualViewport.removeEventListener('scroll', syncVv);
      }
    };

    const inp = $('#plValor');
    const dica = $('#plDica');
    const botoes = ['#plSim', '#plAgoraNao', '#plConfirmar', '#plAgoraNao2'].map((sel) => $(sel));

    // Segue para a venda sem a pessoa precisar apertar "Finalizar" de novo
    const seguirVenda = (notaLimite = '') => {
      if (!aberto) return;
      closeModal();
      void fecharVenda({ ...opcoes, limiteRespondido: true, notaLimite });
    };
    const lerValor = () => {
      const valor = parseValorReais(inp.value);
      if (!Number.isFinite(valor) || valor <= 0) return { erro: 'Digite um valor em R$ maior que zero.' };
      if (!isGestao() && valor > PRIMEIRO_LIMITE_VENDEDOR) {
        return { erro: `Você pode cadastrar até ${fmtMoney(PRIMEIRO_LIMITE_VENDEDOR)}. Acima disso, chame o gerente.` };
      }
      if (valor > LIMITE_CREDITO_MAXIMO) return { erro: `O máximo é ${fmtMoney(LIMITE_CREDITO_MAXIMO)}.` };
      return { valor };
    };

    $('#plSim').addEventListener('click', () => {
      $('#plPergunta').style.display = 'none';
      $('#plForm').style.display = 'flex';
      inp.focus();
    });
    $('#plAgoraNao').addEventListener('click', () => seguirVenda());
    $('#plAgoraNao2').addEventListener('click', () => seguirVenda());
    inp.addEventListener('input', () => {
      const r = lerValor();
      dica.style.color = '';
      dica.textContent = r.valor ? `Limite a cadastrar: ${fmtMoney(r.valor)}` : 'Valor em R$, maior que zero.';
    });

    $('#plForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (gravando) return;
      const r = lerValor();
      if (r.erro) {
        dica.textContent = r.erro;
        dica.style.color = 'var(--bad)';
        inp.focus();
        return;
      }
      gravando = true;
      botoes.forEach((b) => { b.disabled = true; });
      inp.readOnly = true;
      $('#plConfirmar').textContent = 'Gravando limite...';

      let erro = null;
      let gravado = r.valor;
      try {
        const resposta = await Promise.race([
          sb.rpc('definir_primeiro_limite_cn', { p_cliente: cliId, p_limite: r.valor }),
          new Promise((resolve) => setTimeout(() => resolve({ error: { message: 'tempo esgotado' } }), ESPERA_GRAVAR_LIMITE_MS)),
        ]);
        erro = resposta?.error || null;
        if (!erro && Number(resposta?.data?.limite_credito) > 0) gravado = Number(resposta.data.limite_credito);
      } catch (err) {
        erro = err || { message: 'falha' };
      }

      if (!erro) {
        // Cliente em memória já fica com o limite novo, para os avisos do PDV refletirem o valor
        const emMemoria = S.clientes.find((c) => c.id === cliId);
        if (emMemoria) emMemoria.limite_credito = gravado;
        toast(`Limite de ${fmtMoney(gravado)} cadastrado.`);
        if (aberto) seguirVenda(` Limite de ${fmtMoney(gravado)} cadastrado para o cliente.`);
        else render(); // a pessoa fechou a janela enquanto gravava: fica no pedido, já com o limite
        return;
      }
      console.error(erro);
      // CN001 = o banco avisou que o cliente já tem limite (outra pessoa cadastrou um instante antes)
      const jaTinha = erro.code === 'CN001' || /já tem limite/i.test(String(erro.message || ''));
      const aviso = jaTinha
        ? 'Este cliente já tem limite de crédito (cadastrado agora há pouco).'
        : 'Não deu para gravar o limite agora.';
      if (!aberto) return;
      toast(`${aviso} A venda segue normalmente.`);
      seguirVenda(jaTinha ? ` ${aviso}` : ' O limite do cliente não foi gravado.');
    });

    $('#plSim').focus();
  }

  // ---------- Confirmação do contato na primeira venda ----------
  function precisaConfirmarContato(cli) {
    // Sem a coluna no banco (migração 20 não aplicada) não pergunta nada
    if (!cli || !('contato_confirmado_em' in cli) || cli.contato_confirmado_em) return false;
    return !/consumidor final|cliente avulso|^balc[aã]o/i.test(String(cli.nome || '').trim());
  }

  function openConfirmarContatoModal(cli, opcoes) {
    const rotas = (S.rotas || []).map((r) => r.nome);
    const naRota = rotas.includes(cli.rota) ? cli.rota : '';
    const rotaDaCidade = (cidade) => {
      const c = foldText(cidade || '');
      return c ? (S.rotas || []).find((r) => (r.cidades || []).some((x) => x && c.startsWith(foldText(x))))?.nome : undefined;
    };
    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Confirme o contato do cliente</div>
          <div class="csub">${esc(cli.nome)} · primeira venda no painel</div>
        </div>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <form id="ccForm" class="card-body" novalidate>
        <div class="field"><label for="ccWpp">WhatsApp com DDD</label>
          <input class="inp" id="ccWpp" inputmode="tel" autocomplete="off" value="${esc(cli.whatsapp || cli.telefone || '')}" placeholder="(33) 99999-9999" /></div>
        <div class="field"><label for="ccCidade">Cidade</label>
          <input class="inp" id="ccCidade" autocomplete="off" value="${esc(cli.cidade || '')}" /></div>
        <div class="field"${rotas.length ? '' : ' style="display:none"'}><label for="ccRota">Vai em rota do caminhão?</label>
          <select class="inp" id="ccRota">
            <option value="">Não vai em rota</option>
            ${rotas.map((n) => `<option value="${esc(n)}"${n === naRota ? ' selected' : ''}>${esc(n)}</option>`).join('')}
          </select>
          <div class="csub" id="ccDica" style="margin-top:4px"></div></div>
        <div id="ccErro" class="csub" style="color:var(--bad)" role="alert"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button type="submit" class="btn bp" id="ccOk">Confirmar e finalizar</button>
          <button type="button" class="btn bs" id="ccDepois">Agora não</button>
        </div>
      </form>`);

    let aberto = true;
    let gravando = false;
    modalCleanup = () => { aberto = false; };
    const seguirVenda = () => {
      if (!aberto) return;
      closeModal();
      void fecharVenda({ ...(opcoes?.limiteRespondido === true ? opcoes : {}), contatoRespondido: true });
    };
    const dica = () => {
      const r = rotaDaCidade($('#ccCidade').value);
      $('#ccDica').textContent = r && r !== $('#ccRota').value ? `Essa cidade tem rota: ${r}.` : '';
    };
    $('#ccCidade').addEventListener('input', dica);
    $('#ccRota').addEventListener('change', dica);
    dica();
    $('#ccDepois').addEventListener('click', seguirVenda);
    $('#ccForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (gravando) return;
      let fone = onlyDigits($('#ccWpp').value);
      if (fone.length > 11 && fone.startsWith('55')) fone = fone.slice(2);
      if (fone.length !== 10 && fone.length !== 11) {
        $('#ccErro').textContent = 'Digite o número com DDD. Se o cliente não tiver, toque em "Agora não".';
        $('#ccWpp').focus();
        return;
      }
      gravando = true;
      $('#ccOk').disabled = true;
      $('#ccDepois').disabled = true;
      $('#ccOk').textContent = 'Gravando...';
      let resposta;
      try {
        resposta = await Promise.race([
          sb.rpc('confirmar_contato_cliente_cn', {
            p_cliente: cli.id,
            p_whatsapp: fone,
            p_cidade: $('#ccCidade').value.trim(),
            // Sem a lista de rotas carregada, não mexe na rota do cliente
            p_rota: rotas.length ? $('#ccRota').value : null,
          }),
          new Promise((resolve) => setTimeout(() => resolve({ error: { message: 'tempo esgotado' } }), ESPERA_GRAVAR_LIMITE_MS)),
        ]);
      } catch (err) {
        resposta = { error: err };
      }
      if (resposta?.error) {
        console.error(resposta.error);
        toast('Não deu para gravar o contato agora. A venda segue normalmente.');
      } else {
        const emMemoria = S.clientes.find((c) => c.id === cli.id);
        if (emMemoria && resposta?.data) Object.assign(emMemoria, resposta.data);
        toast('Contato confirmado.');
        if (!aberto) render();
      }
      seguirVenda();
    });
  }

  // opcoes.limiteRespondido: a pergunta do primeiro limite já foi respondida nesta finalização.
  // (O botão "Finalizar" chama esta função com o evento do clique, que não tem esse campo.)
  async function fecharVenda(opcoes) {
    if (!S.pdvCart.length || S.pdvBusy || S.pdvSalvando || S.pdvPrecosCarregando) return;
    aplicarMinimosPagamentoPdv();
    if (!S.pdvForma) {
      toast('Escolha a forma de pagamento antes de finalizar.');
      return;
    }
    if (S.pdvForma === 'Cheque' && !S.pdvCheques.length) {
      toast('Informe os dados do cheque (manual ou por foto) antes de finalizar.');
      return;
    }
    const { cli, descPct, needsOverride } = pdvTotals();
    const nomeLivre = (S.pdvCliNomeLivre || '').trim();
    if (S.pdvForma === 'A prazo' && !cli) {
      toast('Para venda a prazo, selecione um cliente cadastrado.');
      $('#pdvCliSearch')?.focus();
      return;
    }
    if (!cli && !nomeLivre) {
      toast('Preencha o cliente antes de finalizar a venda.');
      $('#pdvCliSearch')?.focus();
      return;
    }
    if (needsOverride && (!isGestao() || !S.pdvOverrideBy)) {
      const t0 = pdvTotals();
      const motivo = t0.vencidoBlocked ? `${textoVencido(t0.venc)}. ` : '';
      toast(isGestao() ? `${motivo}Toque em "Aprovar esta venda" antes de finalizar.` : `${motivo}Chame o gerente para liberar.`);
      return;
    }
    // Venda a prazo para cliente ainda sem limite: pergunta se quer cadastrar (vale para venda nova e rascunho).
    // A resposta chama fecharVenda de novo com limiteRespondido; fechar a janela deixa o carrinho como está.
    if (S.pdvForma === 'A prazo' && cli && Number(cli.limite_credito || 0) === 0 && opcoes?.limiteRespondido !== true) {
      openPrimeiroLimiteModal(cli, opcoes);
      return;
    }
    // Primeira venda de cada cliente no painel: pede para conferir WhatsApp, cidade e rota.
    // "Agora não" segue a venda e a pergunta volta na próxima compra.
    if (precisaConfirmarContato(cli) && opcoes?.contatoRespondido !== true) {
      openConfirmarContatoModal(cli, opcoes);
      return;
    }

    S.pdvBusy = true;
    render();
    try {
      const emp = getEmpresaPdv();
      const rascunho = S.pdvRascunho;
      const argumentos = {
        p_empresa_id: emp.id || null,
        p_cliente_ref_id: cli ? cli.id : null,
        p_cliente_nome: cli ? cli.nome : nomeLivre,
        p_vendedor_nome: S.perfil?.nome || 'Balcão',
        p_forma_pagamento: S.pdvForma,
        p_prazo_dias: getPrazoDiasAtual(),
        p_desconto_pct: descPct,
        p_entrega_tipo: S.pdvEntrega,
        p_autorizado_por: S.pdvOverrideBy || null,
        p_itens: S.pdvCart.map((it) => ({ codigo: it.codigo, qtd: it.qtd, preco: it.preco })),
        p_cheques: S.pdvForma === 'Cheque' ? S.pdvCheques : null,
        p_pix_id: S.pdvForma === 'Pix' && S.pdvPixAtual?.id ? S.pdvPixAtual.id : null,
      };
      const { data, error } = rascunho
        ? await sb.rpc('finalizar_rascunho_venda_v2_cn', {
            ...argumentos, p_rascunho_id: rascunho.id, p_rascunho_versao: rascunho.versao,
          })
        : await sb.rpc('fechar_venda_v2_cn', argumentos);
      if (error) throw error;

      if (rascunho) S.pdvRascunhos = S.pdvRascunhos.filter((r) => r.id !== rascunho.id);
      resetPdvPedido();
      S.pdvClientId = '';
      const detalheToast = data?.cheques_registrados > 0
        ? ` ${data.cheques_registrados} ${data.cheques_registrados === 1 ? 'cheque em caixa' : 'cheques em caixa'} e estoque atualizado.`
        : data?.pix_registrado
          ? ' Pix do dia e estoque atualizados.'
          : ' Estoque atualizado.';
      toast(`Venda ${data.numero_pedido} fechada!${detalheToast}${typeof opcoes?.notaLimite === 'string' ? opcoes.notaLimite : ''}`);
      await loadAllData({ silencioso: true });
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
  function renderValoresToggle() {
    return `<button type="button" class="btn bs valores-toggle" id="btnMostrarValores" aria-pressed="${S.mostrarValores}">
      <span aria-hidden="true">${S.mostrarValores ? ICONS.olhoFechado : ICONS.eye}</span>
      ${S.mostrarValores ? 'Ocultar valores' : 'Mostrar valores'}
    </button>`;
  }

  function renderOlhoTopo() {
    const lbl = S.mostrarValores ? 'Ocultar valores' : 'Mostrar valores';
    return `<button type="button" class="icon-btn" data-mostrar-valores aria-pressed="${S.mostrarValores}" title="${lbl}" aria-label="${lbl}">${S.mostrarValores ? ICONS.olhoFechado : ICONS.eye}</button>`;
  }

  function valorFinanceiro(valor) {
    return S.mostrarValores ? fmtMoney(valor) : '<span class="valor-oculto" aria-label="Valor oculto">••••</span>';
  }

  // ---------- Contas a prazo (CN-1): pago / restante / parcial ----------
  // Se a migração ainda não estiver aplicada, valor_pago não existe e tudo se comporta como antes (pago = 0).
  function centavos(n) {
    return Math.round(Number(n || 0) * 100) / 100;
  }

  function vendaPago(v) {
    return Math.max(0, centavos(v?.valor_pago));
  }

  function vendaRestante(v) {
    return Math.max(0, centavos(Number(v?.total || 0) - vendaPago(v)));
  }

  function vendaAberta(v) {
    return v?.status === 'Em aberto' || v?.status === 'Vencido';
  }

  function vendaParcial(v) {
    const pago = vendaPago(v);
    return vendaAberta(v) && pago > 0 && pago < centavos(v?.total);
  }

  function seloParcial(v) {
    return vendaParcial(v) ? ' <span class="bdg b-parcial">Parcial</span>' : '';
  }

  // Valor de uma nota em aberto: restante em destaque; se parcial, mostra Original / Pago / Restante
  function valoresNotaHtml(v, fmt = fmtMoney) {
    if (!vendaParcial(v)) return `<strong>${fmt(vendaRestante(v))}</strong>`;
    return `<span class="nota-valores">
        <span>Original <b>${fmt(v.total)}</b></span>
        <span>Pago <b class="nota-pago">${fmt(vendaPago(v))}</b></span>
        <span>Restante <strong>${fmt(vendaRestante(v))}</strong></span>
      </span>`;
  }

  // Notas em aberto do cliente na ordem em que o banco abate (FIFO)
  function notasAbertasCliente(clienteId, empresaId) {
    const vistos = new Set();
    const lista = [];
    for (const v of [...(S.vendasReceber || []), ...(S.vendas || [])]) {
      if (!v || vistos.has(v.id) || v.cliente_ref_id !== clienteId || !vendaAberta(v)) continue;
      if (empresaId !== undefined && (v.empresa_id || null) !== (empresaId || null)) continue;
      vistos.add(v.id);
      lista.push(v);
    }
    return lista.sort((a, b) =>
      (a.data_vencimento || '9999-12-31').localeCompare(b.data_vencimento || '9999-12-31')
      || String(a.fechada_em || '').localeCompare(String(b.fechada_em || ''))
      || String(a.id).localeCompare(String(b.id)));
  }

  // Texto de cobrança pelo WhatsApp (só monta o texto; quem abre o WhatsApp é o botão).
  // Usa sempre o que FALTA pagar de cada nota (vendaRestante), nunca o total original.
  // Uma nota só: frase curta. Várias: vencidas primeiro, até 5 na lista, e os totais.
  function montarTextoCobranca(cli, notas) {
    const din = (n) => fmtMoney(n).replace(/\u00a0/g, ' ');
    const hoje = addDaysIso(0);
    const lista = (notas || []).filter((v) => vendaRestante(v) > 0);
    const nome = (cli && cli.nome) || '';
    const ola = nome ? `Olá ${nome}!` : 'Olá!';
    const venceu = (v) => v.status === 'Vencido' || Boolean(v.data_vencimento && String(v.data_vencimento).slice(0, 10) < hoje);
    const vencidas = lista.filter(venceu);
    const aVencer = lista.filter((v) => !venceu(v));
    const soma = (arr) => centavos(arr.reduce((t, v) => t + vendaRestante(v), 0));

    if (lista.length === 1) {
      const v = lista[0];
      const valor = vendaParcial(v) ? `paga em parte, falta ${din(vendaRestante(v))}` : din(vendaRestante(v));
      const quando = v.data_vencimento
        ? `, ${venceu(v) ? 'que venceu' : 'com vencimento'} em ${fmtDateBr(v.data_vencimento)}`
        : '';
      return `${ola} Tudo bem? Passando para lembrar da nota ${v.numero_pedido} (${valor})${quando}, na CN Variedades. Se já pagou, é só me avisar. Qualquer dúvida estou por aqui!`;
    }

    const linhas = [`${ola} Tudo bem? Aqui é da CN Variedades.`];
    if (!vencidas.length) {
      linhas.push(`Passando para lembrar que você tem ${din(soma(aVencer))} em aberto.`);
      const prox = aVencer.map((v) => v.data_vencimento).filter(Boolean).sort()[0];
      if (prox) linhas.push(`O próximo vencimento é em ${fmtDateBr(prox)}.`);
    } else {
      linhas.push('Passando para lembrar das notas que estão em aberto:');
      const itens = [...vencidas, ...aVencer].slice(0, 5).map((v) => {
        const quando = v.data_vencimento ? ` · ${venceu(v) ? 'venceu' : 'vence'} em ${fmtDateBr(v.data_vencimento)}` : '';
        return `- Nota ${v.numero_pedido}${quando} · falta ${din(vendaRestante(v))}`;
      });
      linhas.push(itens.join('\n'));
      const resto = lista.length - itens.length;
      if (resto > 0) linhas.push(`e mais ${resto} ${resto === 1 ? 'nota' : 'notas'}`);
      linhas.push(`Total vencido: ${din(soma(vencidas))}`);
      if (aVencer.length) linhas.push(`Total a vencer: ${din(soma(aVencer))}`);
      if (aVencer.length) linhas.push(`Total que falta pagar: ${din(soma(lista))}`);
    }
    linhas.push('Se já pagou, é só me avisar. Qualquer dúvida estou por aqui!');
    linhas.push('CN Variedades');
    return linhas.join('\n');
  }

  function nomeEmpresa(id) {
    const e = S.empresas.find((x) => x.id === id);
    return e ? e.nome_fantasia || e.razao_social || 'Empresa' : 'Sem empresa';
  }

  // ---------- Contas vencidas no Início: filtros por dias e adiamento (ajudantes puros) ----------
  const VENC_FILTROS = [
    { id: 'todas', lbl: 'Todas' },
    { id: '60', lbl: '60+ dias' },
    { id: '30', lbl: '30+ dias' },
    { id: '15', lbl: '15+ dias' },
    { id: 'hoje', lbl: 'Vencem hoje' },
    { id: 'periodo', lbl: 'Outro período' },
  ];
  const VENC_PAGINA = 20;
  const ADIAR_MAX_DIAS = 730; // teto de sanidade (pega ano digitado errado); o banco confere o mesmo

  function dataIsoValida(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  function somarDiasIso(iso, dias) {
    const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d + Number(dias || 0))).toISOString().slice(0, 10);
  }

  // Dias de a até b (b - a), em datas AAAA-MM-DD
  function diasEntreIso(a, b) {
    const pa = String(a).slice(0, 10).split('-').map(Number);
    const pb = String(b).slice(0, 10).split('-').map(Number);
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
  }

  // Quantos dias a nota está atrasada (negativo = ainda vai vencer)
  function atrasoEmDias(v, hojeIso) {
    return v && v.data_vencimento ? diasEntreIso(v.data_vencimento, hojeIso) : 0;
  }

  function textoAtraso(dias) {
    if (dias > 1) return `há ${dias} dias`;
    if (dias === 1) return 'há 1 dia';
    if (dias === 0) return 'vence hoje';
    if (dias === -1) return 'vence amanhã';
    return `vence em ${-dias} dias`;
  }

  // Notas abertas, com valor que falta e vencimento, da mais antiga para a mais nova.
  //  todas: já vencidas · 60/30/15: atrasadas há N dias ou mais · hoje: vencimento hoje
  //  periodo: vencimento entre "de" e "até" (qualquer um dos dois pode ficar vazio)
  function filtrarContasVencidas(vendas, filtro, hojeIso, { empresaId = null, de = '', ate = '' } = {}) {
    if (filtro === 'periodo' && de && ate && de > ate) return [];
    return (vendas || [])
      .filter((v) => {
        if (!v || !vendaAberta(v) || vendaRestante(v) <= 0 || !v.data_vencimento) return false;
        if (empresaId && v.empresa_id !== empresaId) return false;
        const venc = String(v.data_vencimento).slice(0, 10);
        const atraso = diasEntreIso(venc, hojeIso);
        if (filtro === 'hoje') return atraso === 0;
        if (filtro === 'periodo') return (!de || venc >= de) && (!ate || venc <= ate);
        if (filtro === 'todas') return atraso > 0;
        const n = Number(filtro);
        return atraso > 0 && atraso >= n;
      })
      .sort((a, b) =>
        String(a.data_vencimento).localeCompare(String(b.data_vencimento))
        || String(a.fechada_em || '').localeCompare(String(b.fechada_em || ''))
        || String(a.id).localeCompare(String(b.id)));
  }

  // Nova data do adiamento: soma os dias ao MAIOR entre o vencimento atual e hoje
  function novaDataAdiamento(vencIso, hojeIso, dias) {
    const venc = String(vencIso).slice(0, 10);
    return somarDiasIso(venc > hojeIso ? venc : hojeIso, dias);
  }

  // '' = data boa; senão a frase de erro (mesmas regras do banco)
  function erroNovaDataAdiamento(vencIso, hojeIso, novaIso) {
    if (!novaIso) return 'Escolha a nova data.';
    if (!dataIsoValida(novaIso)) return 'Data inválida.';
    if (novaIso < hojeIso) return 'A nova data não pode ser no passado.';
    if (novaIso <= String(vencIso).slice(0, 10)) return `A nova data precisa ser depois do vencimento atual (${fmtDateBr(vencIso)}).`;
    if (novaIso > somarDiasIso(hojeIso, ADIAR_MAX_DIAS)) return 'Data muito distante. O máximo é 2 anos a partir de hoje.';
    return '';
  }

  // A função do banco ainda não foi criada (PostgREST: PGRST202 / "Could not find the function")
  function rpcInexistente(err) {
    const msg = String(err?.message || '');
    return err?.code === 'PGRST202' || err?.code === '42883'
      || /could not find the function|function .* does not exist/i.test(msg);
  }
  // ---------- fim: contas vencidas (ajudantes puros) ----------

  // UUID para a chave de idempotência (evita baixa duplicada em clique duplo / rede lenta)
  function novaChaveIdempotencia() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const b = new Uint8Array(16);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(b);
    else for (let i = 0; i < 16; i += 1) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  function renderSalvarRascunho() {
    return `<button type="button" class="btn btn-draft bblock" id="btnSalvarRascunho" ${S.pdvCart.length ? '' : 'disabled'}>
      ${ICONS.draft}
      <span>${S.pdvSalvando ? 'Salvando rascunho...' : !isGestao() && pdvTotals().needsOverride ? 'Guardar para aprovação' : S.pdvRascunho ? 'Salvar alterações do rascunho' : 'Guardar como rascunho'}</span>
    </button>`;
  }

  function resumoVendedor(usuario) {
    return S.vendasDiaPorVendedor[usuario?.auth_user_id] || { valor: 0, pedidos: 0 };
  }

  function renderMinhaMeta() {
    const resumo = resumoVendedor(S.perfil);
    const meta = Number(S.perfil?.meta_diaria || 0);
    return `<section class="card venda-meta">
      <div><div class="klbl">Minhas vendas hoje</div><strong class="kval">${resumo.pedidos} ${resumo.pedidos === 1 ? 'venda' : 'vendas'}</strong></div>
      <div><div class="klbl">Meu total hoje</div><strong>${fmtMoney(resumo.valor)}</strong></div>
      <div><div class="klbl">Minha meta</div><strong>${meta ? fmtMoney(meta) : 'Sem meta'}</strong></div>
      ${meta ? `<progress aria-label="Progresso da meta diária" max="${meta}" value="${Math.min(meta, Number(resumo.valor))}"></progress>` : ''}
    </section>`;
  }

  function renderVendedor() {
    return `
      ${renderMinhaMeta()}
      <button type="button" class="dash-shortcut dash-shortcut-sale venda-rapida-link" data-go-tab="pdv">
        <span class="dash-shortcut-icon" aria-hidden="true">${ICONS.pdv}</span>
        <span class="dash-shortcut-label">Venda rápida</span>
      </button>
      <section class="card">
        <h2 class="ctitle">Minhas vendas de hoje</h2>
        ${S.vendas.filter((v) => isToday(v.fechada_em) && v.status !== 'Cancelado' && v.origem !== 'saldo_anterior').map((v) => `
          <div class="lrow">
            <div><strong>${esc(v.cliente_nome)}</strong><div class="csub">${esc(v.numero_pedido)}</div></div>
            <div class="fbar"><strong>${fmtMoney(v.total)}</strong><button type="button" class="btn bs bsm" data-receipt="${esc(v.id)}">Nota</button></div>
          </div>`).join('') || '<div class="empty">Nenhuma venda finalizada hoje.</div>'}
      </section>`;
  }

  function renderEquipe() {
    const pendentes = S.equipe.filter((u) => !u.ativo);
    return `
      ${isDono() ? `<section class="card" style="margin-bottom:14px;${pendentes.length ? 'background:#FFF8E7;border-color:#E5B95C' : ''}">
        <div class="chead" style="margin-bottom:6px">
          <div>
            <h2 class="ctitle">Aprovação de acessos (${pendentes.length} ${pendentes.length === 1 ? 'pendente' : 'pendentes'})</h2>
            <div class="csub">Libere com 1 clique quem estiver aguardando aprovação do dono</div>
          </div>
          <button type="button" class="btn bp" id="btnNovoUsuario">+ Cadastrar usuário</button>
        </div>
        ${pendentes.length ? pendentes.map((u) => `
          <div class="lrow">
            <div>
              <strong>${esc(u.nome)}</strong> <span class="bdg b-a">Aguardando aprovação</span>
              <div class="csub">${esc(u.email)}</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <label class="csub">Perfil <select class="inp" style="width:auto;display:inline-block" aria-label="Perfil de ${esc(u.nome)}">${[...new Set(['vendedor', 'gerente', u.papel])].map((papel) => `<option ${papel === u.papel ? 'selected' : ''}>${esc(papel)}</option>`).join('')}</select></label>
              <button type="button" class="btn bwa bsm" data-aprovar-usuario="${esc(u.id)}">Aprovar acesso</button>
            </div>
          </div>`).join('') : '<div class="csub">Nenhum usuário pendente no momento. Todos os acessos cadastrados estão liberados.</div>'}
      </section>
      ${renderConviteEquipe()}` : ''}
      <section class="card">
        <div class="chead"><h2 class="ctitle">Equipe e metas do dia (${S.equipe.length})</h2></div>
        ${S.equipe.map((u) => {
          const atual = resumoVendedor(u);
          const proprio = u.auth_user_id === S.session.user.id;
          return `<div class="lrow equipe-linha">
            <div>
              <strong>${esc(u.nome)}</strong> <span class="bdg ${u.ativo ? 'b-g' : 'b-a'}">${u.ativo ? 'Aprovado' : 'Aguardando aprovação'}</span>
              <div class="csub">${esc(u.email)} · ${esc(u.papel)}</div>
              <div class="csub">${fmtMoney(atual.valor)} em ${atual.pedidos} ${atual.pedidos === 1 ? 'pedido' : 'pedidos'}</div>
            </div>
            ${isDono() ? `<form class="equipe-form" data-editar-perfil="${esc(u.id)}">
              <label>Perfil <select class="inp" name="papel" ${proprio ? 'disabled' : ''}>${['vendedor','gerente','dono'].map((papel) => `<option ${papel === u.papel ? 'selected' : ''}>${papel}</option>`).join('')}</select></label>
              <label>Meta diária (R$) <input class="inp" name="meta" type="number" min="0" step="0.01" value="${Number(u.meta_diaria || 0)}" required /></label>
              <label class="equipe-ativo"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''} ${proprio ? 'disabled' : ''} /> Aprovado</label>
              ${!u.ativo && !proprio ? `<button type="button" class="btn bwa bsm" data-aprovar-usuario="${esc(u.id)}">Aprovar</button>` : ''}
              <button type="submit" class="btn bp">Salvar</button>
            </form>` : `<span class="bdg b-n">Meta: ${Number(u.meta_diaria) ? fmtMoney(u.meta_diaria) : 'Sem meta'}</span>`}
          </div>`;
        }).join('')}
      </section>`;
  }

  // ---------- Convite para a equipe (link de cadastro) ----------
  function linkConviteEquipe(codigo) {
    return `${location.origin}${location.pathname}?convite=${encodeURIComponent(codigo)}`;
  }

  function renderConviteEquipe() {
    const convite = S.conviteEquipe.dados;
    return `
      <section class="card" id="cardConviteEquipe" style="margin-bottom:14px">
        <div class="chead" style="margin-bottom:6px">
          <div>
            <h2 class="ctitle">Convite para a equipe</h2>
            <div class="csub">Mande o link para quem vai trabalhar com você. A pessoa cria o próprio acesso e aparece aqui em cima para você aprovar.</div>
          </div>
        </div>
        ${convite ? `
          <input class="inp" id="conviteLink" readonly value="${esc(linkConviteEquipe(convite.codigo))}" aria-label="Link de cadastro" />
          <div class="csub" style="margin:6px 0 10px">Vale até ${new Date(convite.expira_em).toLocaleDateString('pt-BR')}. Ninguém entra no painel sem a sua aprovação.</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn bp bsm" id="btnCopiarConvite">Copiar link</button>
            <button type="button" class="btn bwa bsm" id="btnWhatsConvite">Enviar no WhatsApp</button>
            <button type="button" class="btn bs bsm" id="btnCancelarConvite">Cancelar convite</button>
          </div>` : `
          <div class="csub" style="margin-bottom:10px">${S.conviteEquipe.erro
            ? 'Não foi possível consultar o convite agora. Toque em Atualizar e tente de novo.'
            : S.conviteEquipe.carregado ? 'Nenhum link de cadastro ativo.' : 'Consultando convite...'}</div>
          <button type="button" class="btn bp bsm" id="btnGerarConvite">Gerar link de cadastro</button>`}
      </section>`;
  }

  let pedidoConviteEquipe = 0;
  async function carregarConviteEquipe() {
    if (!isDono()) return;
    const req = ++pedidoConviteEquipe;
    const usuario = S.session?.user?.id;
    const { data, error } = await sb.rpc('convite_equipe_atual_cn');
    if (req !== pedidoConviteEquipe || usuario !== S.session?.user?.id) return;
    if (error) console.error(error);
    const antes = JSON.stringify(S.conviteEquipe);
    S.conviteEquipe = { dados: error ? S.conviteEquipe.dados : (data || null), carregado: true, erro: !!error };
    // Só redesenha se mudou (não apaga o que o dono estiver digitando na tela da equipe)
    if (S.tab === 'equipe' && JSON.stringify(S.conviteEquipe) !== antes) renderMantendoLugar();
  }

  function bindConviteEquipe() {
    $('#btnGerarConvite')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      pedidoConviteEquipe++;
      const { data, error } = await sb.rpc('gerar_convite_equipe_cn');
      if (error || !data?.codigo) {
        console.error(error);
        toast('Não foi possível gerar o link. Tente de novo.');
      } else {
        S.conviteEquipe = { dados: data, carregado: true, erro: false };
        toast('Link de cadastro pronto. Agora é só enviar para a equipe.');
      }
      if (S.tab === 'equipe') renderMantendoLugar();
    });
    $('#btnCopiarConvite')?.addEventListener('click', async () => {
      const campo = $('#conviteLink');
      try {
        await navigator.clipboard.writeText(campo.value);
        toast('Link copiado!');
      } catch {
        campo.focus();
        campo.select();
        toast('Não foi possível copiar sozinho. O link ficou selecionado: copie por aqui.');
      }
    });
    $('#btnWhatsConvite')?.addEventListener('click', () => {
      const texto = `Olá! Para criar o seu acesso ao Painel CN Variedades, abra este link e preencha seus dados:\n${$('#conviteLink').value}\nDepois é só aguardar a liberação.`;
      window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
    });
    $('#btnCancelarConvite')?.addEventListener('click', async (e) => {
      if (!confirm('Cancelar o convite? O link enviado deixa de funcionar.')) return;
      e.currentTarget.disabled = true;
      pedidoConviteEquipe++;
      const { error } = await sb.rpc('cancelar_convite_equipe_cn');
      if (error) {
        console.error(error);
        toast('Não foi possível cancelar o convite. Tente de novo.');
      } else {
        S.conviteEquipe = { dados: null, carregado: true, erro: false };
        toast('Convite cancelado. O link antigo não funciona mais.');
      }
      if (S.tab === 'equipe') renderMantendoLugar();
    });
  }

  function abrirCadastroUsuario() {
    if (!isDono()) return;
    openModal(`
      <div class="chead"><h2 class="ctitle">Cadastrar usuário</h2>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <form id="frmNovoUsuario" class="usuario-form">
        <label class="field">Nome<input class="inp" name="nome" maxlength="120" required /></label>
        <label class="field">E-mail de acesso<input class="inp" name="email" type="email" maxlength="254" autocomplete="off" required /></label>
        <label class="field">Perfil<select class="inp" name="papel">
          <option value="vendedor">Vendedor</option><option value="gerente">Gerente</option><option value="dono">Dono</option>
        </select></label>
        <label class="field">Senha inicial<input class="inp" name="senha" type="password" minlength="12" maxlength="72" autocomplete="new-password" required /><span class="csub">Use pelo menos 12 caracteres.</span></label>
        <button type="submit" class="btn bp">Criar acesso</button>
      </form>`);
    $('#frmNovoUsuario').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const botao = $('button[type=submit]', form);
      botao.disabled = true;
      const body = Object.fromEntries(new FormData(form));
      try {
        const { error } = await sb.functions.invoke('cadastrar-usuario-cn', { body });
        if (error) {
          const detalhe = await error.context?.json?.().catch(() => null);
          throw new Error(detalhe?.erro || 'Não foi possível criar o acesso.');
        }
        form.reset();
        closeModal();
        toast('Usuário cadastrado e acesso liberado.');
        await loadAllData({ silencioso: true });
      } catch (err) {
        toast(err.message);
        botao.disabled = false;
      }
    });
  }

  function renderAuth() {
    return `
      <div class="auth-wrap">
        <div class="auth-card">
          <div class="auth-head">
            <img src="${LOGO_URL}" alt="CN Variedades" />
            <h1>Painel CN Variedades</h1>
            <p>Vendas, Clientes, Estoque e Financeiro</p>
          </div>
          ${S.authMsg ? `<div class="auth-msg ${S.authMsg.kind}">${esc(S.authMsg.text)}</div>` : ''}
          ${S.conviteCodigo && S.authModo === 'convite' ? `
          <form id="frmConvite" style="display:flex;flex-direction:column;gap:11px">
            <h2 class="ctitle" style="text-align:center">Criar meu acesso</h2>
            <div class="field">
              <label>Seu nome</label>
              <input class="inp" id="cvNome" required maxlength="120" autocomplete="name" />
            </div>
            <div class="field">
              <label>E-mail</label>
              <input class="inp" id="cvEmail" type="email" required maxlength="254" placeholder="seu@email.com" autocomplete="email" />
            </div>
            <div class="field">
              <label>Crie uma senha (8 ou mais caracteres)</label>
              <input class="inp" id="cvSenha" type="password" required minlength="8" maxlength="72" autocomplete="new-password" />
            </div>
            <div class="field">
              <label>Repita a senha</label>
              <input class="inp" id="cvSenha2" type="password" required minlength="8" maxlength="72" autocomplete="new-password" />
            </div>
            <button type="submit" class="btn bp bblock" id="btnConviteSubmit" style="padding:10px">
              Criar meu acesso
            </button>
          </form>
          <p style="font-size:13px;color:var(--mut);text-align:center">
            Depois de criar, o dono libera a sua entrada no painel.
          </p>
          <button type="button" class="btn bs bblock" id="btnJaTenhoAcesso">Já tenho acesso</button>
        </div>
      </div>` : `
          <form id="frmAuth" style="display:flex;flex-direction:column;gap:11px">
            <div class="field">
              <label>E-mail</label>
              <input class="inp" id="auEmail" type="email" required placeholder="seu@email.com" autocomplete="email" />
            </div>
            <div class="field">
              <label>Senha</label>
              <input class="inp" id="auPass" type="password" required autocomplete="current-password" />
            </div>
            <button type="submit" class="btn bp bblock" id="btnAuthSubmit" style="padding:10px">
              Entrar no painel
            </button>
          </form>
          <p style="font-size:13px;color:var(--mut);text-align:center">
            O dono cadastra os acessos à equipe.
          </p>
          ${S.conviteCodigo ? '<button type="button" class="btn bs bblock" id="btnVoltarConvite">Criar meu acesso</button>' : ''}
        </div>
      </div>`}`;
  }

  let pedidoDashMargem = 0;
  async function carregarDashMargem() {
    if (!isDono()) return;
    const req = ++pedidoDashMargem;
    const usuario = S.session?.user?.id;
    S.dashMargem = { dados: S.dashMargem.dados, carregando: true, erro: false };
    if (S.tab === 'dash') render();
    try {
      const { data, error } = await sb.rpc('margem_periodo_cn', {
        p_dias: S.dashMargemDias,
        p_empresa: S.empresaFilter === 'ALL' ? null : S.empresaFilter,
      });
      if (req !== pedidoDashMargem || usuario !== S.session?.user?.id) return;
      if (error) throw error;
      S.dashMargem = { dados: data || null, carregando: false, erro: false };
    } catch (err) {
      if (req !== pedidoDashMargem) return;
      console.error(err);
      S.dashMargem = { dados: null, carregando: false, erro: true };
    }
    if (S.tab === 'dash') render();
  }

  function renderDashMargemCard() {
    if (!isDono()) return '';
    const periodos = [
      { d: 1, lbl: 'Hoje' },
      { d: 7, lbl: '7 dias' },
      { d: 30, lbl: '30 dias' },
      { d: 90, lbl: '90 dias' },
      { d: 0, lbl: 'Tudo' },
    ];
    const { dados, carregando, erro } = S.dashMargem;
    const temCustoPeriodo = Boolean(dados && Number(dados.faturamento_com_custo || 0) > 0);
    const margemPct = temCustoPeriodo && dados.margem_pct !== null ? Number(dados.margem_pct) : null;
    const margemTxt = margemPct === null
      ? '—'
      : S.mostrarValores
        ? `${margemPct.toFixed(1).replace('.', ',')}%`
        : '<span class="valor-oculto" aria-label="Valor oculto">••••</span>';

    return `
      <section class="card margem-card">
        <div class="chead">
          <div>
            <div class="ctitle">Margem bruta estimada <span class="bdg b-o" style="margin-left:6px">Só dono</span></div>
            <div class="csub">Cálculo automático com base no custo cadastrado dos produtos vendidos · oculto por padrão</div>
          </div>
          <div class="subtabs" role="group" aria-label="Período da margem estimada">
            ${periodos.map((p) => `<button type="button" class="${S.dashMargemDias === p.d ? 'on' : ''}" data-dash-margem-dias="${p.d}">${p.lbl}</button>`).join('')}
          </div>
        </div>
        ${carregando && !dados
          ? '<div class="empty">Calculando margem do período...</div>'
          : erro
            ? '<div class="empty">Não foi possível calcular a margem agora.</div>'
            : !dados
              ? '<div class="empty">Atualize o painel para carregar a margem estimada.</div>'
              : `
                <div class="margem-grid">
                  <div class="margem-box">
                    <span class="klbl">Faturamento no período</span>
                    <strong>${valorFinanceiro(dados.faturamento_total)}</strong>
                    <span class="csub">${fmtInt(dados.pedidos)} ${Number(dados.pedidos) === 1 ? 'pedido' : 'pedidos'} · ${fmtInt(dados.pecas_total)} peças</span>
                  </div>
                  <div class="margem-box">
                    <span class="klbl">Custo estimado</span>
                    <strong>${temCustoPeriodo ? valorFinanceiro(dados.custo_estimado) : '—'}</strong>
                    <span class="csub">${temCustoPeriodo ? `Sobre ${fmtInt(dados.pecas_com_custo)} peças com custo` : 'Aguardando custos'}</span>
                  </div>
                  <div class="margem-box">
                    <span class="klbl">Lucro bruto estimado</span>
                    <strong style="color:${temCustoPeriodo && Number(dados.lucro_bruto) >= 0 ? 'var(--g)' : 'var(--txt)'}">${temCustoPeriodo ? valorFinanceiro(dados.lucro_bruto) : '—'}</strong>
                    <span class="csub">${temCustoPeriodo ? 'Venda líquida menos custo' : 'Sem custo cadastrado'}</span>
                  </div>
                  <div class="margem-box">
                    <span class="klbl">Margem bruta média</span>
                    <strong style="color:${temCustoPeriodo ? 'var(--burg)' : 'var(--mut)'}">${margemTxt}</strong>
                    ${temCustoPeriodo && S.mostrarValores && margemPct !== null
                      ? `<div class="margem-bar"><span style="width:${Math.max(0, Math.min(100, margemPct))}%"></span></div>`
                      : `<span class="csub">${S.mostrarValores ? 'Cadastre custos para ver' : 'Toque em Mostrar valores'}</span>`}
                  </div>
                </div>
                ${!temCustoPeriodo || Number(dados.cobertura_pct || 0) < 100 ? `
                  <div class="margem-aviso">
                    <div>
                      ${Number(dados.produtos_com_custo || 0) === 0
                        ? `<strong>Nenhum dos ${fmtInt(dados.total_produtos)} produtos tem custo cadastrado ainda.</strong> Preencha o custo editando em Produtos ou ao lançar uma Entrada de mercadoria em Fornecedores.`
                        : Number(dados.pedidos || 0) === 0
                          ? `Nenhuma venda fechada nesse período. ${fmtInt(dados.produtos_com_custo)} de ${fmtInt(dados.total_produtos)} produtos já têm custo cadastrado.`
                          : `<strong>Cobertura de ${fmtInt(dados.cobertura_pct)}% das peças vendidas:</strong> ${fmtInt(dados.linhas_sem_custo)} ${Number(dados.linhas_sem_custo) === 1 ? 'item vendido está' : 'itens vendidos estão'} sem custo cadastrado (fora da conta de margem).`}
                    </div>
                    <div class="fbar">
                      <button type="button" class="btn bs bsm" data-go-tab="produtos">Cadastrar custos</button>
                      <button type="button" class="btn bs bsm" data-go-tab="fornecedores">Entrada de mercadoria</button>
                    </div>
                  </div>` : ''}`}
      </section>`;
  }

  let pedidoDashTop = 0;
  async function carregarDashMaisVendidos() {
    if (!isGestao()) return;
    const req = ++pedidoDashTop;
    const usuario = S.session?.user?.id;
    S.dashMaisVendidos = { itens: S.dashMaisVendidos.itens, carregando: true, erro: false };
    if (S.tab === 'dash') render();
    try {
      const { data, error } = await sb.rpc('produtos_mais_vendidos_periodo_cn', {
        p_dias: S.dashMaisVendidosDias,
        p_empresa: S.empresaFilter === 'ALL' ? null : S.empresaFilter,
      });
      if (req !== pedidoDashTop || usuario !== S.session?.user?.id) return;
      if (error) throw error;
      S.dashMaisVendidos = { itens: data || [], carregando: false, erro: false };
    } catch (err) {
      if (req !== pedidoDashTop) return;
      console.error(err);
      S.dashMaisVendidos = { itens: [], carregando: false, erro: true };
    }
    if (S.tab === 'dash') render();
  }

  function renderDashMaisVendidosCard() {
    const periodos = [
      { d: 1, lbl: 'Hoje' },
      { d: 7, lbl: '7 dias' },
      { d: 30, lbl: '30 dias' },
      { d: 90, lbl: '90 dias' },
      { d: 0, lbl: 'Tudo' },
    ];
    const { itens, carregando, erro } = S.dashMaisVendidos;
    const top = (itens || []).slice(0, 8);
    const maxQtd = Math.max(1, ...top.map((it) => Number(it.quantidade || 0)));

    return `
      <section class="card">
        <div class="chead">
          <div>
            <div class="ctitle">Produtos mais vendidos</div>
            <div class="csub">Ranking por quantidade vendida no período escolhido</div>
          </div>
          <div class="subtabs" role="group" aria-label="Período de produtos mais vendidos">
            ${periodos.map((p) => `<button type="button" class="${S.dashMaisVendidosDias === p.d ? 'on' : ''}" data-dash-top-dias="${p.d}">${p.lbl}</button>`).join('')}
          </div>
        </div>
        ${carregando && !top.length
          ? '<div class="empty">Carregando ranking de produtos...</div>'
          : erro
            ? '<div class="empty">Não foi possível carregar os mais vendidos agora.</div>'
            : top.length
              ? `<div>${top.map((it, idx) => {
                  const pct = Math.max(8, Math.round((Number(it.quantidade || 0) / maxQtd) * 100));
                  const rankCls = idx === 0 ? 'top-rank-1' : idx === 1 ? 'top-rank-2' : idx === 2 ? 'top-rank-3' : '';
                  return `
                    <div class="top-prod-row">
                      <span class="top-rank ${rankCls}">#${idx + 1}</span>
                      ${it.foto_url ? `<img src="${esc(it.foto_url)}" class="thumb" loading="lazy" alt="" />` : '<div class="thumb"></div>'}
                      <div style="min-width:0;flex:1">
                        <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.nome)}</div>
                        <div class="csub">Cód. ${esc(it.codigo)}${it.categoria_nome ? ' · ' + esc(it.categoria_nome) : ''} · ${fmtInt(it.pedidos)} ${Number(it.pedidos) === 1 ? 'pedido' : 'pedidos'}</div>
                        <div class="top-prod-bar"><span style="width:${pct}%"></span></div>
                      </div>
                      <div style="text-align:right;flex-shrink:0">
                        <div style="font-family:var(--disp);font-weight:800;font-size:15px;color:var(--burg)">${fmtInt(it.quantidade)} un</div>
                        <div class="csub">${valorFinanceiro(it.faturamento)}</div>
                      </div>
                    </div>`;
                }).join('')}</div>`
              : `<div class="empty">Nenhuma venda fechada nesse período.${S.dashMaisVendidosDias !== 0 ? ' <button type="button" class="btn bs bsm" style="margin-left:8px" data-dash-top-dias="0">Ver todo o histórico</button>' : ''}</div>`}
      </section>`;
  }

  // ---------- Cartão "Contas vencidas" do Início (só gestão) ----------
  function empresaReceberAtiva() {
    // Mesma regra da tela Receber: "Todas as empresas" = sem filtro
    return S.empresaFilter !== 'ALL' && S.empresas.some((e) => e.id === S.empresaFilter) ? S.empresaFilter : null;
  }

  function renderDashVencidasCard() {
    if (!isGestao()) return '';
    const hoje = addDaysIso(0);
    const empresaId = empresaReceberAtiva();
    const filtro = VENC_FILTROS.some((f) => f.id === S.vencFiltro) ? S.vencFiltro : 'todas';
    const opcoes = { empresaId, de: S.vencDe, ate: S.vencAte };
    const base = S.vendasReceber || [];
    const lista = filtrarContasVencidas(base, filtro, hoje, opcoes);
    const total = centavos(lista.reduce((t, v) => t + vendaRestante(v), 0));
    const limite = Math.max(VENC_PAGINA, Number(S.vencLimite) || VENC_PAGINA);
    const visiveis = lista.slice(0, limite);
    const periodoInvertido = filtro === 'periodo' && S.vencDe && S.vencAte && S.vencDe > S.vencAte;

    const chips = VENC_FILTROS.map((f) => {
      // "Outro período" só mostra a quantidade depois de escolhido (antes não há intervalo)
      const qtd = f.id === 'periodo' && filtro !== 'periodo' ? null : filtrarContasVencidas(base, f.id, hoje, opcoes).length;
      return `<button type="button" class="venc-chip" data-venc-filtro="${f.id}" aria-pressed="${f.id === filtro}">${f.lbl}${qtd === null ? '' : ` <small>(${qtd})</small>`}</button>`;
    }).join('');

    const linhas = visiveis.map((v) => {
      const dias = atrasoEmDias(v, hoje);
      const cli = S.clientes.find((c) => c.id === v.cliente_ref_id);
      const fone = onlyDigits(cli?.whatsapp || cli?.telefone || '').replace(/^55/, '');
      const href = fone
        ? `https://wa.me/55${fone}?text=${encodeURIComponent(montarTextoCobranca({ nome: v.cliente_nome }, [v]))}`
        : '';
      const cobrar = href
        ? `<a class="btn bs bsm" href="${esc(href)}" target="_blank" rel="noopener" title="Enviar lembrete no WhatsApp">Cobrar WPP</a>`
        : '<button type="button" class="btn bs bsm" data-venc-sem-wpp="1">Cobrar WPP</button>';
      return `
        <div class="lrow venc-row">
          <div class="venc-info">
            <div class="venc-cli">${esc(v.cliente_nome)}</div>
            <div class="venc-sub">
              Nota ${esc(v.numero_pedido)} · Vencimento ${fmtDateBr(v.data_vencimento)}
              <span class="bdg ${dias > 0 ? 'b-r' : 'b-a'}">${textoAtraso(dias)}</span>${seloParcial(v)}${!empresaId && S.empresas.length > 1 ? ` · ${esc(nomeEmpresa(v.empresa_id))}` : ''}
            </div>
          </div>
          <div class="venc-valor">${valoresNotaHtml(v, valorFinanceiro)}</div>
          <div class="fbar venc-acoes">
            ${cobrar}
            <button type="button" class="btn bs bsm" data-venc-adiar="${esc(v.id)}">Adiar</button>
          </div>
        </div>`;
    }).join('');

    const vazio = periodoInvertido
      ? 'A data "de" é depois da data "até". Ajuste as datas.'
      : 'Nenhuma conta vencida nesse filtro';

    return `
      <section class="card venc-card" aria-labelledby="vencTitulo">
        <div class="chead">
          <div>
            <h2 class="ctitle" id="vencTitulo">Contas vencidas</h2>
            <div class="csub venc-csub">Notas em aberto, da mais antiga para a mais nova${empresaId ? ` · só ${esc(nomeEmpresa(empresaId))}` : ''}</div>
          </div>
          <button type="button" class="btn bs bsm" id="btnVencVerReceber">Ver em Receber</button>
        </div>
        <div class="venc-chips" role="group" aria-label="Tempo de vencimento">${chips}</div>
        ${filtro === 'periodo' ? `
        <div class="venc-periodo">
          <div class="field"><label for="vencDe">Vencimento de</label><input class="inp" type="date" id="vencDe" value="${esc(S.vencDe)}" /></div>
          <div class="field"><label for="vencAte">até</label><input class="inp" type="date" id="vencAte" value="${esc(S.vencAte)}" /></div>
        </div>` : ''}
        <div class="venc-resumo">
          <div><span class="venc-resumo-lbl">Falta receber</span><strong class="venc-resumo-val">${valorFinanceiro(total)}</strong></div>
          <div><span class="venc-resumo-lbl">Notas</span><strong class="venc-resumo-val">${lista.length}</strong></div>
        </div>
        ${lista.length ? linhas : `<div class="empty venc-vazio">${vazio}</div>`}
        ${lista.length > visiveis.length ? `
        <div class="venc-mais">
          <span class="venc-sub">Mostrando ${visiveis.length} de ${lista.length}</span>
          <button type="button" class="btn bs bsm" id="btnVencVerMais">Ver mais (+${VENC_PAGINA})</button>
        </div>` : ''}
      </section>`;
  }

  function openAdiarVencimentoModal(vendaId) {
    if (!isGestao()) return;
    const v = (S.vendasReceber || []).find((x) => x.id === vendaId);
    if (!v || !vendaAberta(v) || vendaRestante(v) <= 0 || !v.data_vencimento) {
      toast('Esta nota não está mais em aberto. Atualize a tela.');
      return;
    }
    const hoje = addDaysIso(0);
    const venc = String(v.data_vencimento).slice(0, 10);
    const minimo = (() => { const dia = somarDiasIso(venc, 1); return dia > hoje ? dia : hoje; })();
    let nova = '';
    let enviando = false;

    openModal(`
      <div class="adv-modal">
        <div class="chead">
          <div>
            <h2 class="ctitle">Adiar vencimento</h2>
            <div class="csub">Dê mais prazo para o cliente pagar</div>
          </div>
          <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
        </div>
        <div class="adv-nota">
          <div><span>Cliente</span><strong>${esc(v.cliente_nome)}</strong></div>
          <div><span>Nota</span><strong>${esc(v.numero_pedido)}</strong></div>
          <div><span>Falta pagar</span><strong>${valorFinanceiro(vendaRestante(v))}</strong></div>
          <div><span>Vencimento atual</span><strong>${fmtDateBr(venc)}</strong></div>
        </div>
        <form id="frmAdiar" class="adv-form" novalidate>
          <div class="field">
            <span class="adv-rotulo" id="advRotuloDias">Adiar por quanto tempo?</span>
            <div class="adv-atalhos" role="group" aria-labelledby="advRotuloDias">
              ${[7, 15, 30].map((n) => `<button type="button" class="venc-chip" data-adv-dias="${n}" aria-pressed="false">+${n} dias</button>`).join('')}
            </div>
            <div class="adv-dica">Os dias são somados ao vencimento atual da nota ou a hoje, o que for mais tarde.</div>
          </div>
          <div class="field">
            <label for="advData">Ou escolha outra data</label>
            <input class="inp" type="date" id="advData" min="${minimo}" />
          </div>
          <div class="adv-nova" id="advNova" aria-live="polite">Nova data: —</div>
          <div class="field">
            <label for="advMotivo">Motivo (opcional)</label>
            <input class="inp" id="advMotivo" maxlength="300" autocomplete="off" placeholder="Ex.: cliente pediu mais uns dias" />
          </div>
          <div class="adv-erro" id="advErro" role="alert" hidden></div>
          <div class="fbar adv-botoes">
            <button type="button" class="btn bs" data-close-modal>Voltar</button>
            <button type="submit" class="btn bp" id="btnAdvConfirmar" disabled>Confirmar adiamento</button>
          </div>
        </form>
      </div>
    `);

    const campo = $('#advData');
    const rotuloNova = $('#advNova');
    const botao = $('#btnAdvConfirmar');
    const caixaErro = $('#advErro');
    const mostrarErro = (txt) => { caixaErro.textContent = txt; caixaErro.hidden = !txt; };

    const atualizar = () => {
      const erro = nova ? erroNovaDataAdiamento(venc, hoje, nova) : '';
      document.querySelectorAll('[data-adv-dias]').forEach((b) => {
        b.setAttribute('aria-pressed', String(Boolean(nova) && !erro && nova === novaDataAdiamento(venc, hoje, Number(b.dataset.advDias))));
      });
      rotuloNova.classList.toggle('adv-nova-erro', Boolean(erro));
      rotuloNova.textContent = !nova ? 'Nova data: —' : erro || `Nova data: ${fmtDateBr(nova)}`;
      botao.disabled = enviando || !nova || Boolean(erro);
    };

    document.querySelectorAll('[data-adv-dias]').forEach((b) => {
      b.addEventListener('click', () => {
        if (enviando) return;
        mostrarErro('');
        nova = novaDataAdiamento(venc, hoje, Number(b.dataset.advDias));
        campo.value = nova;
        atualizar();
      });
    });
    campo.addEventListener('input', () => {
      if (enviando) return;
      mostrarErro('');
      nova = campo.value; // vazio enquanto a data está incompleta
      atualizar();
    });

    $('#frmAdiar').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (enviando || !nova || erroNovaDataAdiamento(venc, hoje, nova)) return;
      enviando = true;
      mostrarErro('');
      botao.disabled = true;
      botao.textContent = 'Adiando...';
      try {
        const { data, error } = await sb.rpc('adiar_vencimento_cn', {
          p_venda_id: v.id,
          p_nova_data: nova,
          p_motivo: ($('#advMotivo').value || '').trim(),
        });
        if (error) throw error;
        const novaGravada = String(data?.data_vencimento || nova).slice(0, 10);
        closeModal();
        toast(`Vencimento adiado para ${fmtDateBr(novaGravada)}`);
        await loadAllData({ silencioso: true });
      } catch (err) {
        console.error(err);
        enviando = false;
        const msg = rpcInexistente(err)
          ? 'O adiamento de vencimento ainda não foi ativado no sistema. Avise o suporte.'
          : `Não foi possível adiar: ${err?.message || 'tente de novo'}`;
        mostrarErro(msg);
        toast(msg);
        botao.textContent = 'Confirmar adiamento';
        atualizar();
      }
    });
    atualizar();
  }

  // Lista curta do que pede ação no dia; some sozinha quando não há nada
  function renderDashResolver({ pendentesAprovacao, rotasLiberadas, aConferir }) {
    const hoje = addDaysIso(0);
    const vencidas = filtrarContasVencidas(S.vendasReceber || [], 'todas', hoje, { empresaId: empresaReceberAtiva() });
    const totalVencidas = centavos(vencidas.reduce((t, v) => t + vendaRestante(v), 0));
    const baixo = S.produtos.filter((p) => Number(p.estoque) <= Number(p.estoque_minimo || 5)).length;
    const chequesHoje = S.cheques.filter((c) => c.status === 'Em caixa' && c.data_cheque === hoje);
    const linha = (icone, titulo, detalhe, botao, attr) => `
      <div class="fazer">
        ${icone}
        <div class="fazer-info"><strong>${titulo}</strong><span>${detalhe}</span></div>
        <button type="button" class="btn bs" ${attr}>${botao}</button>
      </div>`;
    const linhas = [];
    if (vencidas.length) {
      linhas.push(linha(ICONS.vencidas, `${vencidas.length} ${vencidas.length === 1 ? 'conta vencida' : 'contas vencidas'}`, `${valorFinanceiro(totalVencidas)} para cobrar`, 'Cobrar', 'data-ir="fin:receber:vencidos"'));
    }
    if (chequesHoje.length) {
      linhas.push(linha(ICONS.dinheiro, `${chequesHoje.length} ${chequesHoje.length === 1 ? 'cheque' : 'cheques'} para hoje`, `${valorFinanceiro(chequesHoje.reduce((t, c) => t + Number(c.valor || 0), 0))} para depositar`, 'Ver cheques', 'data-ir="fin:cheques"'));
    }
    if (aConferir) {
      linhas.push(linha(ICONS.produtos, `${aConferir} ${aConferir === 1 ? 'produto' : 'produtos'} a conferir`, `${baixo} com estoque baixo`, 'Conferir', 'data-ir="produtos:CONFERIR"'));
    }
    for (const rota of rotasLiberadas) {
      linhas.push(linha(ICONS.truck, `${esc(rota.nome)} liberada`, 'A carga atingiu a meta: já pode sair e avisar', 'Abrir rota', `data-open-rota-dash="${esc(rota.id)}"`));
    }
    for (const u of pendentesAprovacao.slice(0, 3)) {
      linhas.push(linha(ICONS.acesso, `${esc(u.nome)} pediu acesso`, `${esc(u.email)} · ${esc(u.papel)}`, 'Aprovar', `data-aprovar-usuario="${esc(u.id)}"`));
    }
    if (pendentesAprovacao.length > 3) {
      linhas.push(linha(ICONS.equipe, `Mais ${pendentesAprovacao.length - 3} aguardando acesso`, 'Veja todos na Equipe', 'Abrir Equipe', 'data-go-tab="equipe"'));
    }
    return linhas.join('') || '<div class="fazer fazer-vazio">Nada pendente por enquanto.</div>';
  }

  function renderDash() {
    const vendas =
      S.empresaFilter === 'ALL'
        ? S.vendas
        : S.vendas.filter((v) => v.empresa_id === S.empresaFilter);

    const vendasAtivas = vendas.filter((v) => v.status !== 'Cancelado' && v.origem !== 'saldo_anterior');
    const vendasHoje = vendasAtivas.filter((v) => isToday(v.fechada_em));
    const totalHoje = vendasHoje.reduce((s, v) => s + Number(v.total || 0), 0);
    // Mesma conta do Financeiro: todas as notas abertas, pelo que ainda falta receber
    const emAbertoVendas = (S.vendasReceber || []).filter((v) => S.empresaFilter === 'ALL' || v.empresa_id === S.empresaFilter);
    const totalAberto = centavos(emAbertoVendas.reduce((s, v) => s + vendaRestante(v), 0));
    const totalRecebidoPags = S.pagamentos.reduce((s, p) => s + Number(p.valor || 0), 0);
    const totalVista = vendasAtivas
      .filter((v) => v.forma_pagamento !== 'A prazo')
      .reduce((s, v) => s + Number(v.total || 0), 0);
    const caixaTotal = totalRecebidoPags + totalVista;

    const aConferir = S.produtos.filter((p) => (p.conferir_obs || '').trim().length > 0).length;
    const alertasEst = S.produtos
      .filter((p) => Number(p.estoque) <= Number(p.estoque_minimo || 5))
      .sort((a, b) => Number(a.estoque) - Number(b.estoque))
      .slice(0, 6);

    const pendentesAprovacao = isDono() ? S.equipe.filter((u) => !u.ativo) : [];
    const rotasLiberadas = S.rotas.filter((r) => calcRotaMetrics(r).statusEfetivo === 'liberado');

    return `
      <h2 class="sr-only" id="dashShortcutsTitle">Atalhos rápidos</h2>
      <section class="atalhos" aria-labelledby="dashShortcutsTitle">
        <button type="button" class="atalho atalho-forte" data-go-tab="pdv">
          ${ICONS.pdv}<span>Nova venda${S.pdvRascunhos.length ? `<small>${S.pdvRascunhos.length} ${S.pdvRascunhos.length === 1 ? 'rascunho salvo' : 'rascunhos salvos'}</small>` : ''}</span>
        </button>
        <button type="button" class="atalho" id="btnDashNovoCli">${ICONS.novoCli}<span>Novo cliente</span></button>
        <button type="button" class="atalho" data-ir="fin:receber:total">${ICONS.receber}<span>Receber</span></button>
        <button type="button" class="atalho" id="btnDashConferir">${ICONS.conferir}<span>Revisar estoque</span></button>
      </section>

      <section class="resolver" aria-labelledby="resolverTitulo">
        <h2 class="ctitle" id="resolverTitulo">Para resolver hoje</h2>
        ${renderDashResolver({ pendentesAprovacao, rotasLiberadas, aConferir })}
      </section>

      <div class="dash-duplo">
        <section class="dash-resumo">
          <div class="chead">
            <h2 class="ctitle">Resumo</h2>
            ${renderValoresToggle()}
          </div>
          <div class="li"><span>Vendas hoje${S.mostrarValores ? `<small>${vendasHoje.length} ${vendasHoje.length === 1 ? 'pedido' : 'pedidos'}</small>` : ''}</span><strong>${valorFinanceiro(totalHoje)}</strong></div>
          <div class="li"><span>A receber<small>A prazo${S.mostrarValores ? ` · ${emAbertoVendas.length} notas abertas` : ''}</small></span><strong>${valorFinanceiro(totalAberto)}</strong></div>
          <div class="li"><span>Recebido<small>Caixa e bancos${S.mostrarValores ? ` · ${S.pagamentos.length} recebimentos` : ''}</small></span><strong style="color:var(--g)">${valorFinanceiro(caixaTotal)}</strong></div>
          <div class="li"><span>Produtos<small>${S.categorias.length} categorias</small></span><strong>${fmtInt(S.produtos.length)}</strong></div>
        </section>

        <section>
          <div class="chead">
            <h2 class="ctitle">Últimas vendas</h2>
          </div>
          ${vendas.length ? vendas.slice(0, 8).map((v) => `
            <div class="li li-venda">
              <div class="li-info">
                <b>${esc(v.cliente_nome)}</b>
                <small>${esc(v.numero_pedido)} · ${fmtDateTimeBr(v.fechada_em)} · ${esc(v.forma_pagamento)}${v.prazo_dias > 0 ? ` (${v.prazo_dias}d, vence ${fmtDateBr(v.data_vencimento)})` : ''} · <span class="st-${v.status === 'Pago' ? 'ok' : v.status === 'Cancelado' || v.status === 'Vencido' ? 'ruim' : 'aberto'}">${esc(v.status)}</span>${v.origem === 'saldo_anterior' ? ' · Saldo anterior' : ''}${v.status === 'Cancelado' && v.motivo_cancelamento ? ' · Motivo: ' + esc(v.motivo_cancelamento) : ''}</small>
              </div>
              <strong${v.status === 'Cancelado' ? ' style="text-decoration:line-through;color:var(--mut)"' : ''}>${valorFinanceiro(v.total)}</strong>
              <div class="li-acoes">
                <button type="button" class="icon-btn" data-receipt="${v.id}" title="Notinha ½ A4: imprimir ou enviar no WhatsApp" aria-label="Notinha ½ A4 do pedido ${esc(v.numero_pedido)}">${ICONS.print}</button>
                ${isGestao() && v.status !== 'Cancelado' ? `<button type="button" class="icon-btn btn-cancel-inline" data-cancel-venda="${v.id}" title="Cancelar venda" aria-label="Cancelar o pedido ${esc(v.numero_pedido)}">${ICONS.lixo}</button>` : ''}
              </div>
            </div>`).join('') : '<div class="empty">Nenhuma venda registrada ainda. Clique em <strong>Nova venda</strong> para lançar o primeiro pedido real!</div>'}
        </section>
      </div>

      ${renderDashVencidasCard()}

      ${renderDashMargemCard()}

      ${renderDashMaisVendidosCard()}

        <div class="card">
          <div class="chead">
            <div>
              <div class="ctitle">Alertas de estoque</div>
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
        </div>`;
  }

  function renderPdvCliResultsHtml() {
    const rawQ = S.pdvCliQuery.trim();
    const q = foldText(rawQ);
    const qDigits = onlyDigits(rawQ);
    const list = S.clientes
      .filter((c) => {
        if (!q) return !c.nome.toLowerCase().includes('consumidor final');
        return (
          foldText(c.nome).includes(q) ||
          foldText(c.razao_social).includes(q) ||
          (c.cpf_cnpj || '').toLowerCase().includes(q) ||
          (qDigits && onlyDigits(c.cpf_cnpj || '').includes(qDigits)) ||
          foldText(c.cidade).includes(q) ||
          (c.whatsapp || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 18);

    const avulsoHtml = rawQ
      ? `<button type="button" class="cli-picker-item" id="btnPickCliAvulso" style="border-top:1px solid var(--bd);margin-top:4px;padding-top:10px">
          <div style="min-width:0;flex:1">
            <div style="font-weight:700;font-size:14px;color:var(--burg)">Usar nome avulso: "${esc(rawQ)}"</div>
            <div class="csub">Venda à vista sem vincular cadastro</div>
          </div>
          <span class="bdg b-n">Avulso</span>
        </button>`
      : '';

    if (!list.length) {
      return `
        <div class="csub" style="padding:10px;text-align:center">Nenhum cliente cadastrado com esse termo.</div>
        ${avulsoHtml}`;
    }
    return (
      list
        .map((c) => {
          const sem = getSemaforo(c);
          return `
            <button type="button" class="cli-picker-item ${c.id === S.pdvClientId ? 'on' : ''}" data-pick-pdv-cli="${c.id}">
              <div style="min-width:0;flex:1">
                <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.nome)}</div>
                <div class="csub">${c.cpf_cnpj ? esc(c.cpf_cnpj) + ' · ' : ''}${esc(c.cidade || 'GV')}${c.rota ? ' · ' + esc(c.rota) : ''}${c.prazo_padrao_dias > 0 ? ' · ' + c.prazo_padrao_dias + 'd' : ''}</div>
              </div>
              <span class="bdg ${sem.bdg}">${esc(sem.label)}</span>
            </button>`;
        })
        .join('') + avulsoHtml
    );
  }

  function renderPdvSuggestHtml() {
    const quick = parseQuickAdd(S.pdvQuery);
    const term = quick ? quick.rest : S.pdvQuery.trim();
    const hits = rankProdutos(term, 8);
    if (!hits.length) {
      return '<div class="pdv-empty-hit">Nenhum produto com esse nome ou código.</div>';
    }
    if (S.pdvPick < 0 || S.pdvPick >= hits.length) S.pdvPick = 0;
    return hits
      .map((p, i) => {
        return `
          <button type="button" class="pdv-hit ${i === S.pdvPick ? 'on' : ''}" data-pdv-hit="${esc(p.codigo)}" data-pdv-idx="${i}">
            ${p.foto_url ? `<img src="${esc(p.foto_url)}" alt="" />` : '<div class="pdv-nophoto"></div>'}
            <div class="pdv-hit-main">
              <div class="pdv-hit-name">${esc(p.nome)}</div>
              <div class="csub">Cód. ${esc(p.codigo)} · Estoque ${fmtInt(p.estoque)}${quick ? ' · lança ' + quick.qty + ' un.' : ''}</div>
            </div>
            <div class="pdv-hit-price">${fmtMoney(precoPdv(p))}${Object.hasOwn(S.pdvPrecosCliente, p.codigo) ? '<div class="csub">Último preço</div>' : ''}</div>
          </button>`;
      })
      .join('');
  }

  function getUltimaCompraCliente(clienteId) {
    if (!clienteId) return null;
    return S.vendas.find(
      (v) =>
        v.cliente_ref_id === clienteId &&
        v.status !== 'Cancelado' &&
        v.origem !== 'saldo_anterior' &&
        (S.vendaItensByVenda[v.id] || []).length > 0
    ) || null;
  }

  async function repetirUltimaCompraPdv(venda, modo = 'auto') {
    if (!venda || S.pdvBusy || S.pdvSalvando) return;
    const its = S.vendaItensByVenda[venda.id] || [];
    if (!its.length) {
      toast('Essa compra não tem itens detalhados para repetir.');
      return;
    }
    if (S.pdvCart.length > 0 && modo === 'auto') {
      openModal(`
        <div class="chead">
          <div>
            <div class="ctitle">Repetir última compra (${esc(venda.numero_pedido)})</div>
            <div class="csub">Já existem ${S.pdvCart.length} itens no pedido atual. Como deseja carregar?</div>
          </div>
          <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <button type="button" class="btn bp bblock" id="btnRepSomar">Somar itens ao pedido atual</button>
          <button type="button" class="btn btn-draft bblock" id="btnRepSubstituir">Guardar pedido atual como rascunho e substituir</button>
          <button type="button" class="btn bs bblock" data-close-modal>Cancelar</button>
        </div>`);
      $('#btnRepSomar')?.addEventListener('click', () => {
        closeModal();
        void repetirUltimaCompraPdv(venda, 'somar');
      });
      $('#btnRepSubstituir')?.addEventListener('click', async () => {
        closeModal();
        if (!await salvarRascunhoPdv()) return;
        S.pdvClientId = venda.cliente_ref_id || '';
        void repetirUltimaCompraPdv(venda, 'substituir');
      });
      return;
    }

    if (modo === 'substituir') {
      S.pdvCart = [];
      S.pdvLast = null;
    }
    S.pdvOverrideBy = '';
    let carregados = 0;
    let pulados = 0;
    for (const it of its) {
      const p = S.produtos.find((x) => x.codigo === it.produto_codigo);
      if (!p) { pulados++; continue; }
      const qtd = Math.max(1, Number(it.qtd) || 1);
      const existente = S.pdvCart.find((x) => x.codigo === p.codigo);
      if (existente) {
        existente.qtd += qtd;
      } else {
        S.pdvCart.push({
          codigo: p.codigo,
          nome: p.nome,
          preco: precoPdv(p),
          preco_minimo: Number(p.preco_minimo || p.preco * 0.9),
          desc_max_pct: Number(p.desc_max_pct ?? 10),
          qtd,
          foto_url: p.foto_url,
        });
      }
      carregados++;
    }
    S.pdvStep = 'itens';
    toast(
      carregados
        ? `Última compra (${venda.numero_pedido}) carregada: ${carregados} ${carregados === 1 ? 'item' : 'itens'} no pedido!${pulados ? ` (${pulados} fora do catálogo)` : ''}`
        : 'Nenhum item da última compra foi encontrado no catálogo atual.'
    );
    render({ id: 'pdvSearch', pos: 0 });
  }

  function renderPdvClientBlock() {
    const cli = S.clientes.find((c) => c.id === S.pdvClientId);
    const nomeLivre = (S.pdvCliNomeLivre || '').trim();

    if (cli) {
      const sem = getSemaforo(cli);
      const ultimaCompra = getUltimaCompraCliente(cli.id);
      const ultimaItens = ultimaCompra ? (S.vendaItensByVenda[ultimaCompra.id] || []) : [];
      const ultimaPecas = ultimaItens.reduce((s, it) => s + Number(it.qtd || 0), 0);
      return `
        <div class="pdv-cli-card">
          <div class="pdv-cli-selected">
            <div class="pdv-cli-id">
              <span class="avatar">${esc(iniciais(cli.nome))}</span>
              <div style="min-width:0;flex:1">
                <div class="klbl">Cliente selecionado</div>
                <div class="pdv-cli-name">${esc(cli.nome)}</div>
                <div class="csub">
                  ${[cli.cidade, cli.rota ? `Rota: ${cli.rota}` : '', cli.prazo_padrao_dias > 0 ? `Prazo ${cli.prazo_padrao_dias}d` : ''].filter(Boolean).map(esc).join(' · ') || 'Cliente cadastrado'}
                </div>
                ${S.pdvPrecosCarregando ? '<div class="csub">Buscando últimos preços...</div>' : Object.keys(S.pdvPrecosCliente).length ? '<div class="csub" style="color:var(--g);font-weight:600">Preços da última compra aplicados</div>' : ''}
              </div>
            </div>
            <div class="fbar">
              <span class="bdg ${sem.bdg}">${esc(sem.label)}</span>
              <button type="button" class="btn bs bsm" id="btnLimparPdvCli" title="Trocar cliente">Trocar</button>
              <button type="button" class="btn bg bsm" id="btnPdvNovoCli">+ Novo</button>
            </div>
          </div>
          ${ultimaCompra && S.pdvStep === 'itens' ? `
            <div class="pdv-repeat-bar">
              <div class="csub">
                Última compra: <strong>${esc(ultimaCompra.numero_pedido)}</strong> em ${fmtDateBr(ultimaCompra.fechada_em)} · ${ultimaItens.length} ${ultimaItens.length === 1 ? 'item' : 'itens'} (${fmtInt(ultimaPecas)} pçs)
              </div>
              <button type="button" class="btn bg bsm" id="btnPdvRepetirUltima" data-ultima-venda="${esc(ultimaCompra.id)}" ${S.pdvPrecosCarregando ? 'disabled' : ''}>
                ${ICONS.repeat}<span>Repetir última compra</span>
              </button>
            </div>` : ''}
        </div>`;
    }

    if (nomeLivre) {
      return `
        <div class="pdv-cli-card">
          <div class="pdv-cli-selected">
            <div class="pdv-cli-id">
              <span class="avatar" style="background:var(--burg)">${esc(iniciais(nomeLivre))}</span>
              <div style="min-width:0;flex:1">
                <div class="klbl">Cliente (avulso à vista)</div>
                <div class="pdv-cli-name">${esc(nomeLivre)}</div>
                <div class="csub">Sem cadastro vinculado · para venda a prazo, cadastre ou escolha da lista</div>
              </div>
            </div>
            <div class="fbar">
              <span class="bdg b-n">Avulso</span>
              <button type="button" class="btn bs bsm" id="btnLimparPdvCli">Limpar</button>
              <button type="button" class="btn bg bsm" id="btnPdvNovoCli">+ Cadastrar</button>
            </div>
          </div>
        </div>`;
    }

    return `
      <div class="pdv-cli-card pdv-cli-empty">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <label for="pdvCliSearch" class="klbl" style="margin:0;color:var(--txt2)">Cliente <span style="color:var(--bad)">*</span></label>
          <span class="csub">Em branco · digite para buscar ou preencher</span>
        </div>
        <div class="pdv-cli-input-row">
          <div class="pdv-cli-input-wrap">
            ${ICONS.search}
            <input
              class="inp"
              id="pdvCliSearch"
              type="search"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
              placeholder="Digite o nome, CPF/CNPJ, WhatsApp ou cidade..."
              value="${esc(S.pdvCliQuery)}"
            />
          </div>
          <button type="button" class="btn bg" id="btnPdvNovoCli">+ Novo</button>
        </div>
        <div id="pdvCliBox" style="display:${S.pdvCliOpen || S.pdvCliQuery.trim() ? 'block' : 'none'}">
          <div id="pdvCliResults" class="cli-picker-list">${S.pdvCliOpen || S.pdvCliQuery.trim() ? renderPdvCliResultsHtml() : ''}</div>
        </div>
      </div>`;
  }

  function renderPdvQuickShelf() {
    const cartMap = new Map(S.pdvCart.map((it) => [it.codigo, it.qtd]));
    const temRanking = Object.keys(S.prodVendidos || {}).length > 0;
    let lista = S.produtos;
    if (S.pdvCatQuick === 'MAIS_VENDIDOS' && temRanking) {
      lista = S.produtos.filter((p) => S.prodVendidos[p.codigo] > 0).sort((a, b) => S.prodVendidos[b.codigo] - S.prodVendidos[a.codigo]);
    } else if (S.pdvCatQuick !== 'TODOS' && S.pdvCatQuick !== 'MAIS_VENDIDOS') {
      lista = S.produtos.filter((p) => p.categoria_nome === S.pdvCatQuick);
    }
    const visiveis = lista.slice(0, 24);

    return `
      <div class="pdv-quick-shelf">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div>
            <h2 class="ctitle">Catálogo rápido</h2>
            <div class="csub">Toque em um produto para lançar a quantidade</div>
          </div>
          <button type="button" class="btn bs bsm" id="btnTogglePdvShelf">${S.pdvCatalogOpen ? 'Recolher' : 'Mostrar catálogo'}</button>
        </div>
        ${S.pdvCatalogOpen ? `
          <div class="chips">
            <button type="button" class="chip ${S.pdvCatQuick === 'TODOS' ? 'on' : ''}" data-pdv-cat="TODOS">Todos</button>
            ${temRanking ? `<button type="button" class="chip ${S.pdvCatQuick === 'MAIS_VENDIDOS' ? 'on' : ''}" data-pdv-cat="MAIS_VENDIDOS">Mais vendidos</button>` : ''}
            ${S.categorias.slice(0, 14).map((c) => `<button type="button" class="chip ${S.pdvCatQuick === c.nome ? 'on' : ''}" data-pdv-cat="${esc(c.nome)}">${esc(c.nome)}</button>`).join('')}
          </div>
          <div class="pdv-quick-grid">
            ${visiveis.map((p) => {
              const noCar = cartMap.get(p.codigo) || 0;
              return `
                <button type="button" class="pdv-qcard" data-pdv-hit="${esc(p.codigo)}">
                  <div class="pdv-qcard-top">
                    ${p.foto_url ? `<img src="${esc(p.foto_url)}" loading="lazy" alt="" />` : '<div class="pdv-nophoto"></div>'}
                    <div class="pdv-qcard-name">${esc(p.nome)}</div>
                  </div>
                  <div class="pdv-qcard-foot">
                    <span class="pdv-qcard-price">${fmtMoney(precoPdv(p))}</span>
                    ${noCar ? `<span class="pdv-qcard-in">${noCar}×</span>` : `<span class="csub">Est. ${fmtInt(p.estoque)}</span>`}
                  </div>
                </button>`;
            }).join('') || '<div class="empty" style="grid-column:1/-1">Nenhum produto nessa categoria.</div>'}
          </div>` : ''}
      </div>`;
  }

  function renderPdvLastHtml() {
    const last = S.pdvLast;
    if (!last) return '';
    return `
      <div class="pdv-last">
        ${last.foto_url ? `<img src="${esc(last.foto_url)}" alt="" />` : '<div class="pdv-nophoto"></div>'}
        <div style="min-width:0;flex:1">
          <div class="klbl">Último item adicionado</div>
          <div class="pdv-last-name">${esc(last.nome)}</div>
          <div class="csub">+${fmtInt(last.added)} un. · ${fmtMoney(last.preco)} cada</div>
        </div>
        ${last.canUndo ? '<button type="button" class="btn bs bsm" id="btnUndoLast">Desfazer</button>' : ''}
      </div>`;
  }

  function renderPdvTicketHtml(total) {
    const n = S.pdvCart.reduce((s, it) => s + it.qtd, 0);
    const cli = S.clientes.find((c) => c.id === S.pdvClientId);
    const cliLabel = cli?.nome || (S.pdvCliNomeLivre || '').trim() || '';
    return `
      <div class="cart pdv-ticket">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div>
            <h2 class="ctitle">Pedido atual</h2>
            <div class="csub">${S.pdvCart.length} ${S.pdvCart.length === 1 ? 'item' : 'itens'} · ${fmtInt(n)} ${n === 1 ? 'peça' : 'peças'}${cliLabel ? ' · ' + esc(cliLabel) : ''}</div>
          </div>
          ${S.pdvCart.length ? '<button type="button" class="btn bs bsm" id="btnLimparCarrinho">Limpar</button>' : ''}
        </div>
        <div class="pdv-itens">
          ${
            S.pdvCart.length
              ? S.pdvCart.map(
                  (it) => `
                <div class="pdv-line">
                  ${it.foto_url ? `<img src="${esc(it.foto_url)}" class="pdv-line-thumb" alt="" />` : ''}
                  <div class="pdv-line-main">
                    <div class="pdv-line-name">${esc(it.nome)}</div>
                    <button type="button" class="pdv-preco-link" data-qty-edit="${esc(it.codigo)}" aria-label="Editar preço de ${esc(it.nome)}">${fmtMoney(it.preco)} / un</button>
                  </div>
                  <div class="pdv-qty-ctrl">
                    <button type="button" data-qty-dec="${esc(it.codigo)}" aria-label="Diminuir">−</button>
                    <button type="button" class="pdv-qty-val" data-qty-edit="${esc(it.codigo)}" title="Editar quantidade e preço">${it.qtd}</button>
                    <button type="button" data-qty-inc="${esc(it.codigo)}" aria-label="Aumentar">+</button>
                  </div>
                  <div class="pdv-line-sub">${fmtMoney(it.preco * it.qtd)}</div>
                  <button type="button" class="pdv-x" data-qty-remove="${esc(it.codigo)}" title="Tirar item" aria-label="Tirar ${esc(it.nome)}">${ICONS.lixo}</button>
                </div>`
                ).join('')
              : '<div class="empty" style="padding:20px 12px">Nenhum produto ainda.<br>Digite o código ou nome do produto na busca acima.</div>'
          }
        </div>
        <div class="pdv-cta ${S.pdvCart.length ? '' : 'vazio'}">
          <div class="pdv-total">
            <span>Total do pedido</span>
            <strong>${fmtMoney(total)}</strong>
          </div>
          <button type="button" class="btn bp bblock btn-grande" id="btnIrPagamento" ${S.pdvCart.length ? '' : 'disabled'}>
            Ir para pagamento ${ICONS.segue}
          </button>
        </div>
        ${renderSalvarRascunho()}
      </div>`;
  }

  function iconeForma(forma) {
    if (forma === 'A prazo') return ICONS.calendario;
    if (forma === 'Dinheiro') return ICONS.dinheiro;
    if (forma === 'Pix') return ICONS.pix;
    if (forma === 'Cheque') return ICONS.conta;
    if (forma === 'Link Cartão') return ICONS.link;
    return ICONS.cartao;
  }

  function renderPdvPayHtml() {
    const empPdv = getEmpresaPdv();
    const isFarias = isFariasEmpresa(empPdv);
    const formasPdv = isFarias ? FORMAS_PAG_FARIAS : FORMAS_PAG_CN;
    const t = pdvTotals();
    const prazoDias = getPrazoDiasAtual();
    const temCliente = Boolean(t.cli || (S.pdvCliNomeLivre || '').trim());
    const precisaCadastroPrazo = S.pdvForma === 'A prazo' && !t.cli;

    return `
      <div class="pdv-pay-backbar">
        <button type="button" class="btn bs pdv-pay-back" id="btnVoltarPedidoPay" aria-label="Voltar para Pedido">
          ${ICONS.back}
          <span>Voltar para Pedido</span>
        </button>
        <span class="csub">${S.pdvCart.length} ${S.pdvCart.length === 1 ? 'item' : 'itens'} · ${fmtMoney(t.total)}</span>
      </div>
      <div class="pdv-pay-grid">
        <div style="display:flex;flex-direction:column;gap:14px">
          ${renderPdvClientBlock()}

          <div class="card" style="display:flex;flex-direction:column;gap:12px">
            <div class="chead" style="margin-bottom:0">
              <div>
                <div class="ctitle">Forma de pagamento</div>
                <div class="csub">${esc(empPdv.nome_fantasia)} · ${isFarias ? 'Varejo' : 'Atacado'}</div>
              </div>
              <button type="button" class="btn bs bsm" id="btnVoltarItens">← Voltar aos produtos</button>
            </div>

            ${S.pdvForma ? '' : '<div class="csub pdv-pay-prompt">Escolha a forma de pagamento para liberar a finalização.</div>'}
            <div class="pgridpay">
              ${formasPdv
                .map(
                  (f) =>
                    `<button type="button" class="pbtn ${S.pdvForma === f ? 'on' : ''}" data-pdv-forma="${esc(f)}">${iconeForma(f)}<span>${esc(f)}</span></button>`
                )
                .join('')}
            </div>

            ${precisaCadastroPrazo ? '<div class="guard"><strong>Venda a prazo precisa de cliente cadastrado.</strong> Selecione um cliente acima ou clique em <strong>+ Novo</strong>.</div>' : ''}

            ${
              S.pdvForma === 'A prazo'
                ? `<div class="prazo-box">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                      <span class="klbl">Prazo</span>
                      <span class="bdg b-o">Vence ${fmtDateBr(addDaysIso(prazoDias))}</span>
                    </div>
                    <div class="prazo-pills">
                      ${PRAZOS_PADRAO.map(
                        (d) =>
                          `<button type="button" class="pbtn ${S.pdvPrazoMode === String(d) ? 'on' : ''}" data-prazo-mode="${d}">${d} dias</button>`
                      ).join('')}
                      <button type="button" class="pbtn ${S.pdvPrazoMode === 'custom' ? 'on' : ''}" data-prazo-mode="custom">Outro</button>
                    </div>
                    ${
                      S.pdvPrazoMode === 'custom'
                        ? `<div style="display:flex;align-items:center;gap:7px;margin-top:7px">
                            <span style="font-size:13px;font-weight:600">Dias</span>
                            <input class="inp inp-sm" id="pdvPrazoCustomInp" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" value="${esc(String(S.pdvPrazoCustom))}" style="width:90px" />
                          </div>`
                        : ''
                    }
                  </div>`
                : ''
            }
            ${
              S.pdvForma === 'Pix'
                ? `<div class="pdv-pix-box">
                    ${S.pdvPixCarregando
                      ? '<div class="csub">Buscando chave Pix do momento...</div>'
                      : S.pdvPixAtual
                        ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                            <span class="klbl" style="color:#124A2E">Pix do momento · passe ao cliente</span>
                            <span class="bdg b-g">Prioridade #${S.pdvPixAtual.prioridade}</span>
                          </div>
                          <div class="pdv-pix-chave">${esc(S.pdvPixAtual.chave_pix)}</div>
                          <div class="csub" style="color:#1F5137">
                            <strong>${esc(S.pdvPixAtual.apelido)}</strong>${S.pdvPixAtual.titular ? ` · Titular: ${esc(S.pdvPixAtual.titular)}` : ''}
                          </div>
                          ${S.pdvPixAtual.excede_restante ? '<div class="csub" style="color:var(--a)">Atenção: o valor desta venda passa do restante planejado para esta chave hoje.</div>' : ''}
                          <div class="fbar" style="margin-top:2px">
                            <button type="button" class="btn bwa bsm" id="btnCopiarPixAtual">Copiar chave Pix</button>
                            <button type="button" class="btn bs bsm" id="btnAtualizarPixAtual">Atualizar chave</button>
                          </div>`
                        : '<div class="csub">Nenhuma chave Pix do dia configurada no financeiro para hoje. Confirme a chave com o financeiro.</div>'}
                  </div>`
                : ''
            }
            ${
              S.pdvForma === 'Cheque'
                ? `<div class="pdv-cheques-box">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                      <div>
                        <div class="klbl">Cheques recebidos nesta venda</div>
                        <div class="csub">${S.pdvCheques.length ? `${S.pdvCheques.length} ${S.pdvCheques.length === 1 ? 'cheque' : 'cheques'} · Soma ${fmtMoney(S.pdvCheques.reduce((s, c) => s + Number(c.valor || 0), 0))}` : 'Digite manualmente ou tire foto de até 4 cheques.'}</div>
                      </div>
                      <div class="fbar">
                        <button type="button" class="btn bs bsm" id="btnPdvChequeManual">+ Digitar</button>
                        <button type="button" class="btn bp bsm" id="btnPdvChequeFoto">Foto (até 4)</button>
                      </div>
                    </div>
                    ${S.pdvCheques.map((c, idx) => `
                      <div class="lrow" style="padding:6px 0">
                        <div>
                          <div style="font-weight:700">${esc(c.banco)} · Nº ${esc(c.numero)}</div>
                          <div class="csub">${esc(c.titular)} · Data ${fmtDateBr(c.data_cheque)}</div>
                        </div>
                        <div class="fbar">
                          <strong>${fmtMoney(c.valor)}</strong>
                          <button type="button" class="btn bs bsm" data-rm-pdv-cheque="${idx}">✕</button>
                        </div>
                      </div>`).join('')}
                  </div>`
                : ''
            }

            <div class="fgrid2">
              <div class="field">
                <label>Desconto (%)</label>
                <input class="inp inp-sm" id="pdvDescInp" type="text" inputmode="decimal" autocomplete="off" value="${esc(String(S.pdvDescPct).replace('.', ','))}" />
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
            ${S.pdvEntrega === 'Rota de entrega' && t.cli?.rota ? `<div class="csub" style="color:var(--g);font-weight:600">Este pedido entra automaticamente na carga de <strong>${esc(t.cli.rota)}</strong>.</div>` : ''}
          </div>
        </div>

        <div class="cart">
          <div>
            <div class="ctitle">Resumo da venda</div>
            <div class="csub">${S.pdvCart.length} ${S.pdvCart.length === 1 ? 'item' : 'itens'} · ${esc(empPdv.nome_fantasia)}</div>
          </div>
          <div style="max-height:36vh;overflow-y:auto">
            ${S.pdvCart
              .map(
                (it) => `
              <div class="lrow" style="padding:7px 0">
                <div style="min-width:0">
                  <div style="font-weight:650">${it.qtd}× ${esc(it.nome)}</div>
                  <div class="csub">${fmtMoney(it.preco)} cada</div>
                </div>
                <strong>${fmtMoney(it.preco * it.qtd)}</strong>
              </div>`
              )
              .join('')}
          </div>

          ${t.descVal > 0 ? `<div class="csub">Subtotal ${fmtMoney(t.subtotal)} · desconto −${fmtMoney(t.descVal)}</div>` : ''}

          ${t.limiteEstourado && !t.limiteBlocked && Number(t.cli.limite_credito) > 0
            ? `<div class="csub" id="pdvAvisoLimite">Aviso: esta venda passa do limite de crédito do cliente (disponível ${fmtMoney(Math.max(0, Number(t.cli.limite_credito) - Number(t.cli.valor_usado)))}). Pode finalizar normalmente.</div>`
            : ''}

          ${
            t.needsOverride
              ? `<div class="guard" id="pdvGuardLiberacao">
                  ${t.vencidoBlocked ? `<div class="guard-vencido"><strong>${esc(textoVencido(t.venc))}.</strong></div>` : ''}
                  <strong>${isGestao() ? 'Precisa da sua aprovação para finalizar.' : 'Chame o gerente para liberar.'}</strong>
                  <ul class="guard-motivos">
                    ${t.vencidoBlocked ? `<li>${esc(textoVencido(t.venc))}</li>` : ''}
                    ${t.cliBloqueado ? '<li>Cliente bloqueado no cadastro.</li>' : ''}
                    ${t.prazoBlocked ? `<li>Prazo de ${getPrazoDiasAtual()} dias passa de ${PRAZO_SEM_APROVACAO}.</li>` : ''}
                    ${t.limiteBlocked ? `<li>Limite de crédito estourado: disponível ${fmtMoney(Math.max(0, Number(t.cli.limite_credito) - Number(t.cli.valor_usado)))}, venda ${fmtMoney(t.total)}.</li>` : ''}
                    ${t.precoBloqueado ? '<li>Um produto ficou abaixo do preço mínimo.</li>' : ''}
                    ${t.descBlocked ? `<li>Desconto de ${t.descPct}% passa do permitido (${t.maxDesc}%).</li>` : ''}
                  </ul>
                  <div style="margin-top:6px">
                    ${
                      S.pdvOverrideBy
                        ? `<span class="bdg b-g">Liberado por ${esc(S.pdvOverrideBy)}</span>`
                        : isGestao()
                          ? '<button type="button" class="btn bs bsm" id="btnLiberarDono">Aprovar esta venda</button> <span class="csub">Fica registrado quem aprovou.</span>'
                          : '<span class="csub">Ou guarde o rascunho para o gerente aprovar em Rascunhos de venda.</span>'
                    }
                  </div>
                </div>`
              : ''
          }

          <div class="pdv-cta">
            <div class="pdv-total">
              <span>Total a pagar</span>
              <strong>${fmtMoney(t.total)}</strong>
            </div>
            <button type="button" class="btn bp bblock btn-grande" id="btnFecharVenda" ${!S.pdvCart.length || !S.pdvForma || !temCliente || precisaCadastroPrazo || S.pdvBusy || S.pdvPrecosCarregando || (t.needsOverride && !S.pdvOverrideBy) ? 'disabled' : ''}>
              ${S.pdvBusy ? 'Gravando pedido...' : 'Finalizar venda e gerar ½ A4'}
            </button>
          </div>
          <div class="pdv-end-actions">
            ${renderSalvarRascunho()}
          </div>
          ${!temCliente ? '<div class="csub" style="text-align:center;color:var(--bad)">Preencha o cliente para liberar a finalização.</div>' : ''}
        </div>
      </div>`;
  }

  function renderPdv() {
    const t = pdvTotals();
    const q = S.pdvQuery.trim();
    const empPdv = getEmpresaPdv();

    return `
      <section class="pdv-workspace ${isGestao() ? '' : 'pdv-rapido'}" ${S.pdvBusy || S.pdvSalvando ? 'inert aria-busy="true"' : ''}>
      ${!isGestao() && S.pdvStep === 'itens' ? renderMinhaMeta() : ''}

      <div class="pdv-topbar">
        <div class="fbar" style="gap:10px">
          <div class="pdv-steps" role="tablist" aria-label="Etapas da venda">
            <button type="button" class="pdv-step-btn ${S.pdvStep === 'itens' ? 'on' : ''}" id="btnStepItens">
              <span class="pdv-step-num">1</span> Pedido
            </button>
            <button type="button" class="pdv-step-btn ${S.pdvStep === 'pagar' ? 'on' : ''}" id="btnStepPagar" ${S.pdvCart.length ? '' : 'disabled'}>
              <span class="pdv-step-num">2</span> Pagamento
            </button>
          </div>
          <div class="pdv-emp-switch" aria-label="Empresa da nota">
            ${S.empresas.map((e) => `<button type="button" class="${e.id === empPdv.id ? 'on' : ''}" data-pdv-emp="${e.id}">${esc(e.nome_fantasia)}</button>`).join('')}
          </div>
        </div>
        <div class="fbar">
          ${S.pdvCart.length ? `<button type="button" class="btn btn-draft" id="btnSalvarRascunhoTop">${ICONS.draft}<span>Guardar rascunho</span></button>` : ''}
          <button type="button" class="btn btn-draft" id="btnVerRascunhos">
            ${ICONS.arquivo}
            <span>Rascunhos</span>
            ${S.pdvRascunhos.length ? `<span class="draft-count">${S.pdvRascunhos.length}</span>` : ''}
          </button>
        </div>
      </div>

      ${S.pdvRascunho ? `
        <div class="draft-editing-banner">
          <div><strong>Editando rascunho salvo</strong> · Você pode alterar itens, salvar novamente ou finalizar.</div>
          <button type="button" class="btn bs bsm" id="btnCancelarEdicaoRascunho">Começar venda nova</button>
        </div>` : ''}

      ${S.pdvStep === 'pagar' ? renderPdvPayHtml() : `
      <div class="pdv-sale">
        <div class="pdv-stage">
          ${renderPdvClientBlock()}
          <div class="pdv-search-wrap">
            <div class="pdv-search-box">
              ${ICONS.search}
              <input
                class="inp pdv-search"
                id="pdvSearch"
                type="search"
                autocomplete="off"
                autocorrect="off"
                autocapitalize="off"
                spellcheck="false"
                enterkeyhint="search"
                placeholder="Buscar produto por código ou nome (ou 12*código)"
                value="${esc(S.pdvQuery)}"
              />
              ${q ? '<button type="button" class="pdv-search-clear" id="btnClearPdvSearch" aria-label="Limpar busca">×</button>' : ''}
            </div>
            <div id="pdvDrawer" class="pdv-drawer" style="display:${q ? 'flex' : 'none'}">
              ${q ? renderPdvSuggestHtml() : ''}
            </div>
          </div>
          <div class="pdv-hint">Enter abre a quantidade. Atalho rápido: <strong>12*código</strong> lança direto e já limpa para o próximo.</div>
          ${renderPdvLastHtml()}
          ${renderPdvQuickShelf()}
        </div>
        ${renderPdvTicketHtml(t.total)}
      </div>`}
      </section>`;
  }

  let pedidoPrecosFicha = 0;
  async function carregarPrecosFichaCliente(clienteId) {
    if (!clienteId || !isGestao()) return;
    const reqId = ++pedidoPrecosFicha;
    S.cliPrecos = { clienteId, itens: [], carregando: true };
    render();
    try {
      const { data, error } = await sb.rpc('precos_cliente_cn', { p_cliente: clienteId });
      if (reqId !== pedidoPrecosFicha || S.selectedClientId !== clienteId) return;
      if (error) throw error;
      const itens = (data || []).map((row) => {
        const prod = S.produtos.find((p) => p.codigo === row.codigo);
        return {
          codigo: row.codigo,
          nome: prod?.nome || row.codigo,
          preco_praticado: Number(row.preco || 0),
          preco_tabela: Number(prod?.preco || 0),
          data: row.data || null,
        };
      });
      S.cliPrecos = { clienteId, itens, carregando: false };
    } catch (err) {
      if (reqId !== pedidoPrecosFicha) return;
      console.error(err);
      S.cliPrecos = { clienteId, itens: [], carregando: false };
    }
    render();
  }

  function renderClientDetail(cli) {
    const sem = getSemaforo(cli);
    const lim = Number(cli.limite_credito || 0);
    const usado = Number(cli.valor_usado || 0);
    const disp = Math.max(0, lim - usado);
    const hojeIso = addDaysIso(0);

    const vendasCli = S.vendas.filter((v) => v.cliente_ref_id === cli.id);
    const abertasCli = notasAbertasCliente(cli.id);
    const pagsCli = S.pagamentos.filter((p) => p.cliente_ref_id === cli.id);
    const creditosCli = (S.creditosClientes || []).filter((c) => c.cliente_ref_id === cli.id && Number(c.saldo) > 0);
    const movCreditoCli = (S.creditoMovimentos || []).filter((m) => m.cliente_ref_id === cli.id);

    const phoneDigits = onlyDigits(cli.whatsapp || cli.telefone || '');
    // Gestão: "Cobrar no WhatsApp" com as notas (só com nota em aberto; sem número, avisa por toast).
    // Demais papéis (as notas podem vir incompletas): botão simples de antes, com o texto de antes.
    const waCobranca = phoneDigits && abertasCli.length
      ? `https://wa.me/55${phoneDigits.replace(/^55/, '')}?text=${encodeURIComponent(montarTextoCobranca(cli, abertasCli))}`
      : '';
    const cobrancaTxt = `Olá ${cli.nome}, aqui é da CN Variedades! Passando para lembrar do saldo em aberto de ${fmtMoney(usado)}. Se precisar de segunda via ou chave Pix, é só avisar!`;
    const waCobrancaSimples = phoneDigits
      ? `https://wa.me/55${phoneDigits.replace(/^55/, '')}?text=${encodeURIComponent(cobrancaTxt)}`
      : `https://wa.me/?text=${encodeURIComponent(cobrancaTxt)}`;

    let tabBody = '';
    if (S.cliSubTab === 'compras') {
      tabBody = vendasCli.length
        ? vendasCli
            .map((v) => {
              const its = S.vendaItensByVenda[v.id] || [];
              const cancelada = v.status === 'Cancelado';
              const vencida = v.status === 'Vencido' || (v.status === 'Em aberto' && v.data_vencimento && v.data_vencimento < hojeIso);
              return `
                <div class="lrow">
                  <div>
                    <div style="font-weight:700">${esc(v.numero_pedido)} · ${fmtDateTimeBr(v.fechada_em)}${v.origem === 'saldo_anterior' ? ' <span class="bdg b-n">Saldo anterior</span>' : ''}</div>
                    <div class="csub">${esc(v.forma_pagamento)}${v.prazo_dias > 0 ? ' · ' + v.prazo_dias + ' dias (venc. ' + fmtDateBr(v.data_vencimento) + ')' : ''}${v.origem === 'saldo_anterior' ? (v.observacoes ? ' · ' + esc(v.observacoes) : '') : ` · ${its.length} ${its.length === 1 ? 'item' : 'itens'}`}</div>
                    ${its.length ? `<div class="csub">${its.map((i) => `${i.qtd}x ${esc(i.produto_nome)}`).join(', ')}</div>` : ''}
                    ${cancelada && v.motivo_cancelamento ? `<div class="csub" style="color:var(--bad)">Cancelado: ${esc(v.motivo_cancelamento)}${v.cancelada_por ? ' (' + esc(v.cancelada_por) + ')' : ''}</div>` : ''}
                  </div>
                  <div class="fbar">
                    <span class="bdg ${v.status === 'Pago' ? 'b-g' : cancelada || vencida ? 'b-r' : 'b-a'}">${vencida && !cancelada ? 'Vencido' : esc(v.status)}</span>${seloParcial(v)}
                    ${vendaParcial(v) ? valoresNotaHtml(v) : `<strong${cancelada ? ' style="text-decoration:line-through;color:var(--mut)"' : ''}>${fmtMoney(v.total)}</strong>`}
                    ${v.origem !== 'saldo_anterior' ? `<button class="btn bs bsm" data-receipt="${v.id}">½ A4 / PDF / WPP</button>` : ''}
                    ${!cancelada && its.length ? `<button class="btn bg bsm" data-repeat-venda="${v.id}">Repetir</button>` : ''}
                    ${isGestao() && !cancelada ? `<button class="btn bs bsm btn-cancel-inline" data-cancel-venda="${v.id}">Cancelar</button>` : ''}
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
                    <span class="bank-pill">${p.banco_depositado === DINHEIRO_EM_CAIXA ? 'Dinheiro em caixa' : 'Banco: ' + esc(p.banco_depositado)}</span>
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
            .map((v) => {
              const vencida = v.status === 'Vencido' || (v.data_vencimento && v.data_vencimento < hojeIso);
              return `
              <div class="lrow">
                <div>
                  <div style="font-weight:700">${esc(v.numero_pedido)} · Vence em ${fmtDateBr(v.data_vencimento)} ${vencida ? '<span class="bdg b-r">Vencido</span>' : '<span class="bdg b-a">Em aberto</span>'}${seloParcial(v)}${v.origem === 'saldo_anterior' ? ' <span class="bdg b-n">Saldo anterior</span>' : ''}</div>
                  <div class="csub">${v.origem === 'saldo_anterior' ? esc(v.observacoes || 'Saldo migrado do sistema antigo') : `Compra em ${fmtDateBr(v.fechada_em)} · Prazo ${v.prazo_dias} dias`}${S.empresas.length > 1 ? ' · ' + esc(nomeEmpresa(v.empresa_id)) : ''}</div>
                </div>
                <div class="fbar">
                  ${valoresNotaHtml(v)}
                  <button class="btn bwa bsm" data-pay-venda="${v.id}" data-pay-cli="${cli.id}">Registrar pagamento</button>
                  ${isGestao() ? `<button class="btn bs bsm btn-cancel-inline" data-cancel-venda="${v.id}">Cancelar</button>` : ''}
                </div>
              </div>`;
            })
            .join('')
        : '<div class="empty">Nenhuma nota em aberto para este cliente. Tudo em dia!</div>';
    } else if (S.cliSubTab === 'precos') {
      const carregando = S.cliPrecos.carregando && S.cliPrecos.clienteId === cli.id;
      const itens = S.cliPrecos.clienteId === cli.id ? S.cliPrecos.itens : [];
      tabBody = carregando
        ? '<div class="empty">Consultando últimos preços praticados...</div>'
        : itens.length
          ? `<div class="csub" style="margin-bottom:8px">Último preço cobrado deste cliente em cada produto no painel (aplicado automaticamente ao abrir nova venda).</div>` +
            itens
              .map((it) => {
                const diff = it.preco_tabela > 0 ? it.preco_praticado - it.preco_tabela : 0;
                return `
                  <div class="lrow">
                    <div>
                      <div style="font-weight:700">${esc(it.nome)}</div>
                      <div class="csub">Cód. ${esc(it.codigo)}${it.data ? ' · Última venda em ' + fmtDateBr(it.data) : ''}${it.preco_tabela > 0 ? ' · Tabela: ' + fmtMoney(it.preco_tabela) : ''}</div>
                    </div>
                    <div class="fbar">
                      ${Math.abs(diff) >= 0.01 ? `<span class="bdg ${diff < 0 ? 'b-a' : 'b-g'}">${diff < 0 ? 'Negociado' : 'Acima tabela'}</span>` : ''}
                      <strong>${fmtMoney(it.preco_praticado)}</strong>
                    </div>
                  </div>`;
              })
              .join('')
          : '<div class="empty">Ainda não há histórico de preços registrados no painel para este cliente. Assim que fechar a primeira venda, o último preço de cada produto aparece aqui.</div>';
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
          ${isGestao() ? `<button class="btn bs" id="btnSaldoCli" data-cid="${cli.id}">+ Saldo anterior</button>` : ''}
          ${!isGestao()
            ? `<a class="btn bs" href="${waCobrancaSimples}" target="_blank" rel="noopener">WhatsApp</a>`
            : abertasCli.length
            ? (waCobranca
              ? `<a class="btn bwa" id="btnCobrarWppCli" href="${waCobranca}" target="_blank" rel="noopener">Cobrar no WhatsApp</a>`
              : '<button type="button" class="btn bwa" id="btnCobrarWppCli" data-sem-wpp="1">Cobrar no WhatsApp</button>')
            : ''}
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

        <details class="cli-valores">
          <summary>Ver valores e limites</summary>
          <div class="cli-valores-grid">
            <span>Em aberto <strong>${fmtMoney(usado)}</strong></span>
            <span>Limite de crédito <strong>${fmtMoney(lim)}</strong></span>
            <span>Crédito disponível <strong>${fmtMoney(disp)}</strong></span>
          </div>
        </details>
        ${isGestao() && (creditosCli.length || movCreditoCli.length) ? `
        <details class="cli-valores cli-credito">
          <summary>Crédito do cliente: ${creditosCli.length ? creditosCli.map((c) => `${esc(nomeEmpresa(c.empresa_id))} <strong>${fmtMoney(c.saldo)}</strong>`).join(' · ') : 'sem saldo'}</summary>
          <div class="csub" style="margin:6px 0">Sobra de pagamentos acima da dívida, separada por empresa. Por enquanto fica só registrada (ainda não é usada nas vendas).</div>
          ${movCreditoCli.length ? movCreditoCli.map((m) => `
            <div class="lrow">
              <div>
                <div style="font-weight:700">${m.tipo === 'credito_excedente' ? 'Sobra de pagamento' : esc(m.tipo)} · ${esc(nomeEmpresa(m.empresa_id))}</div>
                <div class="csub">${fmtDateTimeBr(m.criado_em)}${m.usuario_email ? ' · ' + esc(m.usuario_email) : ''}${m.observacoes ? ' · ' + esc(m.observacoes) : ''}</div>
              </div>
              <div class="fbar">
                <strong style="color:var(--g)">+ ${fmtMoney(m.valor)}</strong>
                <span class="csub">saldo ${fmtMoney(m.saldo_antes)} → ${fmtMoney(m.saldo_depois)}</span>
              </div>
            </div>`).join('') : '<div class="empty">Sem movimentos de crédito.</div>'}
        </details>` : ''}
      </div>

      <div class="card">
        <div class="chead">
          <div class="subtabs">
            <button class="${S.cliSubTab === 'compras' ? 'on' : ''}" data-cli-sub="compras">Últimas compras (${vendasCli.length})</button>
            <button class="${S.cliSubTab === 'pagamentos' ? 'on' : ''}" data-cli-sub="pagamentos">Últimos pagamentos e bancos (${pagsCli.length})</button>
            <button class="${S.cliSubTab === 'aberto' ? 'on' : ''}" data-cli-sub="aberto">Em aberto (${abertasCli.length})</button>
            <button class="${S.cliSubTab === 'precos' ? 'on' : ''}" data-cli-sub="precos">Preços praticados</button>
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
            return `
              <div class="crow" data-open-cli="${c.id}">
                <div style="flex:1;min-width:180px">
                  <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                    <strong>${esc(c.nome)}</strong>
                    <span class="bdg ${sem.bdg}">${esc(sem.label)}</span>
                    <span class="bdg b-n">Prazo ${c.prazo_padrao_dias || 0}d</span>
                  </div>
                  <div class="csub">${c.cpf_cnpj ? esc(c.cpf_cnpj) + ' · ' : ''}${esc(c.cidade || '')}${c.rota ? ' · ' + esc(c.rota) : ''}</div>
                </div>
                <div style="text-align:right">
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
    const produtos = S.produtos.filter((p) => {
      if (S.prodCat !== 'TODOS' && p.categoria_nome !== S.prodCat) return false;
      if (S.prodFilter === 'CONFERIR' && !(p.conferir_obs || '').trim()) return false;
      if (S.prodFilter === 'BAIXO' && Number(p.estoque) > Number(p.estoque_minimo || 5)) return false;
      if (S.prodFilter === 'ZERADO' && Number(p.estoque) !== 0) return false;
      if (S.prodFilter === 'MAIS_VENDIDOS' && !(S.prodVendidos[p.codigo] > 0)) return false;
      if (!q) return true;
      return (
        p.nome.toLowerCase().includes(q) ||
        p.codigo.toLowerCase().includes(q) ||
        p.categoria_nome.toLowerCase().includes(q)
      );
    });
    if (S.prodFilter === 'MAIS_VENDIDOS') {
      produtos.sort((a, b) => S.prodVendidos[b.codigo] - S.prodVendidos[a.codigo]);
    } else if (S.prodFilter === 'BAIXO') {
      produtos.sort((a, b) => Number(a.estoque) - Number(b.estoque));
    }
    return produtos;
  }

  let pedidoRanking = 0;
  async function carregarMaisVendidos() {
    const pedido = ++pedidoRanking;
    const usuario = S.session?.user?.id;
    const { data, error } = await sb.rpc('produtos_mais_vendidos_cn', {
      p_empresa: S.empresaFilter === 'ALL' ? null : S.empresaFilter,
    });
    if (pedido !== pedidoRanking || usuario !== S.session?.user?.id) return;
    if (error) {
      if (S.tab === 'produtos' && S.prodFilter === 'MAIS_VENDIDOS') toast('Não foi possível carregar os mais vendidos.');
      return;
    }
    S.prodVendidos = Object.fromEntries((data || []).map((p) => [p.codigo, Number(p.quantidade)]));
    if (S.tab === 'produtos' && S.prodFilter === 'MAIS_VENDIDOS') render();
  }

  function renderProdutosGridHtml(list) {
    const cards = list.length
      ? list
          .slice(0, 120)
          .map(
            (p) => `
          <button type="button" class="pcard produto-card" data-edit-prod="${esc(p.id)}">
            ${S.prodFotos && p.foto_url ? `<span class="pimg"><img src="${esc(p.foto_url)}" loading="lazy" alt="" /></span>` : ''}
            <span class="pbody">
              <span class="pcat">${esc(p.categoria_nome)} · Cód. ${esc(p.codigo)}</span>
              <span class="pname">${esc(p.nome)}</span>
              <span class="pprice">${fmtMoney(p.preco)}</span>
              <span class="csub">Estoque ${fmtInt(p.estoque)} · Mínimo ${fmtInt(p.estoque_minimo || 5)}</span>
              ${S.prodFilter === 'MAIS_VENDIDOS' ? `<span class="bdg b-g">${fmtInt(S.prodVendidos[p.codigo])} vendidos</span>` : ''}
              ${S.prodFilter === 'BAIXO' ? '<span class="bdg b-a">Estoque no mínimo ou abaixo</span>' : ''}
            </span>
          </button>`
          )
          .join('')
      : '<div class="empty" style="grid-column:1/-1">Nenhum produto encontrado nesse filtro.</div>';

    return `
      <div class="pgrid ${S.prodModo === 'lista' ? 'produtos-lista' : ''}">${cards}</div>
      ${
        list.length > 120
          ? `<p class="csub" style="margin-top:10px;text-align:center">Mostrando os primeiros 120 de ${list.length} itens. Use a busca ou escolha uma categoria para refinar.</p>`
          : ''
      }`;
  }

  function renderProdutos() {
    const list = getFilteredProdutos();

    return `
      <div class="card">
        <div class="chead">
          <div>
            <div class="ctitle" id="prodCountLbl">Produtos e Estoque (${fmtInt(list.length)} exibidos de ${fmtInt(S.produtos.length)})</div>
            <div class="csub">${S.prodFilter === 'MAIS_VENDIDOS' ? 'Quantidade vendida nos últimos 30 dias' : 'Toque em um produto para editar'}</div>
          </div>
          <button class="btn bp" id="btnNovoProd">+ Novo produto</button>
        </div>

        <div class="fbar" style="margin-bottom:9px">
          <input class="inp" id="prodSearch" type="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Buscar produto por nome ou código..." value="${esc(S.prodQuery)}" style="flex:1;min-width:200px" />
        </div>

        <div class="fbar produto-visualizacao">
          <button type="button" class="btn bs bsm" data-prod-modo="lista" aria-pressed="${S.prodModo === 'lista'}">Lista</button>
          <button type="button" class="btn bs bsm" data-prod-modo="grade" aria-pressed="${S.prodModo === 'grade'}">Quadrantes</button>
          <button type="button" class="btn bs bsm" id="btnProdFotos" aria-pressed="${S.prodFotos}">${S.prodFotos ? 'Com foto' : 'Sem foto'}</button>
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

  let pedidoVendasFinanceiro = 0;
  async function carregarVendasFinanceiro() {
    const pedido = ++pedidoVendasFinanceiro;
    const usuario = S.session?.user?.id;
    S.finVendas = { dados: [], carregando: true, erro: false };
    render();
    const { data, error } = await sb.rpc('vendas_periodo_cn', {
      p_dias: S.finVendasDias,
      p_empresa: S.empresaFilter === 'ALL' ? null : S.empresaFilter,
    });
    if (pedido !== pedidoVendasFinanceiro || usuario !== S.session?.user?.id) return;
    S.finVendas = { dados: data || [], carregando: false, erro: Boolean(error) };
    if (S.tab === 'fin' && S.finSubTab === 'vendas') render();
  }

  function renderVendasFinanceiro() {
    const { dados, carregando, erro } = S.finVendas;
    const dias = S.finVendasDias;
    const porDia = new Map(dados.map((d) => [d.dia, d]));
    const intervalo = Math.ceil(dias / 28);
    const barras = [];
    let pedidos = 0;
    let total = 0;
    for (let i = 0; i < dias; i += intervalo) {
      const inicio = addDaysIso(i - dias + 1);
      const fim = addDaysIso(Math.min(dias - 1, i + intervalo - 1) - dias + 1);
      let valor = 0;
      for (let j = i; j < Math.min(i + intervalo, dias); j++) {
        const dia = porDia.get(addDaysIso(j - dias + 1));
        valor += Number(dia?.valor || 0);
        pedidos += Number(dia?.pedidos || 0);
      }
      total += valor;
      barras.push({ inicio, fim, valor });
    }
    const maximo = Math.max(1, ...barras.map((b) => b.valor));
    const legenda = (b) => b.inicio === b.fim ? fmtDateBr(b.inicio).slice(0, 5) : `${fmtDateBr(b.inicio).slice(0, 5)} a ${fmtDateBr(b.fim).slice(0, 5)}`;
    return `
      <section class="vendas-relatorio">
        <div class="chead">
          <h2 class="ctitle">Vendas no período</h2>
          <div class="subtabs" aria-label="Período de vendas">
            ${['7','15','30','outro'].map((p) => `<button type="button" class="${S.finVendasPrazo === p ? 'on' : ''}" data-vendas-prazo="${p}" aria-pressed="${S.finVendasPrazo === p}">${p === 'outro' ? 'Outro' : `${p} dias`}</button>`).join('')}
          </div>
        </div>
        ${S.finVendasPrazo === 'outro' ? `<form id="frmVendasPrazo" class="fbar vendas-prazo-personalizado">
          <label for="vendasQtdDias">Quantidade de dias</label><input id="vendasQtdDias" class="inp inp-sm" type="number" min="1" max="365" value="${dias}" required />
          <button class="btn bs bsm">Aplicar</button></form>` : ''}
        ${carregando ? '<p class="empty">Carregando vendas...</p>' : erro ? '<p class="empty">Não foi possível carregar as vendas. Atualize para tentar novamente.</p>' : `
          <div class="vendas-placar">
            <div><span>Vendas no período</span><strong>${fmtMoney(total)}</strong></div>
            <div><span>Pedidos fechados</span><strong>${fmtInt(pedidos)}</strong></div>
            <div><span>Valor médio por pedido</span><strong>${fmtMoney(pedidos ? total / pedidos : 0)}</strong></div>
          </div>
          ${pedidos ? `<div class="vendas-grafico" role="img" aria-label="Vendas de ${fmtDateBr(barras[0].inicio)} a ${fmtDateBr(barras.at(-1).fim)}">
            ${barras.map((b, i) => `<div class="vendas-coluna" title="${legenda(b)} · ${fmtMoney(b.valor)}">
              <div class="vendas-barra" style="--altura:${(b.valor / maximo * 100).toFixed(2)}%"></div>
              <span>${barras.length <= 8 || i % Math.ceil(barras.length / 7) === 0 || i === barras.length - 1 ? fmtDateBr(b.inicio).slice(0, 5) : ''}</span>
            </div>`).join('')}
          </div>
          <details class="cli-valores"><summary>Ver valores por ${intervalo === 1 ? 'dia' : 'intervalo'}</summary>
            ${barras.filter((b) => b.valor > 0).map((b) => `<div class="lrow"><span>${legenda(b)}</span><strong>${fmtMoney(b.valor)}</strong></div>`).join('')}
          </details>` : '<p class="empty">Nenhuma venda fechada neste período.</p>'}
        `}
      </section>`;
  }

  function renderChequesAgendaAside() {
    const hojeIso = addDaysIso(0);
    const meses = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
    const ativos = S.cheques
      .filter((c) => c.status === 'Em caixa' || c.status === 'Repassado')
      .sort((a, b) => {
        const aHoje = a.data_cheque === hojeIso ? 0 : 1;
        const bHoje = b.data_cheque === hojeIso ? 0 : 1;
        if (aHoje !== bHoje) return aHoje - bHoje;
        return String(a.data_cheque || '').localeCompare(String(b.data_cheque || ''));
      })
      .slice(0, 12);

    const qtdHoje = ativos.filter((c) => c.data_cheque === hojeIso).length;

    return `
      <aside class="fin-agenda" aria-label="Agenda de cheques">
        <div class="chead" style="margin-bottom:6px">
          <div>
            <div class="ctitle">Agenda de cheques</div>
            <div class="csub">Na data do cheque o aviso fica em destaque</div>
          </div>
          ${qtdHoje ? `<span class="bdg b-a">${qtdHoje} hoje</span>` : `<span class="bdg b-n">${ativos.length} ativos</span>`}
        </div>
        <div class="fin-agenda-list">
          ${ativos.length ? ativos.map((c) => {
            const d = String(c.data_cheque || '').slice(0, 10);
            const parts = d.split('-');
            const dia = parts[2] || '--';
            const mes = meses[(parseInt(parts[1], 10) || 1) - 1] || '';
            const isHoje = d === hojeIso;
            const rep = c.status === 'Repassado';
            return `
              <div class="cheque-agenda-item ${isHoje ? 'cheque-hoje' : ''}">
                <span class="cheque-day">${esc(dia)}<small>${esc(mes)}</small></span>
                <div class="cheque-agenda-info">
                  <strong>${esc(c.banco)} · ${esc(c.numero)} ${isHoje ? '<span class="bdg b-a">Hoje</span>' : ''}</strong>
                  <div class="csub">${rep ? `Repassado a ${esc(c.fornecedor_nome || 'Fornecedor')}` : `Recebido de ${esc(c.cliente_nome || c.titular)}`}</div>
                </div>
                <div class="cheque-agenda-val">
                  <strong>${valorFinanceiro(c.valor)}</strong>
                  <span class="bdg ${rep ? 'b-a' : 'b-g'}">${esc(c.status)}</span>
                </div>
              </div>`;
          }).join('') : '<div class="empty" style="padding:16px 10px">Nenhum cheque em aberto. Cadastre ou receba um cheque para acompanhar as datas aqui.</div>'}
        </div>
        <div class="fbar" style="margin-top:10px">
          <button type="button" class="btn bs bsm" style="flex:1" id="btnAgendaReceberCheque">+ Receber cheque</button>
          <button type="button" class="btn bs bsm" data-fin-sub="cheques">Ver todos</button>
        </div>
      </aside>`;
  }

  function renderFornecedoresPage() {
    const contasFornAbertas = S.contasPagar.filter((c) => c.status !== 'Paga' && (c.fornecedor_id || S.fornecedores.some((f) => foldText(f.nome) === foldText(c.fornecedor))));
    const totalAbertoForn = contasFornAbertas.reduce((s, c) => s + Math.max(0, Number(c.valor || 0) - Number(c.valor_pago || 0)), 0);
    const totalEntradas = S.entradas.reduce((s, e) => s + Number(e.total || 0), 0);
    const chequesRepassados = S.cheques.filter((c) => c.status === 'Repassado');
    const totalChequesRep = chequesRepassados.reduce((s, c) => s + Number(c.valor || 0), 0);

    return `
      <section class="dash-resumo">
        <div class="chead">
          <h2 class="ctitle">Resumo de fornecedores</h2>
          <div class="fbar">
            ${renderValoresToggle()}
            <button type="button" class="btn bs bsm" data-forn-sub="entrada">+ Entrada de mercadoria</button>
            <button type="button" class="btn bp bsm" id="btnNovoFornecedor">+ Novo fornecedor</button>
          </div>
        </div>
        <div class="kgrid">
          <div class="kcard">
            <div class="klbl">Fornecedores ativos</div>
            <div class="kval">${fmtInt(S.fornecedores.length)}</div>
            <div class="kmeta">Cadastrados no painel</div>
          </div>
          <div class="kcard">
            <div class="klbl">Em aberto com fornecedores</div>
            <div class="kval" style="color:var(--bad)">${valorFinanceiro(totalAbertoForn)}</div>
            <div class="kmeta">${contasFornAbertas.length} ${contasFornAbertas.length === 1 ? 'conta pendente' : 'contas pendentes'}</div>
          </div>
          <div class="kcard">
            <div class="klbl">Entradas registradas</div>
            <div class="kval">${fmtInt(S.entradas.length)}</div>
            <div class="kmeta">${valorFinanceiro(totalEntradas)} em compras</div>
          </div>
          <div class="kcard">
            <div class="klbl">Cheques repassados</div>
            <div class="kval" style="color:var(--burg)">${fmtInt(chequesRepassados.length)}</div>
            <div class="kmeta">${valorFinanceiro(totalChequesRep)} vinculados</div>
          </div>
        </div>
      </section>

      <div class="card">
        ${S.fornSubTab === 'entrada' ? renderFinEntrada() : renderFinFornecedores()}
      </div>`;
  }

  function renderFinFornecedores() {
    const saldoForn = (f) => S.contasPagar
      .filter((c) => (c.fornecedor_id === f.id || foldText(c.fornecedor) === foldText(f.nome)) && c.status !== 'Paga')
      .reduce((s, c) => s + Math.max(0, Number(c.valor || 0) - Number(c.valor_pago || 0)), 0);

    const q = foldText(S.fornBusca.trim());
    const listaForn = S.fornecedores.filter((f) => {
      if (S.fornSoAberto && saldoForn(f) <= 0) return false;
      if (!q) return true;
      return foldText(`${f.nome} ${f.razao_social || ''} ${f.cidade || ''} ${f.cpf_cnpj || ''}`).includes(q);
    });
    const sel = S.fornecedores.find((f) => f.id === S.selectedFornecedorId) || listaForn[0] || null;
    if (sel && !S.selectedFornecedorId) S.selectedFornecedorId = sel.id;

    const contasDoForn = sel
      ? S.contasPagar.filter((c) => c.fornecedor_id === sel.id || foldText(c.fornecedor) === foldText(sel.nome))
      : [];
    const baixasDoForn = sel
      ? S.pagamentosFornecedores.filter((p) => p.fornecedor_id === sel.id || foldText(p.fornecedor_nome) === foldText(sel.nome))
      : [];
    const wppDigits = sel?.whatsapp ? onlyDigits(sel.whatsapp) : '';

    return `
      <div class="fbar" style="justify-content:space-between;margin-bottom:12px">
        <div class="fbar" style="flex:1;min-width:220px">
          <input class="inp" id="fornSearchInp" style="max-width:320px" value="${esc(S.fornBusca)}" placeholder="Buscar fornecedor por nome, cidade ou CNPJ..." />
          <button type="button" class="chip ${S.fornSoAberto ? 'on' : ''}" id="btnFornSoAberto">Só com saldo em aberto</button>
        </div>
        <div class="fbar">
          <button type="button" class="btn bs bsm" data-forn-sub="entrada">+ Nova entrada</button>
          <button type="button" class="btn bp bsm" id="btnNovoFornecedorInline">+ Novo fornecedor</button>
        </div>
      </div>

      ${!S.fornecedores.length ? `
        <div class="empty">Nenhum fornecedor cadastrado ainda. Clique em <strong>+ Novo fornecedor</strong> para começar a lançar entradas de mercadoria e contas.</div>
      ` : `
        <div class="forn-grid">
          <div style="display:flex;flex-direction:column;gap:12px">
            ${sel ? `
              <div class="card" style="padding:14px;background:#FFFDFC">
                <div class="chead" style="margin-bottom:8px">
                  <div>
                    <div class="ctitle">${esc(sel.nome)}</div>
                    <div class="csub">${[sel.cidade, sel.whatsapp, sel.cpf_cnpj].filter(Boolean).map(esc).join(' · ') || 'Fornecedor cadastrado'}</div>
                  </div>
                  <div class="fbar">
                    ${wppDigits ? `<a class="btn bwa bsm" href="https://wa.me/55${esc(wppDigits.replace(/^55/, ''))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
                    <button type="button" class="btn bp bsm" data-entrada-forn="${sel.id}">+ Nova entrada</button>
                  </div>
                </div>
                ${contasDoForn.length ? contasDoForn.map((c) => {
                  const pago = Number(c.valor_pago || 0);
                  const rest = Math.max(0, Number(c.valor || 0) - pago);
                  return `
                    <div class="lrow">
                      <div>
                        <div style="font-weight:700">${esc(c.descricao || 'Conta a pagar')} ${c.numero_nota ? `<span class="bdg b-n">NF ${esc(c.numero_nota)}</span>` : ''}</div>
                        <div class="csub">Venc.: ${fmtDateBr(c.vencimento)} · Total ${valorFinanceiro(c.valor)} · Pago ${valorFinanceiro(pago)}</div>
                      </div>
                      <div class="fbar">
                        <span class="bdg ${c.status === 'Paga' ? 'b-g' : c.status === 'Parcial' ? 'b-o' : 'b-a'}">${esc(c.status)}</span>
                        <strong>${valorFinanceiro(rest > 0 ? rest : c.valor)}</strong>
                        ${c.status !== 'Paga' ? `<button type="button" class="btn bp bsm" data-baixa-cp="${c.id}">Registrar pagamento</button>` : ''}
                      </div>
                    </div>`;
                }).join('') : '<div class="empty" style="padding:14px">Nenhuma conta lançada para este fornecedor. Use <strong>+ Nova entrada</strong> para dar entrada em mercadoria.</div>'}
              </div>` : ''}

            <div class="card" style="padding:14px">
              <div class="ctitle" style="margin-bottom:8px">Fornecedores (${listaForn.length})</div>
              ${listaForn.length ? listaForn.map((f) => {
                const rest = saldoForn(f);
                return `
                  <div class="lrow" style="cursor:pointer;${sel?.id === f.id ? 'background:#FFF5F7;margin:0 -8px;padding:10px 8px;border-radius:10px' : ''}" data-sel-forn="${f.id}">
                    <div>
                      <div style="font-weight:700">${esc(f.nome)}</div>
                      <div class="csub">${esc(f.cidade || 'Fornecedor')} ${f.whatsapp ? `· ${esc(f.whatsapp)}` : ''}</div>
                    </div>
                    <div class="fbar">
                      ${rest > 0 ? `<span class="bdg b-a">Em aberto: ${valorFinanceiro(rest)}</span>` : '<span class="bdg b-g">Em dia</span>'}
                    </div>
                  </div>`;
              }).join('') : '<div class="empty" style="padding:14px">Nenhum fornecedor encontrado com esse filtro.</div>'}
            </div>
          </div>

          <div class="card" style="padding:14px">
            <div class="ctitle">Histórico de baixas</div>
            <div class="csub">Cada pagamento registra data, forma e, quando houver, o cheque vinculado.</div>
            <div class="flow-list">
              ${baixasDoForn.length ? baixasDoForn.map((b) => `
                <div class="flow-item">
                  <div style="display:flex;justify-content:space-between;gap:8px">
                    <strong>${valorFinanceiro(b.valor)} · ${esc(b.forma)}</strong>
                    <span class="csub">${fmtDateBr(b.data_pagamento)}</span>
                  </div>
                  ${b.cheque_resumo ? `<div class="csub" style="margin-top:2px">Cheque: ${esc(b.cheque_resumo)}</div>` : ''}
                  ${b.observacoes ? `<div class="csub">${esc(b.observacoes)}</div>` : ''}
                </div>`).join('') : '<div class="empty" style="padding:14px">Nenhuma baixa registrada para este fornecedor ainda.</div>'}
            </div>
          </div>
        </div>`}`;
  }

  function renderFinEntrada() {
    const q = S.entradaProdQuery.trim();
    const sugestoes = q ? rankProdutos(q, 6) : [];
    const totalEntrada = S.entradaItens.reduce((s, it) => s + Number(it.qtd || 0) * Number(it.custo_unitario || 0), 0);
    const totalPecas = S.entradaItens.reduce((s, it) => s + Number(it.qtd || 0), 0);
    const fornSel = S.fornecedores.find((f) => f.id === S.entradaFornId);

    return `
      <div class="entrada-grid">
        <form id="frmEntradaMerc" class="card" style="padding:15px;display:flex;flex-direction:column;gap:12px">
          <div class="chead" style="margin-bottom:0">
            <div>
              <div class="ctitle">Nova entrada de mercadoria</div>
              <div class="csub">Soma no estoque e lança a conta a pagar no fornecedor escolhido</div>
            </div>
            <button type="button" class="btn bs bsm" id="btnEntradaNovoForn">+ Novo fornecedor</button>
          </div>

          <div class="fgrid2">
            <div class="field">
              <label>Fornecedor *</label>
              <select class="inp" id="entFornSel" required>
                <option value="">Selecione o fornecedor...</option>
                ${S.fornecedores.map((f) => `<option value="${f.id}" ${f.id === S.entradaFornId ? 'selected' : ''}>${esc(f.nome)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Número da nota / pedido</label>
              <input class="inp" id="entNota" value="${esc(S.entradaNota)}" placeholder="Ex: NF 1042" />
            </div>
          </div>

          <div class="fgrid2">
            <div class="field">
              <label>Data da entrada *</label>
              <input class="inp" id="entData" type="date" value="${esc(S.entradaData || addDaysIso(0))}" required />
            </div>
            <div class="field">
              <label>Vencimento da conta *</label>
              <input class="inp" id="entVenc" type="date" value="${esc(S.entradaVenc || addDaysIso(30))}" required />
            </div>
          </div>

          <div class="field">
            <label>Adicionar produto (código ou nome aproximado)</label>
            <input class="inp" id="entProdSearch" value="${esc(S.entradaProdQuery)}" placeholder="Digite código ou parte do nome do produto..." autocomplete="off" />
            <div id="entProdSuggestWrap">${sugestoes.length ? `
              <div class="entrada-suggest">
                ${sugestoes.map((p) => `
                  <button type="button" data-ent-add-prod="${esc(p.codigo)}">
                    <span><strong>${esc(p.nome)}</strong> <span class="csub">Cód. ${esc(p.codigo)} · Estoque atual: ${p.estoque}</span></span>
                    <strong>${fmtMoney(p.custo || p.preco)}</strong>
                  </button>`).join('')}
              </div>` : ''}</div>
          </div>

          <div>
            <div class="klbl" style="margin-bottom:6px">Mercadorias desta entrada (${S.entradaItens.length})</div>
            ${S.entradaItens.length ? S.entradaItens.map((it, idx) => `
              <div class="lrow" style="gap:8px;flex-wrap:wrap">
                <div style="flex:1;min-width:140px">
                  <div style="font-weight:700">${esc(it.nome)}</div>
                  <div class="csub">Cód. ${esc(it.codigo)}</div>
                </div>
                <div class="fbar">
                  <label style="font-size:13px">Qtd
                    <input class="inp inp-sm" style="width:72px" type="number" min="1" step="1" data-ent-qtd="${idx}" value="${it.qtd}" />
                  </label>
                  <label style="font-size:13px">Custo un. (R$)
                    <input class="inp inp-sm" style="width:94px" type="number" min="0" step="0.01" data-ent-custo="${idx}" value="${Number(it.custo_unitario).toFixed(2)}" />
                  </label>
                  <strong>${fmtMoney(Number(it.qtd) * Number(it.custo_unitario))}</strong>
                  <button type="button" class="btn bs bsm" data-ent-rm="${idx}">✕</button>
                </div>
              </div>`).join('') : '<div class="empty" style="padding:14px">Busque um produto acima e toque nele para adicionar à entrada.</div>'}
          </div>

          <div class="field">
            <label>Observações</label>
            <input class="inp" id="entObs" value="${esc(S.entradaObs)}" placeholder="Frete, condição, conferente..." />
          </div>

          <button type="submit" class="btn bp" id="btnConfirmEntrada" ${S.entradaBusy || !S.entradaItens.length ? 'disabled' : ''}>
            ${S.entradaBusy ? 'Lançando entrada...' : `Confirmar entrada (${fmtMoney(totalEntrada)})`}
          </button>
        </form>

        <div class="card" style="padding:15px">
          <div class="ctitle">O que será lançado</div>
          <div class="flow-list">
            <div class="flow-item"><strong>Estoque</strong><div class="csub">+${totalPecas} ${totalPecas === 1 ? 'peça' : 'peças'} em ${S.entradaItens.length} ${S.entradaItens.length === 1 ? 'item' : 'itens'}</div></div>
            <div class="flow-item"><strong>Conta a pagar</strong><div class="csub">${fmtMoney(totalEntrada)} em ${esc(fornSel?.nome || 'fornecedor a escolher')}</div></div>
            <div class="flow-item"><strong>Vencimento</strong><div class="csub">${fmtDateBr(S.entradaVenc || addDaysIso(30))} · pronta para baixa parcial via cheque, Pix ou dinheiro</div></div>
          </div>
          ${S.entradas.length ? `
            <div class="klbl" style="margin:14px 0 6px">Últimas entradas</div>
            <div class="flow-list">
              ${S.entradas.slice(0, 5).map((e) => `
                <div class="flow-item">
                  <strong>${esc(e.fornecedor_nome)}</strong>
                  <div class="csub">${e.numero_nota ? `NF ${esc(e.numero_nota)} · ` : ''}${fmtDateBr(e.data_entrada)} · ${fmtMoney(e.total)}</div>
                </div>`).join('')}
            </div>` : ''}
        </div>
      </div>`;
  }

  function renderChequesListItemsHtml() {
    const termo = foldText(S.chequeBusca.trim());
    const filtro = S.chequeFiltro;
    const filtrados = S.cheques.filter((c) => {
      if (filtro && c.status !== filtro) return false;
      if (!termo) return true;
      return foldText([c.numero, c.banco, c.titular, c.cliente_nome, c.fornecedor_nome].join(' ')).includes(termo);
    });
    return filtrados.length ? filtrados.map((c) => {
      const bdgCls = c.status === 'Em caixa' ? 'b-g' : c.status === 'Repassado' ? 'b-a' : (c.status === 'Devolvido' || c.status === 'Cancelado') ? 'b-r' : 'b-n';
      return `
        <div class="lrow" style="align-items:flex-start;gap:10px;flex-wrap:wrap">
          <div style="flex:1;min-width:200px">
            <div style="font-weight:700">${esc(c.banco)} · Nº ${esc(c.numero)} <span class="bdg ${bdgCls}">${esc(c.status)}</span></div>
            <div class="csub">Titular: <strong>${esc(c.titular)}</strong></div>
            <div class="csub">Cliente: ${esc(c.cliente_nome || '—')}</div>
            <div class="csub">
              ${c.fornecedor_nome
                ? `Fornecedor: <strong>${esc(c.fornecedor_nome)}</strong> · vinculado em ${fmtDateBr(c.vinculado_em)}`
                : 'Fornecedor: disponível em caixa para vincular'}
            </div>
          </div>
          <div style="text-align:right">
            <div style="font-weight:800;font-size:15px">${valorFinanceiro(c.valor)}</div>
            <div class="csub">Data do cheque: ${fmtDateBr(c.data_cheque)}</div>
            <div class="fbar" style="justify-content:flex-end;margin-top:6px">
              ${c.status === 'Em caixa' ? `<button type="button" class="btn bp bsm" data-vincular-chq="${c.id}">Vincular a fornecedor</button>` : ''}
              ${c.status === 'Em caixa' || c.status === 'Repassado' ? `<button type="button" class="btn bs bsm" data-chq-status="${c.id}" data-novo-status="Compensado">Compensado</button>` : ''}
              ${c.status !== 'Devolvido' && c.status !== 'Cancelado' ? `<button type="button" class="btn bs bsm" data-chq-status="${c.id}" data-novo-status="Devolvido">Devolvido</button>` : ''}
            </div>
          </div>
        </div>`;
    }).join('') : '<div class="empty">Nenhum cheque encontrado com esse filtro.</div>';
  }

  function renderFinCheques() {
    const filtro = S.chequeFiltro;
    const emCaixa = S.cheques.filter((c) => c.status === 'Em caixa');

    return `
      <div class="fbar" style="justify-content:space-between;margin-bottom:12px;gap:8px;flex-wrap:wrap">
        <div class="fbar" style="flex:1;min-width:220px">
          <input class="inp" id="chqSearchInp" style="flex:1;min-width:190px" value="${esc(S.chequeBusca)}" placeholder="Buscar por número, titular, banco, cliente ou fornecedor..." />
          <select class="sel" id="chqFiltroSel">
            <option value="" ${!filtro ? 'selected' : ''}>Todas situações</option>
            <option value="Em caixa" ${filtro === 'Em caixa' ? 'selected' : ''}>Em caixa (${emCaixa.length})</option>
            <option value="Repassado" ${filtro === 'Repassado' ? 'selected' : ''}>Repassado</option>
            <option value="Compensado" ${filtro === 'Compensado' ? 'selected' : ''}>Compensado</option>
            <option value="Devolvido" ${filtro === 'Devolvido' ? 'selected' : ''}>Devolvido</option>
            <option value="Cancelado" ${filtro === 'Cancelado' ? 'selected' : ''}>Cancelado</option>
          </select>
        </div>
        <div class="fbar">
          <button type="button" class="btn bs bsm" id="btnChequeManual">+ Digitar cheque</button>
          <button type="button" class="btn bp bsm" id="btnChequeFoto">Foto (até 4 cheques)</button>
        </div>
      </div>

      <div id="chequesListWrap">${renderChequesListItemsHtml()}</div>`;
  }

  function renderFinPixDia() {
    if (!isDono()) return '<div class="empty">Somente o dono pode configurar o Pix do dia.</div>';
    const ativosComSaldo = S.pixDoDia.filter((p) => p.ativo && Number(p.valor_recebido || 0) < Number(p.valor_meta || 0));
    const atualId = ativosComSaldo[0]?.id || null;
    const proxPrioridade = S.pixDoDia.length ? Math.max(...S.pixDoDia.map((p) => Number(p.prioridade || 0))) + 1 : 1;

    return `
      <div class="forn-grid">
        <div class="card" style="padding:14px">
          <div class="chead" style="margin-bottom:8px">
            <div>
              <div class="ctitle">Fila de Pix de hoje (${fmtDateBr(addDaysIso(0))})</div>
              <div class="csub">O vendedor vê automaticamente a chave ativa de maior prioridade conforme o valor que falta receber</div>
            </div>
          </div>
          ${S.pixDoDia.length ? S.pixDoDia.map((p, idx) => {
            const meta = Number(p.valor_meta || 0);
            const rec = Number(p.valor_recebido || 0);
            const falta = Math.max(0, meta - rec);
            const pct = meta > 0 ? Math.min(100, Math.round((rec / meta) * 100)) : 0;
            const statusBdg = !p.ativo
              ? '<span class="bdg b-n">Pausado</span>'
              : falta <= 0.005
                ? '<span class="bdg b-g">Meta batida ✓</span>'
                : p.id === atualId
                  ? '<span class="bdg b-g">Ativo agora para vendedores</span>'
                  : '<span class="bdg b-a">Na fila</span>';
            return `
              <div class="lrow" style="flex-direction:column;align-items:stretch;gap:6px">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">
                  <div>
                    <div style="font-weight:700">#${p.prioridade} · ${esc(p.apelido)} ${statusBdg}</div>
                    <div class="csub">Chave: <strong>${esc(p.chave_pix)}</strong>${p.titular ? ` · Titular: ${esc(p.titular)}` : ''}</div>
                    <div class="csub">Recebido <strong>${fmtMoney(rec)}</strong> de <strong>${fmtMoney(meta)}</strong> · Falta <strong>${fmtMoney(falta)}</strong></div>
                  </div>
                  <div class="fbar">
                    ${idx > 0 ? `<button type="button" class="btn bs bsm" data-pix-move="${p.id}" data-dir="-1" title="Subir prioridade">↑</button>` : ''}
                    ${idx < S.pixDoDia.length - 1 ? `<button type="button" class="btn bs bsm" data-pix-move="${p.id}" data-dir="1" title="Descer prioridade">↓</button>` : ''}
                    <button type="button" class="btn bs bsm" data-pix-toggle="${p.id}">${p.ativo ? 'Pausar' : 'Ativar'}</button>
                    <button type="button" class="btn bs bsm" data-pix-del="${p.id}">Remover</button>
                  </div>
                </div>
                <div class="pix-progress"><span style="width:${pct}%"></span></div>
              </div>`;
          }).join('') : '<div class="empty">Nenhum Pix cadastrado para hoje ainda. Cadastre ao lado a ordem das chaves e quanto precisa entrar em cada uma.</div>'}
        </div>

        <form id="frmNovoPixDia" class="card" style="padding:14px;display:flex;flex-direction:column;gap:10px">
          <div class="ctitle">+ Cadastrar Pix do dia</div>
          <div class="csub">Ex.: Chave 1 até R$ 2.000, Chave 2 até R$ 5.000</div>
          <div class="field">
            <label>Apelido / Banco *</label>
            <input class="inp" id="pxApelido" required placeholder="Ex: Sicredi CN, Itaú Mãe" />
          </div>
          <div class="field">
            <label>Chave Pix *</label>
            <input class="inp" id="pxChave" required placeholder="CNPJ, telefone, e-mail ou chave aleatória" />
          </div>
          <div class="field">
            <label>Nome do titular (para conferência)</label>
            <input class="inp" id="pxTitular" placeholder="Ex: CN Variedades Ltda" />
          </div>
          <div class="fgrid2">
            <div class="field">
              <label>Total a receber hoje (R$) *</label>
              <input class="inp" id="pxMeta" type="number" step="0.01" min="0.01" required placeholder="2000.00" />
            </div>
            <div class="field">
              <label>Prioridade (1 = primeiro) *</label>
              <input class="inp" id="pxPrio" type="number" step="1" min="1" required value="${proxPrioridade}" />
            </div>
          </div>
          <button type="submit" class="btn bp" id="btnSalvarPixDia">Salvar na fila de hoje</button>
        </form>
      </div>`;
  }

  let pedidoCaixaDia = 0;
  async function carregarCaixaDia() {
    if (!isGestao()) return;
    const reqId = ++pedidoCaixaDia;
    const dataRef = S.finCaixaData || addDaysIso(0);
    S.finCaixaData = dataRef;
    S.finCaixa = { dados: S.finCaixa.dados, carregando: true, erro: '' };
    render();
    try {
      const empId = S.finCaixaEmpresaId === 'ALL' ? null : S.finCaixaEmpresaId;
      const { data, error } = await sb.rpc('fechamento_caixa_cn', {
        p_data: dataRef,
        p_empresa_id: empId,
      });
      if (reqId !== pedidoCaixaDia) return;
      if (error) throw error;
      S.finCaixa = { dados: data || null, carregando: false, erro: '' };
    } catch (err) {
      if (reqId !== pedidoCaixaDia) return;
      console.error(err);
      S.finCaixa = { dados: null, carregando: false, erro: err.message || 'Erro ao carregar caixa do dia.' };
    }
    render();
  }

  function renderFinCaixa() {
    const dataRef = S.finCaixaData || addDaysIso(0);
    const hoje = addDaysIso(0);
    const ontem = addDaysIso(-1);
    const { dados, carregando, erro } = S.finCaixa;
    const empNome = (id) => S.empresas.find((e) => e.id === id)?.nome_fantasia || '';

    const barra = `
      <div class="fbar caixa-filtros">
        <div class="fbar" style="gap:6px">
          <input type="date" class="inp inp-sm" id="caixaDataInp" value="${esc(dataRef)}" />
          <button type="button" class="btn ${dataRef === hoje ? 'bp' : 'bs'} bsm" id="btnCaixaHoje">Hoje</button>
          <button type="button" class="btn ${dataRef === ontem ? 'bp' : 'bs'} bsm" id="btnCaixaOntem">Ontem</button>
        </div>
        <div class="fbar" style="gap:6px">
          <select class="sel" id="caixaEmpSel">
            <option value="ALL" ${S.finCaixaEmpresaId === 'ALL' ? 'selected' : ''}>Todas as empresas</option>
            ${S.empresas.map((e) => `<option value="${esc(e.id)}" ${S.finCaixaEmpresaId === e.id ? 'selected' : ''}>${esc(e.nome_fantasia)}</option>`).join('')}
          </select>
          <button type="button" class="btn bs bsm" id="btnCaixaAtualizar" ${carregando ? 'disabled' : ''}>${carregando ? 'Atualizando...' : 'Atualizar'}</button>
        </div>
      </div>`;

    if (carregando && !dados) {
      return `${barra}<div class="empty">Carregando fechamento de caixa de ${fmtDateBr(dataRef)}...</div>`;
    }
    if (erro) {
      return `${barra}<div class="empty">Não foi possível carregar o fechamento: ${esc(erro)}</div>`;
    }
    if (!dados) {
      return `${barra}<div class="empty">Toque em Atualizar para conferir o caixa de ${fmtDateBr(dataRef)}.</div>`;
    }

    const r = dados.resumo || {};
    const dinheiroTot = Number(r.vendas_dinheiro || 0) + Number(r.baixas_dinheiro || 0);
    const pixTot = Number(r.vendas_pix || 0) + Number(r.baixas_pix || 0);
    const cartaoTot = Number(r.vendas_cartao || 0) + Number(r.baixas_cartao || 0);
    const chequeTot = Number(r.vendas_cheque || 0) + Number(r.baixas_cheque || 0);
    const outrosBaixa = Number(r.baixas_outros || 0);
    const prazoTot = Number(r.vendas_prazo || 0);
    const entrouCaixa = dinheiroTot + pixTot + cartaoTot + chequeTot + outrosBaixa;
    const vendas = dados.vendas || [];
    const baixas = dados.baixas || [];
    const pixLista = dados.pix_dia || [];
    const chequesDia = dados.cheques_registrados || [];

    const linhasMeio = [
      { label: 'Dinheiro (gaveta)', vendas: Number(r.vendas_dinheiro || 0), baixas: Number(r.baixas_dinheiro || 0), total: dinheiroTot, nota: 'Conferir fisicamente na gaveta' },
      { label: 'Pix', vendas: Number(r.vendas_pix || 0), baixas: Number(r.baixas_pix || 0), total: pixTot, nota: 'Conferir no extrato das chaves do dia' },
      { label: 'Cartão (Stone / Crédito / Débito / Link)', vendas: Number(r.vendas_cartao || 0), baixas: Number(r.baixas_cartao || 0), total: cartaoTot, nota: 'Conferir no resumo da maquininha' },
      { label: 'Cheques recebidos', vendas: Number(r.vendas_cheque || 0), baixas: Number(r.baixas_cheque || 0), total: chequeTot, nota: 'Conferir folhas físicas no envelope de cheques' },
      ...(outrosBaixa > 0 ? [{ label: 'Outros (TED / Boleto)', vendas: 0, baixas: outrosBaixa, total: outrosBaixa, nota: 'Recebimentos de contas a prazo por depósito ou boleto' }] : []),
    ];

    return `
      ${barra}
      <div class="csub" style="margin-bottom:10px">
        Fechamento de <strong>${fmtDateBr(dataRef)}</strong> · Compare cada linha abaixo com a gaveta, o extrato do banco e os cheques em mãos.
      </div>

      <div class="kgrid" style="margin-bottom:14px">
        <div class="kcard">
          <div class="klbl">Entrou no caixa / banco</div>
          <div class="kval" style="color:var(--g)">${valorFinanceiro(entrouCaixa)}</div>
          <div class="kmeta">À vista + ${r.baixas_qtd || 0} ${(r.baixas_qtd || 0) === 1 ? 'baixa' : 'baixas'} de prazo</div>
        </div>
        <div class="kcard">
          <div class="klbl">Total vendido no dia</div>
          <div class="kval">${valorFinanceiro(r.vendas_total || 0)}</div>
          <div class="kmeta">${r.vendas_qtd || 0} ${(r.vendas_qtd || 0) === 1 ? 'pedido válido' : 'pedidos válidos'}</div>
        </div>
        <div class="kcard">
          <div class="klbl">Vendido a prazo</div>
          <div class="kval" style="color:var(--a)">${valorFinanceiro(prazoTot)}</div>
          <div class="kmeta">Foi para Contas a receber</div>
        </div>
        <div class="kcard">
          <div class="klbl">Cancelamentos no dia</div>
          <div class="kval" style="color:${Number(r.canceladas_qtd || 0) > 0 ? 'var(--bad)' : 'var(--mut)'}">${r.canceladas_qtd || 0}</div>
          <div class="kmeta">${Number(r.canceladas_qtd || 0) > 0 ? valorFinanceiro(r.canceladas_total || 0) + ' estornado' : 'Nenhum cancelamento'}</div>
        </div>
      </div>

      <div class="caixa-section">
        <div class="ctitle" style="margin-bottom:6px">Conferência por forma de pagamento</div>
        ${(() => {
          const maxMeio = Math.max(1, prazoTot, ...linhasMeio.map((m) => m.total));
          return linhasMeio.map((m) => {
            const pct = m.total > 0 ? Math.max(6, Math.round((m.total / maxMeio) * 100)) : 0;
            return `
              <div class="lrow">
                <div style="flex:1;min-width:200px">
                  <div style="font-weight:700">${esc(m.label)}</div>
                  <div class="csub">Vendas: ${valorFinanceiro(m.vendas)} · Baixas de prazo: ${valorFinanceiro(m.baixas)} · ${esc(m.nota)}</div>
                  ${pct > 0 ? `<div class="fin-meio-bar"><span style="width:${pct}%"></span></div>` : ''}
                </div>
                <strong style="font-size:15px;color:${m.total > 0 ? 'var(--g)' : 'var(--mut)'}">${valorFinanceiro(m.total)}</strong>
              </div>`;
          }).join('') + `
            <div class="lrow">
              <div style="flex:1;min-width:200px">
                <div style="font-weight:700">A prazo (não entra na gaveta hoje)</div>
                <div class="csub">Soma das vendas fiado / boleto lançadas em Contas a receber nesta data</div>
                ${prazoTot > 0 ? `<div class="fin-meio-bar bar-amber"><span style="width:${Math.max(6, Math.round((prazoTot / maxMeio) * 100))}%"></span></div>` : ''}
              </div>
              <strong style="font-size:15px;color:var(--a)">${valorFinanceiro(prazoTot)}</strong>
            </div>`;
        })()}
      </div>

      ${pixLista.length ? `
        <div class="caixa-section">
          <div class="ctitle" style="margin-bottom:6px">Conferência do Pix do dia (${pixLista.length})</div>
          ${pixLista.map((px) => `
            <div class="lrow">
              <div>
                <div style="font-weight:700">#${px.prioridade} · ${esc(px.apelido)} ${px.ativo ? '' : '<span class="bdg b-n">Pausado</span>'}</div>
                <div class="csub">Chave: ${esc(px.chave_pix)} · Meta do dia: ${valorFinanceiro(px.valor_meta)}</div>
              </div>
              <strong style="color:var(--g)">${valorFinanceiro(px.valor_recebido)}</strong>
            </div>`).join('')}
        </div>` : ''}

      ${chequesDia.length ? `
        <div class="caixa-section">
          <div class="ctitle" style="margin-bottom:6px">Cheques registrados nesta data (${chequesDia.length})</div>
          ${chequesDia.map((ch) => `
            <div class="lrow">
              <div>
                <div style="font-weight:700">${esc(ch.banco)} · Nº ${esc(ch.numero)} <span class="bdg ${ch.status === 'Cancelado' ? 'b-r' : 'b-g'}">${esc(ch.status)}</span></div>
                <div class="csub">Titular: ${esc(ch.titular)} · Cliente: ${esc(ch.cliente_nome || '—')} · Bom para: ${fmtDateBr(ch.data_cheque)}</div>
              </div>
              <strong>${valorFinanceiro(ch.valor)}</strong>
            </div>`).join('')}
        </div>` : ''}

      <div class="caixa-section">
        <div class="ctitle" style="margin-bottom:6px">Vendas do dia (${vendas.length})</div>
        ${vendas.length ? vendas.map((v) => {
          const cancelada = v.status === 'Cancelado';
          const emp = empNome(v.empresa_id);
          return `
            <div class="lrow">
              <div>
                <div style="font-weight:700">${esc(v.numero_pedido)} · ${esc(v.cliente_nome)}${emp ? ` <span class="bdg b-n">${esc(emp)}</span>` : ''}</div>
                <div class="csub">${fmtDateTimeBr(v.fechada_em)} · ${esc(v.forma_pagamento)} · Vendedor: ${esc(v.vendedor_nome || '—')}${cancelada && v.motivo_cancelamento ? ' · Cancelado: ' + esc(v.motivo_cancelamento) : ''}</div>
              </div>
              <div class="fbar">
                <span class="bdg ${v.status === 'Pago' ? 'b-g' : cancelada ? 'b-r' : 'b-a'}">${esc(v.status)}</span>
                <strong${cancelada ? ' style="text-decoration:line-through;color:var(--mut)"' : ''}>${valorFinanceiro(v.total)}</strong>
                <button type="button" class="btn bs bsm" data-receipt="${esc(v.id)}">½ A4</button>
                ${!cancelada ? `<button type="button" class="btn bs bsm btn-cancel-inline" data-cancel-venda="${esc(v.id)}">Cancelar</button>` : ''}
              </div>
            </div>`;
        }).join('') : '<div class="empty">Nenhuma venda registrada nesta data.</div>'}
      </div>

      ${baixas.length ? `
        <div class="caixa-section">
          <div class="ctitle" style="margin-bottom:6px">Baixas de contas a prazo recebidas nesta data (${baixas.length})</div>
          ${baixas.map((p) => `
            <div class="lrow">
              <div>
                <div style="font-weight:700">${esc(p.cliente_nome || p.referencia || 'Pagamento')}</div>
                <div class="csub">${esc(p.forma)} · ${esc(p.banco_depositado || '')}${p.referencia ? ' · ' + esc(p.referencia) : ''}</div>
              </div>
              <strong style="color:var(--g)">+ ${valorFinanceiro(p.valor)}</strong>
            </div>`).join('')}
        </div>` : ''}
    `;
  }

  function renderFin() {
    // A receber respeita a empresa escolhida no topo ("Todas" = sem filtro) e soma pelo RESTANTE de cada nota
    const empresaRec = S.empresaFilter !== 'ALL' && S.empresas.some((e) => e.id === S.empresaFilter) ? S.empresaFilter : null;
    const abertas = (S.vendasReceber || []).filter((v) => !empresaRec || v.empresa_id === empresaRec);
    const hojeIso = addDaysIso(0);
    const isVencida = (v) => v.status === 'Vencido' || (v.data_vencimento && v.data_vencimento < hojeIso);
    const contasNoPrazo = (prazo) => {
      if (prazo === 'vencidos') return abertas.filter(isVencida);
      if (prazo === 'total') return abertas;
      const limite = addDaysIso(prazo);
      return abertas.filter((v) => v.data_vencimento && v.data_vencimento <= limite);
    };
    const somaPrazo = (prazo) => centavos(contasNoPrazo(prazo).reduce((s, v) => s + vendaRestante(v), 0));
    // Card "Saúde financeira" continua consolidado (todas as empresas, como antes), agora pelo restante
    const abertasTodas = S.vendasReceber || [];
    const totalReceber = centavos(abertasTodas.reduce((s, v) => s + vendaRestante(v), 0));
    const totalVencidoRec = centavos(abertasTodas.filter(isVencida).reduce((s, v) => s + vendaRestante(v), 0));
    const totalPags = S.pagamentos.reduce((s, p) => s + Number(p.valor || 0), 0);
    const contasPagarAbertas = S.contasPagar.filter((c) => c.status !== 'Paga');
    const contasPagarVencidas = contasPagarAbertas.filter((c) => c.vencimento && c.vencimento < hojeIso);
    const totalPagarAberto = contasPagarAbertas.reduce((s, c) => s + Math.max(0, Number(c.valor || 0) - Number(c.valor_pago || 0)), 0);
    const chequesEmCaixa = S.cheques.filter((c) => c.status === 'Em caixa');
    const totalChequesCaixa = chequesEmCaixa.reduce((s, c) => s + Number(c.valor || 0), 0);
    const saldoProjetado = totalPags + totalReceber - totalPagarAberto;

    const porBanco = {};
    for (const p of S.pagamentos) {
      const b = p.banco_depositado || 'Não informado';
      if (!porBanco[b]) porBanco[b] = { total: 0, qtd: 0 };
      porBanco[b].total += Number(p.valor || 0);
      porBanco[b].qtd += 1;
    }

    // Compatibilidade caso finSubTab aponte para uma sub-aba migrada
    if (['fornecedores', 'entrada', 'bancos', 'stone', 'contas'].includes(S.finSubTab)) {
      if (S.finSubTab === 'bancos') S.finSubTab = 'vendas';
      else if (S.finSubTab === 'stone' || S.finSubTab === 'contas') S.finSubTab = 'integracoes';
      else S.finSubTab = 'caixa';
    }

    let body = '';
    if (S.finSubTab === 'caixa') {
      body = renderFinCaixa();
    } else if (S.finSubTab === 'receber') {
      const termoRec = foldText((S.receberBusca || '').trim());
      const filtradas = contasNoPrazo(S.finPrazo).filter((v) =>
        !termoRec || foldText(`${v.cliente_nome || ''} ${v.numero_pedido || ''} ${v.observacoes || ''}`).includes(termoRec)
      );
      body = `
        <div class="fbar" style="justify-content:space-between;margin-bottom:10px;gap:8px;flex-wrap:wrap">
          <input class="inp" id="receberSearchInp" style="flex:1;min-width:200px" value="${esc(S.receberBusca)}" placeholder="Buscar cliente ou número do pedido em aberto..." />
          <button type="button" class="btn bp bsm" id="btnNovoSaldoReceber">+ Lançar saldo anterior</button>
        </div>
        <div class="receber-filtros receber-prazos" aria-label="Vencimento das contas a receber">
          ${['vencidos','30','60','90','total'].map((prazo) => `
            <button type="button" class="receber-filtro" data-fin-prazo="${prazo}" aria-pressed="${prazo === S.finPrazo}">
              <span>${prazo === 'vencidos' ? 'Vencidos' : prazo === 'total' ? 'Total em aberto' : `Até ${prazo} dias`} <small class="receber-qtd">(${contasNoPrazo(prazo).length})</small></span>
              <strong${prazo === 'vencidos' && somaPrazo('vencidos') > 0 ? ' style="color:var(--bad)"' : ''}>${valorFinanceiro(somaPrazo(prazo))}</strong>
            </button>`).join('')}
        </div>
        <div class="csub receber-nota">${empresaRec ? `Mostrando só ${esc(nomeEmpresa(empresaRec))} (troque a empresa no topo para ver "Todas"). ` : ''}Os prazos são cumulativos e incluem os valores vencidos. Valores somam o que falta receber de cada nota. Use "+ Lançar saldo anterior" para trazer débitos do sistema antigo sem mexer no estoque.</div>
        ${filtradas.length
        ? filtradas
            .map((v) => {
              const vencida = isVencida(v);
              const cliRec = S.clientes.find((c) => c.id === v.cliente_ref_id);
              const wppCli = cliRec?.whatsapp ? onlyDigits(cliRec.whatsapp).replace(/^55/, '') : '';
              const msgCob = montarTextoCobranca({ nome: v.cliente_nome }, [v]);
              return `
              <div class="rec">
                <div class="rec-info">
                  <div class="rec-cli">${esc(v.cliente_nome)} ${vencida ? '<span class="bdg b-r">Vencido</span>' : '<span class="bdg b-a">Em aberto</span>'}${seloParcial(v)}${v.origem === 'saldo_anterior' ? ' <span class="bdg b-n">Saldo anterior</span>' : ''}</div>
                  <div class="csub">${esc(v.numero_pedido)} · ${v.data_vencimento ? (v.data_vencimento < hojeIso ? 'venceu em ' : 'vence em ') + fmtDateBr(v.data_vencimento) : 'sem vencimento informado'}${!empresaRec && S.empresas.length > 1 ? ' · ' + esc(nomeEmpresa(v.empresa_id)) : ''}${v.observacoes ? ' · ' + esc(v.observacoes) : ''}</div>
                </div>
                <div class="rec-valor">${valoresNotaHtml(v, valorFinanceiro)}</div>
                <div class="rec-acoes">
                  <button class="btn bwa bsm" data-pay-venda="${v.id}" data-pay-cli="${v.cliente_ref_id || ''}">${ICONS.check}Registrar pagamento</button>
                  ${wppCli ? `<a class="btn bs bsm" href="https://wa.me/55${esc(wppCli)}?text=${encodeURIComponent(msgCob)}" target="_blank" rel="noopener" title="Enviar lembrete no WhatsApp">${ICONS.zap}Cobrar</a>` : ''}
                  ${v.origem !== 'saldo_anterior' ? `<button class="btn bs bsm" data-receipt="${v.id}">${ICONS.print}Notinha ½ A4</button>` : ''}
                  ${isGestao() ? `<button class="btn bs bsm btn-cancel-inline" data-cancel-venda="${v.id}">Cancelar</button>` : ''}
                </div>
              </div>`;
            })
            .join('')
        : '<div class="empty">Nenhuma conta a receber neste filtro.</div>'}`;
    } else if (S.finSubTab === 'cheques') {
      body = renderFinCheques();
    } else if (S.finSubTab === 'pix_dia') {
      body = renderFinPixDia();
    } else if (S.finSubTab === 'vendas') {
      const entries = Object.entries(porBanco).sort((a, b) => b[1].total - a[1].total);
      body = `
        ${renderVendasFinanceiro()}
        <div class="caixa-section">
          <div class="chead" style="margin-bottom:8px">
            <div>
              <div class="ctitle">Entradas por banco / conta</div>
              <div class="csub">Recebimentos de baixas distribuídos por conta bancária</div>
            </div>
          </div>
          ${entries.length
            ? entries.map(([banco, info]) => `
                <div class="lrow">
                  <div>
                    <span class="bank-pill">${esc(banco)}</span>
                    ${S.mostrarValores ? `<div class="csub" style="margin-top:3px">${info.qtd} ${info.qtd === 1 ? 'recebimento registrado' : 'recebimentos registrados'}</div>` : ''}
                  </div>
                  <strong style="color:var(--g);font-size:15px">${valorFinanceiro(info.total)}</strong>
                </div>`).join('')
            : '<div class="empty">Nenhum depósito bancário registrado ainda. Quando você registrar o pagamento de uma venda a prazo, o banco aparece aqui.</div>'}
        </div>`;
    } else if (S.finSubTab === 'integracoes') {
      body = `
        <div class="geq">
          <div class="card" style="background:#FAF8F7">
            <div class="fin-conexao" style="padding-top:0">
              <span class="dash-shortcut-icon dash-shortcut-fin" aria-hidden="true">${ICONS.fin}</span>
              <div><h2 class="ctitle">Maquininha Stone</h2><div class="csub">Depósitos, agenda de recebimentos e taxas da Stone</div></div>
              <button type="button" class="btn bs bsm" id="btnVincularStone">Vincular Stone</button>
            </div>
            <div class="receber-filtros stone-resumo" style="margin-top:8px">
              <div class="kcard"><div class="klbl">Depósito previsto hoje</div><div class="kval">—</div><div class="kmeta">Aguardando vinculação</div></div>
              <div class="kcard"><div class="klbl">Próximos repasses</div><div class="kmeta">Disponível após vincular a conta Stone.</div></div>
            </div>
          </div>
          <div class="card" style="background:#FAF8F7">
            <div class="fin-conexao" style="padding-top:0">
              <span class="dash-shortcut-icon dash-shortcut-client" aria-hidden="true">${ICONS.store}</span>
              <div>
                <h2 class="ctitle">Conexão bancária</h2>
                <div class="csub">Conciliação automática com extrato dos bancos da empresa</div>
              </div>
              <span class="bdg b-n">Em espera</span>
            </div>
            <p class="csub" style="margin-top:8px">Enquanto a conexão automática não é ativada, confira os valores diários na aba <strong>Caixa do dia</strong> usando o extrato bancário.</p>
          </div>
        </div>`;
    } else {
      const qPag = foldText((S.finPagarBusca || '').trim());
      const cpFiltradas = S.contasPagar.filter((c) => {
        const vencida = c.status !== 'Paga' && c.vencimento && c.vencimento < hojeIso;
        if (S.finPagarFiltro === 'abertas' && c.status === 'Paga') return false;
        if (S.finPagarFiltro === 'vencidas' && !vencida) return false;
        if (S.finPagarFiltro === 'pagas' && c.status !== 'Paga') return false;
        if (qPag && !foldText(`${c.fornecedor || ''} ${c.descricao || ''} ${c.categoria || ''} ${c.numero_nota || ''}`).includes(qPag)) return false;
        return true;
      });
      body = `
        <div class="fbar" style="justify-content:space-between;margin-bottom:10px;gap:8px;flex-wrap:wrap">
          <div class="fbar" style="flex:1;min-width:220px">
            <input class="inp" id="finPagarSearchInp" style="flex:1;min-width:190px;max-width:300px" value="${esc(S.finPagarBusca)}" placeholder="Buscar conta, fornecedor ou NF..." />
            <div class="subtabs">
              <button type="button" class="${S.finPagarFiltro === 'abertas' ? 'on' : ''}" data-cp-filtro="abertas">Pendentes (${contasPagarAbertas.length})</button>
              <button type="button" class="${S.finPagarFiltro === 'vencidas' ? 'on' : ''}" data-cp-filtro="vencidas">Vencidas (${contasPagarVencidas.length})</button>
              <button type="button" class="${S.finPagarFiltro === 'pagas' ? 'on' : ''}" data-cp-filtro="pagas">Pagas</button>
              <button type="button" class="${S.finPagarFiltro === 'todas' ? 'on' : ''}" data-cp-filtro="todas">Todas</button>
            </div>
          </div>
          <div class="fbar">
            <button type="button" class="btn bs bsm" data-go-tab="fornecedores">Abrir Fornecedores →</button>
            <button type="button" class="btn bp bsm" id="btnNovaCp">+ Nova conta a pagar</button>
          </div>
        </div>
        ${
          cpFiltradas.length
            ? cpFiltradas
                .map((c) => {
                  const pago = Number(c.valor_pago || 0);
                  const rest = Math.max(0, Number(c.valor || 0) - pago);
                  const vencida = c.status !== 'Paga' && c.vencimento && c.vencimento < hojeIso;
                  return `
                <div class="lrow">
                  <div>
                    <div style="font-weight:700">${esc(c.fornecedor)} · <span class="bdg b-n">${esc(c.categoria)}</span>${vencida ? ' <span class="bdg b-r">Vencida</span>' : ''}</div>
                    <div class="csub">${esc(c.descricao || '')} · Venc.: ${fmtDateBr(c.vencimento)}${pago > 0 ? ` · Pago ${valorFinanceiro(pago)} de ${valorFinanceiro(c.valor)}` : ''}</div>
                  </div>
                  <div class="fbar">
                    <span class="bdg ${c.status === 'Paga' ? 'b-g' : c.status === 'Parcial' ? 'b-o' : 'b-a'}">${esc(c.status)}</span>
                    <strong>${valorFinanceiro(c.status === 'Paga' ? c.valor : rest)}</strong>
                    ${c.status !== 'Paga' ? `<button class="btn bp bsm" data-baixa-cp="${c.id}">Registrar pagamento</button>` : ''}
                  </div>
                </div>`;
                })
                .join('')
            : '<div class="empty">Nenhuma conta a pagar nesse filtro.</div>'
        }`;
    }

    const comAgenda = ['caixa', 'cheques'].includes(S.finSubTab);
    return `
      <section class="fin-numeros ${S.finSubTab === 'caixa' ? '' : 'so-pc'}" aria-label="Saúde financeira">
        <button type="button" data-fin-sub="receber">
          <span>A receber</span>
          <strong>${valorFinanceiro(totalReceber)}</strong>
          <small>${abertasTodas.length} notas${totalVencidoRec > 0 ? ` · <b class="st-ruim">vencido ${valorFinanceiro(totalVencidoRec)}</b>` : ''}</small>
        </button>
        <button type="button" data-fin-sub="pagar">
          <span>Contas a pagar</span>
          <strong>${valorFinanceiro(totalPagarAberto)}</strong>
          <small>${contasPagarAbertas.length} pendentes${contasPagarVencidas.length ? ` · <b class="st-ruim">${contasPagarVencidas.length} ${contasPagarVencidas.length === 1 ? 'vencida' : 'vencidas'}</b>` : ''}</small>
        </button>
        <button type="button" id="btnCardChequesCaixa">
          <span>Cheques em caixa</span>
          <strong>${valorFinanceiro(totalChequesCaixa)}</strong>
          <small>${chequesEmCaixa.length} ${chequesEmCaixa.length === 1 ? 'cheque' : 'cheques'} · ver por prazo</small>
        </button>
        <div>
          <span>Saldo projetado</span>
          <strong style="color:${saldoProjetado >= 0 ? 'var(--g)' : 'var(--bad)'}">${valorFinanceiro(saldoProjetado)}</strong>
          <small>Recebido ${valorFinanceiro(totalPags)}</small>
        </div>
      </section>
      <div class="fin-layout ${comAgenda ? '' : 'sem-agenda'}">
        <div class="fin-main">${body}</div>
        ${comAgenda ? renderChequesAgendaAside() : ''}
      </div>`;
  }

  // ---------- Rotas, Paradas, Gatilho Caminhão & Aviso ----------
  const REGRA_LIBERACAO_ROTA = 'A liberação é automática quando a carga atinge a meta de valor e o mínimo de pedidos configurados. Um limite em 0 é ignorado, mas a carga precisa ter pelo menos 1 pedido. A saída é sempre confirmada à mão.';

  function getRotaParadas(rota) {
    if (Array.isArray(rota?.paradas) && rota.paradas.length) {
      return rota.paradas.map((p, i) => ({
        id: p.id || `p-${i + 1}`,
        nome: String(p.nome || p.cidade || '').trim(),
        cidade: String(p.cidade || p.nome || '').trim(),
        obs: String(p.obs || '').trim(),
      })).filter((p) => p.nome);
    }
    return (rota?.cidades || []).map((c, i) => ({
      id: `p-${i + 1}`,
      nome: String(c).trim(),
      cidade: String(c).trim(),
      obs: '',
    })).filter((p) => p.nome);
  }

  function calcRotaMetrics(rota) {
    const paradas = getRotaParadas(rota);
    const cidadesNorm = new Set(paradas.map((p) => foldText(p.cidade || p.nome)).filter(Boolean));
    const clientes = S.clientes.filter((c) => c.rota === rota.nome);
    const cliIds = new Set(clientes.map((c) => c.id));

    const cicloInicioMs = rota.ultimo_ciclo_em
      ? new Date(rota.ultimo_ciclo_em).getTime()
      : Date.now() - 14 * 86400 * 1000;

    const vendasCiclo = S.vendas.filter((v) => {
      if (v.status === 'Cancelado' || v.origem === 'saldo_anterior') return false;
      const dt = new Date(v.fechada_em || v.criado_em).getTime();
      if (!Number.isFinite(dt) || dt < cicloInicioMs) return false;
      if (v.cliente_ref_id && cliIds.has(v.cliente_ref_id)) return true;
      if (v.entrega_tipo === 'Rota de entrega' && v.cliente_ref_id) {
        const c = S.clientes.find((x) => x.id === v.cliente_ref_id);
        if (c && cidadesNorm.has(foldText(c.cidade))) return true;
      }
      return false;
    });

    const rascunhosCiclo = S.pdvRascunhos.filter((r) => (r.pedido?.rotaId
      ? r.pedido.rotaId === rota.id
      : Boolean(r.pedido?.clienteId) && cliIds.has(r.pedido.clienteId)));
    const extras = Array.isArray(rota.pedidos_extras) ? rota.pedidos_extras : [];

    const totalVendas = vendasCiclo.reduce((s, v) => s + Number(v.total || 0), 0);
    const totalRascunhos = rascunhosCiclo.reduce((s, r) => s + (r.pedido?.itens || []).reduce((a, it) => a + Number(it.preco || 0) * Number(it.qtd || 0), 0), 0);
    const totalExtras = extras.reduce((s, e) => s + Number(e.valor || 0), 0);
    const valorAcumulado = totalVendas + totalRascunhos + totalExtras;
    const qtdPedidos = vendasCiclo.length + rascunhosCiclo.length + extras.length;

    const meta = Math.max(0, Number(rota.meta_caminhao ?? 3000));
    const minPedidos = Math.max(0, Number(rota.min_pedidos_caminhao ?? 0));
    const custo = Math.max(0, Number(rota.custo_estimado_viagem ?? 0));
    const pct = meta > 0 ? Math.min(100, Math.round((valorAcumulado / meta) * 100)) : 100;
    const faltaValor = Math.max(0, meta - valorAcumulado);
    const faltaPedidos = Math.max(0, minPedidos - qtdPedidos);
    const gatilhoAtingido = (meta > 0 ? valorAcumulado >= meta : true) && (minPedidos > 0 ? qtdPedidos >= minPedidos : true) && qtdPedidos > 0;

    let statusEfetivo = 'acumulando';
    if (rota.status_caminhao === 'em_rota') statusEfetivo = 'em_rota';
    else if (rota.status_caminhao === 'liberado' || gatilhoAtingido) statusEfetivo = 'liberado';

    const avisos = rota.avisos_enviados && typeof rota.avisos_enviados === 'object' ? rota.avisos_enviados : {};
    const clientesComWpp = clientes.filter((c) => onlyDigits(c.whatsapp || c.telefone || '').length >= 10);
    const avisadosQtd = clientes.filter((c) => Boolean(avisos[c.id])).length;

    return {
      paradas,
      cidadesNorm,
      clientes,
      vendasCiclo,
      rascunhosCiclo,
      extras,
      valorAcumulado,
      qtdPedidos,
      meta,
      minPedidos,
      custo,
      pct,
      faltaValor,
      faltaPedidos,
      gatilhoAtingido,
      statusEfetivo,
      avisos,
      clientesComWpp,
      avisadosQtd,
    };
  }

  function defaultMsgRota(rota) {
    return (rota?.mensagem_aviso || '').trim() ||
      'Olá {cliente}! Passando para avisar que o caminhão da CN Variedades vai passar na {rota} ({paradas}) {data}. Se precisar reforçar ou fechar pedido para ir nessa carga, me chame aqui!';
  }

  function condicoesPendentesRota(m) {
    const faltam = [];
    if (m.faltaValor > 0) faltam.push(`Valor que falta: ${valorFinanceiro(m.faltaValor)}`);
    if (m.faltaPedidos > 0) faltam.push(`Pedidos que faltam: ${m.faltaPedidos}`);
    else if (!m.qtdPedidos) faltam.push('A carga ainda precisa de pelo menos 1 pedido');
    return faltam;
  }

  function resumoCargaRota(m) {
    return `
      Carga acumulada: <strong>${valorFinanceiro(m.valorAcumulado)}</strong> ·
      <strong>${m.qtdPedidos} ${m.qtdPedidos === 1 ? 'pedido' : 'pedidos'}</strong>
      (${m.vendasCiclo.length} vendas, ${m.rascunhosCiclo.length} rascunhos, ${m.extras.length} manuais)`;
  }

  function limitesCargaRota(m) {
    return `Meta de valor: ${m.meta > 0 ? valorFinanceiro(m.meta) : 'sem meta'} ·
      Mínimo de pedidos: ${m.minPedidos > 0 ? m.minPedidos : '1 (regra geral)'}`;
  }

  async function atualizarRotaRevisada(rota, campos, mensagem) {
    // Uma confirmação antiga não pode sobrescrever uma rota alterada em outro aparelho.
    let alteracao = sb.from('rotas').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', rota.id);
    for (const campo of ['atualizado_em', 'status_caminhao']) {
      alteracao = rota[campo] == null ? alteracao.is(campo, null) : alteracao.eq(campo, rota[campo]);
    }
    const { data, error } = await alteracao.select('id');
    if (error) throw error;
    closeModal();
    toast(data?.length ? mensagem : 'A rota mudou ou ficou indisponível. Confira a tela e tente novamente.');
    await loadAllData({ silencioso: true });
  }

  function openRotaLiberacaoModal(rota) {
    const m = calcRotaMetrics(rota);
    if (m.statusEfetivo !== 'acumulando') return;
    openModal(`
      ${cabecalhoModal('Revisar liberação antecipada', esc(rota.nome))}
      <form id="frmLiberarRota" class="viagem-form">
        <div class="csub">${resumoCargaRota(m)}</div>
        <div class="csub">${limitesCargaRota(m)}</div>
        <div class="viagem-alerta"><strong>Condições pendentes</strong>
          <ul class="rota-pendencias">${condicoesPendentesRota(m).map((texto) => `<li>${texto}</li>`).join('')}</ul>
        </div>
        ${!S.mostrarValores && m.faltaValor > 0 ? '<div class="csub">Para conferir os valores, volte e toque em Mostrar valores.</div>' : ''}
        <div class="csub">Esta confirmação libera a rota manualmente. A saída do caminhão será confirmada depois.</div>
        <div class="fbar" style="justify-content:flex-end">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp">Confirmar liberação antecipada</button>
        </div>
      </form>`);
    $('#frmLiberarRota [data-close-modal]')?.focus();
    ligarFormOperacaoRota('#frmLiberarRota', async () => {
      const atual = S.rotas.find((r) => r.id === rota.id);
      const carga = atual && calcRotaMetrics(atual);
      if (!carga || carga.statusEfetivo !== 'acumulando') {
        closeModal();
        toast('A rota mudou. Confira o status atual na tela.');
        return;
      }
      if (atual.atualizado_em !== rota.atualizado_em || carga.valorAcumulado !== m.valorAcumulado ||
          carga.vendasCiclo.length !== m.vendasCiclo.length || carga.rascunhosCiclo.length !== m.rascunhosCiclo.length ||
          carga.extras.length !== m.extras.length) {
        openRotaLiberacaoModal(atual);
        toast('A carga ou a rota mudou. Confira a nova revisão.');
        return;
      }
      await atualizarRotaRevisada(rota, { status_caminhao: 'liberado' }, 'Caminhão liberado para esta rota!');
    });
  }

  function openRemoverParadaModal(rota, idx) {
    const paradas = getRotaParadas(rota);
    const parada = paradas[idx];
    if (!parada) return;
    openModal(`
      ${cabecalhoModal('Remover parada', esc(rota.nome))}
      <form id="frmRemoverParada" class="viagem-form">
        <div>Remover <strong>${esc(parada.nome)}</strong> da lista de paradas?</div>
        <div class="csub">Pedidos incluídos na carga apenas pela cidade desta parada podem deixar de contar para a meta.</div>
        <div class="fbar" style="justify-content:flex-end">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp">Confirmar remoção</button>
        </div>
      </form>`);
    $('#frmRemoverParada [data-close-modal]')?.focus();
    ligarFormOperacaoRota('#frmRemoverParada', async () => {
      const restantes = paradas.filter((_, i) => i !== idx);
      const cidades = restantes.map((p) => p.cidade || p.nome);
      await atualizarRotaRevisada(rota, { paradas: restantes, cidades }, 'Parada removida.');
    });
  }

  // Data de saída já passada não vale como previsão
  function dataSaidaValida(rota) {
    const data = String(rota?.data_proxima_saida || '').slice(0, 10);
    return data && data >= addDaysIso(0) ? data : '';
  }

  function preencherMsgRota(modelo, rota, clienteNome, detalhe = '') {
    const data = dataSaidaValida(rota);
    const info = detalhe.trim().replace(/[.\s]+$/, '');
    return modelo
      .replace(/ ?\{cliente\}/gi, clienteNome ? ` ${clienteNome}` : '')
      .replace(/\{rota\}/gi, rota.nome || 'sua rota')
      .replace(/\{paradas\}/gi, getRotaParadas(rota).map((p) => p.nome).join(', ') || 'sua região')
      .replace(/\{data\}/gi, data ? `em ${fmtDateBr(data)}` : `nesta ${rota.dia_semana || 'semana'}`)
      .replace(/\{detalhe\} ?/gi, info ? `${info}. ` : '');
  }

  function buildRotaAvisoText(rota, clienteNome = 'cliente') {
    return preencherMsgRota(defaultMsgRota(rota), rota, clienteNome);
  }

  const TIPOS_AVISO = [
    { id: 'previsao', nome: 'Previsão de saída' },
    { id: 'saida', nome: 'Caminhão saiu', modelo: 'Olá {cliente}! O caminhão da CN Variedades já saiu para a {rota} ({paradas}). {detalhe}Qualquer coisa, me chame aqui.' },
    { id: 'mecanico', nome: 'Problema mecânico', modelo: 'Olá {cliente}! O caminhão da CN Variedades teve um problema mecânico na {rota}. {detalhe}Vou manter você informado por aqui.' },
    { id: 'atraso', nome: 'Atraso', modelo: 'Olá {cliente}! A entrega da {rota} vai atrasar. {detalhe}Obrigado pela compreensão.' },
  ];

  // A previsão usa a marcação antiga (só o id do cliente); os outros avisos têm marcação própria
  function chaveAviso(clienteId, tipo) {
    return tipo === 'previsao' ? clienteId : `${clienteId}:${tipo}`;
  }

  function openRotaConfigModal(rota = null) {
    const isEdit = Boolean(rota);
    const paradasStr = isEdit ? getRotaParadas(rota).map((p) => p.nome).join(', ') : '';
    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">${isEdit ? `Configurar ${esc(rota.nome)}` : 'Nova rota de entrega'}</div>
          <div class="csub">Defina os critérios da carga e a data prevista de saída</div>
        </div>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <form id="frmRotaConfig" style="display:flex;flex-direction:column;gap:12px">
        <div class="fgrid2">
          <div class="field">
            <label>Nome da rota *</label>
            <input class="inp" id="rcNome" required value="${esc(rota?.nome || '')}" placeholder="Ex: Rota Sul, Rota Leste" />
          </div>
          <div class="field">
            <label>Dia padrão da semana</label>
            <select class="inp" id="rcDia">
              ${['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Sob demanda'].map((d) => `<option value="${esc(d)}" ${(rota?.dia_semana || 'Quarta-feira') === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
            </select>
          </div>
        </div>
        ${!isEdit ? `
          <div class="field">
            <label>Paradas / cidades iniciais (separadas por vírgula)</label>
            <input class="inp" id="rcParadas" value="${esc(paradasStr)}" placeholder="Ex: Caratinga, Inhapim, Ubaporanga" />
          </div>` : ''}
        <div class="fgrid2">
          <div class="field">
            <label for="rcMeta">Meta de valor da carga (R$) *</label>
            <input class="inp" id="rcMeta" type="number" step="50" min="0" required value="${Number(rota?.meta_caminhao ?? 3000)}" />
          </div>
          <div class="field">
            <label for="rcMinPed">Mínimo de pedidos na carga</label>
            <input class="inp" id="rcMinPed" type="number" step="1" min="0" value="${isEdit ? Number(rota.min_pedidos_caminhao ?? 0) : 3}" />
          </div>
        </div>
        <div class="csub">${REGRA_LIBERACAO_ROTA} Abaixo dos limites, a liberação manual pede uma revisão da carga.</div>
        <div class="fgrid3">
          <div class="field">
            <label>Pedido mínimo / cliente (R$)</label>
            <input class="inp" id="rcPedMin" type="number" step="10" min="0" value="${Number(rota?.pedido_minimo ?? 500)}" />
          </div>
          <div class="field">
            <label>Custo estimado viagem (R$)</label>
            <input class="inp" id="rcCusto" type="number" step="10" min="0" value="${Number(rota?.custo_estimado_viagem ?? 0)}" />
          </div>
          <div class="field">
            <label>Próxima saída prevista</label>
            <input class="inp" id="rcDataSaida" type="date" value="${esc(rota?.data_proxima_saida || '')}" />
          </div>
        </div>
        <div class="fbar" style="justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp" id="btnSalvarRotaCfg">${isEdit ? 'Salvar configurações' : 'Criar rota'}</button>
        </div>
      </form>`);

    $('#frmRotaConfig')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnSalvarRotaCfg');
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      try {
        const nome = $('#rcNome').value.trim();
        const payload = {
          nome,
          dia_semana: $('#rcDia').value,
          meta_caminhao: Math.max(0, parseFloat($('#rcMeta').value) || 0),
          min_pedidos_caminhao: Math.max(0, parseInt($('#rcMinPed').value, 10) || 0),
          pedido_minimo: Math.max(0, parseFloat($('#rcPedMin').value) || 0),
          custo_estimado_viagem: Math.max(0, parseFloat($('#rcCusto').value) || 0),
          data_proxima_saida: $('#rcDataSaida').value || null,
          atualizado_em: new Date().toISOString(),
        };
        if (isEdit) {
          const nomeAntigo = rota.nome;
          const { error } = await sb.from('rotas').update(payload).eq('id', rota.id);
          if (error) throw error;
          if (nomeAntigo && nomeAntigo !== nome) {
            await sb.from('clientes').update({ rota: nome, atualizado_em: new Date().toISOString() }).eq('cliente_id', TENANT_ID).eq('rota', nomeAntigo);
          }
          toast('Rota atualizada!');
        } else {
          const paradasArr = ($('#rcParadas')?.value || '')
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
            .map((x, i) => ({ id: `p-${Date.now()}-${i}`, nome: x, cidade: x, obs: '' }));
          const { data, error } = await sb.from('rotas').insert({
            ...payload,
            cliente_id: TENANT_ID,
            cidades: paradasArr.map((p) => p.cidade),
            paradas: paradasArr,
            ativa: true,
          }).select('*').maybeSingle();
          if (error) throw error;
          if (data?.id) S.selectedRotaId = data.id;
          toast('Nova rota criada!');
        }
        closeModal();
        await loadAllData({ silencioso: true });
      } catch (err) {
        toast(`Erro ao salvar rota: ${err.message}`);
        btn.disabled = false;
        btn.textContent = isEdit ? 'Salvar configurações' : 'Criar rota';
      }
    });
  }

  function openRotaPedidoExtraModal(rota) {
    const m = calcRotaMetrics(rota);
    openModal(`
      <div class="chead">
        <div>
          <div class="ctitle">Incluir pedido na carga · ${esc(rota.nome)}</div>
          <div class="csub">Para pedidos recebidos pelo WhatsApp ou telefone que já contam para liberar o caminhão</div>
        </div>
        <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
      </div>
      <form id="frmRotaPedExtra" style="display:flex;flex-direction:column;gap:12px">
        <div class="field">
          <label>Cliente *</label>
          <input class="inp" id="rpeCli" required placeholder="Nome do cliente ou loja" list="dlRotaClis" />
          <datalist id="dlRotaClis">
            ${m.clientes.map((c) => `<option value="${esc(c.nome)}"></option>`).join('')}
          </datalist>
        </div>
        <div class="fgrid2">
          <div class="field">
            <label>Valor estimado do pedido (R$) *</label>
            <input class="inp" id="rpeValor" type="number" step="0.01" min="1" required placeholder="850.00" />
          </div>
          <div class="field">
            <label>Parada</label>
            <select class="inp" id="rpeParada">
              <option value="">Sem parada específica</option>
              ${m.paradas.map((p) => `<option value="${esc(p.nome)}">${esc(p.nome)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field">
          <label>Observação</label>
          <input class="inp" id="rpeObs" placeholder="Ex: 3 caixas separadas, pediu para ligar antes" />
        </div>
        <div class="fbar" style="justify-content:flex-end">
          <button type="button" class="btn bs" data-close-modal>Cancelar</button>
          <button type="submit" class="btn bp" id="btnSalvarRpe">Adicionar à carga</button>
        </div>
      </form>`);

    $('#frmRotaPedExtra')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnSalvarRpe');
      btn.disabled = true;
      try {
        const novo = {
          id: `ext-${Date.now()}`,
          cliente_nome: $('#rpeCli').value.trim(),
          valor: Math.max(0, parseFloat($('#rpeValor').value) || 0),
          parada: $('#rpeParada').value,
          obs: $('#rpeObs').value.trim(),
          criado_em: new Date().toISOString(),
        };
        const extras = [...(Array.isArray(rota.pedidos_extras) ? rota.pedidos_extras : []), novo];
        const { error } = await sb.from('rotas').update({ pedidos_extras: extras, atualizado_em: new Date().toISOString() }).eq('id', rota.id);
        if (error) throw error;
        closeModal();
        toast('Pedido somado na carga da rota!');
        await loadAllData({ silencioso: true });
      } catch (err) {
        toast(`Erro: ${err.message}`);
        btn.disabled = false;
      }
    });
  }

  function openRotaAddClientesModal(rota) {
    let tab = S.rotaCliTab || 'sugeridos';
    let busca = S.rotaCliQuery || '';
    const paradas = getRotaParadas(rota);
    const cidadesNorm = new Set(paradas.map((p) => foldText(p.cidade || p.nome)).filter(Boolean));

    function getSugeridos() {
      return S.clientes.filter((c) => {
        if (c.rota === rota.nome) return false;
        const cid = foldText(c.cidade || '');
        if (!cid) return false;
        for (const p of cidadesNorm) {
          if (cid.includes(p) || p.includes(cid)) return true;
        }
        return false;
      });
    }

    function renderListModal() {
      const sug = getSugeridos();
      const q = foldText(busca.trim());
      const lista = tab === 'sugeridos'
        ? sug.filter((c) => !q || foldText(`${c.nome} ${c.cidade || ''} ${c.whatsapp || ''}`).includes(q)).slice(0, 60)
        : S.clientes.filter((c) => {
            if (c.rota === rota.nome) return false;
            if (!q) return true;
            return foldText(`${c.nome} ${c.cidade || ''} ${c.cpf_cnpj || ''} ${c.whatsapp || ''}`).includes(q);
          }).slice(0, 50);

      openModal(`
        <div class="chead">
          <div>
            <div class="ctitle">Incluir clientes em ${esc(rota.nome)}</div>
            <div class="csub">Escolha clientes já cadastrados ou cadastre um novo diretamente nesta rota</div>
          </div>
          <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
        </div>
        <div class="fbar" style="justify-content:space-between;margin-bottom:10px">
          <div class="subtabs">
            <button type="button" class="${tab === 'sugeridos' ? 'on' : ''}" data-rmod-tab="sugeridos">Sugeridos pelas paradas (${sug.length})</button>
            <button type="button" class="${tab === 'todos' ? 'on' : ''}" data-rmod-tab="todos">Todos os clientes</button>
          </div>
          <button type="button" class="btn bg bsm" id="btnRotaNovoCliModal">+ Novo cliente</button>
        </div>
        <div class="fbar" style="margin-bottom:10px">
          <input class="inp" id="rmodBusca" value="${esc(busca)}" placeholder="Buscar por nome, cidade, WhatsApp ou CPF..." style="flex:1" />
          ${tab === 'sugeridos' && sug.length ? `<button type="button" class="btn bp bsm" id="btnAddTodosSug">Adicionar todos (${Math.min(sug.length, 60)})</button>` : ''}
        </div>
        <div style="max-height:48vh;overflow-y:auto;display:flex;flex-direction:column;gap:4px">
          ${lista.length ? lista.map((c) => `
            <div class="lrow" style="padding:8px 0">
              <div style="min-width:0;flex:1">
                <div style="font-weight:700">${esc(c.nome)}</div>
                <div class="csub">${esc(c.cidade || 'Sem cidade')}${c.whatsapp ? ' · ' + esc(c.whatsapp) : ''}${c.rota ? ` · hoje em ${esc(c.rota)}` : ''}</div>
              </div>
              <button type="button" class="btn bp bsm" data-add-cli-rota="${c.id}">+ Incluir</button>
            </div>`).join('') : '<div class="empty">Nenhum cliente disponível nesse filtro.</div>'}
        </div>`);

      document.querySelectorAll('[data-rmod-tab]').forEach((b) => {
        b.addEventListener('click', () => {
          tab = b.dataset.rmodTab;
          S.rotaCliTab = tab;
          renderListModal();
        });
      });
      $('#rmodBusca')?.addEventListener('input', (e) => {
        busca = e.target.value;
        S.rotaCliQuery = busca;
        renderListModal();
        const el = $('#rmodBusca');
        if (el) { el.focus(); el.setSelectionRange(busca.length, busca.length); }
      });
      $('#btnRotaNovoCliModal')?.addEventListener('click', () => {
        openNewClientModal(async (novoCli) => {
          await sb.from('clientes').update({ rota: rota.nome, atualizado_em: new Date().toISOString() }).eq('id', novoCli.id);
          toast(`${novoCli.nome} cadastrado e incluído em ${rota.nome}!`);
          await loadAllData({ silencioso: true });
        });
      });
      $('#btnAddTodosSug')?.addEventListener('click', async () => {
        const lote = sug.slice(0, 60).map((c) => c.id);
        if (!lote.length) return;
        const { error } = await sb.from('clientes').update({ rota: rota.nome, atualizado_em: new Date().toISOString() }).in('id', lote);
        if (error) toast(`Erro: ${error.message}`);
        else {
          toast(`${lote.length} clientes incluídos em ${rota.nome}!`);
          closeModal();
          await loadAllData({ silencioso: true });
        }
      });
      document.querySelectorAll('[data-add-cli-rota]').forEach((b) => {
        b.addEventListener('click', async () => {
          const cid = b.dataset.addCliRota;
          const cli = S.clientes.find((x) => x.id === cid);
          const paradaMatch = paradas.find((p) => foldText(p.cidade || p.nome) === foldText(cli?.cidade || ''))?.nome || null;
          b.disabled = true;
          b.textContent = '...';
          const { error } = await sb.from('clientes').update({ rota: rota.nome, rota_parada: paradaMatch, atualizado_em: new Date().toISOString() }).eq('id', cid);
          if (error) {
            toast(`Erro: ${error.message}`);
            b.disabled = false;
            b.textContent = '+ Incluir';
          } else {
            if (cli) { cli.rota = rota.nome; cli.rota_parada = paradaMatch; }
            toast(`${cli?.nome || 'Cliente'} incluído na rota!`);
            renderListModal();
            render();
          }
        });
      });
    }

    renderListModal();
  }

  function openRotaAvisoModal(rota) {
    const emRota = calcRotaMetrics(rota).statusEfetivo === 'em_rota';
    let tipo = emRota ? 'saida' : 'previsao';
    const modelos = Object.fromEntries(TIPOS_AVISO.map((t) => [t.id, t.modelo || defaultMsgRota(rota)]));
    let detalhe = '';
    let marcados = null; // null = todos os que ainda não receberam este aviso
    let fila = null; // envio em sequência: { ids, i }

    const rotaAtual = () => S.rotas.find((r) => r.id === rota.id) || rota;
    const digitos = (c) => onlyDigits(c.whatsapp || c.telefone || '').replace(/^55/, '');
    const texto = (c) => preencherMsgRota(modelos[tipo], rotaAtual(), c?.nome || '', detalhe);
    const link = (c) => `https://wa.me/55${esc(digitos(c))}?text=${encodeURIComponent(texto(c))}`;

    async function marcarAvisado(clienteId) {
      const r = rotaAtual();
      const novos = { ...(r.avisos_enviados || {}), [chaveAviso(clienteId, tipo)]: new Date().toISOString() };
      r.avisos_enviados = novos;
      const { error } = await sb.from('rotas').update({ avisos_enviados: novos, atualizado_em: new Date().toISOString() }).eq('id', r.id);
      if (error) toast('A marcação de avisado não foi salva.');
    }

    async function copiar(valor, ok) {
      try {
        await navigator.clipboard.writeText(valor);
        toast(ok);
      } catch {
        toast('Não foi possível copiar automaticamente.');
      }
    }

    function renderAvisoModal() {
      const atual = rotaAtual();
      const m = calcRotaMetrics(atual);
      const avisos = m.avisos;
      const comWpp = m.clientes.filter((c) => digitos(c).length >= 10);
      const jaAvisado = (c) => Boolean(avisos[chaveAviso(c.id, tipo)]);
      const selecionado = (c) => (marcados ? marcados.has(c.id) : !jaAvisado(c));
      const selecao = comWpp.filter(selecionado);
      const semData = tipo === 'previsao' && !dataSaidaValida(atual);
      const daVez = fila ? m.clientes.find((c) => c.id === fila.ids[fila.i]) : null;
      if (fila && !daVez) fila = null;

      openModal(`
        <div class="chead">
          <div>
            <div class="ctitle">Avisar clientes · ${esc(atual.nome)}</div>
            <div class="csub">${comWpp.filter(jaAvisado).length} de ${m.clientes.length} já receberam este aviso · ${comWpp.length} com WhatsApp</div>
          </div>
          <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
        </div>

        ${daVez ? `
          <div class="aviso-fila">
            <div class="klbl">Cliente ${fila.i + 1} de ${fila.ids.length}</div>
            <strong>${esc(daVez.nome)}</strong>
            <div class="wabub">${esc(texto(daVez))}</div>
            <a class="btn bwa bblock" id="btnFilaAbrir" href="${link(daVez)}" target="_blank" rel="noopener">Abrir o WhatsApp de ${esc(daVez.nome)}</a>
            <div class="csub">No WhatsApp toque em enviar e volte aqui: o próximo já estará pronto.</div>
            <div class="fbar" style="justify-content:space-between">
              <button type="button" class="btn bs bsm" id="btnFilaPular">Pular este</button>
              <button type="button" class="btn bs bsm" id="btnFilaParar">Parar</button>
            </div>
          </div>` : `
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="subtabs aviso-tipos" role="group" aria-label="Tipo de aviso">
            ${TIPOS_AVISO.map((t) => `<button type="button" class="${t.id === tipo ? 'on' : ''}" data-aviso-tipo="${t.id}">${t.nome}</button>`).join('')}
          </div>
          ${tipo === 'previsao' ? `
            <div class="field"><label for="avisoData">Previsão de saída do caminhão</label>
              <input class="inp" id="avisoData" type="date" min="${addDaysIso(0)}" value="${esc(dataSaidaValida(atual))}" />
              <button type="button" class="btn bs bsm" id="btnSalvarDataRota">Salvar data</button>
              ${semData ? `<div class="csub">Sem data marcada: a mensagem diz “nesta ${esc(atual.dia_semana || 'semana')}”.</div>` : ''}
            </div>` : `
            <div class="field"><label for="avisoDetalhe">${tipo === 'saida' ? 'Previsão de chegada (opcional)' : 'Nova previsão ou detalhe (opcional)'}</label>
              <input class="inp" id="avisoDetalhe" maxlength="160" value="${esc(detalhe)}" placeholder="${tipo === 'saida' ? 'Ex: Chegada prevista amanhã cedo' : 'Ex: Nova previsão: quinta à tarde'}" />
            </div>`}
          <div class="field">
            <label for="rotaMsgTxt">Mensagem (os campos entre chaves são preenchidos sozinhos)</label>
            <textarea class="inp" id="rotaMsgTxt" rows="3">${esc(modelos[tipo])}</textarea>
          </div>
          <div>
            <div class="klbl" style="margin-bottom:4px">Prévia no WhatsApp</div>
            <div class="wabub" id="avisoPrevia">${esc(texto(comWpp[0] || m.clientes[0] || { nome: 'Maria' }))}</div>
          </div>

          <button type="button" class="btn bwa bblock" id="btnAvisarSelecionados" ${selecao.length ? '' : 'disabled'}>
            Avisar ${selecao.length} ${selecao.length === 1 ? 'cliente' : 'clientes'} em sequência
          </button>
          <div class="fbar">
            <button type="button" class="btn bs bsm" id="btnCopiarListaWpp">Copiar números dos marcados</button>
            <button type="button" class="btn bs bsm" id="btnCopiarMsgRota">Copiar texto sem nome</button>
            ${tipo === 'previsao' ? '<button type="button" class="btn bs bsm" id="btnSalvarMsgRota">Salvar mensagem padrão</button>' : ''}
          </div>

          <div>
            <div class="fbar" style="justify-content:space-between;margin-bottom:6px">
              <label class="rasc-marca"><input type="checkbox" id="avisoTodos" ${comWpp.length && selecao.length === comWpp.length ? 'checked' : ''} ${comWpp.length ? '' : 'disabled'} /> Marcar todos</label>
              ${Object.keys(avisos).length ? '<button type="button" class="btn bs bsm" id="btnLimparAvisosRota">Zerar marcações</button>' : ''}
            </div>
            <div style="max-height:34vh;overflow-y:auto">
              ${m.clientes.length ? m.clientes.map((c) => {
                const temWpp = digitos(c).length >= 10;
                return `
                  <div class="lrow" style="padding:8px 0">
                    <label class="rasc-marca"><input type="checkbox" data-aviso-marca="${c.id}" aria-label="Selecionar ${esc(c.nome)}" ${temWpp && selecionado(c) ? 'checked' : ''} ${temWpp ? '' : 'disabled'} /></label>
                    <div style="min-width:0;flex:1">
                      <div style="font-weight:700">${esc(c.nome)} ${jaAvisado(c) ? '<span class="bdg b-g">✓ Avisado</span>' : ''}</div>
                      <div class="csub">${esc(c.rota_parada || c.cidade || 'Sem parada')} · ${temWpp ? esc(c.whatsapp || c.telefone) : '<span style="color:var(--bad)">Sem WhatsApp cadastrado</span>'}</div>
                    </div>
                    ${temWpp
                      ? `<a class="btn ${jaAvisado(c) ? 'bs' : 'bwa'} bsm" data-aviso-cli="${c.id}" href="${link(c)}" target="_blank" rel="noopener">${jaAvisado(c) ? 'Reenviar' : 'Avisar'}</a>`
                      : `<button type="button" class="btn bs bsm" data-open-cli-from-rota="${c.id}">Cadastrar tel.</button>`}
                  </div>`;
              }).join('') : '<div class="empty">Inclua clientes nesta rota primeiro para poder avisá-los.</div>'}
            </div>
          </div>
        </div>`}`);

      const avancar = () => {
        fila.i += 1;
        if (fila.i >= fila.ids.length) {
          fila = null;
          marcados = null;
          toast('Fim da lista de avisos.');
        }
        renderAvisoModal();
        render();
      };
      $('#btnFilaAbrir')?.addEventListener('click', () => {
        marcarAvisado(daVez.id);
        setTimeout(avancar, 300);
      });
      $('#btnFilaPular')?.addEventListener('click', avancar);
      $('#btnFilaParar')?.addEventListener('click', () => {
        fila = null;
        marcados = null;
        renderAvisoModal();
      });

      // Ao digitar, atualiza só a prévia e os links, sem redesenhar a tela
      const atualizarTextos = () => {
        const previa = $('#avisoPrevia');
        if (previa) previa.textContent = texto(comWpp[0] || m.clientes[0] || { nome: 'Maria' });
        document.querySelectorAll('[data-aviso-cli]').forEach((a) => {
          const c = m.clientes.find((x) => x.id === a.dataset.avisoCli);
          if (c) a.href = `https://wa.me/55${digitos(c)}?text=${encodeURIComponent(texto(c))}`;
        });
      };
      $('#rotaMsgTxt')?.addEventListener('input', (e) => { modelos[tipo] = e.target.value; atualizarTextos(); });
      $('#avisoDetalhe')?.addEventListener('input', (e) => { detalhe = e.target.value; atualizarTextos(); });
      document.querySelectorAll('[data-aviso-tipo]').forEach((b) => b.addEventListener('click', () => {
        tipo = b.dataset.avisoTipo;
        detalhe = '';
        marcados = null;
        renderAvisoModal();
      }));
      $('#btnSalvarDataRota')?.addEventListener('click', async () => {
        const data = $('#avisoData').value || null;
        if (data && data < addDaysIso(0)) { toast('Escolha hoje ou uma data futura.'); return; }
        const { error } = await sb.from('rotas').update({ data_proxima_saida: data, atualizado_em: new Date().toISOString() }).eq('id', atual.id);
        if (error) toast(`Erro: ${error.message}`);
        else {
          atual.data_proxima_saida = data;
          toast('Previsão de saída salva.');
          renderAvisoModal();
          render();
        }
      });
      document.querySelectorAll('[data-aviso-marca]').forEach((box) => box.addEventListener('change', () => {
        marcados = new Set([...document.querySelectorAll('[data-aviso-marca]:checked')].map((x) => x.dataset.avisoMarca));
        renderAvisoModal();
      }));
      $('#avisoTodos')?.addEventListener('change', (e) => {
        marcados = new Set(e.target.checked ? comWpp.map((c) => c.id) : []);
        renderAvisoModal();
      });
      $('#btnAvisarSelecionados')?.addEventListener('click', () => {
        if (!selecao.length) return;
        fila = { ids: selecao.map((c) => c.id), i: 0 };
        renderAvisoModal();
      });
      $('#btnSalvarMsgRota')?.addEventListener('click', async () => {
        const { error } = await sb.from('rotas').update({ mensagem_aviso: modelos.previsao.trim(), atualizado_em: new Date().toISOString() }).eq('id', atual.id);
        if (error) toast(`Erro: ${error.message}`);
        else {
          atual.mensagem_aviso = modelos.previsao.trim();
          toast('Modelo de mensagem salvo na rota!');
        }
      });
      $('#btnCopiarMsgRota')?.addEventListener('click', () => copiar(texto(null), 'Mensagem copiada!'));
      $('#btnCopiarListaWpp')?.addEventListener('click', () => {
        if (!selecao.length) { toast('Marque pelo menos um cliente com WhatsApp.'); return; }
        copiar(selecao.map((c) => `${c.nome}: ${c.whatsapp || c.telefone}`).join('\n'), `${selecao.length} contatos copiados!`);
      });
      $('#btnLimparAvisosRota')?.addEventListener('click', async () => {
        const { error } = await sb.from('rotas').update({ avisos_enviados: {}, atualizado_em: new Date().toISOString() }).eq('id', atual.id);
        if (!error) {
          atual.avisos_enviados = {};
          marcados = null;
          toast('Marcações de aviso limpas.');
          renderAvisoModal();
          render();
        }
      });
      document.querySelectorAll('[data-aviso-cli]').forEach((a) => {
        a.addEventListener('click', async () => {
          await marcarAvisado(a.dataset.avisoCli);
          setTimeout(() => { renderAvisoModal(); render(); }, 150);
        });
      });
      document.querySelectorAll('[data-open-cli-from-rota]').forEach((b) => {
        b.addEventListener('click', () => {
          S.selectedClientId = b.dataset.openCliFromRota;
          S.cliSubTab = 'cadastro';
          S.tab = 'clientes';
          closeModal();
          render();
        });
      });
    }

    renderAvisoModal();
  }

  function buildRomaneioData(rota) {
    const m = calcRotaMetrics(rota);
    const cliById = new Map(S.clientes.map((c) => [c.id, c]));
    const paradasNomes = m.paradas.map((p) => p.nome);
    const resolverParada = (cli, paradaManual = '') => {
      if (paradaManual && paradasNomes.includes(paradaManual)) return paradaManual;
      if (cli?.rota_parada && paradasNomes.includes(cli.rota_parada)) return cli.rota_parada;
      const cidNorm = foldText(cli?.cidade || '');
      if (cidNorm) {
        const match = m.paradas.find((p) => {
          const pn = foldText(p.cidade || p.nome);
          return pn && (cidNorm.includes(pn) || pn.includes(cidNorm));
        });
        if (match) return match.nome;
      }
      return paradaManual || 'Outras entregas (sem parada definida)';
    };

    const entregas = [];
    const prodMap = new Map();
    const somarProd = (codigo, nome, qtd) => {
      const key = codigo || nome;
      const cur = prodMap.get(key) || { codigo: codigo || '—', nome: nome || codigo || 'Produto', qtd: 0, pedidos: 0 };
      cur.qtd += Number(qtd || 0);
      cur.pedidos += 1;
      prodMap.set(key, cur);
    };

    for (const v of m.vendasCiclo) {
      const cli = cliById.get(v.cliente_ref_id);
      const its = (S.vendaItensByVenda[v.id] || []).map((it) => ({
        codigo: it.produto_codigo || '',
        nome: it.produto_nome || S.produtos.find((p) => p.codigo === it.produto_codigo)?.nome || it.produto_codigo || 'Item',
        qtd: Number(it.qtd || 0),
      }));
      for (const it of its) somarProd(it.codigo, it.nome, it.qtd);
      entregas.push({
        tipo: 'Venda',
        parada: resolverParada(cli),
        cliente: v.cliente_nome || cli?.nome || 'Cliente',
        telefone: cli?.whatsapp || cli?.telefone || '',
        endereco: [cli?.endereco, cli?.cidade].filter(Boolean).join(' · '),
        ref: v.numero_pedido || 'Pedido',
        pagamento: `${v.forma_pagamento || '—'} · ${v.status || ''}`,
        valor: Number(v.total || 0),
        pecas: its.reduce((s, x) => s + x.qtd, 0),
        itens: its,
        obs: v.observacoes || '',
      });
    }

    for (const r of m.rascunhosCiclo) {
      const cli = cliById.get(r.pedido?.clienteId);
      const its = (r.pedido?.itens || []).map((it) => ({
        codigo: it.codigo || '',
        nome: it.nome || S.produtos.find((p) => p.codigo === it.codigo)?.nome || it.codigo || 'Item',
        qtd: Number(it.qtd || 0),
      }));
      for (const it of its) somarProd(it.codigo, it.nome, it.qtd);
      const totR = (r.pedido?.itens || []).reduce((s, it) => s + Number(it.preco || 0) * Number(it.qtd || 0), 0);
      entregas.push({
        tipo: 'Rascunho',
        parada: resolverParada(cli),
        cliente: cli?.nome || r.pedido?.clienteNomeLivre || 'Cliente',
        telefone: cli?.whatsapp || cli?.telefone || '',
        endereco: [cli?.endereco, cli?.cidade].filter(Boolean).join(' · '),
        ref: 'Rascunho aberto',
        pagamento: r.pedido?.forma ? `${r.pedido.forma} (rascunho)` : 'A definir',
        valor: totR,
        pecas: its.reduce((s, x) => s + x.qtd, 0),
        itens: its,
        obs: 'Finalizar nota antes da saída',
      });
    }

    for (const ex of m.extras) {
      const cli = m.clientes.find((c) => foldText(c.nome) === foldText(ex.cliente_nome));
      entregas.push({
        tipo: 'Manual',
        parada: resolverParada(cli, ex.parada || ''),
        cliente: ex.cliente_nome || 'Cliente',
        telefone: cli?.whatsapp || cli?.telefone || '',
        endereco: [cli?.endereco, cli?.cidade].filter(Boolean).join(' · '),
        ref: 'Pedido manual',
        pagamento: 'Conferir no escritório',
        valor: Number(ex.valor || 0),
        pecas: 0,
        itens: [],
        obs: ex.obs || '',
      });
    }

    const grupos = [];
    const ordemParadas = [...paradasNomes];
    for (const e of entregas) {
      if (!ordemParadas.includes(e.parada)) ordemParadas.push(e.parada);
    }
    ordemParadas.forEach((nomeParada, i) => {
      const list = entregas.filter((e) => e.parada === nomeParada);
      if (list.length) {
        const paradaObj = m.paradas.find((p) => p.nome === nomeParada);
        grupos.push({ ordem: i + 1, nome: nomeParada, obs: paradaObj?.obs || '', entregas: list });
      }
    });

    const produtos = [...prodMap.values()].sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, 'pt'));
    const totalPecas = produtos.reduce((s, p) => s + p.qtd, 0);
    return { m, entregas, grupos, produtos, totalPecas };
  }

  function buildRomaneioHtml(rota, { mostrarValores = true } = {}) {
    const { m, entregas, grupos, produtos, totalPecas } = buildRomaneioData(rota);
    const emp = getEmpresaAtiva();
    const saidaTxt = rota.data_proxima_saida ? fmtDateBr(rota.data_proxima_saida) : (rota.dia_semana || 'A definir');
    return `
      <div class="rom-preview rom-print">
        <div class="rom-head">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="${LOGO_URL}" alt="CN Variedades" />
            <div>
              <div style="font-family:var(--disp);font-weight:800;font-size:17px;color:var(--burg)">ROMANEIO DE CARGA · ${esc(rota.nome)}</div>
              <div class="csub">${esc(emp.nome_fantasia)} · Saída prevista: <strong>${esc(saidaTxt)}</strong> · Emitido em ${fmtDateTimeBr(new Date().toISOString())}</div>
            </div>
          </div>
          <span class="bdg ${mostrarValores ? 'b-o' : 'b-n'}">${mostrarValores ? 'Via completa (com valores)' : 'Via separação (sem valores)'}</span>
        </div>

        <div class="rom-kpis">
          <div class="rom-kpi"><span>Entregas na carga</span><strong>${fmtInt(entregas.length)}</strong></div>
          <div class="rom-kpi"><span>Peças detalhadas</span><strong>${fmtInt(totalPecas)} un</strong></div>
          <div class="rom-kpi"><span>Paradas com entrega</span><strong>${fmtInt(grupos.length)}</strong></div>
          ${mostrarValores ? `<div class="rom-kpi"><span>Valor total da carga</span><strong style="color:var(--bad)">${fmtMoney(m.valorAcumulado)}</strong></div>` : ''}
        </div>

        ${!entregas.length
          ? '<div class="empty">Nenhum pedido acumulado nesta rota neste ciclo ainda. Lance uma venda com entrega na rota ou clique em <strong>+ Pedido na carga</strong>.</div>'
          : `
            <div class="rom-sec-title">
              <span>1. Lista de separação no estoque (${produtos.length} ${produtos.length === 1 ? 'produto' : 'produtos'})</span>
              <span class="csub">Marque conforme separar</span>
            </div>
            ${produtos.length ? `
              <table class="rom-tbl">
                <thead>
                  <tr>
                    <th style="width:28px">OK</th>
                    <th style="width:76px">Código</th>
                    <th>Produto</th>
                    <th class="r" style="width:82px">Qtd total</th>
                    <th class="r" style="width:76px">Pedidos</th>
                  </tr>
                </thead>
                <tbody>
                  ${produtos.map((p) => `
                    <tr>
                      <td><span class="rom-chk"></span></td>
                      <td><strong>${esc(p.codigo)}</strong></td>
                      <td>${esc(p.nome)}</td>
                      <td class="r"><strong>${fmtInt(p.qtd)} un</strong></td>
                      <td class="r">${fmtInt(p.pedidos)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>` : '<div class="csub" style="margin-bottom:10px">Somente pedidos manuais sem itens detalhados nesta carga.</div>'}

            <div class="rom-sec-title">
              <span>2. Roteiro de entregas por parada (ordem do caminhão)</span>
              <span class="csub">${entregas.length} ${entregas.length === 1 ? 'entrega' : 'entregas'}</span>
            </div>
            ${grupos.map((g) => `
              <div class="rom-parada-box">
                <div class="rom-parada-head">
                  <span>Parada ${g.ordem}: ${esc(g.nome)}${g.obs ? ` · <small style="font-weight:500">${esc(g.obs)}</small>` : ''}</span>
                  <span>${g.entregas.length} ${g.entregas.length === 1 ? 'entrega' : 'entregas'}</span>
                </div>
                ${g.entregas.map((e) => `
                  <div class="rom-ent-row">
                    <div class="rom-ent-top">
                      <div>
                        <span class="rom-chk"></span>
                        <strong>${esc(e.cliente)}</strong>
                        <span class="bdg ${e.tipo === 'Venda' ? 'b-g' : e.tipo === 'Rascunho' ? 'b-o' : 'b-n'}" style="margin-left:4px">${esc(e.ref)}</span>
                      </div>
                      <div style="font-weight:700">
                        ${mostrarValores ? `${fmtMoney(e.valor)} · ` : ''}<span class="csub">${esc(e.pagamento)}</span>
                      </div>
                    </div>
                    ${e.telefone || e.endereco ? `<div class="csub">${[e.telefone, e.endereco].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
                    ${e.itens.length ? `<div class="csub"><strong>Itens (${fmtInt(e.pecas)} pçs):</strong> ${e.itens.map((it) => `${it.qtd}× ${esc(it.nome)}`).join(' · ')}</div>` : ''}
                    ${e.obs ? `<div class="csub" style="color:var(--a)">Obs.: ${esc(e.obs)}</div>` : ''}
                  </div>`).join('')}
              </div>`).join('')}

            <div class="rom-sign-row">
              <div><div class="rom-sign-line">Separado / conferido por</div></div>
              <div><div class="rom-sign-line">Motorista / responsável pela carga</div></div>
            </div>`}
      </div>`;
  }

  function buildRomaneioWppText(rota, { mostrarValores = true } = {}) {
    const { m, entregas, grupos, produtos, totalPecas } = buildRomaneioData(rota);
    const saidaTxt = rota.data_proxima_saida ? fmtDateBr(rota.data_proxima_saida) : (rota.dia_semana || 'A definir');
    const linhas = [
      `*ROMANEIO DE CARGA · ${rota.nome.toUpperCase()}*`,
      `Saída: ${saidaTxt} | ${entregas.length} entregas | ${totalPecas} peças${mostrarValores ? ` | Total: *${fmtMoney(m.valorAcumulado)}*` : ''}`,
      '',
    ];
    if (produtos.length) {
      linhas.push('*SEPARAÇÃO NO ESTOQUE:*');
      for (const p of produtos) {
        linhas.push(`- ${p.qtd}x ${p.nome} (Cód. ${p.codigo})`);
      }
      linhas.push('');
    }
    linhas.push('*ENTREGAS POR PARADA:*');
    for (const g of grupos) {
      linhas.push(`\n*${g.ordem}. ${g.nome}*`);
      for (const e of g.entregas) {
        linhas.push(`• ${e.cliente} (${e.ref})${mostrarValores ? ` - ${fmtMoney(e.valor)}` : ''} [${e.pagamento}]`);
        if (e.telefone) linhas.push(`  Tel: ${e.telefone}`);
        if (e.itens.length) linhas.push(`  Itens: ${e.itens.map((it) => `${it.qtd}x ${it.nome}`).join(', ')}`);
        if (e.obs) linhas.push(`  Obs: ${e.obs}`);
      }
    }
    return linhas.join('\n');
  }

  function openRotaRomaneioModal(rota) {
    let mostrarValores = true;

    function renderRomaneioModal() {
      const wppTxt = buildRomaneioWppText(rota, { mostrarValores });
      openModal(`
        <div class="chead">
          <div>
            <div class="ctitle">Romaneio de carga · ${esc(rota.nome)}</div>
            <div class="csub">Separação consolidada por produto e roteiro de entregas por parada</div>
          </div>
          <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
        </div>

        <div class="fbar" style="justify-content:space-between;margin-bottom:12px">
          <div class="subtabs" role="group" aria-label="Modo do romaneio">
            <button type="button" class="${mostrarValores ? 'on' : ''}" id="btnRomComVal">Com valores</button>
            <button type="button" class="${!mostrarValores ? 'on' : ''}" id="btnRomSemVal">Só separação (sem valores)</button>
          </div>
          <div class="fbar">
            <button type="button" class="btn bs bsm" id="btnRomCopiar">Copiar texto</button>
            <a class="btn bwa bsm" href="https://wa.me/?text=${encodeURIComponent(wppTxt)}" target="_blank" rel="noopener">Enviar no WhatsApp</a>
            <button type="button" class="btn bp bsm" id="btnRomImprimir">${ICONS.print}Imprimir A4</button>
          </div>
        </div>

        ${buildRomaneioHtml(rota, { mostrarValores })}`);

      $('#btnRomComVal')?.addEventListener('click', () => { mostrarValores = true; renderRomaneioModal(); });
      $('#btnRomSemVal')?.addEventListener('click', () => { mostrarValores = false; renderRomaneioModal(); });
      $('#btnRomCopiar')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(wppTxt);
          toast('Romaneio copiado para a área de transferência!');
        } catch {
          toast('Não foi possível copiar automaticamente.');
        }
      });
      $('#btnRomImprimir')?.addEventListener('click', () => {
        const pa = $('#printArea');
        if (!pa) return;
        pa.innerHTML = buildRomaneioHtml(rota, { mostrarValores });
        window.print();
      });
    }

    renderRomaneioModal();
  }

  function getInfoUltimaCompraCli(cliId) {
    const rpcInfo = S.ultimaCompraByCli[cliId];
    if (rpcInfo && rpcInfo.ultima_compra) return rpcInfo;
    const vLocal = S.vendas.find(
      (v) => v.cliente_ref_id === cliId && v.status !== 'Cancelado' && v.origem !== 'saldo_anterior'
    );
    if (vLocal) {
      return { ultima_compra: vLocal.fechada_em || vLocal.criado_em, total_compras: 1, valor_ultima: Number(vLocal.total || 0) };
    }
    return null;
  }

  function getDiasSemComprar(cliId) {
    const info = getInfoUltimaCompraCli(cliId);
    if (!info || !info.ultima_compra) return null;
    const ms = new Date(info.ultima_compra).getTime();
    if (!Number.isFinite(ms)) return null;
    return Math.max(0, Math.floor((Date.now() - ms) / 86400000));
  }

  function getInativosRota(clientesRota, filtro = 30) {
    const res = [];
    for (const c of clientesRota) {
      const info = getInfoUltimaCompraCli(c.id);
      const dias = getDiasSemComprar(c.id);
      if (filtro === 'nunca') {
        if (dias === null) res.push({ cli: c, dias: null, info: null });
      } else {
        const lim = Number(filtro) || 30;
        if (dias === null || dias >= lim) res.push({ cli: c, dias, info });
      }
    }
    return res.sort((a, b) => {
      if (a.dias === null && b.dias === null) return String(a.cli.nome).localeCompare(String(b.cli.nome), 'pt');
      if (a.dias === null) return 1;
      if (b.dias === null) return -1;
      return b.dias - a.dias;
    });
  }

  function buildRotaReativacaoText(rota, clienteNome = 'cliente', dias = null) {
    const paradas = getRotaParadas(rota).map((p) => p.nome).join(', ') || 'sua região';
    const dataTxt = rota.data_proxima_saida ? `em ${fmtDateBr(rota.data_proxima_saida)}` : `nesta ${rota.dia_semana || 'semana'}`;
    const tempoTxt = dias !== null && dias >= 30 ? ` (já faz ${dias} dias desde seu último pedido)` : '';
    return `Olá ${clienteNome}! Tudo bem? Faz um tempinho que não nos falamos por aqui${tempoTxt}. O caminhão da CN Variedades vai passar na ${rota.nome} (${paradas}) ${dataTxt} e estamos com novidades no catálogo. Posso te mandar as novidades ou separar algum item para ir nessa carga?`;
  }

  // ---------- Viagem: ficha, despesas, resultado e manutenção do caminhão ----------
  const CHECKLIST_VIAGEM = [['pneus', 'Pneus'], ['oleo', 'Óleo'], ['agua', 'Água'], ['freios', 'Freios'], ['luzes', 'Luzes'], ['documentos', 'Documentos']];
  const ESTADOS_CHECKLIST = { nao_conferido: 'Não conferido', em_ordem: 'Em ordem', problema: 'Problema' };
  const CATEGORIAS_DESPESA = { combustivel: 'Combustível', pedagio: 'Pedágio', diaria: 'Diária', alimentacao: 'Alimentação', outros: 'Outros' };
  const AVISO_VIAGENS_INATIVO = 'O controle de viagens ainda não foi ativado no sistema. Avise o suporte.';
  const REVISAO_PERTO_DIAS = 15;
  const REVISAO_PERTO_KM = 500;

  function estadoItemChecklist(item) {
    if (Object.hasOwn(ESTADOS_CHECKLIST, item?.estado)) return item.estado;
    return item?.ok === true ? 'em_ordem' : 'nao_conferido';
  }

  function avisosChecklist(checklist) {
    return ['nao_conferido', 'problema'].flatMap((estado) => {
      const itens = CHECKLIST_VIAGEM.filter(([k]) => estadoItemChecklist(checklist?.[k]) === estado).map(([, nome]) => nome);
      return itens.length ? [`${estado === 'problema' ? 'Com problema' : 'Não conferidos'}: ${itens.join(', ')}.`] : [];
    });
  }

  function tabelaInexistente(err) {
    return Boolean(err) && (['42P01', 'PGRST205'].includes(err.code) || /does not exist|could not find the table/i.test(err.message || ''));
  }

  function aplicarCargaViagens(respostas) {
    const erros = respostas.map((r) => r?.error).filter(Boolean);
    if (erros.some(tabelaInexistente)) {
      S.viagensStatus = 'inativo';
      S.viagens = []; S.viagemDespesas = []; S.manutencoes = [];
      return;
    }
    if (erros.length) {
      S.viagensStatus = 'erro';
      return;
    }
    S.viagensStatus = 'ok';
    [S.viagens, S.viagemDespesas, S.manutencoes] = respostas.map((r) => r?.data || []);
  }

  const viagemAberta = (rotaId) => S.viagens.find((v) => v.rota_id === rotaId && v.status === 'aberta') || null;
  const despesasDaViagem = (viagemId) => S.viagemDespesas.filter((d) => d.viagem_id === viagemId)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const numeroOuNulo = (v) => (String(v ?? '').trim() === '' ? null : Number(v));
  const fmtDec = (n) => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

  // Nomes já usados (sem repetir por acento ou maiúscula), do mais recente para o mais antigo
  function nomesUsados(lista) {
    const vistos = new Map();
    for (const nome of lista) {
      const limpo = String(nome || '').trim();
      if (limpo && !vistos.has(foldText(limpo))) vistos.set(foldText(limpo), limpo);
    }
    return [...vistos.values()];
  }
  const motoristasUsados = () => nomesUsados(S.viagens.map((v) => v.motorista));
  const caminhoesUsados = () => nomesUsados([...S.viagens.map((v) => v.caminhao), ...S.manutencoes.map((m) => m.caminhao)]);
  const datalist = (id, nomes) => `<datalist id="${id}">${nomes.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>`;

  // Km por litro só quando há km de saída e volta e TODO abastecimento tem litros
  function consumoViagem(kmSaida, kmRetorno, despesas) {
    const comb = despesas.filter((d) => d.categoria === 'combustivel');
    const litros = comb.reduce((s, d) => s + Number(d.litros || 0), 0);
    const kmRodados = kmSaida != null && kmRetorno != null && Number(kmRetorno) >= Number(kmSaida) ? Number(kmRetorno) - Number(kmSaida) : null;
    const completo = comb.length > 0 && comb.every((d) => Number(d.litros) > 0);
    return { litros, km_rodados: kmRodados, km_por_litro: completo && kmRodados > 0 ? Math.round((kmRodados / litros) * 100) / 100 : null };
  }

  // Vendas da carga (mesmo ciclo da rota) menos custo da mercadoria menos despesas
  function calcResultadoViagem(rota, viagem) {
    const m = calcRotaMetrics(rota);
    const vendas = m.vendasCiclo.filter((v) => v.status !== 'Orcamento');
    const produtos = new Map(S.produtos.map((p) => [p.id, p]));
    const semCusto = new Set();
    let custo = 0;
    let vendasSemItens = 0;
    for (const v of vendas) {
      const itens = S.vendaItensByVenda[v.id] || [];
      if (!itens.length && Number(v.total) > 0) vendasSemItens += 1;
      for (const it of itens) {
        const c = Number(produtos.get(it.produto_id)?.custo || 0);
        if (c > 0) custo += c * Number(it.qtd || 0);
        else semCusto.add(it.produto_id || it.produto_codigo || it.produto_nome);
      }
    }
    // A carga guarda só as 500 vendas mais recentes: ciclo mais antigo que isso fica incompleto
    const inicio = rota.ultimo_ciclo_em ? new Date(rota.ultimo_ciclo_em).getTime() : Date.now() - 14 * 86400 * 1000;
    const maisAntiga = S.vendas[S.vendas.length - 1];
    const vendasIncompletas = S.vendas.length >= 500 && new Date(maisAntiga.fechada_em || maisAntiga.criado_em).getTime() > inicio;
    const despesas = despesasDaViagem(viagem.id);
    const centavo = (n) => Math.round(n * 100) / 100;
    const extrasTotal = m.extras.reduce((s, e) => s + Number(e.valor || 0), 0);
    return {
      versao: 1,
      calculado_em: new Date().toISOString(),
      vendas_total: centavo(vendas.reduce((s, v) => s + Number(v.total || 0), 0) + extrasTotal),
      vendas_qtd: vendas.length,
      extras_total: centavo(extrasTotal),
      extras_qtd: m.extras.length,
      rascunhos_fora: m.rascunhosCiclo.length,
      custo_mercadoria: centavo(custo),
      custo_completo: !semCusto.size && !vendasSemItens && !m.extras.length && !vendasIncompletas,
      produtos_sem_custo: semCusto.size,
      vendas_sem_itens: vendasSemItens,
      vendas_incompletas: vendasIncompletas,
      despesas_total: centavo(despesas.reduce((s, d) => s + Number(d.valor || 0), 0)),
      despesas: despesas.map((d) => ({ categoria: d.categoria, valor: Number(d.valor), data: d.data, litros: d.litros == null ? null : Number(d.litros), observacao: d.observacao || '' })),
    };
  }

  // Lucro só aparece com todo o custo cadastrado (e só para o dono, como o custo dos produtos)
  function resultadoViagem(r) {
    const lucro = r.custo_completo && isDono();
    const valor = Number(r.vendas_total) - Number(r.despesas_total) - (lucro ? Number(r.custo_mercadoria) : 0);
    return { rotulo: lucro ? 'Lucro da viagem' : 'Vendas menos gastos', valor, lucro };
  }

  function faltasDoCusto(r) {
    const f = [];
    if (r.produtos_sem_custo) f.push(`${r.produtos_sem_custo} ${r.produtos_sem_custo === 1 ? 'produto sem custo cadastrado' : 'produtos sem custo cadastrado'}`);
    if (r.extras_qtd) f.push(`${r.extras_qtd} ${r.extras_qtd === 1 ? 'pedido manual sem produtos' : 'pedidos manuais sem produtos'}`);
    if (r.vendas_sem_itens) f.push(`${r.vendas_sem_itens} ${r.vendas_sem_itens === 1 ? 'venda sem a lista de produtos' : 'vendas sem a lista de produtos'}`);
    if (r.vendas_incompletas) f.push('ciclo antigo demais: pode haver venda fora da conta');
    return f.join(', ');
  }

  // fmt: fmtMoney nas janelas; valorFinanceiro na tela (respeita "Mostrar valores")
  function resultadoHtml(r, fmt) {
    const res = resultadoViagem(r);
    const linha = (rotulo, valor) => `<div class="viagem-linha"><span>${rotulo}</span><strong>${valor}</strong></div>`;
    return `
      <div class="viagem-resultado">
        ${linha(`Vendas da carga (${r.vendas_qtd + r.extras_qtd})`, fmt(r.vendas_total))}
        ${res.lucro ? linha('Custo da mercadoria', `− ${fmt(r.custo_mercadoria)}`) : ''}
        ${linha('Gastos da viagem', `− ${fmt(r.despesas_total)}`)}
        <div class="viagem-linha viagem-total"><span>${res.rotulo}</span><strong style="color:${res.valor < 0 ? 'var(--bad)' : 'var(--g)'}">${fmt(res.valor)}</strong></div>
      </div>
      ${!r.custo_completo ? `<div class="viagem-alerta"><strong>Falta o custo da mercadoria.</strong> Este número não é lucro: o custo dos produtos não foi descontado (${esc(faltasDoCusto(r))}).</div>`
        : !res.lucro ? '<div class="csub">O custo da mercadoria não está descontado aqui. O lucro aparece só para o dono.</div>' : ''}
      ${r.rascunhos_fora ? `<div class="csub">${r.rascunhos_fora} ${r.rascunhos_fora === 1 ? 'rascunho não entrou' : 'rascunhos não entraram'} na conta (ainda não virou venda).</div>` : ''}`;
  }

  // Km mais recente do caminhão: última viagem com km, ou a manutenção se for maior
  function kmAtualCaminhao(nome) {
    const chave = foldText(String(nome || '').trim());
    const mesmo = (x) => foldText(String(x.caminhao || '').trim()) === chave;
    const viagem = S.viagens.filter((v) => mesmo(v) && (v.km_retorno ?? v.km_saida) != null)
      .sort((a, b) => String(b.data_retorno || b.data_saida || '').localeCompare(String(a.data_retorno || a.data_saida || '')))[0];
    const km = [viagem ? viagem.km_retorno ?? viagem.km_saida : null, ...S.manutencoes.filter(mesmo).map((m) => m.km)].filter((n) => n != null);
    return km.length ? Math.max(...km.map(Number)) : null;
  }

  function avisosRevisao() {
    const hoje = addDaysIso(0);
    const limite = addDaysIso(REVISAO_PERTO_DIAS);
    return S.manutencoes.filter((m) => !m.revisao_feita && (m.proxima_data || m.proxima_km != null)).map((m) => {
      const km = kmAtualCaminhao(m.caminhao);
      const temKm = m.proxima_km != null && km != null;
      const vencida = (m.proxima_data && m.proxima_data <= hoje) || (temKm && km >= m.proxima_km);
      const perto = (m.proxima_data && m.proxima_data <= limite) || (temKm && km >= m.proxima_km - REVISAO_PERTO_KM);
      return vencida || perto ? { m, km, vencida: Boolean(vencida) } : null;
    }).filter(Boolean).sort((a, b) => Number(b.vencida) - Number(a.vencida));
  }

  function textoProxima(m) {
    return [m.proxima_data ? `em ${fmtDateBr(m.proxima_data)}` : '', m.proxima_km != null ? `aos ${fmtInt(m.proxima_km)} km` : ''].filter(Boolean).join(' ou ');
  }

  function renderAvisosRevisao() {
    if (S.viagensStatus !== 'ok') return '';
    return avisosRevisao().map(({ m, km, vencida }) => `
      <div class="viagem-alerta ${vencida ? 'viagem-alerta-vencida' : ''}">
        <div><strong>${vencida ? 'Revisão vencida' : 'Revisão chegando'} · ${esc(m.caminhao)}</strong><br>
          ${esc(m.descricao)}: ${textoProxima(m)}${km != null && m.proxima_km != null ? ` (km atual: ${fmtInt(km)})` : ''}</div>
        <button type="button" class="btn bs bsm" data-manut-feita="${esc(m.id)}">Já foi feita</button>
      </div>`).join('');
  }

  function renderViagemRota(rota) {
    if (S.viagensStatus !== 'ok') {
      return `<div class="card viagem-card"><div class="ctitle">Ficha da viagem</div>
        <div class="csub">${S.viagensStatus === 'inativo' ? AVISO_VIAGENS_INATIVO : 'Não foi possível carregar as viagens agora. Toque em Atualizar.'}</div></div>`;
    }
    const v = viagemAberta(rota.id);
    const despesas = v ? despesasDaViagem(v.id) : [];
    const total = despesas.reduce((s, d) => s + Number(d.valor || 0), 0);
    const consumo = v ? consumoViagem(v.km_saida, v.km_retorno, despesas) : null;
    const avisos = v ? avisosChecklist(v.checklist) : [];
    const historico = S.viagens.filter((x) => x.rota_id === rota.id && x.status === 'encerrada')
      .sort((a, b) => String(b.encerrada_em).localeCompare(String(a.encerrada_em)));
    return `
      <div class="card viagem-card">
        <div class="chead">
          <div>
            <div class="ctitle">Viagem atual</div>
            <div class="csub">${v
              ? `Motorista: <strong>${esc(v.motorista || 'não informado')}</strong> · ${esc(v.caminhao || 'caminhão não informado')}`
              : 'Nenhuma viagem aberta. A ficha é pedida na saída do caminhão.'}</div>
          </div>
          <div class="fbar">
            <button type="button" class="btn bs bsm" id="btnViagemFicha">${v ? 'Editar ficha' : 'Abrir ficha da viagem'}</button>
            <button type="button" class="btn bs bsm" id="btnViagemLocalizacao">Localização do caminhão</button>
          </div>
        </div>
        ${v ? `
          <div class="csub">Saída: ${fmtDateBr(v.data_saida)}${v.km_saida != null ? ` · ${fmtInt(v.km_saida)} km` : ''}<br>Volta: ${fmtDateBr(v.data_retorno)}${v.km_retorno != null ? ` · ${fmtInt(v.km_retorno)} km` : ''}</div>
          ${avisos.length ? `<div class="viagem-alerta">${esc(avisos.join(' '))}</div>` : '<div class="csub">Todos os itens do checklist estão em ordem.</div>'}
          <div class="chead">
            <div class="ctitle">Gastos: ${fmtMoney(total)}</div>
            <button type="button" class="btn bp bsm" id="btnViagemDespesa">+ Lançar gasto</button>
          </div>
          ${despesas.map((d) => `
            <div class="viagem-item">
              <div class="viagem-info"><strong>${esc(CATEGORIAS_DESPESA[d.categoria] || d.categoria)}</strong>
                <div class="csub">${fmtDateBr(d.data)}${d.litros ? ` · ${fmtDec(d.litros)} litros` : ''}${d.observacao ? ` · ${esc(d.observacao)}` : ''}</div></div>
              <strong>${fmtMoney(d.valor)}</strong>
              <button type="button" class="btn bs bsm" data-despesa-del="${esc(d.id)}" aria-label="Apagar gasto">×</button>
            </div>`).join('') || '<div class="csub">Nenhum gasto lançado ainda.</div>'}
          ${consumo.km_por_litro != null ? `<div class="csub">Consumo aproximado: <strong>${fmtDec(consumo.km_por_litro)} km por litro</strong></div>` : ''}
        ` : ''}
        <div class="ctitle viagem-sep">Viagens encerradas (${historico.length})</div>
        ${historico.map((h) => {
          const res = resultadoViagem(h.resumo);
          return `
            <div class="viagem-item">
              <div class="viagem-info"><strong>${fmtDateBr(h.data_retorno)} · ${esc(h.motorista || 'sem motorista')}</strong>
                <div class="csub">${res.rotulo}: <strong>${valorFinanceiro(res.valor)}</strong>${!h.resumo.custo_completo ? ' · falta o custo da mercadoria' : ''}</div></div>
              <button type="button" class="btn bs bsm" data-viagem-ver="${esc(h.id)}">Ver</button>
            </div>`;
        }).join('') || '<div class="csub">Nenhuma viagem encerrada nesta rota ainda.</div>'}
      </div>`;
  }

  function renderManutencao() {
    if (S.viagensStatus !== 'ok') return '';
    return `
      <div class="card viagem-card">
        <div class="chead">
          <div>
            <div class="ctitle">Manutenção do caminhão</div>
            <div class="csub">O que foi feito e quando é a próxima revisão</div>
          </div>
          <button type="button" class="btn bp bsm" id="btnManutNova">+ Registrar manutenção</button>
        </div>
        ${S.manutencoes.slice(0, 20).map((m) => `
          <div class="viagem-item">
            <div class="viagem-info"><strong>${esc(m.descricao)}</strong>
              <div class="csub">${esc(m.caminhao)} · ${fmtDateBr(m.data)}${m.km != null ? ` · ${fmtInt(m.km)} km` : ''}${Number(m.custo) > 0 ? ` · ${fmtMoney(m.custo)}` : ''}</div>
              ${m.observacao ? `<div class="csub">${esc(m.observacao)}</div>` : ''}
              ${m.proxima_data || m.proxima_km != null ? `<div class="csub">Próxima ${textoProxima(m)}${m.revisao_feita ? ' (já feita)' : ''}</div>` : ''}</div>
            <button type="button" class="btn bs bsm" data-manut-del="${esc(m.id)}" aria-label="Apagar manutenção">×</button>
          </div>`).join('') || '<div class="csub">Nenhuma manutenção registrada ainda.</div>'}
      </div>`;
  }

  const cabecalhoModal = (titulo, sub) => `
    <div class="chead">
      <div><div class="ctitle">${titulo}</div><div class="csub">${sub}</div></div>
      <button type="button" class="btn bs bsm" data-close-modal>Fechar</button>
    </div>`;

  function linkMapaPosicao(texto) {
    const valor = texto.trim();
    const coordenadas = valor.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/) ||
      valor.match(/^([+-]?\d+(?:[.,]\d+)?)\s*;\s*([+-]?\d+(?:[.,]\d+)?)$/);
    if (coordenadas) {
      const latitude = Number(coordenadas[1].replace(',', '.'));
      const longitude = Number(coordenadas[2].replace(',', '.'));
      if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return '';
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
    }

    try {
      const url = new URL(valor);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
      const caminhoMaps = url.pathname === '/maps' || url.pathname.startsWith('/maps/');
      const google = ['google.com', 'www.google.com', 'google.com.br', 'www.google.com.br'].includes(url.hostname);
      const subdominioMaps = ['maps.google.com', 'maps.google.com.br'].includes(url.hostname);
      const atalhoMaps = url.hostname === 'maps.app.goo.gl' && /^\/[A-Za-z0-9]+\/?$/.test(url.pathname);
      return ((google && caminhoMaps) || (subdominioMaps && (url.pathname === '/' || caminhoMaps)) ||
        (url.hostname === 'goo.gl' && url.pathname.startsWith('/maps/')) || atalhoMaps) ? url.href : '';
    } catch {
      return '';
    }
  }

  function openViagemLocalizacaoModal(rota) {
    const caminhao = viagemAberta(rota.id)?.caminhao;
    const titulo = caminhao ? `${rota.nome} · ${caminhao}` : rota.nome;
    openModal(`
      ${cabecalhoModal('Localização do caminhão', esc(titulo))}
      <form id="frmViagemLocalizacao" class="viagem-form">
        <div class="field">
          <label for="vlPosicao">Link do Google Maps ou coordenadas</label>
          <input class="inp" id="vlPosicao" type="text" maxlength="2048" required autocomplete="off"
            autocapitalize="none" spellcheck="false" aria-describedby="vlAjuda"
            placeholder="Ex.: -18.85, -41.94" />
          <div class="csub" id="vlAjuda">Cole uma posição obtida no rastreador. A posição é informada manualmente.</div>
        </div>
        <div class="field">
          <label for="vlHorario">Data e hora da posição (opcional)</label>
          <input class="inp" id="vlHorario" type="datetime-local" />
        </div>
        <div class="viagem-alerta" id="vlErro" role="alert" hidden></div>
        <div class="fbar">
          <button type="submit" class="btn bs" value="maps">Ver no Maps</button>
          <button type="submit" class="btn bwa" value="whatsapp">Compartilhar no WhatsApp</button>
        </div>
        <div class="csub">No WhatsApp, você escolhe a conversa e envia a mensagem.</div>
      </form>`);

    const campo = $('#vlPosicao');
    const erro = $('#vlErro');
    campo.addEventListener('input', () => {
      campo.removeAttribute('aria-invalid');
      erro.hidden = true;
    });
    $('#frmViagemLocalizacao').addEventListener('submit', (e) => {
      e.preventDefault();
      const mapa = linkMapaPosicao(campo.value);
      if (!mapa) {
        campo.setAttribute('aria-invalid', 'true');
        erro.textContent = 'Cole um link do Google Maps ou use latitude e longitude como no exemplo.';
        erro.hidden = false;
        campo.focus();
        return;
      }
      if (e.submitter?.value !== 'whatsapp') {
        window.open(mapa, '_blank', 'noopener,noreferrer');
        return;
      }
      const [data, hora] = $('#vlHorario').value.split('T');
      const leitura = data ? `\nData e hora da posição: ${fmtDateBr(data)} às ${hora}` : '';
      const texto = `Posição do caminhão · ${titulo}${leitura}\n${mapa}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
    });
  }

  // Mantém uma operação por vez; em caso de erro, preserva o formulário para nova tentativa.
  function ligarFormOperacaoRota(seletor, enviar) {
    const form = $(seletor);
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type="submit"]');
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        await enviar();
      } catch (err) {
        console.error(err);
        toast(tabelaInexistente(err) ? AVISO_VIAGENS_INATIVO : `Não foi possível salvar: ${err.message}`);
      }
      btn.disabled = false;
    });
  }

  async function marcarRotaEmRota(rota) {
    const { error } = await sb.from('rotas').update({ status_caminhao: 'em_rota', atualizado_em: new Date().toISOString() }).eq('id', rota.id);
    if (error) throw error;
  }

  // saida: confirmação de saída do caminhão. depois: o que abrir após salvar.
  function openViagemFichaModal(rota, { saida = false, depois = null } = {}) {
    const v = viagemAberta(rota.id);
    const caminhao = v?.caminhao || caminhoesUsados()[0] || '';
    openModal(`
      ${cabecalhoModal(saida ? `Saída do caminhão · ${esc(rota.nome)}` : `Ficha da viagem · ${esc(rota.nome)}`, depois ? 'Preencha a ficha antes de encerrar a viagem' : 'Motorista, caminhão e conferência')}
      <form id="frmViagemFicha" class="viagem-form">
        <div class="field"><label for="vfMotorista">Motorista *</label>
          <input class="inp" id="vfMotorista" required maxlength="80" list="dlMotoristas" autocomplete="off" value="${esc(v?.motorista || '')}" />${datalist('dlMotoristas', motoristasUsados())}</div>
        <div class="field"><label for="vfCaminhao">Caminhão (nome ou placa) *</label>
          <input class="inp" id="vfCaminhao" required maxlength="60" list="dlCaminhoes" autocomplete="off" value="${esc(caminhao)}" />${datalist('dlCaminhoes', caminhoesUsados())}</div>
        <div class="fgrid2">
          <div class="field"><label for="vfDataSaida">Data de saída</label><input class="inp" id="vfDataSaida" type="date" value="${esc(v?.data_saida || (saida ? addDaysIso(0) : ''))}" /></div>
          <div class="field"><label for="vfKmSaida">Km na saída</label><input class="inp" id="vfKmSaida" type="number" inputmode="numeric" min="0" step="1" value="${esc(v?.km_saida ?? '')}" /></div>
          ${saida ? '' : `
          <div class="field"><label for="vfDataRetorno">Data da volta</label><input class="inp" id="vfDataRetorno" type="date" value="${esc(v?.data_retorno || '')}" /></div>
          <div class="field"><label for="vfKmRetorno">Km na volta</label><input class="inp" id="vfKmRetorno" type="number" inputmode="numeric" min="0" step="1" value="${esc(v?.km_retorno ?? '')}" /></div>`}
        </div>
        <div class="klbl">Conferência antes de sair</div>
        ${CHECKLIST_VIAGEM.map(([k, nome]) => `
          <div class="viagem-check">
            <div class="field">
              <label for="vfEstado_${k}">${nome}</label>
              <select class="inp" id="vfEstado_${k}">
                ${Object.entries(ESTADOS_CHECKLIST).map(([estado, rotulo]) => `<option value="${estado}" ${estadoItemChecklist(v?.checklist?.[k]) === estado ? 'selected' : ''}>${rotulo}</option>`).join('')}
              </select>
            </div>
            <input class="inp inp-sm" id="vfNota_${k}" maxlength="120" placeholder="Observação (opcional)" aria-label="Observação sobre ${nome}" value="${esc(v?.checklist?.[k]?.nota || '')}" />
          </div>`).join('')}
        <div class="viagem-alerta" id="vfAviso" role="alert" hidden></div>
        <button type="submit" class="btn bp bblock">${saida ? 'Confirmar saída' : 'Salvar ficha'}</button>
      </form>`);
    let avisado = false;
    const botao = $('#frmViagemFicha [type="submit"]');
    CHECKLIST_VIAGEM.forEach(([k]) => $(`#vfEstado_${k}`).addEventListener('change', () => {
      avisado = false;
      $('#vfAviso').hidden = true;
      botao.textContent = saida ? 'Confirmar saída' : 'Salvar ficha';
    }));
    ligarFormOperacaoRota('#frmViagemFicha', async () => {
      const checklist = { ...v?.checklist };
      for (const [k] of CHECKLIST_VIAGEM) {
        const estado = $(`#vfEstado_${k}`).value;
        checklist[k] = { ...checklist[k], estado, ok: estado === 'em_ordem', nota: $(`#vfNota_${k}`).value.trim() };
      }
      const avisos = avisosChecklist(checklist);
      if (saida && avisos.length && !avisado) {
        avisado = true;
        $('#vfAviso').textContent = avisos.join(' ');
        $('#vfAviso').hidden = false;
        botao.textContent = 'Sair mesmo assim';
        return;
      }
      const dados = {
        motorista: $('#vfMotorista').value.trim(),
        caminhao: $('#vfCaminhao').value.trim(),
        data_saida: $('#vfDataSaida').value || null,
        km_saida: numeroOuNulo($('#vfKmSaida').value),
        checklist,
        atualizado_em: new Date().toISOString(),
      };
      if (!saida) {
        dados.data_retorno = $('#vfDataRetorno').value || null;
        dados.km_retorno = numeroOuNulo($('#vfKmRetorno').value);
      }
      if (!dados.motorista || !dados.caminhao) { toast('Informe o motorista e o caminhão.'); return; }
      const volta = saida ? v?.km_retorno : dados.km_retorno;
      const dataVolta = saida ? v?.data_retorno : dados.data_retorno;
      if (dados.km_saida != null && volta != null && volta < dados.km_saida) { toast('O km da volta não pode ser menor que o da saída.'); return; }
      if (dados.data_saida && dataVolta && dataVolta < dados.data_saida) { toast('A data da volta não pode ser antes da saída.'); return; }
      const res = v
        ? await sb.from('viagens_cn').update(dados).eq('id', v.id).eq('status', 'aberta').select('id')
        : await sb.from('viagens_cn').insert({ ...dados, cliente_id: TENANT_ID, rota_id: rota.id, rota_nome: rota.nome }).select('id');
      if (res.error) throw res.error;
      if (!res.data?.length) throw new Error('A viagem já foi encerrada em outro aparelho.');
      if (saida) await marcarRotaEmRota(rota);
      closeModal();
      toast(saida ? 'Caminhão em rota! Agora você pode avisar os clientes.' : 'Ficha da viagem salva.');
      await loadAllData({ silencioso: true });
      if (depois) depois();
    });
  }

  async function confirmarSaidaCaminhao(rota) {
    if (S.viagensStatus === 'ok') { openViagemFichaModal(rota, { saida: true }); return; }
    if (S.viagensStatus === 'erro') { toast('Não foi possível carregar as viagens. Toque em Atualizar e tente de novo.'); return; }
    try {
      await marcarRotaEmRota(rota);
      toast(`Caminhão marcado como em rota. ${AVISO_VIAGENS_INATIVO}`);
      await loadAllData({ silencioso: true });
    } catch (err) {
      toast(`Erro: ${err.message}`);
    }
  }

  function openViagemDespesaModal(viagem) {
    openModal(`
      ${cabecalhoModal('Lançar gasto da viagem', esc(viagem.rota_nome))}
      <form id="frmViagemDespesa" class="viagem-form">
        <div class="field"><label for="vdCat">Tipo</label>
          <select class="inp" id="vdCat">${Object.entries(CATEGORIAS_DESPESA).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
        <div class="fgrid2">
          <div class="field"><label for="vdValor">Valor (R$) *</label><input class="inp" id="vdValor" required inputmode="decimal" placeholder="0,00" /></div>
          <div class="field"><label for="vdData">Data *</label><input class="inp" id="vdData" type="date" required value="${addDaysIso(0)}" /></div>
        </div>
        <div class="field" id="vdLitrosBox"><label for="vdLitros">Litros (para calcular o km por litro)</label><input class="inp" id="vdLitros" inputmode="decimal" placeholder="Ex: 80,5" /></div>
        <div class="field"><label for="vdObs">Observação</label><input class="inp" id="vdObs" maxlength="200" /></div>
        <button type="submit" class="btn bp bblock">Salvar gasto</button>
      </form>`);
    $('#vdCat').addEventListener('change', (e) => { $('#vdLitrosBox').hidden = e.target.value !== 'combustivel'; });
    ligarFormOperacaoRota('#frmViagemDespesa', async () => {
      const categoria = $('#vdCat').value;
      const valor = parseValorReais($('#vdValor').value);
      const litrosTxt = categoria === 'combustivel' ? $('#vdLitros').value.trim() : '';
      const litros = litrosTxt ? parseValorReais(litrosTxt) : null;
      if (!(valor > 0)) { toast('Informe um valor maior que zero.'); return; }
      if (litrosTxt && !(litros > 0)) { toast('Confira os litros.'); return; }
      const { error } = await sb.from('viagem_despesas_cn').insert({
        cliente_id: TENANT_ID, viagem_id: viagem.id, categoria, valor, litros, data: $('#vdData').value, observacao: $('#vdObs').value.trim(),
      });
      if (error) throw error;
      closeModal();
      toast('Gasto lançado.');
      await loadAllData({ silencioso: true });
    });
  }

  async function encerrarViagem(rota) {
    if (S.viagensStatus === 'inativo') {
      // Sem o SQL das viagens: encerra o ciclo como antes, sem guardar ficha
      const { error } = await sb.from('rotas').update({
        status_caminhao: 'acumulando',
        ultimo_ciclo_em: new Date().toISOString(),
        avisos_enviados: {},
        pedidos_extras: [],
        atualizado_em: new Date().toISOString(),
      }).eq('id', rota.id);
      if (error) toast(`Erro: ${error.message}`);
      else {
        toast(`Novo ciclo da rota iniciado. ${AVISO_VIAGENS_INATIVO}`);
        await loadAllData({ silencioso: true });
      }
      return;
    }
    // Recarrega antes da conta, para não fechar com vendas ou gastos desatualizados
    const antes = ultimaCargaOk;
    await loadAllData({ silencioso: true });
    if (ultimaCargaOk === antes || S.viagensStatus !== 'ok') { toast('Não foi possível atualizar os dados. Tente de novo.'); return; }
    const r = S.rotas.find((x) => x.id === rota.id);
    if (!r || r.status_caminhao !== 'em_rota') { toast('Esta viagem já foi encerrada.'); return; }
    openViagemEncerrarModal(r);
  }

  function openViagemEncerrarModal(rota) {
    const v = viagemAberta(rota.id);
    if (!v) { openViagemFichaModal(rota, { depois: () => encerrarViagem(rota) }); return; }
    const resumo = calcResultadoViagem(rota, v);
    openModal(`
      ${cabecalhoModal(`Encerrar viagem · ${esc(rota.nome)}`, `${esc(v.motorista)} · ${esc(v.caminhao)}`)}
      <form id="frmViagemEncerrar" class="viagem-form">
        <div class="fgrid2">
          <div class="field"><label for="veData">Data da volta *</label><input class="inp" id="veData" type="date" required min="${esc(v.data_saida || '')}" value="${esc(v.data_retorno || addDaysIso(0))}" /></div>
          <div class="field"><label for="veKm">Km na volta</label><input class="inp" id="veKm" type="number" inputmode="numeric" step="1" min="${Number(v.km_saida || 0)}" value="${esc(v.km_retorno ?? '')}" /></div>
        </div>
        ${resultadoHtml(resumo, fmtMoney)}
        <div class="csub">Depois de encerrar, os números e os gastos desta viagem não mudam mais.</div>
        <button type="submit" class="btn bp bblock">Encerrar viagem</button>
      </form>`);
    ligarFormOperacaoRota('#frmViagemEncerrar', async () => {
      const dataVolta = $('#veData').value;
      const kmVolta = numeroOuNulo($('#veKm').value);
      const { error } = await sb.rpc('encerrar_viagem_cn', {
        p_viagem: v.id,
        p_data_retorno: dataVolta,
        p_km_retorno: kmVolta,
        p_resumo: {
          ...resumo,
          rota_nome: rota.nome, motorista: v.motorista, caminhao: v.caminhao, checklist: v.checklist,
          data_saida: v.data_saida, data_retorno: dataVolta, km_saida: v.km_saida, km_retorno: kmVolta,
          ...consumoViagem(v.km_saida, kmVolta, resumo.despesas),
        },
      });
      if (error) throw error;
      closeModal();
      toast('Viagem encerrada! Novo ciclo da rota iniciado.');
      await loadAllData({ silencioso: true });
    });
  }

  function openViagemVerModal(v) {
    const r = v.resumo;
    openModal(`
      ${cabecalhoModal(`Viagem · ${esc(r.rota_nome || v.rota_nome)}`, `${esc(r.motorista || 'sem motorista')} · ${esc(r.caminhao || '')}`)}
      <div class="viagem-form">
        <div class="csub">Saída: ${fmtDateBr(r.data_saida)}${r.km_saida != null ? ` · ${fmtInt(r.km_saida)} km` : ''}<br>Volta: ${fmtDateBr(r.data_retorno)}${r.km_retorno != null ? ` · ${fmtInt(r.km_retorno)} km` : ''}
          ${r.km_rodados != null ? `<br>Rodados: ${fmtInt(r.km_rodados)} km` : ''}${r.km_por_litro != null ? ` · ${fmtDec(r.km_por_litro)} km por litro` : ''}</div>
        ${resultadoHtml(r, fmtMoney)}
        <div class="klbl">Gastos</div>
        ${(r.despesas || []).map((d) => `
          <div class="viagem-item">
            <div class="viagem-info"><strong>${esc(CATEGORIAS_DESPESA[d.categoria] || d.categoria)}</strong>
              <div class="csub">${fmtDateBr(d.data)}${d.litros ? ` · ${fmtDec(d.litros)} litros` : ''}${d.observacao ? ` · ${esc(d.observacao)}` : ''}</div></div>
            <strong>${fmtMoney(d.valor)}</strong>
          </div>`).join('') || '<div class="csub">Nenhum gasto lançado.</div>'}
        <div class="klbl">Conferência na saída</div>
        <div class="csub">${CHECKLIST_VIAGEM.map(([k, nome]) => {
          const item = r.checklist?.[k];
          const rotulo = ESTADOS_CHECKLIST[estadoItemChecklist(item)];
          return `${nome}: <strong>${rotulo}</strong>${item?.nota ? ` (${esc(item.nota)})` : ''}`;
        }).join('<br>')}</div>
      </div>`);
  }

  function openManutencaoModal() {
    const caminhao = caminhoesUsados()[0] || '';
    openModal(`
      ${cabecalhoModal('Registrar manutenção', 'O que foi feito no caminhão')}
      <form id="frmManut" class="viagem-form">
        <div class="field"><label for="mnCam">Caminhão (nome ou placa) *</label>
          <input class="inp" id="mnCam" required maxlength="60" list="dlCaminhoes" autocomplete="off" value="${esc(caminhao)}" />${datalist('dlCaminhoes', caminhoesUsados())}</div>
        <div class="field"><label for="mnDesc">O que foi feito *</label><input class="inp" id="mnDesc" required maxlength="200" placeholder="Ex: troca de óleo" /></div>
        <div class="fgrid2">
          <div class="field"><label for="mnData">Data *</label><input class="inp" id="mnData" type="date" required value="${addDaysIso(0)}" /></div>
          <div class="field"><label for="mnKm">Km</label><input class="inp" id="mnKm" type="number" inputmode="numeric" min="0" step="1" /></div>
        </div>
        <div class="field"><label for="mnCusto">Custo (R$)</label><input class="inp" id="mnCusto" inputmode="decimal" placeholder="0,00" /></div>
        <div class="field"><label for="mnObs">Observação</label><input class="inp" id="mnObs" maxlength="300" /></div>
        <div class="klbl">Próxima revisão (data, km ou os dois)</div>
        <div class="fgrid2">
          <div class="field"><label for="mnProxData">Na data</label><input class="inp" id="mnProxData" type="date" /></div>
          <div class="field"><label for="mnProxKm">No km</label><input class="inp" id="mnProxKm" type="number" inputmode="numeric" min="0" step="1" /></div>
        </div>
        <button type="submit" class="btn bp bblock">Salvar manutenção</button>
      </form>`);
    ligarFormOperacaoRota('#frmManut', async () => {
      const custoTxt = $('#mnCusto').value.trim();
      const custo = custoTxt ? parseValorReais(custoTxt) : 0;
      const nome = $('#mnCam').value.trim();
      const descricao = $('#mnDesc').value.trim();
      if (!nome || !descricao) { toast('Informe o caminhão e o que foi feito.'); return; }
      if (!(custo >= 0)) { toast('Confira o custo.'); return; }
      const { error } = await sb.from('manutencoes_cn').insert({
        cliente_id: TENANT_ID, caminhao: nome, descricao, custo,
        data: $('#mnData').value, km: numeroOuNulo($('#mnKm').value), observacao: $('#mnObs').value.trim(),
        proxima_data: $('#mnProxData').value || null, proxima_km: numeroOuNulo($('#mnProxKm').value),
      });
      if (error) throw error;
      closeModal();
      toast('Manutenção registrada.');
      await loadAllData({ silencioso: true });
    });
  }

  function bindViagemEvents(rotaSelAtual) {
    $('#btnViagemFicha')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) openViagemFichaModal(r);
    });
    $('#btnViagemLocalizacao')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) openViagemLocalizacaoModal(r);
    });
    $('#btnViagemDespesa')?.addEventListener('click', () => {
      const v = viagemAberta(rotaSelAtual()?.id);
      if (v) openViagemDespesaModal(v);
    });
    $('#btnManutNova')?.addEventListener('click', () => openManutencaoModal());
    document.querySelectorAll('[data-viagem-ver]').forEach((b) => b.addEventListener('click', () => {
      const v = S.viagens.find((x) => x.id === b.dataset.viagemVer);
      if (v) openViagemVerModal(v);
    }));
    const alterar = async (pergunta, consulta, ok) => {
      if (pergunta && !window.confirm(pergunta)) return;
      const { error } = await consulta();
      if (error) toast(`Erro: ${error.message}`);
      else {
        toast(ok);
        await loadAllData({ silencioso: true });
      }
    };
    document.querySelectorAll('[data-despesa-del]').forEach((b) => b.addEventListener('click', () =>
      alterar('Apagar este gasto?', () => sb.from('viagem_despesas_cn').delete().eq('id', b.dataset.despesaDel), 'Gasto apagado.')));
    document.querySelectorAll('[data-manut-del]').forEach((b) => b.addEventListener('click', () =>
      alterar('Apagar esta manutenção?', () => sb.from('manutencoes_cn').delete().eq('id', b.dataset.manutDel), 'Manutenção apagada.')));
    document.querySelectorAll('[data-manut-feita]').forEach((b) => b.addEventListener('click', () =>
      alterar('Marcar esta revisão como feita? O aviso some. Registre também a manutenção com a próxima data.',
        () => sb.from('manutencoes_cn').update({ revisao_feita: true }).eq('id', b.dataset.manutFeita), 'Revisão marcada como feita.')));
  }

  // Lembrete dos clientes que entraram por último na rota
  function renderUltimosDaRota(clientes) {
    if (!clientes.length) return '';
    const quando = (c) => c.rota_incluido_em || c.criado_em || '';
    const ultimos = [...clientes].sort((a, b) => String(quando(b)).localeCompare(String(quando(a)))).slice(0, 5);
    return `
      <div class="rota-ultimos">
        <div class="klbl">Últimos clientes cadastrados nesta rota</div>
        <div class="rota-ultimos-lista">
          ${ultimos.map((c) => `
            <button type="button" class="btn bs bsm" data-rota-vender-cli="${c.id}" title="Vender para ${esc(c.nome)}">
              <strong>${esc(c.nome)}</strong>${quando(c) ? ` · ${new Date(quando(c)).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ''}
            </button>`).join('')}
        </div>
      </div>`;
  }

  function renderRotas() {
    const metricas = S.rotas.map((r) => ({ rota: r, m: calcRotaMetrics(r) }));
    const liberadas = metricas.filter((x) => x.m.statusEfetivo === 'liberado');
    const emRota = metricas.filter((x) => x.m.statusEfetivo === 'em_rota');
    const totalClisRotas = metricas.reduce((s, x) => s + x.m.clientes.length, 0);

    let selEntry = metricas.find((x) => x.rota.id === S.selectedRotaId) || liberadas[0] || metricas[0] || null;
    if (selEntry && S.selectedRotaId !== selEntry.rota.id) S.selectedRotaId = selEntry.rota.id;

    const statusBadge = (st) => {
      if (st === 'liberado') return '<span class="bdg b-g">Caminhão liberado!</span>';
      if (st === 'em_rota') return '<span class="bdg b-b">Caminhão em rota</span>';
      return '<span class="bdg b-o">Acumulando carga</span>';
    };

    const sel = selEntry?.rota || null;
    const sm = selEntry?.m || null;

    return `
      <section class="dash-resumo">
        <div class="chead">
          <div>
            <h2 class="ctitle">Rotas e liberação do caminhão</h2>
            <div class="csub">Gerencie paradas, clientes da rota, a meta para o caminhão sair e os avisos no WhatsApp</div>
          </div>
          <div class="fbar">
            ${renderValoresToggle()}
            <button type="button" class="btn bp bsm" id="btnNovaRota">+ Nova rota</button>
          </div>
        </div>
        <div class="kgrid">
          <div class="kcard">
            <div class="klbl">Rotas ativas</div>
            <div class="kval">${fmtInt(S.rotas.length)}</div>
            <div class="kmeta">Vale do Rio Doce e região</div>
          </div>
          <div class="kcard">
            <div class="klbl">Caminhões liberados</div>
            <div class="kval" style="color:${liberadas.length ? 'var(--g)' : 'var(--txt)'}">${fmtInt(liberadas.length)}</div>
            <div class="kmeta">${liberadas.length ? 'Aguardando confirmação de saída' : 'Aguardando liberação'}</div>
          </div>
          <div class="kcard">
            <div class="klbl">Em rota hoje</div>
            <div class="kval" style="color:var(--bl)">${fmtInt(emRota.length)}</div>
            <div class="kmeta">Viagens em andamento</div>
          </div>
          <div class="kcard">
            <div class="klbl">Clientes em rotas</div>
            <div class="kval">${fmtInt(totalClisRotas)}</div>
            <div class="kmeta">Prontos para receber aviso</div>
          </div>
        </div>
      </section>

      ${renderAvisosRevisao()}

      <div class="rotas-cards-grid">
        ${metricas.map(({ rota, m }) => `
          <button type="button" class="rota-mini-card ${sel?.id === rota.id ? 'on' : ''} ${m.statusEfetivo === 'liberado' ? 'liberado' : ''}" data-sel-rota="${rota.id}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <strong style="font-family:var(--disp);font-size:16px">${esc(rota.nome)}</strong>
              ${statusBadge(m.statusEfetivo)}
            </div>
            <div class="csub">${esc(rota.dia_semana || 'Sob demanda')} · ${m.paradas.length} ${m.paradas.length === 1 ? 'parada' : 'paradas'} (${esc(m.paradas.map((p) => p.nome).slice(0, 3).join(' → ') || 'sem paradas')})</div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px">
                <span>Carga: <strong>${valorFinanceiro(m.valorAcumulado)}</strong></span>
                <span class="csub">${m.meta > 0 ? `Meta ${valorFinanceiro(m.meta)} (${m.pct}%)` : 'Sem meta de valor'}</span>
              </div>
              ${m.meta > 0 ? `<div class="rota-progress ${m.gatilhoAtingido ? 'pronto' : ''}"><span style="width:${m.pct}%"></span></div>` : ''}
            </div>
            <div class="fbar" style="justify-content:space-between;margin-top:2px">
              <span class="bdg b-n">${m.qtdPedidos} ${m.qtdPedidos === 1 ? 'pedido' : 'pedidos'}</span>
              <span class="bdg b-b">${m.clientes.length} clientes</span>
              ${(() => {
                const qtdInat = getInativosRota(m.clientes, 30).length;
                return qtdInat > 0 ? `<span class="bdg b-a">${qtdInat} inat. (+30d)</span>` : '';
              })()}
            </div>
          </button>`).join('') || '<div class="empty">Nenhuma rota cadastrada. Clique em <strong>+ Nova rota</strong> para começar.</div>'}
      </div>

      ${sel && sm ? `
        <div class="card" style="display:flex;flex-direction:column;gap:16px">
          <div class="chead" style="margin-bottom:0">
            <div>
              <div class="ctitle">${esc(sel.nome)} · ${statusBadge(sm.statusEfetivo)}</div>
              <div class="csub">
                ${esc(sel.dia_semana || 'Sob demanda')}
                ${sel.data_proxima_saida ? ` · Próxima saída: <strong>${fmtDateBr(sel.data_proxima_saida)}</strong>` : ''}
                · Pedido mínimo/cliente: ${fmtMoney(sel.pedido_minimo)}
                ${sm.custo > 0 ? ` · Custo est. viagem: ${valorFinanceiro(sm.custo)}` : ''}
              </div>
            </div>
            <div class="fbar">
              <button type="button" class="btn bs bsm" id="btnConfigRota">Configurar meta e rota</button>
              <button type="button" class="btn bs bsm" id="btnRotaRomaneio">${ICONS.print}Romaneio de carga</button>
              <button type="button" class="btn bwa bsm" id="btnAvisarRotaTodos">${ICONS.bell}Avisar clientes (${sm.clientes.length})</button>
            </div>
          </div>

          <div class="csub"><strong>Ordem da viagem</strong><br>
            Montar a carga → Liberar → Conferir a ficha e confirmar a saída → Registrar os gastos → Encerrar a viagem.
            O aviso aos clientes é manual e pode ser enviado antes da saída.
          </div>

          <div class="rota-gatilho-banner st-${sm.statusEfetivo}">
            <div class="rota-gatilho-info">
              <div style="display:flex;align-items:center;gap:8px;font-weight:800;font-size:15.5px">
                ${ICONS.truck}
                <span>${sm.statusEfetivo === 'em_rota' ? 'Caminhão em rota'
                  : sel.status_caminhao === 'liberado' ? 'Caminhão liberado manualmente'
                  : sm.gatilhoAtingido ? 'Caminhão liberado automaticamente'
                  : 'Aguardando as condições da carga'}</span>
              </div>
              <div class="csub" style="margin-top:4px;color:inherit;opacity:.88">
                ${resumoCargaRota(sm)}<br>
                ${limitesCargaRota(sm)}
                ${sm.statusEfetivo === 'acumulando' ? `<br>${condicoesPendentesRota(sm).join(' · ')}` : ''}
              </div>
              ${sm.meta > 0 ? `<div class="rota-progress ${sm.gatilhoAtingido ? 'pronto' : ''}" style="margin-top:8px"><span style="width:${sm.pct}%"></span></div>` : ''}
              <div class="csub rota-regra">${REGRA_LIBERACAO_ROTA}</div>
            </div>
            <div class="fbar">
              <button type="button" class="btn bs bsm" id="btnRotaRascunhos">+ Notas em rascunho</button>
              <button type="button" class="btn bs bsm" id="btnRotaAddPedExtra">+ Pedido na carga</button>
              ${sm.statusEfetivo === 'acumulando' ? '<button type="button" class="btn bp bsm" id="btnLiberarRota">Liberar caminhão agora</button>' : ''}
              ${sm.statusEfetivo === 'liberado' ? '<button type="button" class="btn bp bsm" id="btnConfirmarSaidaRota">Confirmar saída do caminhão</button>' : ''}
              ${sm.statusEfetivo === 'em_rota' ? '<button type="button" class="btn bp bsm" id="btnEncerrarCicloRota">Encerrar viagem (novo ciclo)</button>' : ''}
            </div>
          </div>

          ${renderUltimosDaRota(sm.clientes)}

          ${renderViagemRota(sel)}

          <div class="rota-detail-grid">
            <!-- Paradas da rota -->
            <div class="card" style="background:#FAF8F7;padding:15px">
              <div class="chead" style="margin-bottom:10px">
                <div>
                  <div class="ctitle">Paradas da rota (${sm.paradas.length})</div>
                  <div class="csub">Ordem de passagem do caminhão</div>
                </div>
              </div>
              <div class="parada-timeline">
                ${sm.paradas.length ? sm.paradas.map((p, idx) => `
                  <div class="parada-item">
                    <span class="parada-dot">${idx + 1}</span>
                    <div class="parada-info">
                      <div style="font-weight:700">${esc(p.nome)}</div>
                      ${p.obs ? `<div class="csub">${esc(p.obs)}</div>` : ''}
                    </div>
                    <div class="fbar" style="gap:4px">
                      ${idx > 0 ? `<button type="button" class="btn bs bsm" data-parada-move="${idx}" data-dir="-1" title="Subir">↑</button>` : ''}
                      ${idx < sm.paradas.length - 1 ? `<button type="button" class="btn bs bsm" data-parada-move="${idx}" data-dir="1" title="Descer">↓</button>` : ''}
                      <button type="button" class="btn bs bsm" data-parada-del="${idx}" aria-label="Remover parada ${esc(p.nome)}">Remover</button>
                    </div>
                  </div>`).join('') : '<div class="empty" style="padding:14px">Nenhuma parada adicionada ainda.</div>'}
              </div>
              <form id="frmAddParada" style="display:flex;flex-direction:column;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--bd)">
                <div class="klbl">+ Incluir nova parada</div>
                <div class="fgrid2">
                  <input class="inp inp-sm" id="inpNovaParadaNome" required placeholder="Cidade ou ponto (ex: Caratinga Centro)" />
                  <input class="inp inp-sm" id="inpNovaParadaObs" placeholder="Referência / obs. (opcional)" />
                </div>
                <button type="submit" class="btn bp bsm" style="align-self:flex-start">+ Adicionar parada</button>
              </form>

              ${sm.extras.length ? `
                <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--bd)">
                  <div class="klbl" style="margin-bottom:6px">Pedidos manuais nesta carga (${sm.extras.length})</div>
                  ${sm.extras.map((ex, idx) => `
                    <div class="lrow" style="padding:6px 0">
                      <div>
                        <div style="font-weight:700;font-size:13px">${esc(ex.cliente_nome)}</div>
                        <div class="csub">${ex.parada ? esc(ex.parada) + ' · ' : ''}${esc(ex.obs || 'Pedido manual')}</div>
                      </div>
                      <div class="fbar">
                        <strong>${valorFinanceiro(ex.valor)}</strong>
                        <button type="button" class="btn bs bsm" data-rm-extra-rota="${idx}">×</button>
                      </div>
                    </div>`).join('')}
                </div>` : ''}
            </div>

            <!-- Clientes da rota -->
            ${(() => {
              const inat30 = getInativosRota(sm.clientes, 30);
              const inatFiltrados = getInativosRota(sm.clientes, S.rotaInativosDias);
              const modoInativos = S.rotaCliView === 'inativos';
              return `
            <div class="card" style="background:#FAF8F7;padding:15px">
              <div class="chead" style="margin-bottom:10px">
                <div>
                  <div class="ctitle">Clientes desta rota (${sm.clientes.length})</div>
                  <div class="csub">${sm.avisadosQtd} avisados neste ciclo · ${sm.clientesComWpp.length} com WhatsApp</div>
                </div>
                <button type="button" class="btn bp bsm" id="btnRotaAddClientes">+ Incluir clientes</button>
              </div>

              ${sm.clientes.length ? `
                <div class="fbar" style="justify-content:space-between;margin-bottom:10px">
                  <div class="subtabs" role="tablist" aria-label="Filtro de clientes da rota">
                    <button type="button" class="${!modoInativos ? 'on' : ''}" data-rota-cli-view="todos">Todos (${sm.clientes.length})</button>
                    <button type="button" class="${modoInativos ? 'on' : ''}" data-rota-cli-view="inativos">Inativos (${inat30.length})</button>
                  </div>
                  ${modoInativos ? `
                    <div class="subtabs" role="group" aria-label="Tempo sem comprar">
                      ${[[30, '+30d'], [60, '+60d'], [90, '+90d'], ['nunca', 'Nunca']].map(([val, lbl]) => `
                        <button type="button" class="${String(S.rotaInativosDias) === String(val) ? 'on' : ''}" data-rota-inat-dias="${val}">${lbl}</button>`).join('')}
                    </div>` : ''}
                </div>` : ''}

              ${!modoInativos && inat30.length > 0 ? `
                <div class="rota-inativo-banner">
                  <div><strong>${inat30.length} ${inat30.length === 1 ? 'cliente sem comprar' : 'clientes sem comprar'} há +30 dias</strong> nesta rota. Chame antes do caminhão sair para reforçar a carga!</div>
                  <button type="button" class="btn bs bsm" data-rota-cli-view="inativos">Ver inativos</button>
                </div>` : ''}

              <div style="max-height:460px;overflow-y:auto">
                ${modoInativos
                  ? (inatFiltrados.length ? inatFiltrados.map(({ cli: c, dias, info }) => {
                      const digits = onlyDigits(c.whatsapp || c.telefone || '').replace(/^55/, '');
                      const temWpp = digits.length >= 10;
                      const msgReat = buildRotaReativacaoText(sel, c.nome, dias);
                      const badgeTxt = dias === null ? 'Sem compra no painel' : `${dias} dias sem comprar`;
                      const badgeCls = dias === null ? 'b-n' : dias >= 60 ? 'b-r' : 'b-a';
                      return `
                        <div class="lrow" style="padding:9px 0">
                          <div style="min-width:0;flex:1">
                            <div style="font-weight:700">${esc(c.nome)} <span class="bdg ${badgeCls}">${esc(badgeTxt)}</span></div>
                            <div class="csub">
                              ${esc(c.rota_parada || c.cidade || 'Sem parada')}
                              ${info?.ultima_compra ? ` · Última: ${fmtDateBr(info.ultima_compra)} (${valorFinanceiro(info.valor_ultima)})` : ''}
                              ${temWpp ? ` · ${esc(c.whatsapp || c.telefone)}` : ' · Sem WhatsApp'}
                            </div>
                          </div>
                          <div class="fbar">
                            ${temWpp ? `<a class="btn bwa bsm" href="https://wa.me/55${esc(digits)}?text=${encodeURIComponent(msgReat)}" target="_blank" rel="noopener">Chamar WPP</a>` : ''}
                            <button type="button" class="btn bs bsm" data-rota-vender-cli="${c.id}">Vender</button>
                          </div>
                        </div>`;
                    }).join('') : '<div class="empty" style="padding:18px">Ótima notícia! Nenhum cliente inativo nessa faixa nesta rota.</div>')
                  : (sm.clientes.length ? sm.clientes.map((c) => {
                      const digits = onlyDigits(c.whatsapp || c.telefone || '').replace(/^55/, '');
                      const temWpp = digits.length >= 10;
                      const avisado = Boolean(sm.avisos[c.id]);
                      const dias = getDiasSemComprar(c.id);
                      const msgCli = buildRotaAvisoText(sel, c.nome);
                      return `
                        <div class="lrow" style="padding:9px 0">
                          <div style="min-width:0;flex:1">
                            <div style="font-weight:700">
                              ${esc(c.nome)}
                              ${avisado ? '<span class="bdg b-g">✓ Avisado</span>' : ''}
                              ${dias !== null && dias >= 30 ? `<span class="bdg ${dias >= 60 ? 'b-r' : 'b-a'}">${dias}d sem comprar</span>` : ''}
                            </div>
                            <div class="csub">${esc(c.cidade || 'Sem cidade')}${temWpp ? ' · ' + esc(c.whatsapp || c.telefone) : ' · Sem WhatsApp'}</div>
                            ${sm.paradas.length ? `
                              <div style="margin-top:5px">
                                <select class="inp inp-sm" style="max-width:210px;min-height:28px;font-size:13px" data-cli-parada="${c.id}">
                                  <option value="">Parada não definida</option>
                                  ${sm.paradas.map((p) => `<option value="${esc(p.nome)}" ${c.rota_parada === p.nome ? 'selected' : ''}>Parada: ${esc(p.nome)}</option>`).join('')}
                                </select>
                              </div>` : ''}
                          </div>
                          <div class="fbar">
                            ${temWpp ? `<a class="btn ${avisado ? 'bs' : 'bwa'} bsm" data-rota-wpp-one="${c.id}" href="https://wa.me/55${esc(digits)}?text=${encodeURIComponent(msgCli)}" target="_blank" rel="noopener">${avisado ? 'WPP ✓' : 'Avisar'}</a>` : ''}
                            <button type="button" class="btn bs bsm" data-rota-vender-cli="${c.id}">Vender</button>
                            <button type="button" class="btn bs bsm" data-rota-rm-cli="${c.id}" title="Tirar desta rota">×</button>
                          </div>
                        </div>`;
                    }).join('') : '<div class="empty" style="padding:18px">Nenhum cliente vinculado a esta rota ainda. Clique em <strong>+ Incluir clientes</strong> para puxar automaticamente pelas cidades das paradas!</div>')}
              </div>
            </div>`;
            })()}
          </div>
        </div>` : ''}

      ${renderManutencao()}
    `;
  }

  function renderWpp() {
    const vendasHoje = S.vendas.filter((v) => isToday(v.fechada_em));
    const totalHoje = vendasHoje.reduce((s, v) => s + Number(v.total || 0), 0);
    const totalAberto = centavos((S.vendasReceber || []).reduce((s, v) => s + vendaRestante(v), 0));
    const zerados = S.produtos.filter((p) => Number(p.estoque) === 0).length;

    const resumoTxt = [
      `*CN VARIEDADES · RESUMO DO DIA (${diaDaLoja.format()})*`,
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
  // Subtítulo da aba Produtos: conta os produtos que de fato foram carregados (nunca um número fixo)
  function subtituloProdutos() {
    const n = Array.isArray(S.produtos) ? S.produtos.length : 0;
    if (S.loading) return 'Carregando produtos...';
    if (!n) return 'Nenhum produto cadastrado ainda';
    return `${fmtInt(n)} ${n === 1 ? 'produto cadastrado' : 'produtos cadastrados'}`;
  }

  const NAV_ITEMS = [
    { id: 'dash', label: 'Início', title: 'Início', sub: 'Resumo em tempo real da operação' },
    { id: 'pdv', label: 'Vender', title: 'Vender', sub: 'Preencha o cliente, lance os produtos e finalize em segundos' },
    { id: 'clientes', label: 'Clientes', title: 'Clientes e Crédito', sub: 'Área completa do cliente, compras, bancos e cadastro CPF/CNPJ' },
    { id: 'produtos', label: 'Produtos', title: 'Produtos e Estoque', sub: () => subtituloProdutos() },
    { id: 'fin', label: 'Financeiro', title: 'Financeiro da Empresa', sub: 'Caixa do dia, contas a receber, contas a pagar, cheques e Pix' },
    { id: 'fornecedores', label: 'Fornecedores', title: 'Fornecedores e Compras', sub: 'Cadastro de fornecedores, entradas de mercadoria e baixas' },
    { id: 'rotas', label: 'Rotas', title: 'Rotas e Caminhão', sub: 'Paradas, clientes da rota, aviso de que o caminhão saiu e mensagens no WhatsApp' },
    { id: 'wpp', label: 'WhatsApp', title: 'WhatsApp e Automações', sub: 'Resumo diário das 18h e avisos automáticos' },
    { id: 'equipe', label: 'Equipe', title: 'Equipe e metas', sub: 'Desempenho diário e acesso da equipe' },
  ];

  const MOBILE_TABS = ['dash', 'pdv', 'clientes', 'fin'];

  // Gavetas do menu: sub-telas de cada seção. "attr" é o mesmo atributo que os cliques já usam.
  function gavetaDe(tab) {
    if (tab === 'fin') {
      const empresa = empresaReceberAtiva();
      return {
        titulo: 'Financeiro', attr: 'data-fin-sub', atual: S.finSubTab,
        itens: [
          ['caixa', 'Caixa do dia', ICONS.caixa],
          ['receber', 'A receber', ICONS.receber, (S.vendasReceber || []).filter((v) => !empresa || v.empresa_id === empresa).length],
          ['pagar', 'Contas a pagar', ICONS.conta, S.contasPagar.filter((c) => c.status !== 'Paga').length],
          ['cheques', 'Cheques', ICONS.dinheiro, S.cheques.filter((c) => c.status === 'Em caixa').length],
          ...(isDono() ? [['pix_dia', 'Pix do dia', ICONS.pix, S.pixDoDia.length]] : []),
          ['vendas', 'Vendas e bancos', ICONS.banco],
          ['integracoes', 'Integrações', ICONS.integracao],
        ],
      };
    }
    if (tab === 'produtos') {
      return {
        titulo: 'Produtos', attr: 'data-prod-f', atual: S.prodFilter,
        itens: [
          ['TODOS', 'Todos os produtos', ICONS.grade, S.produtos.length],
          ['CONFERIR', 'A conferir', ICONS.conferir, produtosAConferir()],
          ['MAIS_VENDIDOS', 'Mais vendidos', ICONS.trofeu],
          ['BAIXO', 'Repor estoque', ICONS.repor, S.produtos.filter((p) => Number(p.estoque) <= Number(p.estoque_minimo || 5)).length],
        ],
      };
    }
    if (tab === 'fornecedores') {
      return {
        titulo: 'Fornecedores', attr: 'data-forn-sub', atual: S.fornSubTab,
        itens: [
          ['lista', 'Cadastro e contas', ICONS.cadastro, S.fornecedores.length],
          ['entrada', 'Entrada de mercadoria', ICONS.entrada],
        ],
      };
    }
    return null;
  }

  function produtosAConferir() {
    return S.produtos.filter((p) => (p.conferir_obs || '').trim().length > 0).length;
  }

  function avisoMenu(id) {
    if (id === 'pdv') return S.pdvCart.length;
    if (id === 'produtos') return produtosAConferir();
    if (id === 'rotas') return S.rotas.filter((r) => calcRotaMetrics(r).statusEfetivo === 'liberado').length;
    if (id === 'equipe') return isDono() ? S.equipe.filter((u) => !u.ativo).length : 0;
    return 0;
  }

  // No celular a gaveta abre como folha, tocando no título da tela
  function abrirGavetaMobile() {
    const g = gavetaDe(S.tab);
    if (!g) return;
    openModal(`
      <div class="sheet-grab" aria-hidden="true"></div>
      <h2 class="ctitle sheet-titulo">${g.titulo}</h2>
      <div class="ios-list">
        ${g.itens.map(([id, label, icone, qtd]) => `
          <button type="button" class="ios-cell ${g.atual === id ? 'on' : ''}" data-sheet-sub="${id}" ${g.atual === id ? 'aria-current="page"' : ''}>
            <span class="nicon">${icone}</span>
            <span class="ios-cell-label">${label}</span>
            ${qtd ? `<span class="gav-qtd">${fmtInt(qtd)}</span>` : ''}
          </button>`).join('')}
      </div>
      <button type="button" class="btn bs bblock" data-close-modal>Fechar</button>`);
    $('#modalBox').classList.add('mbox-sheet');
  }

  function abrirMenuMais() {
    const extras = NAV_ITEMS.filter((n) => !MOBILE_TABS.includes(n.id) && canOpenTab(n.id));
    openModal(`
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="sheet-perfil">
        <span class="avatar avatar-lg">${esc(iniciais(S.perfil?.nome))}</span>
        <div>
          <strong>${esc(S.perfil?.nome || 'Usuário')}</strong>
          <div class="csub">${esc(S.session?.user?.email || '')} · ${esc(S.perfil?.papel || 'equipe')}</div>
        </div>
      </div>
      <div class="ios-group-label">Empresa</div>
      <label class="sel-wrap sel-wrap-block">${ICONS.store}<select class="sel" id="selEmpresaSheet" aria-label="Empresa">
        <option value="ALL" ${S.empresaFilter === 'ALL' ? 'selected' : ''}>Todas as empresas (${S.empresas.length})</option>
        ${S.empresas.map((e) => `<option value="${e.id}" ${S.empresaFilter === e.id ? 'selected' : ''}>${esc(e.nome_fantasia)}</option>`).join('')}
      </select></label>
      <div class="ios-group-label">Seções</div>
      <div class="ios-list">
        ${extras.map((n) => `
          <button type="button" class="ios-cell ${S.tab === n.id ? 'on' : ''}" data-sheet-go="${n.id}">
            <span class="nicon t-${n.id}">${ICONS[n.id]}</span>
            <span class="ios-cell-label">${esc(n.label)}</span>
            ${avisoMenu(n.id) ? `<span class="gav-qtd">${avisoMenu(n.id)}</span>` : ''}
            <span class="ios-cell-chev">${ICONS.chev}</span>
          </button>`).join('')}
      </div>
      <div class="ios-list">
        <button type="button" class="ios-cell ios-cell-danger" data-sheet-logout>
          <span class="nicon t-sair">${ICONS.logout}</span>
          <span class="ios-cell-label">Sair da conta</span>
        </button>
      </div>
      <button type="button" class="btn bs bblock" data-close-modal>Fechar</button>`);
    $('#modalBox').classList.add('mbox-sheet');
    $('#selEmpresaSheet')?.addEventListener('change', (e) => {
      S.empresaFilter = e.target.value;
      S.prodVendidos = {};
      closeModal();
      render();
      if (S.tab === 'dash') {
        void carregarDashMaisVendidos();
        if (isDono()) void carregarDashMargem();
      }
      if (S.tab === 'produtos') void carregarMaisVendidos();
      if (S.tab === 'fin' && S.finSubTab === 'vendas') void carregarVendasFinanceiro();
    });
  }

  function canOpenTab(id) {
    if (!isGestao()) return id === 'pdv';
    if (['dash', 'pdv'].includes(id)) return true;
    if (id === 'wpp') return isDono();
    return isGestao();
  }

  function renderApp() {
    if (!S.loading && !S.perfil?.ativo) {
      return `<div class="auth-wrap"><div class="auth-card">
        <h1>Aguardando liberação</h1>
        <p>O dono libera o cadastro em Equipe.</p>
        <div class="fbar"><button type="button" class="btn bp" id="btnSync">Verificar acesso</button>
          <button type="button" class="btn bs" id="btnLogout">Sair</button></div>
      </div></div>`;
    }
    if (!S.loading && !canOpenTab(S.tab)) S.tab = isGestao() ? 'dash' : 'pdv';
    const cur = NAV_ITEMS.find((n) => n.id === S.tab) || NAV_ITEMS[0];
    let viewHtml = '';
    if (S.loading) {
      viewHtml = '<div class="card" style="text-align:center;padding:40px"><div class="boot-spinner" style="margin:0 auto 10px"></div>Carregando dados do banco...</div>';
    } else if (!isGestao()) {
      viewHtml = renderPdv();
    } else if (S.tab === 'dash') viewHtml = renderDash();
    else if (S.tab === 'pdv') viewHtml = renderPdv();
    else if (S.tab === 'clientes') viewHtml = renderClientes();
    else if (S.tab === 'produtos') viewHtml = renderProdutos();
    else if (S.tab === 'fin') viewHtml = renderFin();
    else if (S.tab === 'fornecedores') viewHtml = renderFornecedoresPage();
    else if (S.tab === 'rotas') viewHtml = renderRotas();
    else if (S.tab === 'wpp') viewHtml = renderWpp();
    else if (S.tab === 'equipe') viewHtml = renderEquipe();

    if (!S.loading && !isGestao()) {
      return `
        <div class="shell shell-vendedor">
          <div class="main">
            <header class="tbar">
              <div style="display:flex;align-items:center;gap:10px">
                <img src="${LOGO_URL}" alt="CN Variedades" style="height:28px;object-fit:contain" />
                <div>
                  <h1>Venda rápida</h1>
                  <div class="sub">${esc(S.perfil?.nome || 'Vendedor')} · somente suas vendas</div>
                </div>
              </div>
              <div class="tact">
                <button type="button" class="icon-btn" id="btnSync" title="Atualizar" aria-label="Atualizar">${ICONS.sync}</button>
                <button type="button" class="btn bs" id="btnLogout">${ICONS.logout}Sair</button>
              </div>
            </header>

            <header class="ios-top">
              <div class="ios-title">
                ${S.tab === 'pdv' && S.pdvStep === 'pagar'
                  ? `<button type="button" class="icon-btn pdv-back-top" id="btnVoltarPedidoTop" aria-label="Voltar para Pedido" title="Voltar para Pedido">${ICONS.back}</button>`
                  : ''}
                <img src="${LOGO_URL}" alt="CN" class="ios-logo" />
                <h1>Venda rápida</h1>
              </div>
              <div class="ios-actions">
                <button type="button" class="icon-btn" id="btnSyncMob" aria-label="Atualizar">${ICONS.sync}</button>
                <button type="button" class="icon-btn" id="btnLogoutMob" aria-label="Sair da conta">${ICONS.logout}</button>
              </div>
            </header>

            <main class="cont">${viewHtml}</main>
          </div>
        </div>`;
    }

    const empOptions = `
      <option value="ALL" ${S.empresaFilter === 'ALL' ? 'selected' : ''}>Todas as empresas (${S.empresas.length})</option>
      ${S.empresas
        .map(
          (e) =>
            `<option value="${e.id}" ${S.empresaFilter === e.id ? 'selected' : ''}>${esc(e.nome_fantasia)}</option>`
        )
        .join('')}`;

    const gaveta = S.loading ? null : gavetaDe(S.tab);
    const subAtual = gaveta?.itens.find((x) => x[0] === gaveta.atual);
    const titulo = subAtual ? subAtual[1] : cur.title;
    const comOlho = ['fin', 'fornecedores'].includes(S.tab);
    const semSub = Boolean(gaveta) || ['dash', 'pdv'].includes(S.tab);

    return `
      <div class="shell ${gaveta ? 'tem-gaveta' : ''} ${gaveta && S.gavetaFechada ? 'gaveta-fechada' : ''}">
        <aside class="trilho">
          <div class="trilho-logo"><img src="${LOGO_URL}" alt="CN Variedades" /></div>
          <nav class="trilho-nav" aria-label="Menu principal">
            ${NAV_ITEMS.filter((n) => canOpenTab(n.id)).map((n) => {
              const aviso = avisoMenu(n.id);
              return `
              <button type="button" class="tri ${S.tab === n.id ? 'on' : ''}" data-go-tab="${n.id}" ${S.tab === n.id ? 'aria-current="page"' : ''}>
                ${S.tab === n.id ? ICONS_ON[n.id] : ICONS[n.id]}
                <span>${n.label}</span>
                ${aviso ? `<b class="tri-aviso">${aviso}</b>` : ''}
              </button>`;
            }).join('')}
          </nav>
          <div class="trilho-pe" title="${esc(S.session?.user?.email || '')}">
            <span class="avatar">${esc(iniciais(S.perfil?.nome))}</span>
            <span class="trilho-nome">${esc((S.perfil?.nome || 'Usuário').split(' ')[0])}</span>
            <button type="button" class="trilho-sair" id="btnLogout" title="Sair da conta" aria-label="Sair da conta">${ICONS.logout}<span>Sair</span></button>
          </div>
        </aside>

        ${gaveta ? `
        <aside class="gaveta" aria-label="Telas de ${gaveta.titulo}">
          <div class="gaveta-topo">
            <h2>${gaveta.titulo}</h2>
            <button type="button" class="gaveta-btn" id="btnFecharGaveta" title="Recolher gaveta" aria-label="Recolher gaveta">${ICONS.gaveta}</button>
          </div>
          ${gaveta.itens.map(([id, label, icone, qtd]) => `
            <button type="button" class="gav ${gaveta.atual === id ? 'on' : ''}" ${gaveta.attr}="${id}" ${gaveta.atual === id ? 'aria-current="page"' : ''}>
              ${icone}<span>${label}</span>${qtd ? `<b class="gav-qtd">${fmtInt(qtd)}</b>` : ''}
            </button>`).join('')}
        </aside>` : ''}

        <div class="main">
          <!-- Computador -->
          <header class="tbar">
            <div class="tbar-titulo">
              ${gaveta && S.gavetaFechada ? `<button type="button" class="icon-btn" id="btnAbrirGaveta" title="Abrir gaveta de ${gaveta.titulo}" aria-label="Abrir gaveta de ${gaveta.titulo}">${ICONS.gaveta}</button>` : ''}
              <div>
                <h1>${titulo}</h1>
                ${semSub ? '' : `<div class="sub">${typeof cur.sub === 'function' ? cur.sub() : cur.sub}</div>`}
              </div>
            </div>
            <div class="tact">
              <label class="sel-wrap" title="Filtrar por empresa">${ICONS.store}<select class="sel" id="selEmpresa" aria-label="Empresa">${empOptions}</select></label>
              ${comOlho ? renderOlhoTopo() : ''}
              <button type="button" class="icon-btn" id="btnSync" title="Atualizar dados" aria-label="Atualizar dados">${ICONS.sync}</button>
              ${S.tab === 'fin'
                ? `<button type="button" class="btn bp" id="btnFinQuickCp">${ICONS.plus}Conta a pagar</button>`
                : S.tab === 'pdv' ? '' : `<button type="button" class="btn bp" data-go-tab="pdv">${ICONS.plus}Nova venda</button>`}
            </div>
          </header>

          <!-- Celular -->
          <header class="ios-top">
            <div class="ios-title">
              ${S.tab === 'pdv' && S.pdvStep === 'pagar'
                ? `<button type="button" class="icon-btn pdv-back-top" id="btnVoltarPedidoTop" aria-label="Voltar para Pedido" title="Voltar para Pedido">${ICONS.back}</button>`
                : ''}
              ${gaveta ? `
              <button type="button" class="titulo-gaveta" id="btnGavetaMob" aria-haspopup="dialog" aria-label="${gaveta.titulo}: ${titulo}. Trocar de tela">
                <small>${gaveta.titulo}</small>
                <span>${titulo}${ICONS.desce}</span>
              </button>` : `
              <img src="${LOGO_URL}" alt="CN" class="ios-logo" />
              <h1>${cur.label}</h1>`}
            </div>
            <div class="ios-actions">
              ${comOlho ? renderOlhoTopo() : ''}
              <button type="button" class="icon-btn" id="btnSyncMob" aria-label="Atualizar">${ICONS.sync}</button>
              <button type="button" class="avatar avatar-btn" id="btnContaMob" aria-label="Conta e mais opções">${esc(iniciais(S.perfil?.nome))}</button>
            </div>
          </header>

          <main class="cont">${viewHtml}</main>
        </div>

        <!-- Mobile iOS Bottom Tab Bar -->
        <nav class="ios-tabs" aria-label="Navegação principal">
          ${MOBILE_TABS.filter((id) => canOpenTab(id))
            .map((id) => {
              const item = NAV_ITEMS.find((n) => n.id === id);
              return `
                <button type="button" class="itab ${S.tab === id ? 'on' : ''}" data-go-tab="${id}" ${S.tab === id ? 'aria-current="page"' : ''}>
                  ${S.tab === id ? ICONS_ON[id] : ICONS[id]}
                  <span>${item.label}</span>
                </button>`;
            })
            .join('')}
          <button type="button" class="itab ${MOBILE_TABS.includes(S.tab) ? '' : 'on'}" id="btnMaisMob">
            ${ICONS.more}
            <span>Menu</span>
          </button>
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
    salvarPedidoLocalPdv();
    document.querySelectorAll('.subtabs').forEach((barra) => {
      const ativo = barra.querySelector('.on');
      if (ativo && barra.scrollWidth > barra.clientWidth) {
        barra.scrollLeft = Math.max(0, ativo.offsetLeft - barra.offsetLeft - barra.clientWidth / 2 + ativo.clientWidth / 2);
      }
    });

    if (focusInfo && focusInfo.id) {
      const el = document.getElementById(focusInfo.id);
      if (el) {
        el.focus();
        if (typeof el.setSelectionRange === 'function' && typeof focusInfo.pos === 'number') {
          el.setSelectionRange(focusInfo.pos, focusInfo.pos);
        }
      }
    } else if (S.pdvWantFocus && S.tab === 'pdv' && S.pdvStep === 'itens') {
      $('#pdvSearch')?.focus();
    }
    S.pdvWantFocus = false;
  }

  function tirarConviteDoEndereco() {
    S.conviteCodigo = '';
    try {
      const url = new URL(location.href);
      url.searchParams.delete('convite');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (err) { /* segue: o convite só fica no endereço */ }
  }

  function bindAuthEvents() {
    $('#btnJaTenhoAcesso')?.addEventListener('click', () => {
      S.authModo = 'login';
      S.authMsg = null;
      render();
    });
    $('#btnVoltarConvite')?.addEventListener('click', () => {
      S.authModo = 'convite';
      S.authMsg = null;
      render();
    });
    $('#frmConvite')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const campos = ['cvNome', 'cvEmail', 'cvSenha', 'cvSenha2'];
      // Mostra o aviso sem apagar o que a pessoa já preencheu
      const avisar = (text) => {
        const valores = campos.map((id) => $(`#${id}`)?.value || '');
        S.authMsg = { kind: 'err', text };
        render();
        campos.forEach((id, i) => { if ($(`#${id}`)) $(`#${id}`).value = valores[i]; });
      };
      const nome = $('#cvNome').value.trim();
      const email = $('#cvEmail').value.trim().toLowerCase();
      const senha = $('#cvSenha').value;
      if (!nome) return avisar('Preencha o seu nome.');
      if (senha.length < 8) return avisar('A senha precisa ter 8 caracteres ou mais.');
      if (senha !== $('#cvSenha2').value) return avisar('As duas senhas não estão iguais. Digite de novo.');
      const btn = $('#btnConviteSubmit');
      btn.disabled = true;
      btn.textContent = 'Aguarde...';
      try {
        const { error } = await sb.functions.invoke('solicitar-acesso-cn', {
          body: { convite: S.conviteCodigo, nome, email, senha },
        });
        if (error) {
          const detalhe = await error.context?.json?.().catch(() => null);
          throw new Error(detalhe?.erro || 'Não foi possível concluir o cadastro. Fale com o dono.');
        }
      } catch (err) {
        return avisar(err.message || 'Não foi possível concluir o cadastro. Fale com o dono.');
      }
      // Acesso criado: tira o convite do endereço e entra (a pessoa cai em "Aguardando liberação")
      tirarConviteDoEndereco();
      S.authModo = 'login';
      S.authMsg = null;
      const { error: erroEntrar } = await sb.auth.signInWithPassword({ email, password: senha });
      if (erroEntrar) {
        S.authMsg = { kind: 'ok', text: 'Acesso criado! Entre com o seu e-mail e a sua senha.' };
        render();
      }
    });
    $('#frmAuth')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnAuthSubmit');
      btn.disabled = true;
      btn.textContent = 'Aguarde...';
      S.authMsg = null;

      const email = $('#auEmail').value.trim();
      const password = $('#auPass').value;
      try {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } catch (err) {
        let msg = err.message || 'Erro na autenticação.';
        if (msg.includes('Invalid login')) msg = 'E-mail ou senha incorretos.';
        else if (msg.includes('Email not confirmed')) msg = 'Confirme o link enviado no seu e-mail antes de entrar.';
        S.authMsg = { kind: 'err', text: msg };
        render();
      }
    });
  }

  function goTab(id) {
    if (!canOpenTab(id)) return;
    if (S.tab !== id) S.mostrarValores = false;
    const mudou = S.tab !== id;
    S.tab = id;
    if (S.tab !== 'clientes') S.selectedClientId = null;
    if (S.tab === 'pdv' && S.pdvStep !== 'pagar') S.pdvWantFocus = true;
    render();
    if (mudou) window.scrollTo(0, 0);
    if (S.tab === 'dash') {
      void carregarDashMaisVendidos();
      if (isDono()) void carregarDashMargem();
    }
    if (S.tab === 'pdv' && isGestao() && !Object.keys(S.prodVendidos || {}).length) void carregarMaisVendidos();
    if (S.tab === 'produtos' && S.prodFilter === 'MAIS_VENDIDOS') void carregarMaisVendidos();
    if (S.tab === 'fin' && S.finSubTab === 'vendas') void carregarVendasFinanceiro();
    if (S.tab === 'fin' && S.finSubTab === 'caixa') void carregarCaixaDia();
    if (S.tab === 'equipe' && isDono()) void carregarConviteEquipe();
  }

  function bindAppEvents() {
    document.querySelectorAll('[data-go-tab]').forEach((el) => {
      el.addEventListener('click', () => goTab(el.dataset.goTab));
    });
    $('#btnMaisMob')?.addEventListener('click', abrirMenuMais);
    $('#btnContaMob')?.addEventListener('click', abrirMenuMais);
    $('#btnMostrarValores')?.addEventListener('click', () => {
      S.mostrarValores = !S.mostrarValores;
      render({ id: 'btnMostrarValores' });
    });
    document.querySelectorAll('[data-mostrar-valores]').forEach((b) => {
      b.addEventListener('click', () => {
        S.mostrarValores = !S.mostrarValores;
        render();
      });
    });
    const trocarGaveta = (fechada) => {
      S.gavetaFechada = fechada;
      try { localStorage.setItem('cn-gaveta-fechada', fechada ? '1' : '0'); } catch { /* sem armazenamento: vale só agora */ }
      render({ id: fechada ? 'btnAbrirGaveta' : 'btnFecharGaveta' });
    };
    $('#btnFecharGaveta')?.addEventListener('click', () => trocarGaveta(true));
    $('#btnAbrirGaveta')?.addEventListener('click', () => trocarGaveta(false));
    $('#btnGavetaMob')?.addEventListener('click', abrirGavetaMobile);
    document.querySelectorAll('[data-ir]').forEach((b) => {
      b.addEventListener('click', () => {
        const [tab, sub, prazo] = b.dataset.ir.split(':');
        if (tab === 'fin') S.finSubTab = sub;
        if (tab === 'produtos') S.prodFilter = sub;
        if (prazo) S.finPrazo = prazo;
        goTab(tab);
      });
    });

    $('#selEmpresa')?.addEventListener('change', (e) => {
      S.empresaFilter = e.target.value;
      S.prodVendidos = {};
      render();
      if (S.tab === 'dash') {
        void carregarDashMaisVendidos();
        if (isDono()) void carregarDashMargem();
      }
      if (S.tab === 'produtos') void carregarMaisVendidos();
      if (S.tab === 'fin' && S.finSubTab === 'vendas') void carregarVendasFinanceiro();
    });

    const doSync = () => {
      toast('Sincronizando com o banco...');
      loadAllData();
    };
    $('#btnSync')?.addEventListener('click', doSync);
    $('#btnSyncMob')?.addEventListener('click', doSync);

    const doLogout = async () => {
      pdvLocalPronto = false;
      apagarPedidoLocalPdv();
      await sb.auth.signOut();
      toast('Você saiu da conta.');
    };
    $('#btnLogout')?.addEventListener('click', doLogout);
    $('#btnLogoutMob')?.addEventListener('click', doLogout);
    $('#btnNovoUsuario')?.addEventListener('click', abrirCadastroUsuario);
    bindConviteEquipe();
    document.querySelectorAll('[data-aprovar-usuario]').forEach((b) => {
      b.addEventListener('click', async () => {
        const u = S.equipe.find((x) => x.id === b.dataset.aprovarUsuario);
        if (!u) return;
        b.disabled = true;
        b.textContent = 'Aprovando...';
        const { error } = await sb.rpc('definir_perfil_cn', {
          p_id: u.id,
          p_papel: b.closest('.lrow')?.querySelector('select')?.value || u.papel,
          p_ativo: true,
          p_meta: Number(u.meta_diaria || 0),
        });
        if (error) {
          toast(`Erro ao aprovar: ${error.message}`);
          b.disabled = false;
          b.textContent = 'Aprovar acesso';
        } else {
          toast(`Acesso de ${u.nome} aprovado!`);
          await loadAllData({ silencioso: true });
        }
      });
    });
    document.querySelectorAll('[data-editar-perfil]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!isDono()) return;
        const btn = form.querySelector('button');
        btn.disabled = true;
        const { error } = await sb.rpc('definir_perfil_cn', {
          p_id: form.dataset.editarPerfil,
          p_papel: form.elements.papel.value,
          p_ativo: form.elements.ativo.checked,
          p_meta: Number(form.elements.meta.value),
        });
        if (error) {
          toast(`Não foi possível salvar o perfil. ${error.message}`);
          btn.disabled = false;
          return;
        }
        toast('Perfil e meta salvos.');
        await loadAllData({ silencioso: true });
      });
    });

    // Dashboard shortcuts
    document.querySelectorAll('[data-dash-margem-dias]').forEach((b) => {
      b.addEventListener('click', () => {
        S.dashMargemDias = Number(b.dataset.dashMargemDias);
        void carregarDashMargem();
      });
    });
    document.querySelectorAll('[data-dash-top-dias]').forEach((b) => {
      b.addEventListener('click', () => {
        S.dashMaisVendidosDias = Number(b.dataset.dashTopDias);
        void carregarDashMaisVendidos();
      });
    });
    document.querySelectorAll('[data-open-rota-dash]').forEach((b) => {
      b.addEventListener('click', () => {
        S.selectedRotaId = b.dataset.openRotaDash;
        goTab('rotas');
      });
    });
    // Cartão "Contas vencidas" (Início)
    document.querySelectorAll('[data-venc-filtro]').forEach((b) => {
      b.addEventListener('click', () => {
        S.vencFiltro = b.dataset.vencFiltro;
        S.vencLimite = VENC_PAGINA;
        if (S.vencFiltro === 'periodo' && !S.vencDe && !S.vencAte) {
          S.vencAte = addDaysIso(0);
          S.vencDe = addDaysIso(-30);
        }
        render();
        $(`[data-venc-filtro="${S.vencFiltro}"]`)?.focus();
      });
    });
    ['vencDe', 'vencAte'].forEach((id) => {
      $('#' + id)?.addEventListener('change', (e) => {
        if (id === 'vencDe') S.vencDe = e.target.value;
        else S.vencAte = e.target.value;
        S.vencLimite = VENC_PAGINA;
        render({ id });
      });
    });
    $('#btnVencVerMais')?.addEventListener('click', () => {
      S.vencLimite = (Number(S.vencLimite) || VENC_PAGINA) + VENC_PAGINA;
      render({ id: 'btnVencVerMais' });
    });
    $('#btnVencVerReceber')?.addEventListener('click', () => {
      S.finSubTab = 'receber';
      S.finPrazo = 'vencidos';
      goTab('fin');
    });
    document.querySelectorAll('[data-venc-sem-wpp]').forEach((b) => {
      b.addEventListener('click', () => toast('Cliente sem WhatsApp cadastrado'));
    });
    document.querySelectorAll('[data-venc-adiar]').forEach((b) => {
      b.addEventListener('click', () => openAdiarVencimentoModal(b.dataset.vencAdiar));
    });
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

    // Receipt & Cancel Sale modals
    document.querySelectorAll('[data-receipt]').forEach((b) => {
      b.addEventListener('click', () => openReceiptModal(b.dataset.receipt));
    });
    document.querySelectorAll('[data-cancel-venda]').forEach((b) => {
      b.addEventListener('click', () => {
        const vid = b.dataset.cancelVenda;
        const venda =
          S.vendas.find((v) => v.id === vid) ||
          S.vendasReceber.find((v) => v.id === vid) ||
          S.finCaixa.dados?.vendas?.find((v) => v.id === vid);
        if (venda) openCancelarVendaModal(venda);
      });
    });

    // PDV bindings
    $('#btnSalvarRascunho')?.addEventListener('click', salvarRascunhoPdv);
    $('#btnSalvarRascunhoTop')?.addEventListener('click', salvarRascunhoPdv);
    $('#btnVerRascunhos')?.addEventListener('click', () => abrirRascunhosPdv());
    $('#btnCancelarEdicaoRascunho')?.addEventListener('click', () => {
      resetPdvPedido();
      S.pdvClientId = '';
      toast('Pedido limpo para começar uma venda nova.');
      render({ id: 'pdvCliSearch', pos: 0 });
    });
    const voltarParaPedido = () => {
      S.pdvStep = 'itens';
      render();
      window.scrollTo(0, 0);
    };
    $('#btnVoltarPedidoTop')?.addEventListener('click', voltarParaPedido);
    $('#btnVoltarPedidoPay')?.addEventListener('click', voltarParaPedido);
    $('#btnStepItens')?.addEventListener('click', voltarParaPedido);
    $('#btnStepPagar')?.addEventListener('click', () => {
      if (!S.pdvCart.length) return;
      S.pdvStep = 'pagar';
      S.pdvQuery = '';
      S.pdvPick = 0;
      render();
    });
    $('#btnLimparCarrinho')?.addEventListener('click', () => {
      S.pdvCart = [];
      S.pdvLast = null;
      S.pdvOverrideBy = '';
      toast('Itens do pedido limpos.');
      render({ id: 'pdvSearch', pos: 0 });
    });
    $('#btnClearPdvSearch')?.addEventListener('click', () => {
      S.pdvQuery = '';
      S.pdvPick = 0;
      render({ id: 'pdvSearch', pos: 0 });
    });
    $('#btnTogglePdvShelf')?.addEventListener('click', () => {
      S.pdvCatalogOpen = !S.pdvCatalogOpen;
      render();
    });
    document.querySelectorAll('[data-pdv-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        S.pdvCatQuick = b.dataset.pdvCat;
        render();
      });
    });
    document.querySelectorAll('[data-pdv-emp]').forEach((b) => {
      b.addEventListener('click', () => {
        if (S.pdvEmpresaId === b.dataset.pdvEmp) return;
        S.pdvEmpresaId = b.dataset.pdvEmp;
        S.pdvOverrideBy = '';
        S.pdvForma = '';
        render();
      });
    });
    const bindPdvHits = (root = document) => {
      root.querySelectorAll('[data-pdv-hit]').forEach((el) => {
        el.addEventListener('click', () => {
          const quick = parseQuickAdd(S.pdvQuery);
          if (quick) addToCart(el.dataset.pdvHit, quick.qty);
          else openAddQtyModal(el.dataset.pdvHit);
        });
      });
    };

    const paintPdvDrawer = () => {
      const box = $('#pdvDrawer');
      if (!box) return;
      const q = S.pdvQuery.trim();
      box.style.display = q ? 'flex' : 'none';
      box.innerHTML = q ? renderPdvSuggestHtml() : '';
      if (q) bindPdvHits(box);
      box.querySelector('.pdv-hit.on')?.scrollIntoView({ block: 'nearest' });
    };

    const bindPdvCliItems = (root = document) => {
      root.querySelectorAll('[data-pick-pdv-cli]').forEach((b) => {
        b.addEventListener('click', () => {
          const mudou = S.pdvClientId !== b.dataset.pickPdvCli;
          S.pdvClientId = b.dataset.pickPdvCli;
          S.pdvCliNomeLivre = '';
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
          if (mudou) carregarPrecosCliente(true);
          render(S.pdvStep === 'itens' ? { id: 'pdvSearch', pos: 0 } : null);
        });
      });
      root.querySelector('#btnPickCliAvulso')?.addEventListener('click', () => {
        const txt = S.pdvCliQuery.trim();
        if (!txt) return;
        S.pdvClientId = '';
        S.pdvCliNomeLivre = txt;
        S.pdvCliQuery = '';
        S.pdvCliOpen = false;
        S.pdvPrecosCliente = {};
        render(S.pdvStep === 'itens' ? { id: 'pdvSearch', pos: 0 } : null);
      });
    };

    $('#pdvSearch')?.addEventListener('input', (e) => {
      S.pdvQuery = e.target.value;
      S.pdvPick = 0;
      paintPdvDrawer();
    });
    $('#pdvSearch')?.addEventListener('keydown', (e) => {
      const quick = parseQuickAdd(S.pdvQuery);
      const term = (quick ? quick.rest : S.pdvQuery).trim();
      const hits = term ? rankProdutos(term, 8) : [];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!hits.length) return;
        e.preventDefault();
        const cur = S.pdvPick >= 0 && S.pdvPick < hits.length ? S.pdvPick : 0;
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        S.pdvPick = (cur + dir + hits.length) % hits.length;
        paintPdvDrawer();
        return;
      }
      if (e.key === 'Escape') {
        if (!S.pdvQuery) return;
        e.preventDefault();
        e.stopPropagation();
        S.pdvQuery = '';
        S.pdvPick = 0;
        e.target.value = '';
        paintPdvDrawer();
        return;
      }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (!term) return;
      const prod = hits[S.pdvPick] || hits[0];
      if (!prod) {
        toast('Não achei esse produto. Tente outro nome ou o código.');
        return;
      }
      if (quick) addToCart(prod.codigo, quick.qty);
      else openAddQtyModal(prod.codigo);
    });
    bindPdvHits(document);
    bindPdvCliItems(document);
    $('#pdvCliSearch')?.addEventListener('focus', () => {
      S.pdvCliOpen = true;
      const box = $('#pdvCliBox');
      const res = $('#pdvCliResults');
      if (box) box.style.display = 'block';
      if (res) {
        res.innerHTML = renderPdvCliResultsHtml();
        bindPdvCliItems(res);
      }
    });
    $('#pdvCliSearch')?.addEventListener('input', (e) => {
      S.pdvCliQuery = e.target.value;
      S.pdvCliOpen = true;
      const boxWrap = $('#pdvCliBox');
      if (boxWrap) boxWrap.style.display = 'block';
      const box = $('#pdvCliResults');
      if (box) {
        box.innerHTML = renderPdvCliResultsHtml();
        bindPdvCliItems(box);
      }
    });
    $('#pdvCliSearch')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const firstCli = document.querySelector('#pdvCliResults [data-pick-pdv-cli]');
      if (firstCli) firstCli.click();
      else document.querySelector('#btnPickCliAvulso')?.click();
    });
    $('#btnLimparPdvCli')?.addEventListener('click', () => {
      S.pdvClientId = '';
      S.pdvCliNomeLivre = '';
      S.pdvCliQuery = '';
      S.pdvCliOpen = true;
      S.pdvPrecosCliente = {};
      S.pdvOverrideBy = '';
      render({ id: 'pdvCliSearch', pos: 0 });
    });
    $('#btnPdvRepetirUltima')?.addEventListener('click', (e) => {
      const v = S.vendas.find((x) => x.id === e.currentTarget.dataset.ultimaVenda);
      if (v) void repetirUltimaCompraPdv(v);
    });
    $('#btnUndoLast')?.addEventListener('click', undoLastAdd);
    $('#btnIrPagamento')?.addEventListener('click', () => {
      if (!S.pdvCart.length) {
        toast('Adicione um produto antes do pagamento.');
        return;
      }
      S.pdvStep = 'pagar';
      S.pdvQuery = '';
      S.pdvPick = 0;
      render();
    });
    $('#btnVoltarItens')?.addEventListener('click', voltarParaPedido);
    document.querySelectorAll('[data-qty-edit]').forEach((b) => {
      b.addEventListener('click', () => openAddQtyModal(b.dataset.qtyEdit, { editMode: true }));
    });
    document.querySelectorAll('[data-qty-inc]').forEach((b) => {
      b.addEventListener('click', () => changeCartQty(b.dataset.qtyInc, 1));
    });
    document.querySelectorAll('[data-qty-dec]').forEach((b) => {
      b.addEventListener('click', () => changeCartQty(b.dataset.qtyDec, -1));
    });
    document.querySelectorAll('[data-qty-remove]').forEach((b) => {
      b.addEventListener('click', () => {
        const codigo = b.dataset.qtyRemove;
        S.pdvCart = S.pdvCart.filter((x) => x.codigo !== codigo);
        S.pdvOverrideBy = '';
        if (S.pdvLast?.codigo === codigo) S.pdvLast = null;
        render(S.pdvStep === 'itens' ? { id: 'pdvSearch', pos: S.pdvQuery.length } : null);
      });
    });
    $('#btnPdvNovoCli')?.addEventListener('click', () =>
      openNewClientModal((c) => {
        S.pdvClientId = c.id;
        carregarPrecosCliente(true);
        render();
      })
    );
    document.querySelectorAll('[data-pdv-forma]').forEach((b) => {
      b.addEventListener('click', () => {
        S.pdvForma = b.dataset.pdvForma;
        S.pdvOverrideBy = '';
        if (S.pdvForma === 'Pix') {
          void carregarPixDoMomento();
        } else {
          render();
        }
      });
    });
    $('#btnCopiarPixAtual')?.addEventListener('click', async () => {
      const chave = S.pdvPixAtual?.chave_pix;
      if (!chave) return;
      try {
        await navigator.clipboard.writeText(chave);
        toast('Chave Pix copiada!');
      } catch {
        toast(`Chave Pix: ${chave}`);
      }
    });
    $('#btnAtualizarPixAtual')?.addEventListener('click', () => void carregarPixDoMomento());
    document.querySelectorAll('[data-prazo-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        S.pdvPrazoMode = b.dataset.prazoMode;
        S.pdvOverrideBy = null; // aprovação vale só para o prazo que foi visto
        render();
      });
    });
    // Durante a digitação o campo pode ficar vazio (o cálculo de vencimento/total já usa o mínimo);
    // o mínimo (1 dia / 0%) só é gravado no campo ao sair dele, ao apertar Enter ou ao confirmar a venda.
    // Campos type="text" com teclado numérico: só assim o cursor pode ser restaurado depois do render.
    const bindCampoNumericoPdv = (id, limpar, aoDigitar, aoSair) => {
      const campo = $(`#${id}`);
      if (!campo) return;
      campo.addEventListener('input', (e) => {
        const bruto = e.target.value;
        const limpo = limpar(bruto);
        const pos = Math.max(0, (e.target.selectionStart ?? limpo.length) - (bruto.length - limpo.length));
        aoDigitar(limpo);
        render({ id, pos: Math.min(pos, limpo.length) });
      });
      campo.addEventListener('blur', (e) => {
        const alvo = e.target;
        // O render remove o campo focado e alguns navegadores disparam blur nessa hora; só a saída
        // real do usuário (campo ainda na página depois do render) aplica o mínimo.
        queueMicrotask(() => {
          if (alvo.isConnected) alvo.value = aoSair();
        });
      });
      campo.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.target.blur();
        }
      });
    };
    bindCampoNumericoPdv(
      'pdvPrazoCustomInp',
      (txt) => txt.replace(/\D/g, ''),
      (valor) => { S.pdvPrazoCustom = valor; S.pdvOverrideBy = null; },
      () => String((S.pdvPrazoCustom = normalizarPrazoCustom(S.pdvPrazoCustom))),
    );
    bindCampoNumericoPdv(
      'pdvDescInp',
      (txt) => {
        const so = txt.replace(/[^\d.,]/g, '');
        const i = so.search(/[.,]/);
        return i < 0 ? so : so.slice(0, i + 1) + so.slice(i + 1).replace(/[.,]/g, '');
      },
      (valor) => { S.pdvDescPct = valor; S.pdvOverrideBy = ''; },
      () => String((S.pdvDescPct = normalizarDescPct(S.pdvDescPct))).replace('.', ','),
    );
    $('#pdvEntregaSel')?.addEventListener('change', (e) => {
      S.pdvEntrega = e.target.value;
    });
    $('#btnLiberarDono')?.addEventListener('click', () => {
      if (!isGestao()) return;
      S.pdvOverrideBy = S.perfil?.email || S.perfil?.nome || 'Gestor CN';
      toast('Venda liberada e registrada na auditoria.');
      render();
    });
    $('#btnFecharVenda')?.addEventListener('click', fecharVenda);

    // PDV cheques bindings
    const abrirChequePdv = (mode) => {
      const cli = S.clientes.find((c) => c.id === S.pdvClientId);
      const t = pdvTotals();
      const jaInformado = S.pdvCheques.reduce((s, c) => s + Number(c.valor || 0), 0);
      openChequeCaptureModal({
        mode,
        clienteId: cli?.id || null,
        clienteNome: cli?.nome || 'Consumidor Final',
        defaultValor: Math.max(0, t.total - jaInformado),
        onSave: async (novos) => {
          S.pdvCheques.push(...novos);
          closeModal();
          toast(`${novos.length} ${novos.length === 1 ? 'cheque anexado' : 'cheques anexados'} à venda.`);
          render();
        },
      });
    };
    $('#btnPdvChequeManual')?.addEventListener('click', () => abrirChequePdv('manual'));
    $('#btnPdvChequeFoto')?.addEventListener('click', () => abrirChequePdv('foto'));
    document.querySelectorAll('[data-rm-pdv-cheque]').forEach((b) => {
      b.addEventListener('click', () => {
        S.pdvCheques.splice(Number(b.dataset.rmPdvCheque), 1);
        render();
      });
    });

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
        if (S.cliSubTab === 'precos' && S.selectedClientId) {
          void carregarPrecosFichaCliente(S.selectedClientId);
        } else {
          render();
        }
      });
    });
    $('#btnSaldoCli')?.addEventListener('click', (e) => {
      openSaldoReceberModal(e.currentTarget.dataset.cid);
    });
    $('#btnVenderParaCli')?.addEventListener('click', (e) => {
      const mudou = S.pdvClientId !== e.currentTarget.dataset.cid;
      S.pdvClientId = e.currentTarget.dataset.cid;
      S.tab = 'pdv';
      if (mudou) {
        S.pdvOverrideBy = '';
        carregarPrecosCliente(true);
      }
      render();
    });
    $('#btnCobrarWppCli[data-sem-wpp]')?.addEventListener('click', () => toast('Cliente sem WhatsApp cadastrado'));
    $('#btnPagAvulsoCli')?.addEventListener('click', (e) => {
      openPaymentModal({ clienteId: e.currentTarget.dataset.cid });
    });
    document.querySelectorAll('[data-pay-venda]').forEach((b) => {
      b.addEventListener('click', () => {
        const venda = S.vendas.find((v) => v.id === b.dataset.payVenda) || S.vendasReceber.find((v) => v.id === b.dataset.payVenda);
        openPaymentModal({ clienteId: b.dataset.payCli || venda?.cliente_ref_id, venda });
      });
    });
    document.querySelectorAll('[data-repeat-venda]').forEach((b) => {
      b.addEventListener('click', async () => {
        const v = S.vendas.find((x) => x.id === b.dataset.repeatVenda);
        const its = S.vendaItensByVenda[b.dataset.repeatVenda] || [];
        if (!its.length || S.pdvBusy || S.pdvSalvando) return;
        if (S.pdvCart.length && !await salvarRascunhoPdv()) return;
        resetPdvPedido();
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
        carregarPrecosCliente(true);
        toast('Itens carregados na venda!');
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
        await loadAllData({ silencioso: true });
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
        if (S.prodFilter === 'MAIS_VENDIDOS') void carregarMaisVendidos();
      });
    });
    document.querySelectorAll('[data-prod-modo]').forEach((b) => {
      b.addEventListener('click', () => {
        S.prodModo = b.dataset.prodModo;
        render();
        $(`[data-prod-modo="${S.prodModo}"]`)?.focus();
      });
    });
    $('#btnProdFotos')?.addEventListener('click', () => {
      S.prodFotos = !S.prodFotos;
      render({ id: 'btnProdFotos' });
    });
    $('#btnNovoProd')?.addEventListener('click', () => openProductModal(null));

    // Financeiro bindings
    document.querySelectorAll('[data-fin-sub]').forEach((b) => {
      b.addEventListener('click', () => {
        S.finSubTab = b.dataset.finSub;
        if (S.finSubTab === 'vendas') void carregarVendasFinanceiro();
        else if (S.finSubTab === 'caixa') void carregarCaixaDia();
        else render();
      });
    });
    $('#caixaDataInp')?.addEventListener('change', (e) => {
      S.finCaixaData = e.target.value || addDaysIso(0);
      void carregarCaixaDia();
    });
    $('#btnCaixaHoje')?.addEventListener('click', () => {
      S.finCaixaData = addDaysIso(0);
      void carregarCaixaDia();
    });
    $('#btnCaixaOntem')?.addEventListener('click', () => {
      S.finCaixaData = addDaysIso(-1);
      void carregarCaixaDia();
    });
    $('#caixaEmpSel')?.addEventListener('change', (e) => {
      S.finCaixaEmpresaId = e.target.value;
      void carregarCaixaDia();
    });
    $('#btnCaixaAtualizar')?.addEventListener('click', () => void carregarCaixaDia());
    $('#btnNovoSaldoReceber')?.addEventListener('click', () => openSaldoReceberModal(''));
    $('#receberSearchInp')?.addEventListener('input', (e) => {
      S.receberBusca = e.target.value;
      render({ id: 'receberSearchInp', pos: e.target.selectionStart });
    });
    document.querySelectorAll('[data-vendas-prazo]').forEach((b) => {
      b.addEventListener('click', () => {
        S.finVendasPrazo = b.dataset.vendasPrazo;
        if (S.finVendasPrazo === 'outro') {
          render({ id: 'vendasQtdDias' });
          return;
        }
        S.finVendasDias = Number(S.finVendasPrazo);
        void carregarVendasFinanceiro();
      });
    });
    $('#frmVendasPrazo')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const dias = Number($('#vendasQtdDias').value);
      if (!Number.isInteger(dias) || dias < 1 || dias > 365) return;
      S.finVendasDias = dias;
      void carregarVendasFinanceiro();
    });
    document.querySelectorAll('[data-fin-prazo]').forEach((b) => {
      b.addEventListener('click', () => {
        S.finPrazo = b.dataset.finPrazo;
        render();
        $(`[data-fin-prazo="${S.finPrazo}"]`)?.focus();
      });
    });
    $('#btnVincularStone')?.addEventListener('click', () => openModal(`
      <div class="chead"><h2 class="ctitle">Vincular Stone</h2><button type="button" class="btn bs bsm" data-close-modal>Fechar</button></div>
      <p class="csub">A conexão da Stone ainda está pendente. Depósitos, agenda e taxas aparecem aqui assim que a conta for vinculada.</p>
    `));
    $('#btnNovaCp')?.addEventListener('click', openNewContaPagarModal);
    $('#btnFinQuickCp')?.addEventListener('click', openNewContaPagarModal);
    $('#finPagarSearchInp')?.addEventListener('input', (e) => {
      S.finPagarBusca = e.target.value;
      render({ id: 'finPagarSearchInp', pos: e.target.selectionStart });
    });
    document.querySelectorAll('[data-cp-filtro]').forEach((b) => {
      b.addEventListener('click', () => {
        S.finPagarFiltro = b.dataset.cpFiltro;
        render();
      });
    });
    document.querySelectorAll('[data-baixa-cp]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = S.contasPagar.find((x) => x.id === b.dataset.baixaCp);
        if (c) openBaixaFornecedorModal(c);
      });
    });

    // Cheques em caixa card & Agenda
    $('#btnCardChequesCaixa')?.addEventListener('click', openChequesCaixaModal);
    $('#btnAgendaReceberCheque')?.addEventListener('click', () => openChequeCaptureModal({ mode: 'manual' }));

    // Fornecedores bindings
    document.querySelectorAll('[data-forn-sub]').forEach((b) => {
      b.addEventListener('click', () => {
        S.fornSubTab = b.dataset.fornSub;
        render();
      });
    });
    $('#btnFornSoAberto')?.addEventListener('click', () => {
      S.fornSoAberto = !S.fornSoAberto;
      render();
    });
    $('#fornSearchInp')?.addEventListener('input', (e) => {
      S.fornBusca = e.target.value;
      render({ id: 'fornSearchInp', pos: e.target.selectionStart });
    });
    const abrirModalNovoForn = () =>
      openNovoFornecedorModal((f) => {
        S.selectedFornecedorId = f.id;
        S.fornSubTab = 'lista';
        render();
      });
    $('#btnNovoFornecedor')?.addEventListener('click', abrirModalNovoForn);
    $('#btnNovoFornecedorInline')?.addEventListener('click', abrirModalNovoForn);
    document.querySelectorAll('[data-sel-forn]').forEach((el) => {
      el.addEventListener('click', () => {
        S.selectedFornecedorId = el.dataset.selForn;
        render();
      });
    });
    document.querySelectorAll('[data-entrada-forn]').forEach((b) => {
      b.addEventListener('click', () => {
        S.entradaFornId = b.dataset.entradaForn;
        S.tab = 'fornecedores';
        S.fornSubTab = 'entrada';
        render();
      });
    });

    // Entrada de mercadoria bindings
    $('#btnEntradaNovoForn')?.addEventListener('click', () =>
      openNovoFornecedorModal((f) => {
        S.entradaFornId = f.id;
        render();
      })
    );
    $('#entFornSel')?.addEventListener('change', (e) => {
      S.entradaFornId = e.target.value;
      render();
    });
    $('#entNota')?.addEventListener('input', (e) => { S.entradaNota = e.target.value; });
    $('#entData')?.addEventListener('change', (e) => { S.entradaData = e.target.value; });
    $('#entVenc')?.addEventListener('change', (e) => { S.entradaVenc = e.target.value; render(); });
    $('#entObs')?.addEventListener('input', (e) => { S.entradaObs = e.target.value; });
    const bindEntSuggest = (root = document) => {
      root.querySelectorAll('[data-ent-add-prod]').forEach((b) => {
        b.addEventListener('click', () => {
          const p = S.produtos.find((x) => x.codigo === b.dataset.entAddProd);
          if (!p) return;
          const existente = S.entradaItens.find((x) => x.codigo === p.codigo);
          if (existente) {
            existente.qtd += 1;
          } else {
            S.entradaItens.push({
              produto_id: p.id,
              codigo: p.codigo,
              nome: p.nome,
              qtd: 1,
              custo_unitario: Number(p.custo || p.preco || 0),
            });
          }
          S.entradaProdQuery = '';
          render({ id: 'entProdSearch', pos: 0 });
        });
      });
    };
    bindEntSuggest(document);
    $('#entProdSearch')?.addEventListener('input', (e) => {
      S.entradaProdQuery = e.target.value;
      const wrap = $('#entProdSuggestWrap');
      if (wrap) {
        const q = S.entradaProdQuery.trim();
        const sugs = q ? rankProdutos(q, 6) : [];
        wrap.innerHTML = sugs.length ? `
          <div class="entrada-suggest">
            ${sugs.map((p) => `
              <button type="button" data-ent-add-prod="${esc(p.codigo)}">
                <span><strong>${esc(p.nome)}</strong> <span class="csub">Cód. ${esc(p.codigo)} · Estoque atual: ${p.estoque}</span></span>
                <strong>${fmtMoney(p.custo || p.preco)}</strong>
              </button>`).join('')}
          </div>` : '';
        bindEntSuggest(wrap);
      }
    });
    document.querySelectorAll('[data-ent-qtd]').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.entQtd);
        if (S.entradaItens[idx]) {
          S.entradaItens[idx].qtd = Math.max(1, parseInt(e.target.value, 10) || 1);
          render();
        }
      });
    });
    document.querySelectorAll('[data-ent-custo]').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.entCusto);
        if (S.entradaItens[idx]) {
          S.entradaItens[idx].custo_unitario = Math.max(0, parseFloat(e.target.value) || 0);
          render();
        }
      });
    });
    document.querySelectorAll('[data-ent-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        S.entradaItens.splice(Number(b.dataset.entRm), 1);
        render();
      });
    });
    $('#frmEntradaMerc')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!S.entradaFornId) {
        toast('Selecione o fornecedor antes de confirmar.');
        return;
      }
      if (!S.entradaItens.length) {
        toast('Adicione pelo menos um produto na entrada.');
        return;
      }
      S.entradaBusy = true;
      render();
      try {
        const { data, error } = await sb.rpc('registrar_entrada_mercadoria_cn', {
          p_empresa_id: getEmpresaAtiva().id,
          p_fornecedor_id: S.entradaFornId,
          p_numero_nota: S.entradaNota.trim(),
          p_data_entrada: S.entradaData || addDaysIso(0),
          p_vencimento: S.entradaVenc || addDaysIso(30),
          p_observacoes: S.entradaObs.trim(),
          p_itens: S.entradaItens.map((it) => ({
            produto_id: it.produto_id,
            codigo: it.codigo,
            qtd: it.qtd,
            custo_unitario: it.custo_unitario,
          })),
        });
        if (error) throw error;
        S.selectedFornecedorId = S.entradaFornId;
        S.entradaNota = '';
        S.entradaObs = '';
        S.entradaProdQuery = '';
        S.entradaItens = [];
        S.tab = 'fornecedores';
        S.fornSubTab = 'lista';
        toast(`Entrada lançada! +${data?.qtd_total || 0} peças no estoque e conta de ${fmtMoney(data?.total || 0)} no fornecedor.`);
        await loadAllData({ silencioso: true });
      } catch (err) {
        console.error(err);
        toast(`Erro ao lançar entrada: ${err.message}`);
      } finally {
        S.entradaBusy = false;
        render();
      }
    });

    // Cheques bindings
    const bindChequeRowBtns = (root = document) => {
      root.querySelectorAll('[data-vincular-chq]').forEach((b) => {
        b.addEventListener('click', () => {
          const c = S.cheques.find((x) => x.id === b.dataset.vincularChq);
          if (c) openVincularChequeModal(c);
        });
      });
      root.querySelectorAll('[data-chq-status]').forEach((b) => {
        b.addEventListener('click', async () => {
          const id = b.dataset.chqStatus;
          const novo = b.dataset.novoStatus;
          const { error } = await sb.from('cheques').update({ status: novo }).eq('id', id);
          if (error) toast(`Erro ao atualizar cheque: ${error.message}`);
          else {
            toast(`Cheque marcado como ${novo}.`);
            await loadAllData({ silencioso: true });
          }
        });
      });
    };
    bindChequeRowBtns(document);
    $('#chqSearchInp')?.addEventListener('input', (e) => {
      S.chequeBusca = e.target.value;
      const wrap = $('#chequesListWrap');
      if (wrap) {
        wrap.innerHTML = renderChequesListItemsHtml();
        bindChequeRowBtns(wrap);
      }
    });
    $('#chqFiltroSel')?.addEventListener('change', (e) => {
      S.chequeFiltro = e.target.value;
      render();
    });
    $('#btnChequeManual')?.addEventListener('click', () => openChequeCaptureModal({ mode: 'manual' }));
    $('#btnChequeFoto')?.addEventListener('click', () => openChequeCaptureModal({ mode: 'foto' }));

    // Pix do dia (dono) bindings
    $('#frmNovoPixDia')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#btnSalvarPixDia');
      btn.disabled = true;
      try {
        const { error } = await sb.from('pix_do_dia').insert({
          cliente_id: TENANT_ID,
          data_ref: addDaysIso(0),
          apelido: $('#pxApelido').value.trim(),
          chave_pix: $('#pxChave').value.trim(),
          titular: $('#pxTitular').value.trim(),
          valor_meta: parseFloat($('#pxMeta').value) || 0,
          prioridade: parseInt($('#pxPrio').value, 10) || 1,
          ativo: true,
        });
        if (error) throw error;
        toast('Pix do dia salvo na fila!');
        await loadAllData({ silencioso: true });
      } catch (err) {
        toast(`Erro ao salvar Pix do dia: ${err.message}`);
        btn.disabled = false;
      }
    });
    document.querySelectorAll('[data-pix-toggle]').forEach((b) => {
      b.addEventListener('click', async () => {
        const item = S.pixDoDia.find((x) => x.id === b.dataset.pixToggle);
        if (!item) return;
        const { error } = await sb.from('pix_do_dia').update({ ativo: !item.ativo }).eq('id', item.id);
        if (error) toast(`Erro: ${error.message}`);
        else {
          toast(item.ativo ? 'Pix pausado.' : 'Pix ativado.');
          await loadAllData({ silencioso: true });
        }
      });
    });
    document.querySelectorAll('[data-pix-move]').forEach((b) => {
      b.addEventListener('click', async () => {
        const idx = S.pixDoDia.findIndex((x) => x.id === b.dataset.pixMove);
        const dir = Number(b.dataset.dir);
        const targetIdx = idx + dir;
        if (idx < 0 || targetIdx < 0 || targetIdx >= S.pixDoDia.length) return;
        const a = S.pixDoDia[idx];
        const c = S.pixDoDia[targetIdx];
        await Promise.all([
          sb.from('pix_do_dia').update({ prioridade: c.prioridade }).eq('id', a.id),
          sb.from('pix_do_dia').update({ prioridade: a.prioridade }).eq('id', c.id),
        ]);
        await loadAllData({ silencioso: true });
      });
    });
    document.querySelectorAll('[data-pix-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const { error } = await sb.from('pix_do_dia').delete().eq('id', b.dataset.pixDel);
        if (error) toast(`Erro: ${error.message}`);
        else {
          toast('Pix removido da fila de hoje.');
          await loadAllData({ silencioso: true });
        }
      });
    });

    // Rotas bindings
    const rotaSelAtual = () => S.rotas.find((r) => r.id === S.selectedRotaId) || S.rotas[0] || null;
    $('#btnNovaRota')?.addEventListener('click', () => openRotaConfigModal(null));
    document.querySelectorAll('[data-sel-rota]').forEach((b) => {
      b.addEventListener('click', () => {
        S.selectedRotaId = b.dataset.selRota;
        S.rotaCliView = 'todos';
        render();
      });
    });
    document.querySelectorAll('[data-rota-cli-view]').forEach((b) => {
      b.addEventListener('click', () => {
        S.rotaCliView = b.dataset.rotaCliView;
        render();
      });
    });
    document.querySelectorAll('[data-rota-inat-dias]').forEach((b) => {
      b.addEventListener('click', () => {
        const raw = b.dataset.rotaInatDias;
        S.rotaInativosDias = raw === 'nunca' ? 'nunca' : Number(raw);
        render();
      });
    });
    $('#btnConfigRota')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) openRotaConfigModal(r);
    });
    $('#btnRotaRomaneio')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) openRotaRomaneioModal(r);
    });
    $('#btnRotaRascunhos')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) abrirRascunhosPdv({ rotaId: r.id });
    });
    $('#btnAvisarRotaTodos')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) openRotaAvisoModal(r);
    });
    $('#btnRotaAddPedExtra')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) openRotaPedidoExtraModal(r);
    });
    $('#btnRotaAddClientes')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) openRotaAddClientesModal(r);
    });
    $('#btnLiberarRota')?.addEventListener('click', () => {
      const r = rotaSelAtual();
      if (r) openRotaLiberacaoModal(r);
    });
    $('#btnConfirmarSaidaRota')?.addEventListener('click', async () => {
      const r = rotaSelAtual();
      if (r) await confirmarSaidaCaminhao(r);
    });
    $('#btnEncerrarCicloRota')?.addEventListener('click', async () => {
      const r = rotaSelAtual();
      if (r) await encerrarViagem(r);
    });
    bindViagemEvents(rotaSelAtual);
    $('#frmAddParada')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = rotaSelAtual();
      if (!r) return;
      const nome = $('#inpNovaParadaNome').value.trim();
      const obs = $('#inpNovaParadaObs').value.trim();
      if (!nome) return;
      const paradas = [...getRotaParadas(r), { id: `p-${Date.now()}`, nome, cidade: nome, obs }];
      const cidades = paradas.map((p) => p.cidade || p.nome);
      const { error } = await sb.from('rotas').update({ paradas, cidades, atualizado_em: new Date().toISOString() }).eq('id', r.id);
      if (error) toast(`Erro ao adicionar parada: ${error.message}`);
      else {
        toast(`Parada "${nome}" adicionada!`);
        await loadAllData({ silencioso: true });
      }
    });
    document.querySelectorAll('[data-parada-move]').forEach((b) => {
      b.addEventListener('click', async () => {
        const r = rotaSelAtual();
        if (!r) return;
        const idx = Number(b.dataset.paradaMove);
        const dir = Number(b.dataset.dir);
        const paradas = [...getRotaParadas(r)];
        const alvo = idx + dir;
        if (alvo < 0 || alvo >= paradas.length) return;
        [paradas[idx], paradas[alvo]] = [paradas[alvo], paradas[idx]];
        const cidades = paradas.map((p) => p.cidade || p.nome);
        const { error } = await sb.from('rotas').update({ paradas, cidades, atualizado_em: new Date().toISOString() }).eq('id', r.id);
        if (!error) await loadAllData({ silencioso: true });
      });
    });
    document.querySelectorAll('[data-parada-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const r = rotaSelAtual();
        if (r) openRemoverParadaModal(r, Number(b.dataset.paradaDel));
      });
    });
    document.querySelectorAll('[data-rm-extra-rota]').forEach((b) => {
      b.addEventListener('click', async () => {
        const r = rotaSelAtual();
        if (!r) return;
        const idx = Number(b.dataset.rmExtraRota);
        const extras = (Array.isArray(r.pedidos_extras) ? r.pedidos_extras : []).filter((_, i) => i !== idx);
        const { error } = await sb.from('rotas').update({ pedidos_extras: extras, atualizado_em: new Date().toISOString() }).eq('id', r.id);
        if (!error) {
          toast('Pedido manual removido da carga.');
          await loadAllData({ silencioso: true });
        }
      });
    });
    document.querySelectorAll('[data-cli-parada]').forEach((selEl) => {
      selEl.addEventListener('change', async () => {
        const cid = selEl.dataset.cliParada;
        const val = selEl.value || null;
        const { error } = await sb.from('clientes').update({ rota_parada: val, atualizado_em: new Date().toISOString() }).eq('id', cid);
        if (error) toast(`Erro: ${error.message}`);
        else {
          const cli = S.clientes.find((x) => x.id === cid);
          if (cli) cli.rota_parada = val;
          toast('Parada do cliente salva.');
        }
      });
    });
    document.querySelectorAll('[data-rota-wpp-one]').forEach((a) => {
      a.addEventListener('click', async () => {
        const r = rotaSelAtual();
        if (!r) return;
        const cid = a.dataset.rotaWppOne;
        const novos = { ...(r.avisos_enviados || {}), [cid]: new Date().toISOString() };
        r.avisos_enviados = novos;
        await sb.from('rotas').update({ avisos_enviados: novos, atualizado_em: new Date().toISOString() }).eq('id', r.id);
        setTimeout(() => render(), 150);
      });
    });
    document.querySelectorAll('[data-rota-vender-cli]').forEach((b) => {
      b.addEventListener('click', () => {
        const cid = b.dataset.rotaVenderCli;
        S.pdvClientId = cid;
        S.pdvCliNomeLivre = '';
        S.pdvEntrega = 'Rota de entrega';
        S.pdvStep = 'itens';
        S.tab = 'pdv';
        carregarPrecosCliente(true);
        render();
      });
    });
    document.querySelectorAll('[data-rota-rm-cli]').forEach((b) => {
      b.addEventListener('click', async () => {
        const cid = b.dataset.rotaRmCli;
        const { error } = await sb.from('clientes').update({ rota: null, rota_parada: null, atualizado_em: new Date().toISOString() }).eq('id', cid);
        if (error) toast(`Erro: ${error.message}`);
        else {
          toast('Cliente removido desta rota.');
          await loadAllData({ silencioso: true });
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
  // Foco síncrono: no iPhone o teclado só sobe se o foco acontecer dentro do próprio toque/tecla
  // do usuário. Chamar antes de closeModal(), para o campo ativo não sumir antes da troca de foco.
  function focusPdvSearchNow() {
    if (S.tab === 'pdv' && S.pdvStep !== 'pagar') {
      $('#pdvSearch')?.focus();
    }
  }

  document.addEventListener('click', async (e) => {
    const irPara = e.target.closest('[data-sheet-go]');
    if (irPara) {
      closeModal();
      goTab(irPara.dataset.sheetGo);
      return;
    }
    const irSub = e.target.closest('[data-sheet-sub]');
    if (irSub) {
      const g = gavetaDe(S.tab);
      closeModal();
      // Reaproveita o clique da gaveta do computador, que já carrega os dados de cada tela
      if (g) document.querySelector(`.gaveta [${g.attr}="${irSub.dataset.sheetSub}"]`)?.click();
      window.scrollTo(0, 0);
      return;
    }
    if (e.target.closest('[data-sheet-logout]')) {
      closeModal();
      pdvLocalPronto = false;
      apagarPedidoLocalPdv();
      await sb.auth.signOut();
      toast('Você saiu da conta.');
      return;
    }
    if (e.target.closest('[data-close-modal]')) {
      focusPdvSearchNow();
      closeModal();
    }
  });

  // Celular: com o teclado aberto, a barra fixa do Vender sai da frente do campo.
  if (window.visualViewport) {
    const vv = window.visualViewport;
    let alturaCheia = vv.height;
    let larguraCheia = vv.width;
    vv.addEventListener('resize', () => {
      if (Math.abs(vv.width - larguraCheia) > 40) { larguraCheia = vv.width; alturaCheia = vv.height; }
      alturaCheia = Math.max(alturaCheia, vv.height);
      document.body.classList.toggle('teclado-aberto', alturaCheia - vv.height > 150);
    });
  }

  // Register Service Worker for PWA
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  initAuth();
})();
