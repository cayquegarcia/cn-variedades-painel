-- ============================================================================
-- Contas vencidas no Início · MIGRAÇÃO (adiar o vencimento de uma nota)
-- Branch: vencidas-inicio   ·   Base: branch cobrar-whatsapp (PR empilhado)
-- ----------------------------------------------------------------------------
-- NÃO APLICAR EM PRODUÇÃO (tino-painel) SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Esta migração foi testada só em Postgres local descartável com base fictícia;
-- nunca foi aplicada no Supabase real.
--
-- O que faz, em UMA transação (se qualquer passo falhar, nada é gravado):
--   Cria (ou recria, sem erro se já existir) a função
--   public.adiar_vencimento_cn(p_venda_id uuid, p_nova_data date, p_motivo text default '').
--
-- Regras da função:
--   * Só dono e gerente (cn_privado.papel()) com acesso ativo e liberado. Vendedor,
--     usuário sem papel e visitante sem login são recusados.
--   * A nota precisa ser da CN Variedades e estar "Em aberto" ou "Vencido", com valor
--     ainda a receber (total - valor_pago > 0). Nota paga ou cancelada é recusada.
--   * A nova data precisa ser DEPOIS do vencimento atual e não pode estar no passado
--     (hoje, no horário de São Paulo, é aceito). Teto: 2 anos a partir de hoje.
--   * Atualiza data_vencimento e prazo_dias de forma coerente (prazo = dias entre o
--     dia da venda e o novo vencimento, como já faz lancar_saldo_receber_cn).
--   * Nota "Vencido" volta para "Em aberto", porque a nova data nunca é passada.
--   * Trava a linha da nota (FOR UPDATE): dois adiamentos ao mesmo tempo não se atropelam.
--   * Depois chama cn_privado.recalcular_saldo_cliente (a conta do cliente é refeita).
--     Essa função só move "Em aberto" para "Vencido" quando o vencimento já passou;
--     nunca desfaz o novo status, e a nota adiada tem vencimento de hoje em diante.
--   * Grava uma linha em public.auditoria (acao = 'adiamento_vencimento') com quem
--     adiou, o vencimento anterior e o novo, o status anterior e o novo, o valor
--     restante e o motivo (opcional, até 300 caracteres).
--   * Devolve um json com id, numero_pedido, status, data_vencimento (a nova),
--     data_vencimento_anterior e prazo_dias.
--
-- O que NÃO muda:
--   * Nenhuma função existente é alterada. Nenhuma tabela é criada ou alterada
--     (a auditoria já existe e é só reaproveitada). Nenhuma política de acesso (RLS) muda.
--   * Gerente e dono não ganham UPDATE direto em vendas; o único caminho novo é esta função.
--
-- Permissões: só usuário logado (authenticated) executa. PUBLIC e anon não.
--
-- Reversão: sql/12_rollback_adiar_vencimento.sql
-- ============================================================================

BEGIN;

-- 0. Travas de segurança ----------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('cn_privado.papel()') IS NULL THEN
    RAISE EXCEPTION 'cn_privado.papel() não encontrada. Nada foi alterado.';
  END IF;
  IF to_regprocedure('cn_privado.recalcular_saldo_cliente(uuid)') IS NULL THEN
    RAISE EXCEPTION 'cn_privado.recalcular_saldo_cliente(uuid) não encontrada (falta a migração 01). Nada foi alterado.';
  END IF;
  IF to_regclass('public.vendas') IS NULL OR to_regclass('public.auditoria') IS NULL
     OR to_regclass('public.usuarios_painel') IS NULL THEN
    RAISE EXCEPTION 'Tabelas vendas, auditoria ou usuarios_painel não encontradas. Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'vendas' AND column_name = 'valor_pago') THEN
    RAISE EXCEPTION 'vendas.valor_pago não existe (falta a migração 01). Nada foi alterado.';
  END IF;
END
$$;

-- 1. A função. SECURITY DEFINER porque gerente e dono não têm UPDATE direto em vendas;
--    por isso ela mesma confere tudo: quem chama, a nota, as datas e, com a linha
--    travada, o status e o valor que ainda falta receber.
CREATE OR REPLACE FUNCTION public.adiar_vencimento_cn(p_venda_id uuid, p_nova_data date, p_motivo text DEFAULT '')
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  papel_ator text := cn_privado.papel();
  ator public.usuarios_painel%rowtype;
  v public.vendas%rowtype;
  hoje date := (timezone('America/Sao_Paulo', now()))::date;
  dia_venda date;
  motivo text := btrim(coalesce(p_motivo, ''));
  restante numeric;
  status_novo text;
  prazo_novo integer;
begin
  -- Só dono e gerente com acesso liberado
  if auth.uid() is null or papel_ator is null then
    raise exception 'Seu acesso ainda precisa ser liberado.';
  end if;
  if papel_ator not in ('dono', 'gerente') then
    raise exception 'Só gerente ou dono pode adiar o vencimento.';
  end if;
  select * into ator from public.usuarios_painel u
    where u.cliente_id = 'cn-variedades' and u.auth_user_id = auth.uid() and u.ativo;
  if not found then raise exception 'Seu acesso ainda precisa ser liberado.'; end if;

  if p_venda_id is null then raise exception 'Escolha a nota.'; end if;
  if p_nova_data is null then raise exception 'Escolha a nova data.'; end if;
  if length(motivo) > 300 then
    raise exception 'O motivo pode ter no máximo 300 caracteres.';
  end if;

  -- Trava a nota (só da CN Variedades). Nota de outra empresa/tenant não aparece aqui.
  select * into v from public.vendas x
    where x.id = p_venda_id and x.cliente_id = 'cn-variedades'
    for update;
  if not found then raise exception 'Nota não encontrada.'; end if;

  if v.status not in ('Em aberto', 'Vencido') then
    raise exception 'Só dá para adiar nota em aberto ou vencida. Esta nota está: %.', v.status;
  end if;
  restante := round(coalesce(v.total, 0) - coalesce(v.valor_pago, 0), 2);
  if restante <= 0 then
    raise exception 'Esta nota não tem mais valor a receber.';
  end if;
  if v.data_vencimento is null then
    raise exception 'Esta nota não tem data de vencimento.';
  end if;

  -- Datas
  if p_nova_data < hoje then
    raise exception 'A nova data não pode ser no passado.';
  end if;
  if p_nova_data <= v.data_vencimento then
    raise exception 'A nova data precisa ser depois do vencimento atual (%).', to_char(v.data_vencimento, 'DD/MM/YYYY');
  end if;
  if p_nova_data > hoje + 730 then
    raise exception 'Data muito distante. O máximo é 2 anos a partir de hoje.';
  end if;

  -- Prazo coerente: dias entre o dia da venda e o novo vencimento (nunca negativo)
  dia_venda := (timezone('America/Sao_Paulo', coalesce(v.fechada_em, v.criado_em, now())))::date;
  prazo_novo := greatest(0, p_nova_data - dia_venda);
  -- A nova data nunca é passada, então a nota volta (ou continua) "Em aberto"
  status_novo := 'Em aberto';

  update public.vendas x
    set data_vencimento = p_nova_data,
        prazo_dias = prazo_novo,
        status = status_novo
    where x.id = v.id;

  -- Refaz a conta do cliente (valor_usado e valor_vencido)
  perform cn_privado.recalcular_saldo_cliente(v.cliente_ref_id);

  insert into public.auditoria (cliente_id,usuario_email,acao,tabela,registro_id,detalhes)
    values ('cn-variedades', coalesce(nullif(ator.email, ''), ator.nome), 'adiamento_vencimento', 'vendas', v.id::text,
      jsonb_build_object('numero_pedido', v.numero_pedido, 'cliente_nome', v.cliente_nome,
        'valor_restante', restante,
        'vencimento_anterior', v.data_vencimento, 'vencimento_novo', p_nova_data,
        'status_anterior', v.status, 'status_novo', status_novo,
        'prazo_dias_anterior', v.prazo_dias, 'prazo_dias_novo', prazo_novo,
        'motivo', motivo, 'papel', papel_ator, 'nome', ator.nome, 'usuario_id', auth.uid()));

  return jsonb_build_object('id', v.id, 'numero_pedido', v.numero_pedido, 'status', status_novo,
    'data_vencimento', p_nova_data, 'data_vencimento_anterior', v.data_vencimento, 'prazo_dias', prazo_novo);
end
$function$;

-- 2. Permissões: só usuário logado chama (mesmo padrão das outras funções _cn)
REVOKE ALL ON FUNCTION public.adiar_vencimento_cn(uuid, date, text) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.adiar_vencimento_cn(uuid, date, text) FROM anon, authenticated, service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.adiar_vencimento_cn(uuid, date, text) TO authenticated';
  END IF;
END $$;

COMMIT;
