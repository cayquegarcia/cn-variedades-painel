-- 18: guarda quando o cliente entrou na rota (lembrete "Últimos clientes cadastrados nesta rota").
-- Só acrescenta uma coluna vazia e um gatilho (regra automática do banco). Não muda dado existente.
BEGIN;

ALTER TABLE public.clientes ADD COLUMN rota_incluido_em timestamptz;

CREATE FUNCTION cn_privado.marcar_rota_incluido_em()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' or new.rota is distinct from old.rota then
    new.rota_incluido_em := case when coalesce(new.rota, '') = '' then null else now() end;
  end if;
  return new;
end
$function$;

CREATE TRIGGER clientes_rota_incluido_em
  BEFORE INSERT OR UPDATE OF rota ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION cn_privado.marcar_rota_incluido_em();

COMMIT;
