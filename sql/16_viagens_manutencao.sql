-- ============================================================================
-- Rotas: ficha da viagem, despesas, resultado e manutenção do caminhão · MIGRAÇÃO
-- Branch: rota-viagem   ·   Base: main 744f99f
-- ----------------------------------------------------------------------------
-- NÃO APLICAR EM PRODUÇÃO (tino-painel) SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Testada só em Postgres local com base fictícia; nunca aplicada no Supabase real.
--
-- O que faz, em UMA transação (se qualquer passo falhar, nada é gravado):
--   * Cria public.viagens_cn (ficha de cada viagem; guarda o resumo congelado no fechamento),
--     public.viagem_despesas_cn e public.manutencoes_cn.
--   * Cria public.encerrar_viagem_cn(...): fecha a viagem e abre o novo ciclo da rota
--     de uma vez só. É SECURITY INVOKER (vale a regra de acesso de quem chama).
--   * Acesso (RLS): só gerente e dono (cn_privado.papel()), só 'cn-variedades'.
--     Vendedor e visitante não leem nem gravam nada. Viagem encerrada não muda mais,
--     nem as despesas dela.
--
-- O que NÃO muda: nenhuma tabela, função ou política existente.
-- Sem esta migração o app continua funcionando e avisa que o controle de viagens
-- ainda não foi ativado.
--
-- Reversão: sql/17_rollback_viagens_manutencao.sql
-- ============================================================================

BEGIN;

-- 0. Travas de segurança ----------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.viagens_cn') IS NOT NULL OR to_regclass('public.viagem_despesas_cn') IS NOT NULL
     OR to_regclass('public.manutencoes_cn') IS NOT NULL THEN
    RAISE EXCEPTION 'Viagens já aplicadas (alguma das tabelas existe). Nada foi alterado.';
  END IF;
  IF to_regprocedure('cn_privado.papel()') IS NULL THEN
    RAISE EXCEPTION 'cn_privado.papel() não encontrada. Nada foi alterado.';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'rotas'
        AND (column_name, data_type) IN (('id', 'uuid'), ('cliente_id', 'text'), ('status_caminhao', 'text'),
          ('ultimo_ciclo_em', 'timestamp with time zone'), ('avisos_enviados', 'jsonb'),
          ('pedidos_extras', 'jsonb'), ('atualizado_em', 'timestamp with time zone'))) <> 7 THEN
    RAISE EXCEPTION 'public.rotas não tem as colunas esperadas. Nada foi alterado.';
  END IF;
END
$$;

-- 1. Tabelas ----------------------------------------------------------------------
CREATE TABLE public.viagens_cn (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  cliente_id text DEFAULT 'cn-variedades' NOT NULL CHECK (cliente_id = 'cn-variedades'),
  rota_id uuid REFERENCES public.rotas(id) ON DELETE SET NULL,
  rota_nome text NOT NULL,
  status text DEFAULT 'aberta' NOT NULL CHECK (status IN ('aberta', 'encerrada')),
  motorista text DEFAULT '' NOT NULL CHECK (length(motorista) <= 80),
  caminhao text DEFAULT '' NOT NULL CHECK (length(caminhao) <= 60),
  checklist jsonb DEFAULT '{}'::jsonb NOT NULL,
  data_saida date,
  data_retorno date,
  km_saida integer CHECK (km_saida >= 0),
  km_retorno integer CHECK (km_retorno >= 0),
  resumo jsonb,
  encerrada_em timestamptz,
  criado_em timestamptz DEFAULT now() NOT NULL,
  atualizado_em timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT viagens_cn_km_check CHECK (km_retorno >= km_saida),
  CONSTRAINT viagens_cn_datas_check CHECK (data_retorno >= data_saida),
  CONSTRAINT viagens_cn_fechada_check CHECK (status = 'aberta' OR (resumo IS NOT NULL AND encerrada_em IS NOT NULL))
);
-- Só uma viagem aberta por rota
CREATE UNIQUE INDEX viagens_cn_uma_aberta_idx ON public.viagens_cn (rota_id) WHERE status = 'aberta';
CREATE INDEX viagens_cn_criado_idx ON public.viagens_cn (criado_em DESC);

CREATE TABLE public.viagem_despesas_cn (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  cliente_id text DEFAULT 'cn-variedades' NOT NULL CHECK (cliente_id = 'cn-variedades'),
  viagem_id uuid NOT NULL REFERENCES public.viagens_cn(id) ON DELETE CASCADE,
  categoria text NOT NULL CHECK (categoria IN ('combustivel', 'pedagio', 'diaria', 'alimentacao', 'outros')),
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  data date NOT NULL,
  litros numeric(10,2) CHECK (litros > 0),
  observacao text DEFAULT '' NOT NULL CHECK (length(observacao) <= 200),
  criado_em timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX viagem_despesas_cn_viagem_idx ON public.viagem_despesas_cn (viagem_id);

CREATE TABLE public.manutencoes_cn (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  cliente_id text DEFAULT 'cn-variedades' NOT NULL CHECK (cliente_id = 'cn-variedades'),
  caminhao text NOT NULL CHECK (length(btrim(caminhao)) BETWEEN 1 AND 60),
  data date NOT NULL,
  km integer CHECK (km >= 0),
  descricao text NOT NULL CHECK (length(btrim(descricao)) BETWEEN 1 AND 200),
  custo numeric(12,2) DEFAULT 0 NOT NULL CHECK (custo >= 0),
  observacao text DEFAULT '' NOT NULL CHECK (length(observacao) <= 300),
  proxima_data date,
  proxima_km integer CHECK (proxima_km >= 0),
  revisao_feita boolean DEFAULT false NOT NULL,
  criado_em timestamptz DEFAULT now() NOT NULL
);

-- 2. Acesso: só gerente e dono ----------------------------------------------------
ALTER TABLE public.viagens_cn ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.viagem_despesas_cn ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manutencoes_cn ENABLE ROW LEVEL SECURITY;

CREATE POLICY gestao_cn_leitura ON public.viagens_cn AS PERMISSIVE FOR SELECT TO authenticated
  USING (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono'));
CREATE POLICY gestao_cn_criar ON public.viagens_cn AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono')
    AND status = 'aberta' AND resumo IS NULL);
-- Só viagem aberta pode ser alterada (inclusive para encerrar)
CREATE POLICY gestao_cn_alterar ON public.viagens_cn AS PERMISSIVE FOR UPDATE TO authenticated
  USING (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono') AND status = 'aberta')
  WITH CHECK (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono'));

CREATE POLICY gestao_cn_leitura ON public.viagem_despesas_cn AS PERMISSIVE FOR SELECT TO authenticated
  USING (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono'));
CREATE POLICY gestao_cn_criar ON public.viagem_despesas_cn AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono')
    AND EXISTS (SELECT 1 FROM public.viagens_cn v WHERE v.id = viagem_id AND v.status = 'aberta'));
CREATE POLICY gestao_cn_apagar ON public.viagem_despesas_cn AS PERMISSIVE FOR DELETE TO authenticated
  USING (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono')
    AND EXISTS (SELECT 1 FROM public.viagens_cn v WHERE v.id = viagem_id AND v.status = 'aberta'));

CREATE POLICY gestao_cn ON public.manutencoes_cn AS PERMISSIVE FOR ALL TO authenticated
  USING (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono'))
  WITH CHECK (cliente_id = 'cn-variedades' AND (SELECT cn_privado.papel()) IN ('gerente', 'dono'));

-- 3. Encerrar viagem: resumo congelado + novo ciclo da rota, tudo ou nada ----------
CREATE FUNCTION public.encerrar_viagem_cn(p_viagem uuid, p_data_retorno date, p_km_retorno integer, p_resumo jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v public.viagens_cn%rowtype;
  extras jsonb;
  total_despesas numeric;
  corte timestamptz;
begin
  if coalesce(cn_privado.papel(), '') not in ('gerente', 'dono') then
    raise exception 'Só gerente ou dono pode encerrar a viagem.';
  end if;
  if p_resumo is null or jsonb_typeof(p_resumo) <> 'object' then
    raise exception 'Resumo da viagem não informado.';
  end if;

  select * into v from public.viagens_cn x where x.id = p_viagem and x.status = 'aberta' for update;
  if not found then raise exception 'Viagem não encontrada ou já encerrada.'; end if;

  if p_data_retorno is null then raise exception 'Informe a data de retorno.'; end if;
  if p_data_retorno < v.data_saida then raise exception 'A data de retorno não pode ser antes da saída.'; end if;
  if p_km_retorno < v.km_saida then raise exception 'O km de retorno não pode ser menor que o de saída.'; end if;

  select coalesce(r.pedidos_extras, '[]'::jsonb) into extras from public.rotas r
    where r.id = v.rota_id and r.cliente_id = 'cn-variedades' for update;
  if not found then raise exception 'Rota não encontrada.'; end if;

  -- Se alguém lançou despesa ou pedido manual em outro aparelho, a conta precisa ser refeita
  select coalesce(sum(d.valor), 0) into total_despesas from public.viagem_despesas_cn d where d.viagem_id = v.id;
  if total_despesas is distinct from round((p_resumo->>'despesas_total')::numeric, 2)
     or jsonb_array_length(extras) is distinct from (p_resumo->>'extras_qtd')::integer then
    raise exception 'Os lançamentos desta viagem mudaram. Abra o encerramento de novo.';
  end if;

  -- O novo ciclo começa na hora em que a conta foi feita (no máximo 15 minutos atrás),
  -- para uma venda feita nesse intervalo entrar na próxima viagem em vez de sumir.
  corte := least(now(), greatest(coalesce((p_resumo->>'calculado_em')::timestamptz, now()), now() - interval '15 minutes'));

  update public.viagens_cn x
    set status = 'encerrada', data_retorno = p_data_retorno, km_retorno = p_km_retorno,
        resumo = p_resumo, encerrada_em = now(), atualizado_em = now()
    where x.id = v.id;

  update public.rotas r
    set status_caminhao = 'acumulando', ultimo_ciclo_em = corte,
        avisos_enviados = '{}'::jsonb, pedidos_extras = '[]'::jsonb, atualizado_em = now()
    where r.id = v.rota_id;
  if not found then raise exception 'Não foi possível atualizar a rota.'; end if;

  return jsonb_build_object('id', v.id, 'status', 'encerrada');
end
$function$;

-- 4. Permissões: visitante não toca em nada; usuário logado só o que o app usa -------
REVOKE ALL ON public.viagens_cn, public.viagem_despesas_cn, public.manutencoes_cn FROM PUBLIC;
REVOKE ALL ON FUNCTION public.encerrar_viagem_cn(uuid, date, integer, jsonb) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON public.viagens_cn, public.viagem_despesas_cn, public.manutencoes_cn FROM anon, authenticated';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON public.viagens_cn TO authenticated';
    EXECUTE 'GRANT SELECT, INSERT, DELETE ON public.viagem_despesas_cn TO authenticated';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.manutencoes_cn TO authenticated';
    EXECUTE 'GRANT ALL ON public.viagens_cn, public.viagem_despesas_cn, public.manutencoes_cn TO service_role';
    EXECUTE 'REVOKE ALL ON FUNCTION public.encerrar_viagem_cn(uuid, date, integer, jsonb) FROM anon, authenticated, service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.encerrar_viagem_cn(uuid, date, integer, jsonb) TO authenticated';
  END IF;
END $$;

COMMIT;
