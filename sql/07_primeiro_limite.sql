-- ============================================================================
-- Primeiro limite de crédito · MIGRAÇÃO (vendedor cadastra o limite na hora da venda a prazo)
-- Branch: primeiro-limite   ·   Base: main f2b8594
-- ----------------------------------------------------------------------------
-- NÃO APLICAR EM PRODUÇÃO (tino-painel) SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Esta migração foi testada só em Postgres local com base fictícia; nunca aplicada no Supabase real.
--
-- O que faz, em UMA transação (se qualquer passo falhar, nada é gravado):
--   Cria a função public.definir_primeiro_limite_cn(p_cliente uuid, p_limite numeric).
--   Qualquer pessoa da equipe com acesso liberado (vendedor, gerente ou dono) pode
--   cadastrar o PRIMEIRO limite de crédito de um cliente, ou seja, só quando o
--   limite atual é 0. Depois de definido, alterar continua sendo só de gerente e
--   dono, pela tela de edição do cliente (regra de acesso da tabela, que não muda).
--   Cada cadastro fica registrado em public.auditoria (quem, quando e qual valor).
--
-- O que NÃO muda:
--   * Nenhuma política de acesso (RLS) é alterada. O vendedor continua sem UPDATE
--     direto em clientes; o único caminho novo é esta função.
--   * cn_privado.concluir_v2 e cn_privado.trava_limite_credito_ativa() ficam como
--     estão: o limite continua só avisando, sem travar a venda.
--
-- Como a função avisa que o cliente já tem limite: erro com o código (SQLSTATE)
-- 'CN001' e a mensagem "Este cliente já tem limite de crédito. Só gerente ou dono
-- pode alterar.". O app usa o código para distinguir este caso dos outros erros.
--
-- Reversão: sql/08_rollback_primeiro_limite.sql
-- ============================================================================

BEGIN;

-- 0. Travas de segurança ----------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.definir_primeiro_limite_cn(uuid,numeric)') IS NOT NULL THEN
    RAISE EXCEPTION 'Primeiro limite já aplicado (public.definir_primeiro_limite_cn existe). Nada foi alterado.';
  END IF;
  IF to_regprocedure('cn_privado.papel()') IS NULL THEN
    RAISE EXCEPTION 'cn_privado.papel() não encontrada. Nada foi alterado.';
  END IF;
  IF to_regclass('public.clientes') IS NULL OR to_regclass('public.auditoria') IS NULL
     OR to_regclass('public.usuarios_painel') IS NULL THEN
    RAISE EXCEPTION 'Tabelas clientes, auditoria ou usuarios_painel não encontradas. Nada foi alterado.';
  END IF;
END
$$;

-- 1. A função. SECURITY DEFINER porque o vendedor não tem UPDATE em clientes;
--    por isso ela mesma confere tudo: quem chama, o cliente, o valor e, com a
--    linha travada, se o limite ainda é 0. Não aceita mexer em mais nada do cliente.
CREATE FUNCTION public.definir_primeiro_limite_cn(p_cliente uuid, p_limite numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  papel_ator text := cn_privado.papel();
  ator public.usuarios_painel%rowtype;
  cli public.clientes%rowtype;
  valor numeric := round(p_limite, 2);
begin
  -- Só equipe com acesso liberado (vendedor, gerente ou dono)
  if auth.uid() is null or papel_ator is null then
    raise exception 'Seu acesso ainda precisa ser liberado.';
  end if;
  select * into ator from public.usuarios_painel u
    where u.cliente_id = 'cn-variedades' and u.auth_user_id = auth.uid() and u.ativo;
  if not found then raise exception 'Seu acesso ainda precisa ser liberado.'; end if;

  if p_cliente is null then raise exception 'Escolha o cliente.'; end if;

  -- Valor: maior que zero e com teto de sanidade (pega erro de digitação)
  if valor is null or valor <= 0 then
    raise exception 'Informe um limite maior que zero.';
  end if;
  if not (valor <= 1000000) then
    raise exception 'Limite alto demais. O máximo é R$ 1.000.000,00.';
  end if;

  -- Trava a linha: se duas pessoas tentarem ao mesmo tempo, a segunda espera e cai no "já tem limite"
  select * into cli from public.clientes c
    where c.id = p_cliente and c.cliente_id = 'cn-variedades'
    for update;
  if not found then raise exception 'Cliente não encontrado.'; end if;

  if cli.limite_credito is distinct from 0 then
    raise exception 'Este cliente já tem limite de crédito. Só gerente ou dono pode alterar.'
      using errcode = 'CN001';
  end if;

  update public.clientes c
    set limite_credito = valor, atualizado_em = now()
    where c.id = cli.id;

  insert into public.auditoria (cliente_id,usuario_email,acao,tabela,registro_id,detalhes)
    values ('cn-variedades', coalesce(nullif(ator.email, ''), ator.nome), 'primeiro_limite_credito', 'clientes', cli.id::text,
      jsonb_build_object('valor', valor, 'papel', papel_ator, 'nome', ator.nome,
        'usuario_id', auth.uid(), 'cliente_nome', cli.nome));

  return jsonb_build_object('id', cli.id, 'limite_credito', valor);
end
$function$;

-- 2. Permissões: só usuário logado chama (mesmo padrão das outras funções _cn)
REVOKE ALL ON FUNCTION public.definir_primeiro_limite_cn(uuid, numeric) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.definir_primeiro_limite_cn(uuid, numeric) FROM anon, authenticated, service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.definir_primeiro_limite_cn(uuid, numeric) TO authenticated';
  END IF;
END $$;

COMMIT;
