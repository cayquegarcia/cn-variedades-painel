-- ============================================================================
-- CN-1 · Contas a Prazo (Essencial e Segurança) · MIGRAÇÃO
-- Branch: codex/contas-a-prazo-cn   ·   Base: main 89231c7a
-- ----------------------------------------------------------------------------
-- NÃO APLICAR EM PRODUÇÃO (tino-painel) SEM O 2º ACEITE EXPLÍCITO DO CAYQUE.
-- Antes de aplicar: rodar sql/03_dry_run_somente_leitura.sql e conferir.
--
-- Tudo roda em UMA transação. Se qualquer passo falhar, nada é gravado.
-- Reversão: sql/02_rollback_contas_a_prazo.sql
-- ============================================================================

BEGIN;

-- 0. Trava contra reaplicação --------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'vendas' AND column_name = 'valor_pago'
  ) THEN
    RAISE EXCEPTION 'CN-1 já aplicada (vendas.valor_pago existe). Nada foi alterado.';
  END IF;
  IF to_regclass('cn_privado.bkp_20261217_funcoes') IS NOT NULL THEN
    RAISE EXCEPTION 'Backup cn_privado.bkp_20261217_* já existe. Confira antes de reaplicar.';
  END IF;
END
$$;

-- 1. Backups de salvaguarda (antes de qualquer alteração) ----------------------
CREATE TABLE cn_privado.bkp_20261217_vendas AS
  SELECT id, status, total, forma_pagamento, empresa_id, cliente_ref_id, data_vencimento
  FROM public.vendas WHERE cliente_id = 'cn-variedades';

CREATE TABLE cn_privado.bkp_20261217_clientes AS
  SELECT id, valor_usado, valor_vencido, atualizado_em
  FROM public.clientes WHERE cliente_id = 'cn-variedades';

CREATE TABLE cn_privado.bkp_20261217_pagamentos_clientes AS
  SELECT id, empresa_id, venda_id, cliente_ref_id, valor, data_pagamento, criado_em
  FROM public.pagamentos_clientes WHERE cliente_id = 'cn-variedades';

-- Definição original de cada função que esta migração substitui ou remove.
CREATE TABLE cn_privado.bkp_20261217_funcoes AS
  SELECT p.oid::regprocedure::text AS assinatura,
         pg_get_functiondef(p.oid)  AS definicao,
         p.proacl::text             AS acl
  FROM pg_proc p
  WHERE p.oid IN (
    to_regprocedure('cn_privado.concluir_v2(uuid,integer,uuid,uuid,text,integer,numeric,text,text,jsonb,jsonb,uuid,boolean)'),
    to_regprocedure('public.registrar_pagamento_cliente_cn(uuid,uuid,text,numeric,text,text)'),
    to_regprocedure('public.registrar_pagamento_cliente_v2_cn(uuid,uuid,text,numeric,text,text,jsonb,uuid)'),
    to_regprocedure('public.lancar_saldo_receber_cn(uuid,uuid,numeric,date,text)'),
    to_regprocedure('public.cancelar_venda_cn(uuid,text)'),
    to_regprocedure('public.resumo_receber_cn()')
  );

REVOKE ALL ON cn_privado.bkp_20261217_vendas, cn_privado.bkp_20261217_clientes,
              cn_privado.bkp_20261217_pagamentos_clientes, cn_privado.bkp_20261217_funcoes
  FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON cn_privado.bkp_20261217_vendas, cn_privado.bkp_20261217_clientes, cn_privado.bkp_20261217_pagamentos_clientes, cn_privado.bkp_20261217_funcoes FROM anon, authenticated';
  END IF;
END $$;

-- 2. Estrutura -------------------------------------------------------------------
-- 2.1 vendas.valor_pago
ALTER TABLE public.vendas
  ADD COLUMN valor_pago numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.vendas
  ADD CONSTRAINT vendas_valor_pago_check CHECK (valor_pago >= 0 AND valor_pago <= total) NOT VALID;

-- Vendas que nascem "Pago" (à vista) já entram com valor_pago = total,
-- mesmo que venham de outra função que ainda não conhece a coluna.
CREATE OR REPLACE FUNCTION cn_privado.vendas_valor_pago_inicial()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'Pago' AND COALESCE(NEW.valor_pago, 0) = 0 THEN
    NEW.valor_pago := NEW.total;
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION cn_privado.vendas_valor_pago_inicial() FROM PUBLIC;

CREATE TRIGGER vendas_cn_valor_pago_inicial
  BEFORE INSERT ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION cn_privado.vendas_valor_pago_inicial();

-- 2.2 Idempotência da baixa
ALTER TABLE public.pagamentos_clientes ADD COLUMN idempotency_key uuid;
CREATE UNIQUE INDEX pagamentos_clientes_idempotency_key_uidx
  ON public.pagamentos_clientes (idempotency_key) WHERE idempotency_key IS NOT NULL;

-- 2.3 Rateio auditável (1 pagamento -> N notas)
CREATE TABLE public.pagamento_alocacoes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  cliente_id text DEFAULT 'cn-variedades'::text NOT NULL,
  pagamento_id uuid NOT NULL,
  venda_id uuid NOT NULL,
  valor_aplicado numeric(12,2) NOT NULL,
  criado_em timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT pagamento_alocacoes_pkey PRIMARY KEY (id),
  CONSTRAINT pagamento_alocacoes_valor_aplicado_check CHECK (valor_aplicado > 0),
  CONSTRAINT pagamento_alocacoes_pagamento_id_fkey FOREIGN KEY (pagamento_id) REFERENCES public.pagamentos_clientes(id) ON DELETE CASCADE,
  CONSTRAINT pagamento_alocacoes_venda_id_fkey FOREIGN KEY (venda_id) REFERENCES public.vendas(id) ON DELETE CASCADE
);
CREATE INDEX pagamento_alocacoes_venda_idx ON public.pagamento_alocacoes (venda_id);
CREATE INDEX pagamento_alocacoes_pagamento_idx ON public.pagamento_alocacoes (pagamento_id);

-- 2.4 Crédito do cliente (somente registrado nesta fase; uso no PDV fica para depois)
CREATE TABLE public.creditos_clientes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  cliente_id text DEFAULT 'cn-variedades'::text NOT NULL,
  cliente_ref_id uuid NOT NULL,
  empresa_id uuid NOT NULL,
  saldo numeric(12,2) DEFAULT 0 NOT NULL,
  atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT creditos_clientes_pkey PRIMARY KEY (id),
  CONSTRAINT creditos_clientes_unq UNIQUE (cliente_id, cliente_ref_id, empresa_id),
  CONSTRAINT creditos_clientes_saldo_check CHECK (saldo >= 0),
  CONSTRAINT creditos_clientes_cliente_ref_id_fkey FOREIGN KEY (cliente_ref_id) REFERENCES public.clientes(id) ON DELETE CASCADE,
  CONSTRAINT creditos_clientes_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresas(id)
);

CREATE TABLE public.credito_cliente_movimentos (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  cliente_id text DEFAULT 'cn-variedades'::text NOT NULL,
  cliente_ref_id uuid NOT NULL,
  empresa_id uuid NOT NULL,
  tipo text NOT NULL,
  valor numeric(12,2) NOT NULL,
  saldo_antes numeric(12,2) NOT NULL,
  saldo_depois numeric(12,2) NOT NULL,
  pagamento_id uuid,
  usuario_email text,
  observacoes text DEFAULT ''::text,
  criado_em timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT credito_cliente_movimentos_pkey PRIMARY KEY (id),
  CONSTRAINT credito_cliente_movimentos_tipo_check CHECK (tipo = ANY (ARRAY['credito_excedente'::text])),
  CONSTRAINT credito_cliente_movimentos_valor_check CHECK (valor > 0),
  CONSTRAINT credito_cliente_movimentos_cliente_ref_id_fkey FOREIGN KEY (cliente_ref_id) REFERENCES public.clientes(id) ON DELETE CASCADE,
  CONSTRAINT credito_cliente_movimentos_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresas(id),
  CONSTRAINT credito_cliente_movimentos_pagamento_id_fkey FOREIGN KEY (pagamento_id) REFERENCES public.pagamentos_clientes(id) ON DELETE SET NULL
);
CREATE INDEX credito_cliente_movimentos_cli_idx ON public.credito_cliente_movimentos (cliente_ref_id, criado_em DESC);

-- 2.5 RLS: gestão só LÊ; escrita apenas pelas funções SECURITY DEFINER
ALTER TABLE public.pagamento_alocacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creditos_clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credito_cliente_movimentos ENABLE ROW LEVEL SECURITY;

CREATE POLICY gestao_cn_leitura ON public.pagamento_alocacoes AS PERMISSIVE FOR SELECT TO authenticated
  USING ((cliente_id = 'cn-variedades'::text) AND ((SELECT cn_privado.papel() AS papel) = ANY (ARRAY['gerente'::text, 'dono'::text])));
CREATE POLICY gestao_cn_leitura ON public.creditos_clientes AS PERMISSIVE FOR SELECT TO authenticated
  USING ((cliente_id = 'cn-variedades'::text) AND ((SELECT cn_privado.papel() AS papel) = ANY (ARRAY['gerente'::text, 'dono'::text])));
CREATE POLICY gestao_cn_leitura ON public.credito_cliente_movimentos AS PERMISSIVE FOR SELECT TO authenticated
  USING ((cliente_id = 'cn-variedades'::text) AND ((SELECT cn_privado.papel() AS papel) = ANY (ARRAY['gerente'::text, 'dono'::text])));

REVOKE ALL ON public.pagamento_alocacoes, public.creditos_clientes, public.credito_cliente_movimentos FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON public.pagamento_alocacoes, public.creditos_clientes, public.credito_cliente_movimentos FROM anon, authenticated';
    EXECUTE 'GRANT SELECT ON public.pagamento_alocacoes, public.creditos_clientes, public.credito_cliente_movimentos TO authenticated';
    EXECUTE 'GRANT ALL ON public.pagamento_alocacoes, public.creditos_clientes, public.credito_cliente_movimentos TO service_role';
  END IF;
END $$;

-- 3. Funções internas ------------------------------------------------------------
-- 3.1 Recálculo real do saldo do cliente
CREATE OR REPLACE FUNCTION cn_privado.recalcular_saldo_cliente(p_cliente_ref_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_hoje date := (timezone('America/Sao_Paulo', now()))::date;
BEGIN
  IF p_cliente_ref_id IS NULL THEN
    RETURN;
  END IF;

  -- Nota totalmente paga vira 'Pago' (comparação em centavos)
  UPDATE public.vendas
    SET status = 'Pago'
    WHERE cliente_id = 'cn-variedades'
      AND cliente_ref_id = p_cliente_ref_id
      AND status IN ('Em aberto', 'Vencido')
      AND round(valor_pago, 2) >= round(total, 2);

  -- Nota em aberto com vencimento passado vira 'Vencido'
  UPDATE public.vendas
    SET status = 'Vencido'
    WHERE cliente_id = 'cn-variedades'
      AND cliente_ref_id = p_cliente_ref_id
      AND status = 'Em aberto'
      AND data_vencimento IS NOT NULL
      AND data_vencimento < v_hoje;

  UPDATE public.clientes c
    SET valor_usado = COALESCE((
          SELECT sum(v.total - v.valor_pago) FROM public.vendas v
          WHERE v.cliente_id = 'cn-variedades' AND v.cliente_ref_id = c.id
            AND v.status IN ('Em aberto', 'Vencido')), 0),
        valor_vencido = COALESCE((
          SELECT sum(v.total - v.valor_pago) FROM public.vendas v
          WHERE v.cliente_id = 'cn-variedades' AND v.cliente_ref_id = c.id
            AND v.status = 'Vencido'), 0),
        atualizado_em = now()
    WHERE c.id = p_cliente_ref_id AND c.cliente_id = 'cn-variedades';
END
$function$;
REVOKE ALL ON FUNCTION cn_privado.recalcular_saldo_cliente(uuid) FROM PUBLIC;

-- 3.2 Aplica um valor numa nota escolhida (opcional) e depois em FIFO
--     estritamente dentro da mesma empresa. Devolve a sobra (não aplicada).
CREATE OR REPLACE FUNCTION cn_privado.aplicar_pagamento_notas(
  p_pagamento_id uuid,
  p_cliente_ref_id uuid,
  p_empresa_id uuid,
  p_venda_id uuid,
  p_valor numeric
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_resto numeric(12,2) := round(COALESCE(p_valor, 0), 2);
  v_aplicar numeric(12,2);
  r record;
BEGIN
  IF v_resto <= 0 THEN
    RETURN 0;
  END IF;

  -- 1º: a nota escolhida
  IF p_venda_id IS NOT NULL THEN
    SELECT id, total, valor_pago INTO r
      FROM public.vendas
      WHERE id = p_venda_id AND cliente_id = 'cn-variedades'
        AND status IN ('Em aberto', 'Vencido')
      FOR UPDATE;
    IF FOUND THEN
      v_aplicar := LEAST(v_resto, r.total - r.valor_pago);
      IF v_aplicar > 0 THEN
        UPDATE public.vendas
          SET valor_pago = valor_pago + v_aplicar,
              status = CASE WHEN round(valor_pago + v_aplicar, 2) >= round(total, 2) THEN 'Pago' ELSE status END
          WHERE id = r.id;
        INSERT INTO public.pagamento_alocacoes (cliente_id, pagamento_id, venda_id, valor_aplicado)
          VALUES ('cn-variedades', p_pagamento_id, r.id, v_aplicar);
        v_resto := v_resto - v_aplicar;
      END IF;
    END IF;
  END IF;

  -- 2º: FIFO nas demais notas do mesmo cliente e da MESMA empresa
  FOR r IN
    SELECT id, total, valor_pago
    FROM public.vendas
    WHERE cliente_id = 'cn-variedades'
      AND cliente_ref_id = p_cliente_ref_id
      AND empresa_id IS NOT DISTINCT FROM p_empresa_id
      AND status IN ('Em aberto', 'Vencido')
      AND total > valor_pago
      AND (p_venda_id IS NULL OR id <> p_venda_id)
    ORDER BY data_vencimento ASC NULLS LAST, fechada_em ASC, id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_resto <= 0;
    v_aplicar := LEAST(v_resto, r.total - r.valor_pago);
    UPDATE public.vendas
      SET valor_pago = valor_pago + v_aplicar,
          status = CASE WHEN round(valor_pago + v_aplicar, 2) >= round(total, 2) THEN 'Pago' ELSE status END
      WHERE id = r.id;
    INSERT INTO public.pagamento_alocacoes (cliente_id, pagamento_id, venda_id, valor_aplicado)
      VALUES ('cn-variedades', p_pagamento_id, r.id, v_aplicar);
    v_resto := v_resto - v_aplicar;
  END LOOP;

  RETURN v_resto;
END
$function$;
REVOKE ALL ON FUNCTION cn_privado.aplicar_pagamento_notas(uuid, uuid, uuid, uuid, numeric) FROM PUBLIC;

-- 4. Migração dos dados atuais ---------------------------------------------------
-- 4.1 valor_pago das vendas já quitadas / à vista
UPDATE public.vendas
  SET valor_pago = total
  WHERE cliente_id = 'cn-variedades'
    AND (status = 'Pago' OR (status = 'Cancelado' AND forma_pagamento <> 'A prazo'));

ALTER TABLE public.vendas VALIDATE CONSTRAINT vendas_valor_pago_check;

-- 4.2 Pagamentos antigos viram alocações (o registro de pagamento NÃO é duplicado)
DO $$
DECLARE
  p record;
  v_venda record;
  v_emp uuid;
  v_aplicar numeric(12,2);
  v_sobra numeric(12,2);
  v_ja numeric(12,2);
BEGIN
  FOR p IN
    SELECT * FROM public.pagamentos_clientes
    WHERE cliente_id = 'cn-variedades' AND valor > 0
    ORDER BY data_pagamento ASC, criado_em ASC, id ASC
  LOOP
    IF p.venda_id IS NOT NULL THEN
      SELECT id, status, total, valor_pago, empresa_id, cliente_ref_id INTO v_venda
        FROM public.vendas WHERE id = p.venda_id;
      IF NOT FOUND OR v_venda.status = 'Cancelado' THEN
        CONTINUE; -- aparece no DRY-RUN como "sem destino"; nada é inventado
      END IF;
      IF p.empresa_id IS NULL AND v_venda.empresa_id IS NOT NULL THEN
        UPDATE public.pagamentos_clientes SET empresa_id = v_venda.empresa_id WHERE id = p.id;
      END IF;
      IF v_venda.status = 'Pago' THEN
        -- Nota já quitada no sistema antigo: só registra o rateio para auditoria.
        SELECT COALESCE(sum(valor_aplicado), 0) INTO v_ja
          FROM public.pagamento_alocacoes WHERE venda_id = v_venda.id;
        v_aplicar := LEAST(p.valor, v_venda.total - v_ja);
        IF v_aplicar > 0 THEN
          INSERT INTO public.pagamento_alocacoes (cliente_id, pagamento_id, venda_id, valor_aplicado, criado_em)
            VALUES ('cn-variedades', p.id, v_venda.id, v_aplicar, now());
        END IF;
      ELSE
        v_sobra := cn_privado.aplicar_pagamento_notas(
          p.id, COALESCE(p.cliente_ref_id, v_venda.cliente_ref_id), v_venda.empresa_id, v_venda.id, p.valor);
      END IF;
    ELSE
      -- Pagamento avulso antigo: empresa informada ou a da nota aberta mais antiga (FIFO)
      IF p.cliente_ref_id IS NULL THEN
        CONTINUE;
      END IF;
      v_emp := p.empresa_id;
      IF v_emp IS NULL THEN
        SELECT empresa_id INTO v_emp
          FROM public.vendas
          WHERE cliente_id = 'cn-variedades' AND cliente_ref_id = p.cliente_ref_id
            AND status IN ('Em aberto', 'Vencido') AND total > valor_pago
            AND empresa_id IS NOT NULL
          ORDER BY data_vencimento ASC NULLS LAST, fechada_em ASC, id ASC
          LIMIT 1;
        IF v_emp IS NOT NULL THEN
          UPDATE public.pagamentos_clientes SET empresa_id = v_emp WHERE id = p.id;
        END IF;
      END IF;
      IF v_emp IS NOT NULL THEN
        -- Sobra de pagamento ANTIGO não vira crédito automaticamente (fica no DRY-RUN para decisão).
        v_sobra := cn_privado.aplicar_pagamento_notas(p.id, p.cliente_ref_id, v_emp, NULL, p.valor);
      END IF;
    END IF;
  END LOOP;
END
$$;

-- 5. Funções públicas atualizadas -------------------------------------------------
-- 5.1 RPC v1 legada removida
DROP FUNCTION IF EXISTS public.registrar_pagamento_cliente_cn(uuid, uuid, text, numeric, text, text);

-- 5.2 Baixa de recebimento v2: nota escolhida ou FIFO, excedente em cascata, crédito e idempotência
DROP FUNCTION IF EXISTS public.registrar_pagamento_cliente_v2_cn(uuid, uuid, text, numeric, text, text, jsonb, uuid);

CREATE FUNCTION public.registrar_pagamento_cliente_v2_cn(
  p_cliente_ref_id uuid,
  p_venda_id uuid,
  p_referencia text,
  p_valor numeric,
  p_forma text,
  p_banco_depositado text,
  p_cheques jsonb DEFAULT NULL::jsonb,
  p_empresa_id uuid DEFAULT NULL::uuid,
  p_idempotency_key uuid DEFAULT NULL::uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'cn_privado'
AS $function$
DECLARE
  v_papel text := cn_privado.papel();
  v_ator public.usuarios_painel%ROWTYPE;
  v_email text;
  v_pag_id uuid;
  v_cli_id uuid := p_cliente_ref_id;
  v_emp_id uuid := p_empresa_id;
  v_emp_fifo uuid;
  v_cli_nome text := '';
  v_venda public.vendas%ROWTYPE;
  v_valor numeric(12,2) := round(COALESCE(p_valor, 0), 2);
  v_sobra numeric(12,2);
  v_saldo_antes numeric(12,2);
  v_qtd_emp integer;
  v_item jsonb;
  v_banco text;
  v_numero text;
  v_titular text;
  v_val numeric(12,2);
  v_data date;
  v_hoje date := (timezone('America/Sao_Paulo', now()))::date;
BEGIN
  IF v_papel IS NULL OR v_papel NOT IN ('gerente', 'dono') THEN
    RAISE EXCEPTION 'Somente gerente ou dono pode dar baixa em recebimentos.';
  END IF;

  IF v_valor <= 0 THEN
    RAISE EXCEPTION 'Informe um valor maior que zero.';
  END IF;

  -- Idempotência: mesma chave = mesmo pagamento, sem duplicar nada
  IF p_idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('cn_pagamento:' || p_idempotency_key::text, 0));
    SELECT id INTO v_pag_id FROM public.pagamentos_clientes WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_pag_id;
    END IF;
  END IF;

  SELECT * INTO v_ator FROM public.usuarios_painel
    WHERE cliente_id = 'cn-variedades' AND auth_user_id = auth.uid() AND ativo;
  v_email := COALESCE(NULLIF(v_ator.email, ''), v_ator.nome);

  IF p_venda_id IS NOT NULL THEN
    SELECT * INTO v_venda FROM public.vendas
      WHERE id = p_venda_id AND cliente_id = 'cn-variedades';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Nota não encontrada.';
    END IF;
    IF v_venda.status NOT IN ('Em aberto', 'Vencido') THEN
      RAISE EXCEPTION 'A nota % não está em aberto (situação: %). Atualize a tela.', v_venda.numero_pedido, v_venda.status;
    END IF;
    IF v_cli_id IS NULL THEN
      v_cli_id := v_venda.cliente_ref_id;
    ELSIF v_venda.cliente_ref_id IS DISTINCT FROM v_cli_id THEN
      RAISE EXCEPTION 'A nota escolhida pertence a outro cliente.';
    END IF;
    -- A empresa da nota manda (isolamento por empresa)
    v_emp_fifo := v_venda.empresa_id;
    v_emp_id := COALESCE(v_venda.empresa_id, p_empresa_id);
  ELSE
    IF v_cli_id IS NULL THEN
      RAISE EXCEPTION 'Escolha o cliente do pagamento.';
    END IF;
    IF v_emp_id IS NULL THEN
      SELECT count(DISTINCT empresa_id), min(empresa_id::text)::uuid INTO v_qtd_emp, v_emp_id
        FROM public.vendas
        WHERE cliente_id = 'cn-variedades' AND cliente_ref_id = v_cli_id
          AND status IN ('Em aberto', 'Vencido') AND empresa_id IS NOT NULL;
      IF v_qtd_emp <> 1 THEN
        RAISE EXCEPTION 'Escolha a empresa do pagamento (o cliente tem notas em mais de uma empresa ou nenhuma nota aberta).';
      END IF;
    END IF;
    v_emp_fifo := v_emp_id;
  END IF;

  IF v_emp_id IS NOT NULL THEN
    PERFORM 1 FROM public.empresas WHERE id = v_emp_id AND cliente_id = 'cn-variedades';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Empresa inválida.';
    END IF;
  END IF;

  -- Trava o cliente: baixas simultâneas do mesmo cliente entram em fila
  SELECT nome INTO v_cli_nome FROM public.clientes
    WHERE id = v_cli_id AND cliente_id = 'cn-variedades' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado.';
  END IF;

  -- Reconfere a nota já com o cliente travado (outra baixa pode ter quitado antes)
  IF p_venda_id IS NOT NULL THEN
    PERFORM 1 FROM public.vendas
      WHERE id = p_venda_id AND status IN ('Em aberto', 'Vencido') AND total > valor_pago;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A nota % acabou de ser quitada ou alterada. Atualize a tela.', v_venda.numero_pedido;
    END IF;
  END IF;

  IF COALESCE(p_forma, '') = 'Cheque' THEN
    IF p_cheques IS NULL OR jsonb_typeof(p_cheques) <> 'array' OR jsonb_array_length(p_cheques) = 0 THEN
      RAISE EXCEPTION 'Informe os dados do cheque para dar baixa em cheque.';
    END IF;
  END IF;

  -- 1 único registro por pagamento (caixa e cheques não duplicam)
  INSERT INTO public.pagamentos_clientes (
    cliente_id, empresa_id, cliente_ref_id, venda_id, referencia, valor, forma, banco_depositado,
    data_pagamento, idempotency_key
  ) VALUES (
    'cn-variedades', v_emp_id, v_cli_id, p_venda_id, COALESCE(NULLIF(btrim(p_referencia), ''), 'Pagamento'),
    v_valor, COALESCE(p_forma, 'Pix'), COALESCE(p_banco_depositado, 'Banco do Brasil · CN Matriz'), v_hoje,
    p_idempotency_key
  ) RETURNING id INTO v_pag_id;

  IF COALESCE(p_forma, '') = 'Cheque' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_cheques) LOOP
      v_banco := btrim(COALESCE(v_item->>'banco', ''));
      v_numero := btrim(COALESCE(v_item->>'numero', ''));
      v_titular := btrim(COALESCE(v_item->>'titular', ''));
      v_val := round(COALESCE((v_item->>'valor')::numeric, 0), 2);
      v_data := COALESCE(NULLIF(v_item->>'data_cheque', '')::date, v_hoje);

      IF v_banco = '' OR v_numero = '' OR v_titular = '' OR v_val <= 0 THEN
        RAISE EXCEPTION 'Preencha banco, número, titular e valor maior que zero em todos os cheques.';
      END IF;

      INSERT INTO public.cheques (
        cliente_id, empresa_id, banco, numero, titular, valor, data_cheque,
        status, cliente_ref_id, cliente_nome, venda_id, observacoes, criado_por
      ) VALUES (
        'cn-variedades', v_emp_id, v_banco, v_numero, v_titular, v_val, v_data,
        'Em caixa', v_cli_id,
        COALESCE(NULLIF(btrim(v_cli_nome), ''), v_titular),
        p_venda_id,
        COALESCE(v_item->>'observacoes', 'Baixa de recebimento'),
        auth.uid()
      );
    END LOOP;
  END IF;

  -- Rateio: nota escolhida -> FIFO na mesma empresa
  v_sobra := cn_privado.aplicar_pagamento_notas(v_pag_id, v_cli_id, v_emp_fifo, p_venda_id, v_valor);

  -- Sobra vira crédito do cliente na mesma empresa (só registrado)
  IF v_sobra > 0 THEN
    IF v_emp_id IS NULL THEN
      RAISE EXCEPTION 'O valor passou da dívida e a nota não tem empresa: escolha a empresa para registrar o crédito.';
    END IF;

    INSERT INTO public.creditos_clientes (cliente_id, cliente_ref_id, empresa_id, saldo)
      VALUES ('cn-variedades', v_cli_id, v_emp_id, 0)
      ON CONFLICT (cliente_id, cliente_ref_id, empresa_id) DO NOTHING;

    SELECT saldo INTO v_saldo_antes FROM public.creditos_clientes
      WHERE cliente_id = 'cn-variedades' AND cliente_ref_id = v_cli_id AND empresa_id = v_emp_id
      FOR UPDATE;

    UPDATE public.creditos_clientes
      SET saldo = saldo + v_sobra, atualizado_em = now()
      WHERE cliente_id = 'cn-variedades' AND cliente_ref_id = v_cli_id AND empresa_id = v_emp_id;

    INSERT INTO public.credito_cliente_movimentos (
      cliente_id, cliente_ref_id, empresa_id, tipo, valor, saldo_antes, saldo_depois,
      pagamento_id, usuario_email, observacoes
    ) VALUES (
      'cn-variedades', v_cli_id, v_emp_id, 'credito_excedente', v_sobra, v_saldo_antes, v_saldo_antes + v_sobra,
      v_pag_id, v_email, 'Excedente do pagamento ' || COALESCE(NULLIF(btrim(p_referencia), ''), 'Pagamento')
    );

    INSERT INTO public.auditoria (cliente_id, usuario_email, acao, tabela, registro_id, detalhes)
    VALUES (
      'cn-variedades', v_email, 'credito_cliente_excedente', 'creditos_clientes', v_pag_id::text,
      jsonb_build_object(
        'cliente_ref_id', v_cli_id, 'cliente_nome', v_cli_nome, 'empresa_id', v_emp_id,
        'valor_pagamento', v_valor, 'credito', v_sobra,
        'saldo_antes', v_saldo_antes, 'saldo_depois', v_saldo_antes + v_sobra
      )
    );
  END IF;

  PERFORM cn_privado.recalcular_saldo_cliente(v_cli_id);

  RETURN v_pag_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.registrar_pagamento_cliente_v2_cn(uuid, uuid, text, numeric, text, text, jsonb, uuid, uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.registrar_pagamento_cliente_v2_cn(uuid, uuid, text, numeric, text, text, jsonb, uuid, uuid) TO anon, authenticated, service_role';
  END IF;
END $$;

-- 5.3 Fechamento de venda: valor_pago na criação + recálculo real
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
    if cli.valor_usado + total > cli.limite_credito then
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

-- 5.4 Saldo anterior: recálculo real
CREATE OR REPLACE FUNCTION public.lancar_saldo_receber_cn(p_empresa_id uuid, p_cliente_ref_id uuid, p_valor numeric, p_data_vencimento date, p_referencia text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'cn_privado'
AS $function$
DECLARE
  v_ator public.usuarios_painel%ROWTYPE;
  v_cli public.clientes%ROWTYPE;
  v_hoje date := (timezone('America/Sao_Paulo', now()))::date;
  v_status text;
  v_venda_id uuid;
  v_numero text;
  v_valor numeric(12,2) := round(COALESCE(p_valor, 0), 2);
  v_ref text := btrim(COALESCE(p_referencia, ''));
BEGIN
  SELECT * INTO v_ator
  FROM public.usuarios_painel
  WHERE cliente_id = 'cn-variedades'
    AND auth_user_id = auth.uid()
    AND ativo = true
    AND papel IN ('gerente', 'dono');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Somente gerente ou dono pode lançar saldo anterior.';
  END IF;

  IF p_cliente_ref_id IS NULL THEN
    RAISE EXCEPTION 'Escolha o cliente.';
  END IF;

  IF v_valor <= 0 THEN
    RAISE EXCEPTION 'Informe um valor maior que zero.';
  END IF;

  IF p_data_vencimento IS NULL THEN
    RAISE EXCEPTION 'Informe a data de vencimento.';
  END IF;

  SELECT * INTO v_cli
  FROM public.clientes
  WHERE id = p_cliente_ref_id AND cliente_id = 'cn-variedades'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado.';
  END IF;

  IF p_empresa_id IS NOT NULL THEN
    PERFORM 1 FROM public.empresas WHERE id = p_empresa_id AND cliente_id = 'cn-variedades' AND ativa = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Escolha uma empresa ativa.';
    END IF;
  END IF;

  v_status := CASE WHEN p_data_vencimento < v_hoje THEN 'Vencido' ELSE 'Em aberto' END;

  INSERT INTO public.vendas (
    cliente_id, empresa_id, cliente_ref_id, cliente_nome, vendedor_nome, vendedor_auth_id,
    origem, status, subtotal, desconto_pct, desconto_valor, total, valor_pago,
    forma_pagamento, prazo_dias, data_vencimento, entrega_tipo, observacoes
  ) VALUES (
    'cn-variedades', p_empresa_id, v_cli.id, v_cli.nome, COALESCE(v_ator.nome, 'Financeiro'), auth.uid(),
    'saldo_anterior', v_status, v_valor, 0, 0, v_valor, 0,
    'A prazo', GREATEST(0, (p_data_vencimento - v_hoje)), p_data_vencimento, 'Saldo anterior',
    CASE WHEN v_ref <> '' THEN 'Saldo anterior: ' || v_ref ELSE 'Saldo em aberto migrado do sistema anterior' END
  ) RETURNING id, numero_pedido INTO v_venda_id, v_numero;

  PERFORM cn_privado.recalcular_saldo_cliente(v_cli.id);

  INSERT INTO public.auditoria (cliente_id, usuario_email, acao, tabela, registro_id, detalhes)
  VALUES (
    'cn-variedades',
    COALESCE(NULLIF(v_ator.email, ''), v_ator.nome),
    'lancamento_saldo_anterior',
    'vendas',
    v_venda_id::text,
    jsonb_build_object(
      'numero_pedido', v_numero,
      'cliente_nome', v_cli.nome,
      'valor', v_valor,
      'data_vencimento', p_data_vencimento,
      'status', v_status,
      'referencia', v_ref
    )
  );

  RETURN jsonb_build_object(
    'id', v_venda_id,
    'numero_pedido', v_numero,
    'status', v_status,
    'total', v_valor,
    'data_vencimento', p_data_vencimento
  );
END;
$function$;

-- 5.5 Cancelamento: trava SOMENTE com pagamento/alocação posterior à venda + recálculo real
CREATE OR REPLACE FUNCTION public.cancelar_venda_cn(p_venda_id uuid, p_motivo text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'cn_privado'
AS $function$
DECLARE
  v_ator public.usuarios_painel%ROWTYPE;
  v_venda public.vendas%ROWTYPE;
  v_item RECORD;
  v_motivo text := btrim(COALESCE(p_motivo, ''));
  v_qtd_itens integer := 0;
  v_chq_bloqueados integer := 0;
  v_chq_cancelados integer := 0;
  v_responsavel text;
  v_cli_ref uuid;
BEGIN
  SELECT * INTO v_ator
  FROM public.usuarios_painel
  WHERE cliente_id = 'cn-variedades'
    AND auth_user_id = auth.uid()
    AND ativo = true
    AND papel IN ('gerente', 'dono');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Somente gerente ou dono pode cancelar uma venda.';
  END IF;

  IF v_motivo = '' THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento.';
  END IF;

  -- Ordem das travas igual à da baixa: CLIENTE primeiro, depois a NOTA.
  -- (Antes era nota -> cliente; com uma baixa simultânea dava "deadlock detected".)
  SELECT cliente_ref_id INTO v_cli_ref
  FROM public.vendas
  WHERE id = p_venda_id AND cliente_id = 'cn-variedades';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada.';
  END IF;

  IF v_cli_ref IS NOT NULL THEN
    PERFORM 1 FROM public.clientes
    WHERE id = v_cli_ref AND cliente_id = 'cn-variedades'
    FOR UPDATE;
  END IF;

  SELECT * INTO v_venda
  FROM public.vendas
  WHERE id = p_venda_id AND cliente_id = 'cn-variedades'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada.';
  END IF;

  IF v_venda.cliente_ref_id IS DISTINCT FROM v_cli_ref THEN
    RAISE EXCEPTION 'A venda mudou enquanto você cancelava. Atualize a tela e tente de novo.';
  END IF;

  IF v_venda.status = 'Cancelado' THEN
    RAISE EXCEPTION 'Esta venda já está cancelada.';
  END IF;

  -- CN-1: bloqueia SOMENTE se houver pagamento ou alocação registrados depois da venda.
  -- (Venda à vista nasce com valor_pago = total, sem alocação, e continua cancelável.)
  IF EXISTS (
       SELECT 1 FROM public.pagamento_alocacoes a
       WHERE a.venda_id = p_venda_id AND a.criado_em >= v_venda.fechada_em
     ) OR EXISTS (
       SELECT 1 FROM public.pagamentos_clientes p
       WHERE p.venda_id = p_venda_id AND p.cliente_id = 'cn-variedades'
         AND p.criado_em >= v_venda.fechada_em
     ) THEN
    RAISE EXCEPTION 'Esta venda já tem pagamento registrado depois dela no financeiro. Não é possível cancelar diretamente.';
  END IF;

  SELECT count(*) INTO v_chq_bloqueados
  FROM public.cheques
  WHERE venda_id = p_venda_id
    AND cliente_id = 'cn-variedades'
    AND status IN ('Repassado', 'Compensado');

  IF v_chq_bloqueados > 0 THEN
    RAISE EXCEPTION 'Esta venda tem cheque já repassado ou compensado. Ajuste o cheque antes de cancelar.';
  END IF;

  v_responsavel := COALESCE(NULLIF(v_ator.email, ''), v_ator.nome);

  IF COALESCE(v_venda.origem, 'pdv') <> 'saldo_anterior' THEN
    FOR v_item IN
      SELECT produto_id, qtd FROM public.venda_itens WHERE venda_id = p_venda_id AND produto_id IS NOT NULL
      ORDER BY produto_codigo, produto_id  -- mesma ordem do fechamento (por código)
    LOOP
      UPDATE public.produtos
        SET estoque = estoque + v_item.qtd, atualizado_em = now()
        WHERE id = v_item.produto_id AND cliente_id = 'cn-variedades';
      v_qtd_itens := v_qtd_itens + v_item.qtd;
    END LOOP;
  END IF;

  UPDATE public.cheques
    SET status = 'Cancelado',
        observacoes = trim(both ' · ' from COALESCE(observacoes, '') || ' · Venda ' || v_venda.numero_pedido || ' cancelada')
    WHERE venda_id = p_venda_id
      AND cliente_id = 'cn-variedades'
      AND status = 'Em caixa';
  GET DIAGNOSTICS v_chq_cancelados = ROW_COUNT;

  IF v_venda.forma_pagamento = 'Pix' AND v_venda.pix_do_dia_id IS NOT NULL THEN
    UPDATE public.pix_do_dia
      SET valor_recebido = GREATEST(0, valor_recebido - v_venda.total)
      WHERE id = v_venda.pix_do_dia_id AND cliente_id = 'cn-variedades';
  END IF;

  UPDATE public.vendas
    SET status = 'Cancelado',
        cancelada_em = now(),
        cancelada_por = v_responsavel,
        motivo_cancelamento = v_motivo
    WHERE id = p_venda_id;

  IF v_venda.cliente_ref_id IS NOT NULL THEN
    PERFORM cn_privado.recalcular_saldo_cliente(v_venda.cliente_ref_id);
  END IF;

  INSERT INTO public.auditoria (cliente_id, usuario_email, acao, tabela, registro_id, detalhes)
  VALUES (
    'cn-variedades',
    v_responsavel,
    'cancelamento_venda',
    'vendas',
    p_venda_id::text,
    jsonb_build_object(
      'numero_pedido', v_venda.numero_pedido,
      'cliente_nome', v_venda.cliente_nome,
      'total', v_venda.total,
      'forma_pagamento', v_venda.forma_pagamento,
      'motivo', v_motivo,
      'pecas_devolvidas', v_qtd_itens,
      'cheques_cancelados', v_chq_cancelados
    )
  );

  RETURN jsonb_build_object(
    'id', v_venda.id,
    'numero_pedido', v_venda.numero_pedido,
    'status', 'Cancelado',
    'pecas_devolvidas', v_qtd_itens,
    'cheques_cancelados', v_chq_cancelados
  );
END;
$function$;

-- 5.6 Resumo a receber passa a somar o RESTANTE (total - valor_pago)
CREATE OR REPLACE FUNCTION public.resumo_receber_cn()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  em_aberto as (
    select (v.total - v.valor_pago) as total, v.data_vencimento
    from public.vendas v
    where v.cliente_id = 'cn-variedades' and v.status in ('Em aberto', 'Vencido')
      and cn_privado.papel() in ('gerente', 'dono')
  )
  select jsonb_build_object(
    '30', coalesce(sum(total) filter (where data_vencimento <= hoje.d + 30), 0),
    '60', coalesce(sum(total) filter (where data_vencimento <= hoje.d + 60), 0),
    '90', coalesce(sum(total) filter (where data_vencimento <= hoje.d + 90), 0),
    'total', coalesce(sum(total), 0)
  )
  from em_aberto cross join hoje
$function$;

-- 6. Recalcula o saldo de todos os clientes com o motor novo --------------------
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT id FROM public.clientes WHERE cliente_id = 'cn-variedades' LOOP
    PERFORM cn_privado.recalcular_saldo_cliente(c.id);
  END LOOP;
END
$$;

COMMIT;
