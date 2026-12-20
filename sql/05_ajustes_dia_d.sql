-- ============================================================================
-- Ajustes do Dia D · MIGRAÇÃO (limite de crédito sem travar + convite da equipe)
-- Branch: ajustes-dia-d   ·   Base: main 3c8dcfa
-- ----------------------------------------------------------------------------
-- NÃO APLICAR EM PRODUÇÃO (tino-painel) SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Esta migração foi testada só em Postgres local com base fictícia pelo revisor; nunca aplicada no Supabase real.
--
-- O que faz, em UMA transação (se qualquer passo falhar, nada é gravado):
--   A. Limite de crédito deixa de travar a venda a prazo (decisão temporária do dono).
--      Cria a chave cn_privado.trava_limite_credito_ativa() (hoje = false) e recria
--      cn_privado.concluir_v2 IGUAL à do banco, mudando UMA linha: o motivo
--      "limite de crédito estourado" só entra quando a chave estiver ligada.
--      Cliente bloqueado e nota vencida continuam travando como antes.
--   B. Convite da equipe: tabela cn_privado.convites_equipe e as funções para o dono
--      gerar, consultar e cancelar o link de cadastro, mais a validação usada pela
--      Edge Function solicitar-acesso-cn.
--
-- Conferência opcional antes de aplicar (somente leitura). Deve devolver
-- 388a2739a76409965ad06f6bf964a119:
--   select md5(prosrc) from pg_proc
--   where oid = 'cn_privado.concluir_v2(uuid,integer,uuid,uuid,text,integer,numeric,text,text,jsonb,jsonb,uuid,boolean)'::regprocedure;
--
-- Reversão: sql/06_rollback_ajustes_dia_d.sql
-- ============================================================================

BEGIN;

-- 0. Travas de segurança ----------------------------------------------------------
DO $$
DECLARE
  f regprocedure := to_regprocedure('cn_privado.concluir_v2(uuid,integer,uuid,uuid,text,integer,numeric,text,text,jsonb,jsonb,uuid,boolean)');
BEGIN
  IF to_regclass('cn_privado.bkp_20261220_funcoes') IS NOT NULL THEN
    RAISE EXCEPTION 'Ajustes do Dia D já aplicados (cn_privado.bkp_20261220_funcoes existe). Nada foi alterado.';
  END IF;
  IF f IS NULL THEN
    RAISE EXCEPTION 'cn_privado.concluir_v2 não encontrada com a assinatura esperada. Nada foi alterado.';
  END IF;
  -- A função abaixo foi copiada do banco em 20/12/2026. Se alguém mudou a função depois
  -- disso, para aqui: é preciso refazer a cópia, senão a mudança seria perdida.
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = f) <> '388a2739a76409965ad06f6bf964a119' THEN
    RAISE EXCEPTION 'cn_privado.concluir_v2 do banco está diferente da cópia usada nesta migração. Nada foi alterado.';
  END IF;
END
$$;

-- 1. Backup da função que será substituída -----------------------------------------
CREATE TABLE cn_privado.bkp_20261220_funcoes AS
  SELECT p.oid::regprocedure::text AS assinatura,
         pg_get_functiondef(p.oid)  AS definicao,
         p.proacl::text             AS acl
  FROM pg_proc p
  WHERE p.oid = to_regprocedure('cn_privado.concluir_v2(uuid,integer,uuid,uuid,text,integer,numeric,text,text,jsonb,jsonb,uuid,boolean)');

REVOKE ALL ON cn_privado.bkp_20261220_funcoes FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON cn_privado.bkp_20261220_funcoes FROM anon, authenticated';
  END IF;
END $$;

-- ============================================================================
-- A. LIMITE DE CRÉDITO SEM TRAVAR
-- ============================================================================

-- A.1 A CHAVE. Este é o ÚNICO lugar do banco para religar a trava do limite:
--     troque "select false" por "select true" e rode só este CREATE OR REPLACE.
--     (No app, a constante TRAVAR_LIMITE_CREDITO do app.js deve acompanhar.)
CREATE OR REPLACE FUNCTION cn_privado.trava_limite_credito_ativa()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select false
$function$;

REVOKE ALL ON FUNCTION cn_privado.trava_limite_credito_ativa() FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION cn_privado.trava_limite_credito_ativa() FROM anon, authenticated';
  END IF;
END $$;

-- A.2 concluir_v2: cópia exata da função do banco; a ÚNICA linha diferente é
--       if cn_privado.trava_limite_credito_ativa() and cli.valor_usado + total > cli.limite_credito then
--     (antes: if cli.valor_usado + total > cli.limite_credito then)
--     CREATE OR REPLACE mantém dono e permissões da função como estão hoje.
CREATE OR REPLACE FUNCTION cn_privado.concluir_v2(r_id uuid, r_versao integer, e_id uuid, cli_id uuid, forma text, prazo integer, desconto numeric, entrega text, autorizacao text, itens jsonb, p_cheques jsonb DEFAULT NULL::jsonb, p_pix_id uuid DEFAULT NULL::uuid, exigir_cheques boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ator public.usuarios_painel%rowtype;
  vendedor public.usuarios_painel%rowtype;
  cli public.clientes%rowtype;
  prod public.produtos%rowtype;
  pix_row public.pix_do_dia%rowtype;
  responsavel uuid := auth.uid();
  venda_id uuid;
  numero text;
  meio_valido boolean;
  varejo boolean;
  bloqueio boolean := false;
  motivos text[] := '{}';
  qtd_vencidas integer := 0;
  valor_unit numeric;
  liquido_unit numeric;
  quantidade integer;
  item jsonb;
  itens_validados jsonb := '[]'::jsonb;
  base numeric(12,2) := 0;
  total numeric(12,2);
  desconto_valor numeric(12,2);
  vencimento date;
  situacao text;
  aprovador text;
  chq_item jsonb;
  chq_banco text;
  chq_numero text;
  chq_titular text;
  chq_val numeric(12,2);
  chq_data date;
  chq_qtd integer := 0;
  pix_usado_id uuid := null;
  hoje_loja date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into ator from public.usuarios_painel u where u.cliente_id = 'cn-variedades'
    and u.auth_user_id = auth.uid() and u.ativo and u.papel in ('vendedor','gerente','dono');
  if not found then raise exception 'Seu acesso ainda precisa ser liberado.'; end if;

  if r_id is not null then
    delete from public.venda_rascunhos_cn r where r.id = r_id and r.versao = r_versao
      and (r.usuario_id = auth.uid() or ator.papel in ('gerente','dono')) returning r.usuario_id into responsavel;
    if not found then raise exception 'O rascunho já foi atualizado ou finalizado. Confira a lista.'; end if;
  end if;
  select * into vendedor from public.usuarios_painel u where u.cliente_id = 'cn-variedades' and u.auth_user_id = responsavel;
  if not found then raise exception 'Vendedor do pedido não encontrado.'; end if;

  select lower(coalesce(nome_fantasia,'') || ' ' || coalesce(razao_social,'')) like '%farias%' into varejo
    from public.empresas where id = e_id and cliente_id = 'cn-variedades' and ativa;
  if not found then raise exception 'Escolha uma empresa ativa.'; end if;

  meio_valido := case when varejo
    then forma in ('Cartão de Crédito','Pix','Cartão de Débito','Dinheiro','Cheque','A prazo')
    else forma in ('A prazo','Cartão (Stone)','Dinheiro','Pix','Cheque','Link Cartão') end;
  if meio_valido is distinct from true then raise exception 'Escolha uma forma de pagamento válida.'; end if;

  if forma = 'Cheque' and exigir_cheques then
    if p_cheques is null or jsonb_typeof(p_cheques) <> 'array' or jsonb_array_length(p_cheques) = 0 then
      raise exception 'Informe pelo menos um cheque antes de finalizar a venda.';
    end if;
  end if;

  if desconto is null or desconto < 0 or desconto > 50 then raise exception 'Desconto inválido.'; end if;
  if jsonb_typeof(itens) is distinct from 'array' then raise exception 'Pedido sem itens.'; end if;
  if jsonb_array_length(itens) not between 1 and 500 then raise exception 'Quantidade de produtos no pedido inválida.'; end if;

  if cli_id is not null then
    select * into cli from public.clientes where id = cli_id and cliente_id = 'cn-variedades' for update;
    if not found then raise exception 'Cliente não encontrado.'; end if;
    -- CN-1: saldo real (aberto/vencido) antes de checar crédito
    perform cn_privado.recalcular_saldo_cliente(cli_id);
    select * into cli from public.clientes where id = cli_id and cliente_id = 'cn-variedades';
  end if;

  for item in select value from jsonb_array_elements(itens) order by value->>'codigo' loop
    select * into prod from public.produtos p
      where p.cliente_id = 'cn-variedades' and p.codigo = item->>'codigo' and p.ativo for update;
    if not found then raise exception 'Produto indisponível: %', item->>'codigo'; end if;
    quantidade := (item->>'qtd')::integer;
    valor_unit := round(coalesce((item->>'preco')::numeric, prod.preco), 2);
    if quantidade is null or quantidade <= 0 or valor_unit is null or not (valor_unit between 0.01 and 9999999999.99)
      then raise exception 'Preço ou quantidade inválidos para %.', prod.nome; end if;
    liquido_unit := round(valor_unit * (1 - desconto / 100), 2);
    -- CN-1 (decisão 1B): cada trava diz o motivo, em vez de uma frase genérica
    if liquido_unit < coalesce(nullif(prod.preco_minimo,0), round(prod.preco * 0.9,2)) then
      motivos := motivos || format('%s abaixo do preço mínimo', prod.nome);
    end if;
    if desconto > coalesce(prod.desc_max_pct, 10)
       and not (format('desconto de %s%% acima do permitido (%s%%)', desconto, coalesce(prod.desc_max_pct, 10)) = any(motivos)) then
      motivos := motivos || format('desconto de %s%% acima do permitido (%s%%)', desconto, coalesce(prod.desc_max_pct, 10));
    end if;
    base := base + valor_unit * quantidade;
    itens_validados := itens_validados || jsonb_build_array(jsonb_build_object(
      'id',prod.id,'codigo',prod.codigo,'nome',prod.nome,'qtd',quantidade,'preco',valor_unit,'min',prod.preco_minimo));
  end loop;

  desconto_valor := round(base * desconto / 100, 2);
  total := base - desconto_valor;

  if forma = 'A prazo' then
    if cli_id is null then raise exception 'Escolha um cliente para a venda a prazo.'; end if;
    if prazo is null or prazo not between 1 and 365 then raise exception 'Escolha um prazo válido.'; end if;
    if cli.bloqueado then
      motivos := motivos || 'cliente bloqueado no cadastro'::text;
    end if;
    if cli.valor_vencido > 0 then
      select count(*) into qtd_vencidas from public.vendas v
        where v.cliente_id = 'cn-variedades' and v.cliente_ref_id = cli_id and v.status = 'Vencido';
      motivos := motivos || format('cliente com R$ %s vencido em %s nota(s)',
        translate(to_char(cli.valor_vencido, 'FM999,999,990.00'), ',.', '.,'), greatest(qtd_vencidas, 1));
    end if;
    if cn_privado.trava_limite_credito_ativa() and cli.valor_usado + total > cli.limite_credito then
      motivos := motivos || format('limite de crédito estourado (disponível R$ %s, venda R$ %s)',
        translate(to_char(greatest(0, cli.limite_credito - cli.valor_usado), 'FM999,999,990.00'), ',.', '.,'),
        translate(to_char(total, 'FM999,999,990.00'), ',.', '.,'));
    end if;
    situacao := 'Em aberto';
    vencimento := hoje_loja + prazo;
  else
    situacao := 'Pago';
  end if;

  bloqueio := coalesce(array_length(motivos, 1), 0) > 0;
  if bloqueio then
    if ator.papel not in ('gerente','dono') then
      raise exception 'Venda precisa de liberação: %. Chame o gerente para liberar.', array_to_string(motivos, '; ');
    end if;
    if nullif(btrim(autorizacao),'') is null then
      raise exception 'Venda precisa de aprovação: %. Toque em "Aprovar esta venda" e finalize de novo.', array_to_string(motivos, '; ');
    end if;
    aprovador := coalesce(nullif(ator.email,''), ator.nome);
  end if;

  if forma = 'Pix' and p_pix_id is not null then
    update public.pix_do_dia
      set valor_recebido = valor_recebido + total
      where id = p_pix_id and cliente_id = 'cn-variedades'
      returning * into pix_row;
    if found then
      pix_usado_id := pix_row.id;
    end if;
  end if;

  insert into public.vendas (cliente_id, empresa_id, cliente_ref_id, cliente_nome, vendedor_nome,
    vendedor_auth_id, status, subtotal, desconto_pct, desconto_valor, total, valor_pago, forma_pagamento, prazo_dias,
    data_vencimento, entrega_tipo, abaixo_minimo_autorizado_por, pix_do_dia_id)
  values ('cn-variedades',e_id,cli_id,coalesce(cli.nome,'Consumidor Final'),vendedor.nome,responsavel,situacao,
    base,desconto,desconto_valor,total,case when situacao = 'Pago' then total else 0 end,
    forma,case when vencimento is null then 0 else prazo end,
    vencimento,coalesce(entrega,'Retira no balcão'),aprovador,pix_usado_id)
  returning id, numero_pedido into venda_id, numero;

  for item in select value from jsonb_array_elements(itens_validados) loop
    quantidade := (item->>'qtd')::integer;
    valor_unit := (item->>'preco')::numeric;
    insert into public.venda_itens (venda_id,produto_id,produto_codigo,produto_nome,qtd,preco_unit,subtotal,preco_minimo_no_momento)
      values (venda_id,(item->>'id')::uuid,item->>'codigo',item->>'nome',quantidade,valor_unit,valor_unit*quantidade,(item->>'min')::numeric);
    update public.produtos set estoque = greatest(0, estoque - quantidade), atualizado_em = now() where id = (item->>'id')::uuid;
  end loop;

  if forma = 'Cheque' and p_cheques is not null and jsonb_typeof(p_cheques) = 'array' and jsonb_array_length(p_cheques) > 0 then
    for chq_item in select value from jsonb_array_elements(p_cheques) loop
      chq_banco := btrim(coalesce(chq_item->>'banco', ''));
      chq_numero := btrim(coalesce(chq_item->>'numero', ''));
      chq_titular := btrim(coalesce(chq_item->>'titular', ''));
      chq_val := round(coalesce((chq_item->>'valor')::numeric, 0), 2);
      chq_data := coalesce(nullif(chq_item->>'data_cheque', '')::date, hoje_loja);

      if chq_banco = '' or chq_numero = '' or chq_titular = '' or chq_val <= 0 then
        raise exception 'Preencha banco, número, titular e valor maior que zero em todos os cheques.';
      end if;

      insert into public.cheques (
        cliente_id, empresa_id, banco, numero, titular, valor, data_cheque,
        status, cliente_ref_id, cliente_nome, venda_id, observacoes, criado_por
      ) values (
        'cn-variedades', e_id, chq_banco, chq_numero, chq_titular, chq_val, chq_data,
        'Em caixa', cli_id,
        coalesce(nullif(btrim(coalesce(cli.nome, '')), ''), chq_titular),
        venda_id,
        coalesce(chq_item->>'observacoes', ''),
        auth.uid()
      );
      chq_qtd := chq_qtd + 1;
    end loop;
  end if;

  if vencimento is not null then
    perform cn_privado.recalcular_saldo_cliente(cli_id);
  end if;

  if aprovador is not null then
    insert into public.auditoria (cliente_id,usuario_email,acao,tabela,registro_id,detalhes)
      values ('cn-variedades',aprovador,'liberacao_venda','vendas',venda_id::text,
        jsonb_build_object('numero_pedido',numero,'desconto_pct',desconto,'total',total,
          'motivos',to_jsonb(motivos),'aprovado_por',aprovador,'papel_aprovador',ator.papel));
  end if;

  return jsonb_build_object(
    'id', venda_id,
    'numero_pedido', numero,
    'subtotal', base,
    'desconto_valor', desconto_valor,
    'total', total,
    'data_vencimento', vencimento,
    'status', situacao,
    'cheques_registrados', chq_qtd,
    'pix_registrado', pix_usado_id is not null
  );
end
$function$;

-- ============================================================================
-- B. CONVITE DA EQUIPE (link de cadastro)
-- ============================================================================

-- B.1 Tabela dos convites. Fica no esquema privado: o app nunca lê nem grava direto.
CREATE TABLE cn_privado.convites_equipe (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id text NOT NULL DEFAULT 'cn-variedades',
  codigo     text NOT NULL UNIQUE,
  criado_por uuid NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  expira_em  timestamptz NOT NULL,
  ativo      boolean NOT NULL DEFAULT true
);
-- No máximo um convite ativo por vez
CREATE UNIQUE INDEX convites_equipe_um_ativo_uidx
  ON cn_privado.convites_equipe (cliente_id) WHERE ativo;

ALTER TABLE cn_privado.convites_equipe ENABLE ROW LEVEL SECURITY;  -- sem política: ninguém acessa direto
REVOKE ALL ON cn_privado.convites_equipe FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON cn_privado.convites_equipe FROM anon, authenticated';
  END IF;
END $$;

-- B.2 Dono gera o convite: desativa os anteriores e cria um código novo, válido por 7 dias.
--     Código = 32 caracteres sorteados pelo banco (gen_random_uuid), impossível de adivinhar.
CREATE FUNCTION cn_privado.gerar_convite_equipe()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  novo cn_privado.convites_equipe%rowtype;
begin
  if cn_privado.papel() is distinct from 'dono' then raise exception 'Somente o dono pode gerar o convite da equipe.'; end if;
  update cn_privado.convites_equipe set ativo = false where cliente_id = 'cn-variedades' and ativo;
  insert into cn_privado.convites_equipe (cliente_id, codigo, criado_por, expira_em)
    values ('cn-variedades', replace(gen_random_uuid()::text, '-', ''), auth.uid(), now() + interval '7 days')
    returning * into novo;
  return jsonb_build_object('codigo', novo.codigo, 'expira_em', novo.expira_em);
end
$function$;

-- B.3 Dono consulta o convite ativo (null quando não há ou já venceu)
CREATE FUNCTION cn_privado.convite_equipe_atual()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  atual jsonb;
begin
  if cn_privado.papel() is distinct from 'dono' then raise exception 'Somente o dono pode ver o convite da equipe.'; end if;
  select jsonb_build_object('codigo', c.codigo, 'expira_em', c.expira_em) into atual
    from cn_privado.convites_equipe c
    where c.cliente_id = 'cn-variedades' and c.ativo and c.expira_em > now();
  return atual;
end
$function$;

-- B.4 Dono cancela o convite: o link enviado deixa de funcionar na hora
CREATE FUNCTION cn_privado.cancelar_convite_equipe()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if cn_privado.papel() is distinct from 'dono' then raise exception 'Somente o dono pode cancelar o convite da equipe.'; end if;
  update cn_privado.convites_equipe set ativo = false where cliente_id = 'cn-variedades' and ativo;
end
$function$;

REVOKE ALL ON FUNCTION cn_privado.gerar_convite_equipe(), cn_privado.convite_equipe_atual(),
                       cn_privado.cancelar_convite_equipe() FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION cn_privado.gerar_convite_equipe(), cn_privado.convite_equipe_atual(), cn_privado.cancelar_convite_equipe() FROM anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION cn_privado.gerar_convite_equipe(), cn_privado.convite_equipe_atual(), cn_privado.cancelar_convite_equipe() TO authenticated';
  END IF;
END $$;

-- B.5 Portas públicas chamadas pelo app (mesmo padrão de definir_perfil_cn).
--     Só usuário logado chama; quem não é dono recebe erro da função privada.
CREATE FUNCTION public.gerar_convite_equipe_cn()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select cn_privado.gerar_convite_equipe()
$function$;

CREATE FUNCTION public.convite_equipe_atual_cn()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select cn_privado.convite_equipe_atual()
$function$;

CREATE FUNCTION public.cancelar_convite_equipe_cn()
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select cn_privado.cancelar_convite_equipe()
$function$;

-- B.6 Validação do código, usada SÓ pela Edge Function solicitar-acesso-cn (service_role).
--     É SECURITY DEFINER aqui mesmo para não depender de permissão no esquema privado.
--     Nunca liberar para anon/authenticated: seria um jeito de testar códigos pelo app.
CREATE FUNCTION public.validar_convite_equipe_cn(p_codigo text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from cn_privado.convites_equipe c
    where c.cliente_id = 'cn-variedades' and c.codigo = p_codigo and c.ativo and c.expira_em > now()
  )
$function$;

REVOKE ALL ON FUNCTION public.gerar_convite_equipe_cn(), public.convite_equipe_atual_cn(),
                       public.cancelar_convite_equipe_cn(), public.validar_convite_equipe_cn(text) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.gerar_convite_equipe_cn(), public.convite_equipe_atual_cn(), public.cancelar_convite_equipe_cn(), public.validar_convite_equipe_cn(text) FROM anon, authenticated, service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.gerar_convite_equipe_cn(), public.convite_equipe_atual_cn(), public.cancelar_convite_equipe_cn() TO authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.validar_convite_equipe_cn(text) TO service_role';
  END IF;
END $$;

COMMIT;
