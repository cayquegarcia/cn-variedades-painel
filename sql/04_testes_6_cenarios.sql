-- ============================================================================
-- CN-1 · Contas a Prazo · TESTES (somente base FICTÍCIA)
-- ----------------------------------------------------------------------------
-- Pré-requisito: base criada a partir de cn1-schema-sanitizado-e-seed-sintetico.sql
-- e com sql/01_migracao_contas_a_prazo.sql já aplicada.
-- Rodar com: psql -v ON_ERROR_STOP=1 -d <base_ficticia> -f sql/04_testes_6_cenarios.sql
-- Qualquer falha interrompe com ERROR "FALHOU ..."; sucesso imprime NOTICE "OK ...".
-- Fixtures são criadas como postgres; as RPCs rodam como "authenticated"
-- simulando o login (request.jwt.claim.sub), igual ao Supabase.
-- NUNCA rode isto no Supabase real.
-- ============================================================================
\set ON_ERROR_STOP 1
SET client_min_messages = notice;

-- Trava de segurança: só roda na base fictícia (clientes de exemplo do seed)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.usuarios_painel WHERE email LIKE '%@exemplo.invalid') THEN
    RAISE EXCEPTION 'Esta base não parece ser a fictícia. Testes abortados.';
  END IF;
END $$;

-- Ajudantes de teste (schema descartável)
DROP SCHEMA IF EXISTS cn1_teste CASCADE;
CREATE SCHEMA cn1_teste;
GRANT USAGE ON SCHEMA cn1_teste TO authenticated;

CREATE FUNCTION cn1_teste.ok(cond boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', msg; END IF;
  RAISE NOTICE 'OK: %', msg;
END $$;

CREATE FUNCTION cn1_teste.cliente(p_nome text) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.clientes (nome, limite_credito, exemplo) VALUES (p_nome, 100000, true) RETURNING id
$$;

-- Nota a prazo criada direto (fixture), com fechada_em explícita
CREATE FUNCTION cn1_teste.nota(p_cli uuid, p_emp uuid, p_total numeric, p_venc date, p_fechada timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.vendas (cliente_ref_id, cliente_nome, empresa_id, status, subtotal, total,
                             forma_pagamento, prazo_dias, data_vencimento, fechada_em, criado_em)
  SELECT p_cli, c.nome, p_emp, 'Em aberto', p_total, p_total, 'A prazo', 30, p_venc, p_fechada, p_fechada
  FROM public.clientes c WHERE c.id = p_cli
  RETURNING id INTO v_id;
  PERFORM cn_privado.recalcular_saldo_cliente(p_cli);
  RETURN v_id;
END $$;

-- Executa um SQL como usuário logado (papel do painel) e devolve o texto do resultado
CREATE FUNCTION cn1_teste.como(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', p_uid::text, true);
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    EXECUTE p_sql INTO v;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('role', 'postgres', true);
    RAISE;
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN v;
END $$;

-- Simula o login mas SEM trocar o papel do banco. Usado só no fechamento de venda:
-- no seed sanitizado cn_privado.concluir_v2 não tem EXECUTE para authenticated
-- (já era assim antes da CN-1; a migração não altera essa permissão).
CREATE FUNCTION cn1_teste.so_login(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', p_uid::text, true);
  EXECUTE p_sql INTO v;
  RETURN v;
END $$;

-- so_login esperando erro (fechamento de venda); devolve a mensagem ou NULL
CREATE FUNCTION cn1_teste.erro_login(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM cn1_teste.so_login(p_uid, p_sql);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLERRM;
END $$;

-- Igual, mas espera erro; devolve a mensagem (NULL se não deu erro)
CREATE FUNCTION cn1_teste.erro_como(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM cn1_teste.como(p_uid, p_sql);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('role', 'postgres', true);
  RETURN SQLERRM;
END $$;

-- Constantes do seed
CREATE FUNCTION cn1_teste.dono()     RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-000000000001'::uuid $$;
CREATE FUNCTION cn1_teste.vendedor() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-000000000002'::uuid $$;
CREATE FUNCTION cn1_teste.cn()       RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '11111111-1111-4111-8111-111111111111'::uuid $$;
CREATE FUNCTION cn1_teste.farias()   RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '22222222-2222-4222-8222-222222222222'::uuid $$;

CREATE FUNCTION cn1_teste.pagar(p_cli uuid, p_venda uuid, p_valor numeric, p_emp uuid DEFAULT NULL, p_key uuid DEFAULT NULL)
RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.registrar_pagamento_cliente_v2_cn(%L::uuid, %L::uuid, %L, %s, %L, %L, NULL, %L::uuid, %L::uuid)::text',
                p_cli, p_venda, 'teste', p_valor, 'Pix', 'Banco teste', p_emp, p_key)
$$;

-- ---------------------------------------------------------------------------
-- Cenário 1: pagamento parcial (nota 1000, paga 300)
-- Cenário 2: quitação do restante (paga 700) -> Pago e valor_usado 0
-- ---------------------------------------------------------------------------
DO $$
DECLARE c uuid; n uuid; v record; cli record;
BEGIN
  c := cn1_teste.cliente('Teste C1 Parcial');
  n := cn1_teste.nota(c, cn1_teste.cn(), 1000, (current_date + 30), now() - interval '2 days');
  PERFORM cn1_teste.como(cn1_teste.dono(), cn1_teste.pagar(c, n, 300));
  SELECT * INTO v FROM public.vendas WHERE id = n;
  SELECT * INTO cli FROM public.clientes WHERE id = c;
  PERFORM cn1_teste.ok(v.valor_pago = 300 AND v.status = 'Em aberto' AND v.total = 1000, 'C1 nota fica Em aberto com 300 pago e total original 1000');
  PERFORM cn1_teste.ok(cli.valor_usado = 700, 'C1 valor_usado do cliente = 700 (restante)');
  PERFORM cn1_teste.ok((SELECT count(*) FROM public.pagamento_alocacoes WHERE venda_id = n) = 1, 'C1 uma alocação gravada');

  PERFORM cn1_teste.como(cn1_teste.dono(), cn1_teste.pagar(c, n, 700));
  SELECT * INTO v FROM public.vendas WHERE id = n;
  SELECT * INTO cli FROM public.clientes WHERE id = c;
  PERFORM cn1_teste.ok(v.valor_pago = 1000 AND v.status = 'Pago', 'C2 nota quitada vira Pago com valor_pago 1000');
  PERFORM cn1_teste.ok(cli.valor_usado = 0 AND cli.valor_vencido = 0, 'C2 valor_usado do cliente = 0');
  PERFORM cn1_teste.ok(NOT EXISTS (SELECT 1 FROM public.creditos_clientes WHERE cliente_ref_id = c), 'C2 quitação exata não gera crédito');
  PERFORM cn1_teste.ok(cn1_teste.erro_como(cn1_teste.dono(), cn1_teste.pagar(c, n, 10)) LIKE '%não está em aberto%', 'C2 nota quitada não aceita nova baixa');
END $$;

-- ---------------------------------------------------------------------------
-- Cenário 3: vencida 500 + a vencer 800; paga 400 na a vencer -> vencido continua 500
-- ---------------------------------------------------------------------------
DO $$
DECLARE c uuid; n_venc uuid; n_avencer uuid; cli record;
BEGIN
  c := cn1_teste.cliente('Teste C3 Vencida');
  n_venc    := cn1_teste.nota(c, cn1_teste.cn(), 500, (current_date - 5), now() - interval '40 days');
  n_avencer := cn1_teste.nota(c, cn1_teste.cn(), 800, (current_date + 20), now() - interval '10 days');
  PERFORM cn1_teste.ok((SELECT status FROM public.vendas WHERE id = n_venc) = 'Vencido', 'C3 nota com vencimento passado é marcada Vencido no recálculo');
  PERFORM cn1_teste.como(cn1_teste.dono(), cn1_teste.pagar(c, n_avencer, 400));
  SELECT * INTO cli FROM public.clientes WHERE id = c;
  PERFORM cn1_teste.ok(cli.valor_vencido = 500, 'C3 valor_vencido continua 500');
  PERFORM cn1_teste.ok(cli.valor_usado = 900, 'C3 valor_usado = 500 + 400');
  PERFORM cn1_teste.ok((SELECT valor_pago FROM public.vendas WHERE id = n_venc) = 0, 'C3 nota vencida não foi tocada');
  PERFORM cn1_teste.ok((SELECT valor_pago FROM public.vendas WHERE id = n_avencer) = 400, 'C3 nota escolhida recebeu 400');
END $$;

-- ---------------------------------------------------------------------------
-- Cenário 4: avulso 600 na CN -> FIFO só na CN (400 quita a mais antiga, 200 na seguinte);
-- Farias intocada; um único registro de pagamento
-- ---------------------------------------------------------------------------
DO $$
DECLARE c uuid; a uuid; b uuid; f uuid; pid uuid;
BEGIN
  c := cn1_teste.cliente('Teste C4 FIFO');
  b := cn1_teste.nota(c, cn1_teste.cn(),     500, (current_date + 25), now() - interval '5 days');
  a := cn1_teste.nota(c, cn1_teste.cn(),     400, (current_date + 10), now() - interval '20 days');
  f := cn1_teste.nota(c, cn1_teste.farias(), 300, (current_date + 1),  now() - interval '30 days');

  PERFORM cn1_teste.ok(cn1_teste.erro_como(cn1_teste.dono(), cn1_teste.pagar(c, NULL, 600)) LIKE '%Escolha a empresa%',
                       'C4 avulso sem empresa com notas em 2 empresas é recusado');

  pid := cn1_teste.como(cn1_teste.dono(), cn1_teste.pagar(c, NULL, 600, cn1_teste.cn()))::uuid;
  PERFORM cn1_teste.ok((SELECT valor_pago FROM public.vendas WHERE id = a) = 400 AND (SELECT status FROM public.vendas WHERE id = a) = 'Pago',
                       'C4 nota CN mais antiga (vence antes) quitada com 400');
  PERFORM cn1_teste.ok((SELECT valor_pago FROM public.vendas WHERE id = b) = 200, 'C4 segunda nota CN recebeu 200');
  PERFORM cn1_teste.ok((SELECT valor_pago FROM public.vendas WHERE id = f) = 0, 'C4 nota Farias intocada (mesmo vencendo antes)');
  PERFORM cn1_teste.ok((SELECT count(*) FROM public.pagamentos_clientes WHERE cliente_ref_id = c) = 1, 'C4 um único registro de pagamento');
  PERFORM cn1_teste.ok((SELECT count(*) FROM public.pagamento_alocacoes WHERE pagamento_id = pid) = 2
                       AND (SELECT sum(valor_aplicado) FROM public.pagamento_alocacoes WHERE pagamento_id = pid) = 600, 'C4 rateio em 2 alocações somando 600');
  PERFORM cn1_teste.ok((SELECT empresa_id FROM public.pagamentos_clientes WHERE id = pid) = cn1_teste.cn(), 'C4 pagamento gravado na empresa CN');
  PERFORM cn1_teste.ok((SELECT valor_usado FROM public.clientes WHERE id = c) = 600, 'C4 valor_usado = 300 CN + 300 Farias');
END $$;

-- ---------------------------------------------------------------------------
-- Cenário 5: excedente -> crédito do cliente por empresa + movimento + auditoria
-- ---------------------------------------------------------------------------
DO $$
DECLARE c uuid; n uuid; pid uuid; cr record; mv record;
BEGIN
  c := cn1_teste.cliente('Teste C5 Credito');
  n := cn1_teste.nota(c, cn1_teste.cn(), 300, (current_date + 15), now() - interval '3 days');
  pid := cn1_teste.como(cn1_teste.dono(), cn1_teste.pagar(c, n, 500))::uuid;
  SELECT * INTO cr FROM public.creditos_clientes WHERE cliente_ref_id = c;
  SELECT * INTO mv FROM public.credito_cliente_movimentos WHERE cliente_ref_id = c;
  PERFORM cn1_teste.ok((SELECT status FROM public.vendas WHERE id = n) = 'Pago', 'C5 nota quitada');
  PERFORM cn1_teste.ok(cr.saldo = 200 AND cr.empresa_id = cn1_teste.cn(), 'C5 crédito de 200 registrado na empresa CN');
  PERFORM cn1_teste.ok(mv.valor = 200 AND mv.saldo_antes = 0 AND mv.saldo_depois = 200 AND mv.pagamento_id = pid
                       AND mv.tipo = 'credito_excedente', 'C5 movimento de crédito com saldo antes/depois e pagamento');
  PERFORM cn1_teste.ok(EXISTS (SELECT 1 FROM public.auditoria WHERE acao = 'credito_cliente_excedente' AND registro_id = pid::text),
                       'C5 auditoria do crédito gravada');
  PERFORM cn1_teste.ok(NOT EXISTS (SELECT 1 FROM public.creditos_clientes WHERE cliente_ref_id = c AND empresa_id = cn1_teste.farias()),
                       'C5 nenhum crédito na Farias');
  PERFORM cn1_teste.ok((SELECT valor_usado FROM public.clientes WHERE id = c) = 0, 'C5 crédito não reduz valor_usado abaixo de 0');

  -- segundo excedente soma no mesmo saldo
  n := cn1_teste.nota(c, cn1_teste.cn(), 100, (current_date + 15), now() - interval '1 day');
  PERFORM cn1_teste.como(cn1_teste.dono(), cn1_teste.pagar(c, n, 150));
  PERFORM cn1_teste.ok((SELECT saldo FROM public.creditos_clientes WHERE cliente_ref_id = c AND empresa_id = cn1_teste.cn()) = 250
                       AND (SELECT count(*) FROM public.credito_cliente_movimentos WHERE cliente_ref_id = c) = 2,
                       'C5 segundo excedente soma 50 no mesmo saldo (250) com novo movimento');
END $$;

-- ---------------------------------------------------------------------------
-- Cenário 6: segurança e consistência
-- ---------------------------------------------------------------------------
DO $$
DECLARE c uuid; n uuid; k uuid := gen_random_uuid(); p1 uuid; p2 uuid; r jsonb; vid uuid; msg text;
        estoque_antes integer; outro uuid := gen_random_uuid();
BEGIN
  c := cn1_teste.cliente('Teste C6 Seguranca');
  n := cn1_teste.nota(c, cn1_teste.cn(), 1000, (current_date + 30), now() - interval '2 days');

  -- idempotência
  p1 := cn1_teste.como(cn1_teste.dono(), cn1_teste.pagar(c, n, 100, NULL, k))::uuid;
  p2 := cn1_teste.como(cn1_teste.dono(), cn1_teste.pagar(c, n, 100, NULL, k))::uuid;
  PERFORM cn1_teste.ok(p1 = p2, 'C6 repetir a mesma chave devolve o mesmo pagamento');
  PERFORM cn1_teste.ok((SELECT count(*) FROM public.pagamentos_clientes WHERE cliente_ref_id = c) = 1
                       AND (SELECT valor_pago FROM public.vendas WHERE id = n) = 100, 'C6 clique duplo não duplica baixa');

  -- RPC antiga removida
  PERFORM cn1_teste.ok(to_regprocedure('public.registrar_pagamento_cliente_cn(uuid,uuid,text,numeric,text,text)') IS NULL,
                       'C6 RPC v1 registrar_pagamento_cliente_cn não existe mais');
  PERFORM cn1_teste.ok(to_regprocedure('public.registrar_pagamento_cliente_v2_cn(uuid,uuid,text,numeric,text,text,jsonb,uuid)') IS NULL,
                       'C6 assinatura antiga de 8 argumentos da v2 não existe mais');

  -- permissões
  msg := cn1_teste.erro_como(cn1_teste.vendedor(), cn1_teste.pagar(c, n, 50));
  PERFORM cn1_teste.ok(msg LIKE '%Somente gerente ou dono%', 'C6 vendedor não pode dar baixa');
  msg := cn1_teste.erro_como(outro, cn1_teste.pagar(c, n, 50));
  PERFORM cn1_teste.ok(msg LIKE '%Somente gerente ou dono%', 'C6 usuário sem papel não pode dar baixa');
  msg := cn1_teste.erro_como(cn1_teste.dono(), 'INSERT INTO public.pagamento_alocacoes (pagamento_id, venda_id, valor_aplicado) VALUES (gen_random_uuid(), gen_random_uuid(), 1)');
  PERFORM cn1_teste.ok(msg IS NOT NULL, 'C6 tabela de alocações não aceita escrita direta do painel');
  msg := cn1_teste.erro_como(cn1_teste.vendedor(), 'SELECT count(*)::text FROM public.creditos_clientes');
  PERFORM cn1_teste.ok(msg IS NULL AND cn1_teste.como(cn1_teste.vendedor(), 'SELECT count(*)::text FROM public.creditos_clientes') = '0',
                       'C6 vendedor não enxerga créditos de clientes');
  PERFORM cn1_teste.ok(cn1_teste.como(cn1_teste.dono(), 'SELECT count(*)::text FROM public.creditos_clientes')::int > 0,
                       'C6 dono enxerga créditos de clientes');

  -- cancelamento: nota com pagamento depois dela fica bloqueada
  msg := cn1_teste.erro_como(cn1_teste.dono(), format('SELECT public.cancelar_venda_cn(%L::uuid, %L)::text', n, 'teste'));
  PERFORM cn1_teste.ok(msg LIKE '%pagamento registrado depois%', 'C6 cancelar nota com baixa parcial é bloqueado');
  msg := cn1_teste.erro_como(cn1_teste.dono(), format('SELECT public.cancelar_venda_cn(%L::uuid, %L)::text', '44444444-4444-4444-8444-444444444444', 'teste'));
  PERFORM cn1_teste.ok(msg LIKE '%pagamento registrado depois%', 'C6 cancelar PED-5001 (avulso migrado) é bloqueado');

  -- venda à vista Pix pelo fluxo real e cancelamento permitido
  SELECT estoque INTO estoque_antes FROM public.produtos WHERE codigo = 'TESTE-001';
  r := cn1_teste.so_login(cn1_teste.dono(), format($q$SELECT public.fechar_venda_v2_cn(%L::uuid, %L::uuid, 'x', 'Balcão', 'Pix', 0, 0, 'Retira no balcão', NULL,
         jsonb_build_array(jsonb_build_object('id', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'codigo', 'TESTE-001', 'nome', 'Produto teste', 'qtd', 2, 'preco', 370, 'min', 300)))::text$q$,
         cn1_teste.cn(), c))::jsonb;
  vid := COALESCE((r->>'venda_id')::uuid, (r->>'id')::uuid);
  PERFORM cn1_teste.ok(vid IS NOT NULL, 'C6 venda Pix à vista fechada pelo fluxo real');
  PERFORM cn1_teste.ok((SELECT status = 'Pago' AND valor_pago = total FROM public.vendas WHERE id = vid), 'C6 venda à vista nasce com valor_pago = total');
  PERFORM cn1_teste.ok((SELECT valor_usado FROM public.clientes WHERE id = c) = 900, 'C6 venda à vista não mexe no valor_usado');
  PERFORM cn1_teste.como(cn1_teste.dono(), format('SELECT public.cancelar_venda_cn(%L::uuid, %L)::text', vid, 'teste à vista'));
  PERFORM cn1_teste.ok((SELECT status FROM public.vendas WHERE id = vid) = 'Cancelado', 'C6 venda à vista sem pagamento posterior pode ser cancelada');
  PERFORM cn1_teste.ok((SELECT estoque FROM public.produtos WHERE codigo = 'TESTE-001') = estoque_antes, 'C6 cancelamento devolve o estoque');
  PERFORM cn1_teste.ok((SELECT valor_usado FROM public.clientes WHERE id = c) = 900, 'C6 cancelamento à vista não mexe no valor_usado');

  -- venda a prazo pelo fluxo real nasce com valor_pago 0 e soma no restante
  r := cn1_teste.so_login(cn1_teste.dono(), format($q$SELECT public.fechar_venda_v2_cn(%L::uuid, %L::uuid, 'x', 'Balcão', 'A prazo', 30, 0, 'Retira no balcão', NULL,
         jsonb_build_array(jsonb_build_object('id', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'codigo', 'TESTE-001', 'nome', 'Produto teste', 'qtd', 1, 'preco', 370, 'min', 300)))::text$q$,
         cn1_teste.cn(), c))::jsonb;
  vid := COALESCE((r->>'venda_id')::uuid, (r->>'id')::uuid);
  PERFORM cn1_teste.ok((SELECT status = 'Em aberto' AND valor_pago = 0 FROM public.vendas WHERE id = vid), 'C6 venda a prazo nasce Em aberto com valor_pago 0');
  PERFORM cn1_teste.ok((SELECT valor_usado FROM public.clientes WHERE id = c) = 1270, 'C6 venda a prazo soma 370 ao valor_usado (900 + 370)');
  -- cancelar a prazo sem pagamento posterior: devolve o limite
  PERFORM cn1_teste.como(cn1_teste.dono(), format('SELECT public.cancelar_venda_cn(%L::uuid, %L)::text', vid, 'teste a prazo'));
  PERFORM cn1_teste.ok((SELECT valor_usado FROM public.clientes WHERE id = c) = 900, 'C6 cancelar nota a prazo sem pagamento volta valor_usado a 900');

  -- saldo anterior lançado manualmente
  PERFORM cn1_teste.como(cn1_teste.dono(), format('SELECT public.lancar_saldo_receber_cn(%L::uuid, %L::uuid, 250, %L::date, %L)::text',
                                                   cn1_teste.farias(), c, current_date + 10, 'saldo teste'));
  PERFORM cn1_teste.ok((SELECT valor_usado FROM public.clientes WHERE id = c) = 1150, 'C6 saldo anterior soma 250 ao valor_usado');

  -- resumo A receber usa o restante
  PERFORM cn1_teste.ok(cn1_teste.como(cn1_teste.dono(), 'SELECT public.resumo_receber_cn()::text') IS NOT NULL, 'C6 resumo_receber_cn responde');

  -- consistência geral: valor_usado de todos = soma dos restantes
  PERFORM cn1_teste.ok(NOT EXISTS (
    SELECT 1 FROM public.clientes cl
    WHERE cl.cliente_id = 'cn-variedades'
      AND cl.valor_usado <> COALESCE((SELECT sum(v.total - v.valor_pago) FROM public.vendas v
                                      WHERE v.cliente_ref_id = cl.id AND v.status IN ('Em aberto','Vencido')), 0)),
    'C6 valor_usado de todos os clientes = soma do restante das notas abertas');
  PERFORM cn1_teste.ok(NOT EXISTS (
    SELECT 1 FROM public.vendas v
    WHERE v.valor_pago <> COALESCE((SELECT sum(a.valor_aplicado) FROM public.pagamento_alocacoes a WHERE a.venda_id = v.id), 0)
      AND v.status IN ('Em aberto','Vencido')),
    'C6 valor_pago das notas abertas = soma das alocações');
END $$;

-- ---------------------------------------------------------------------------
-- Cenário 7 (decisão 1B): cliente com nota vencida no PDV
--   vendedor é barrado com o motivo certo; dono/gerente sem aprovação também;
--   dono com aprovação fecha a venda e o aprovador fica registrado.
--   Outros motivos (preço mínimo, limite) também aparecem por extenso.
-- ---------------------------------------------------------------------------
DO $$
DECLARE c uuid; c2 uuid; msg text; r jsonb; vid uuid; aud record; itens text;
BEGIN
  itens := $i$jsonb_build_array(jsonb_build_object('codigo','TESTE-001','qtd',1,'preco',370))$i$;
  c := cn1_teste.cliente('Teste C7 Vencido');
  PERFORM cn1_teste.nota(c, cn1_teste.cn(), 500, current_date - 5, now() - interval '40 days');
  PERFORM cn1_teste.nota(c, cn1_teste.cn(), 250.5, current_date - 1, now() - interval '31 days');
  -- deixa o cadastro "desatualizado" (como estaria antes do recálculo): o fechamento recalcula sozinho
  UPDATE public.vendas SET status = 'Em aberto' WHERE cliente_ref_id = c;
  UPDATE public.clientes SET valor_vencido = 0 WHERE id = c;

  msg := cn1_teste.erro_login(cn1_teste.vendedor(), format('SELECT public.fechar_venda_v2_cn(%L::uuid, %L::uuid, %L, %L, %L, 30, 0, %L, NULL, %s)::text',
           cn1_teste.cn(), c, 'x', 'Balcão', 'A prazo', 'Retira no balcão', itens));
  PERFORM cn1_teste.ok(msg LIKE 'Venda precisa de liberação: cliente com R$ 750,50 vencido em 2 nota(s)%', 'C7 vendedor barrado com valor e quantidade de notas vencidas: ' || coalesce(msg,'(sem erro)'));
  PERFORM cn1_teste.ok(msg LIKE '%Chame o gerente para liberar.', 'C7 vendedor recebe "chame o gerente para liberar"');
  PERFORM cn1_teste.ok(msg NOT LIKE '%abaixo do mínimo, fora do limite%', 'C7 frase genérica antiga não aparece mais');
  PERFORM cn1_teste.ok((SELECT count(*) FROM public.vendas WHERE cliente_ref_id = c) = 2, 'C7 venda barrada não grava nada');

  msg := cn1_teste.erro_login(cn1_teste.dono(), format('SELECT public.fechar_venda_v2_cn(%L::uuid, %L::uuid, %L, %L, %L, 30, 0, %L, NULL, %s)::text',
           cn1_teste.cn(), c, 'x', 'Balcão', 'A prazo', 'Retira no balcão', itens));
  PERFORM cn1_teste.ok(msg LIKE 'Venda precisa de aprovação: cliente com R$ 750,50 vencido em 2 nota(s)%Aprovar esta venda%', 'C7 dono sem aprovação recebe o motivo e o caminho');

  r := cn1_teste.so_login(cn1_teste.dono(), format('SELECT public.fechar_venda_v2_cn(%L::uuid, %L::uuid, %L, %L, %L, 30, 0, %L, %L, %s)::text',
           cn1_teste.cn(), c, 'x', 'Balcão', 'A prazo', 'Retira no balcão', 'dono.teste@exemplo.invalid', itens))::jsonb;
  vid := (r->>'id')::uuid;
  PERFORM cn1_teste.ok(vid IS NOT NULL AND (SELECT status FROM public.vendas WHERE id = vid) = 'Em aberto', 'C7 dono com aprovação fecha a venda a prazo');
  PERFORM cn1_teste.ok((SELECT abaixo_minimo_autorizado_por FROM public.vendas WHERE id = vid) = 'dono.teste@exemplo.invalid', 'C7 aprovador gravado na venda');
  SELECT * INTO aud FROM public.auditoria WHERE acao = 'liberacao_venda' AND registro_id = vid::text;
  PERFORM cn1_teste.ok(FOUND AND aud.usuario_email = 'dono.teste@exemplo.invalid', 'C7 auditoria registra quem aprovou');
  PERFORM cn1_teste.ok(aud.detalhes->'motivos'->>0 LIKE 'cliente com R$ 750,50 vencido em 2 nota(s)', 'C7 auditoria guarda o motivo da liberação');
  PERFORM cn1_teste.ok((SELECT valor_vencido FROM public.clientes WHERE id = c) = 750.50 AND (SELECT valor_usado FROM public.clientes WHERE id = c) = 1120.50,
                       'C7 saldo recalculado: vencido 750,50 e usado 1120,50');

  -- preço mínimo: motivo próprio, mesmo à vista
  msg := cn1_teste.erro_login(cn1_teste.vendedor(), format('SELECT public.fechar_venda_v2_cn(%L::uuid, NULL, %L, %L, %L, 0, 0, %L, NULL, %s)::text',
           cn1_teste.cn(), 'x', 'Balcão', 'Pix', 'Retira no balcão', $i$jsonb_build_array(jsonb_build_object('codigo','TESTE-001','qtd',1,'preco',200))$i$));
  PERFORM cn1_teste.ok(msg LIKE 'Venda precisa de liberação: Lote Enxoval Sintetico (Teste) abaixo do preço mínimo%', 'C7 preço mínimo tem mensagem própria');

  -- desconto acima do permitido
  msg := cn1_teste.erro_login(cn1_teste.vendedor(), format('SELECT public.fechar_venda_v2_cn(%L::uuid, NULL, %L, %L, %L, 0, 15, %L, NULL, %s)::text',
           cn1_teste.cn(), 'x', 'Balcão', 'Pix', 'Retira no balcão', itens));
  PERFORM cn1_teste.ok(msg LIKE '%desconto de 15% acima do permitido (10%)%', 'C7 desconto acima do permitido tem mensagem própria');

  -- limite estourado, sem vencido
  c2 := cn1_teste.cliente('Teste C7 Limite');
  UPDATE public.clientes SET limite_credito = 300 WHERE id = c2;
  msg := cn1_teste.erro_login(cn1_teste.vendedor(), format('SELECT public.fechar_venda_v2_cn(%L::uuid, %L::uuid, %L, %L, %L, 30, 0, %L, NULL, %s)::text',
           cn1_teste.cn(), c2, 'x', 'Balcão', 'A prazo', 'Retira no balcão', itens));
  PERFORM cn1_teste.ok(msg LIKE 'Venda precisa de liberação: limite de crédito estourado (disponível R$ 300,00, venda R$ 370,00)%', 'C7 limite estourado tem mensagem própria');
  PERFORM cn1_teste.ok(msg NOT LIKE '%vencido%', 'C7 limite estourado não fala em vencido');
END $$;

DROP SCHEMA cn1_teste CASCADE;
DO $$ BEGIN RAISE NOTICE 'TODOS OS TESTES CN-1 PASSARAM'; END $$;
