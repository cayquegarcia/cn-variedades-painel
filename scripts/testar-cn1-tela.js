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
console.log('HELPERS_OK (12 verificações)');
