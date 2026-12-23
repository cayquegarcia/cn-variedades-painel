-- 20: na primeira venda de cada cliente, a equipe confirma WhatsApp, cidade e rota.
-- Acrescenta duas colunas vazias e uma função. Não muda dado existente nem regra de acesso.
-- A função é o único caminho novo para o vendedor, que continua sem editar o cadastro direto.
BEGIN;

ALTER TABLE public.clientes ADD COLUMN contato_confirmado_em timestamptz;
ALTER TABLE public.clientes ADD COLUMN contato_confirmado_por text;

CREATE FUNCTION public.confirmar_contato_cliente_cn(p_cliente uuid, p_whatsapp text, p_cidade text, p_rota text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  papel_ator text := cn_privado.papel();
  ator public.usuarios_painel%rowtype;
  cli public.clientes%rowtype;
  depois public.clientes%rowtype;
  fone text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  cidade_nova text := left(btrim(coalesce(p_cidade, '')), 80);
  rota_nova text := btrim(coalesce(p_rota, ''));
  parada text;
begin
  if auth.uid() is null or papel_ator is null then
    raise exception 'Seu acesso ainda precisa ser liberado.';
  end if;
  select * into ator from public.usuarios_painel u
    where u.cliente_id = 'cn-variedades' and u.auth_user_id = auth.uid() and u.ativo;
  if not found then raise exception 'Seu acesso ainda precisa ser liberado.'; end if;

  if length(fone) not in (10, 11) then raise exception 'Digite o número com DDD.'; end if;

  select * into cli from public.clientes c
    where c.id = p_cliente and c.cliente_id = 'cn-variedades' for update;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  -- Só vale uma vez: depois de confirmado, alterar é pela tela de edição (gerente e dono)
  if cli.contato_confirmado_em is not null then return to_jsonb(cli); end if;

  -- p_rota nulo = o app não conseguiu carregar as rotas: não mexe na rota do cliente
  if rota_nova <> '' then
    -- Só marca a parada se a cidade bater (sem ligar para acento ou maiúscula); senão fica em branco
    select (select p->>'nome' from jsonb_array_elements(r.paradas) p
          where coalesce(nullif(btrim(p->>'cidade'), ''), nullif(btrim(p->>'nome'), '')) is not null
            and strpos(translate(lower(cidade_nova), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
              translate(lower(coalesce(nullif(btrim(p->>'cidade'), ''), btrim(p->>'nome'))), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')) = 1
          limit 1)
      into parada
      from public.rotas r where r.cliente_id = 'cn-variedades' and r.nome = rota_nova limit 1;
    if not found then raise exception 'Rota não encontrada.'; end if;
  end if;

  update public.clientes c set
      whatsapp = '(' || substr(fone, 1, 2) || ') ' || substr(fone, 3, length(fone) - 6) || '-' || right(fone, 4),
      cidade = coalesce(nullif(cidade_nova, ''), c.cidade),
      rota = case
        when p_rota is null then c.rota
        when rota_nova <> '' then rota_nova
        when exists (select 1 from public.rotas r where r.cliente_id = 'cn-variedades' and r.nome = c.rota) then 'Balcão / Cidade'
        else c.rota end,
      rota_parada = case
        when p_rota is null then c.rota_parada
        when rota_nova = '' and exists (select 1 from public.rotas r where r.cliente_id = 'cn-variedades' and r.nome = c.rota) then null
        when rota_nova <> '' and rota_nova is distinct from c.rota then parada
        else c.rota_parada end,
      contato_confirmado_em = now(),
      contato_confirmado_por = ator.nome,
      atualizado_em = now()
    where c.id = cli.id
    returning * into depois;

  insert into public.auditoria (cliente_id,usuario_email,acao,tabela,registro_id,detalhes)
    values ('cn-variedades', coalesce(nullif(ator.email, ''), ator.nome), 'confirmar_contato', 'clientes', cli.id::text,
      jsonb_build_object('papel', papel_ator, 'nome', ator.nome, 'cliente_nome', cli.nome,
        'antes', jsonb_build_object('whatsapp', cli.whatsapp, 'cidade', cli.cidade, 'rota', cli.rota, 'rota_parada', cli.rota_parada),
        'depois', jsonb_build_object('whatsapp', depois.whatsapp, 'cidade', depois.cidade, 'rota', depois.rota, 'rota_parada', depois.rota_parada)));

  return to_jsonb(depois);
end
$function$;

REVOKE ALL ON FUNCTION public.confirmar_contato_cliente_cn(uuid, text, text, text) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.confirmar_contato_cliente_cn(uuid, text, text, text) FROM anon, authenticated, service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.confirmar_contato_cliente_cn(uuid, text, text, text) TO authenticated';
  END IF;
END $$;

COMMIT;
