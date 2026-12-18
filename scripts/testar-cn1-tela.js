// CN-1 · testa as contas da tela (restante, parcial, FIFO, chave de idempotência) sem navegador.
// Uso: node scripts/testar-cn1-tela.js app.js
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const ini = src.indexOf('  // ---------- Contas a prazo (CN-1)');
const fim = src.indexOf('  function renderSalvarRascunho');
const S = { empresas: [{ id: 'cn', nome_fantasia: 'CN' }, { id: 'fa', nome_fantasia: 'Farias' }], vendasReceber: [], vendas: [] };
const fmtMoney = (n) => 'R$' + Number(n).toFixed(2);
const window = { crypto: require('crypto').webcrypto };
const f = new Function('S', 'fmtMoney', 'window', src.slice(ini, fim) + '; return {vendaPago, vendaRestante, vendaParcial, seloParcial, valoresNotaHtml, notasAbertasCliente, novaChaveIdempotencia};');
const h = f(S, fmtMoney, window);
const assert = require('assert');
const n1 = { id: 'b', cliente_ref_id: 'c', empresa_id: 'cn', status: 'Em aberto', total: '1000.00', valor_pago: '300.00', data_vencimento: '2027-01-20', fechada_em: '2026-12-01' };
const n2 = { id: 'a', cliente_ref_id: 'c', empresa_id: 'cn', status: 'Vencido', total: 500, valor_pago: 0, data_vencimento: '2026-12-01', fechada_em: '2026-11-01' };
const n3 = { id: 'z', cliente_ref_id: 'c', empresa_id: 'fa', status: 'Em aberto', total: 300, data_vencimento: '2026-11-01', fechada_em: '2026-10-01' };
const sem = { id: 'q', cliente_ref_id: 'c', empresa_id: 'cn', status: 'Em aberto', total: 200 }; // sem valor_pago (migração não aplicada)
S.vendasReceber = [n1, n2, n3]; S.vendas = [n1, sem, { ...n2 }];
assert.equal(h.vendaRestante(n1), 700); assert.equal(h.vendaParcial(n1), true);
assert.equal(h.vendaParcial(n2), false); assert.equal(h.vendaRestante(sem), 200); assert.equal(h.vendaParcial(sem), false);
assert.equal(h.vendaParcial({ ...n1, status: 'Pago', valor_pago: 1000 }), false);
assert.ok(h.seloParcial(n1).includes('Parcial')); assert.equal(h.seloParcial(n2), '');
assert.ok(h.valoresNotaHtml(n1).includes('Original') && h.valoresNotaHtml(n1).includes('R$700.00'));
assert.ok(!h.valoresNotaHtml(n2).includes('Original'));
assert.deepEqual(h.notasAbertasCliente('c', 'cn').map((v) => v.id), ['a', 'b', 'q']);
assert.deepEqual(h.notasAbertasCliente('c').map((v) => v.id), ['z', 'a', 'b', 'q']);
const k1 = h.novaChaveIdempotencia(), k2 = h.novaChaveIdempotencia();
assert.match(k1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); assert.notEqual(k1, k2);
const h2 = f(S, fmtMoney, {}); // navegador sem crypto: fallback
assert.match(h2.novaChaveIdempotencia(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
// CN-1 decisão 1B: aviso de vencido no PDV (vencidoCliente / textoVencido)
const vi = src.indexOf('  function vencidoCliente'), vf = src.indexOf('  // ---------- PDV Actions');
assert.ok(vi > 0 && vf > vi, 'trecho vencidoCliente encontrado');
const g = new Function('S', 'fmtMoney', 'window', 'addDaysIso', src.slice(ini, fim) + src.slice(vi, vf) + '; return {vencidoCliente, textoVencido};');
const S2 = { empresas: [], vendas: [], vendasReceber: [
  { id: 'v1', cliente_ref_id: 'k', status: 'Em aberto', total: 500, valor_pago: 0, data_vencimento: '2026-12-13' },   // venceu, cadastro ainda "Em aberto"
  { id: 'v2', cliente_ref_id: 'k', status: 'Vencido', total: 300, valor_pago: 49.5, data_vencimento: '2026-12-01' },
  { id: 'v3', cliente_ref_id: 'k', status: 'Em aberto', total: 900, valor_pago: 0, data_vencimento: '2027-01-30' },  // a vencer: não conta
  { id: 'v4', cliente_ref_id: 'k', status: 'Pago', total: 100, valor_pago: 100, data_vencimento: '2026-11-01' } ] };
const g1 = g(S2, (n) => 'R$ ' + Number(n).toFixed(2).replace('.', ','), {}, () => '2026-12-18');
const vk = g1.vencidoCliente({ id: 'k', valor_vencido: 0 });
assert.deepEqual(vk, { valor: 750.5, qtd: 2 });
assert.equal(g1.textoVencido(vk), 'Cliente com R$ 750,50 vencido em 2 nota(s)');
const vs = g1.vencidoCliente({ id: 'sem-notas-visiveis', valor_vencido: 120 }); // vendedor sem acesso às notas: usa o cadastro
assert.deepEqual(vs, { valor: 120, qtd: 0 });
assert.equal(g1.textoVencido(vs), 'Cliente com R$ 120,00 vencido');
assert.deepEqual(g1.vencidoCliente(null), { valor: 0, qtd: 0 });
console.log('HELPERS_OK (17 verificações)');
