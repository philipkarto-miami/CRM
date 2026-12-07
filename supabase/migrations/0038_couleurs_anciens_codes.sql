-- Couleur des anciens codes (Reglages > Couleurs des anciens codes).
--
-- Les vieux codes (PKDIAMSGR30...) portent leur couleur dans l'acronyme et n'ont pas de
-- lettre couleur dans le catalogue : la fiche affiche « Sans couleur ». Cette fonction
-- enregistre la vraie couleur, et RIEN d'autre :
--   - seule la colonne color_code est ecrite, uniquement sur les codes du design qui
--     n'ont pas encore de couleur ;
--   - les codes PK (sku) et les acronymes (design) ne sont jamais modifies : la fonction
--     compare la liste complete (sku + design) avant / apres et ANNULE TOUT si elle
--     differe, meme d'un seul caractere ;
--   - tout ou rien : si une entree est invalide, aucune couleur n'est enregistree ;
--   - reservee aux administrateurs.
--
-- Entree : [{"design": "DIAMSGR", "color": "G"}, ...]  ->  nombre de codes mis a jour.
-- A lancer dans l'editeur SQL de Supabase (peut etre relance sans risque).

do $$
begin
  if to_regclass('public.sku_catalog') is null or to_regclass('public.profiles') is null then
    raise exception 'Tables sku_catalog / profiles introuvables : lance d''abord les migrations precedentes.';
  end if;
  if (
    select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'sku_catalog' and column_name in ('design', 'color_code')
  ) < 2 then
    raise exception 'Colonnes design / color_code absentes : lance d''abord 0029_fiches_design_catalogue.sql.';
  end if;
end $$;

create or replace function set_legacy_design_colors(p_items jsonb)
returns int
language plpgsql
set search_path = public
as $$
declare
  item jsonb;
  d text;
  c text;
  n int;
  total int := 0;
  before_sig text;
  after_sig text;
begin
  if auth.uid() is null
     or not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Reserve aux administrateurs.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Entree invalide : un tableau [{"design": ..., "color": ...}] est attendu.';
  end if;

  select md5(coalesce(string_agg(sku || '|' || coalesce(design, ''), ',' order by sku, id), ''))
    into before_sig
    from sku_catalog;

  for item in select * from jsonb_array_elements(p_items) loop
    d := item ->> 'design';
    c := item ->> 'color';
    if d is null or d = '' or c is null or c !~ '^[A-Z]{1,3}$' then
      raise exception 'Entree invalide : %', item;
    end if;

    update sku_catalog set color_code = c where design = d and color_code is null;
    get diagnostics n = row_count;
    total := total + n;
  end loop;

  select md5(coalesce(string_agg(sku || '|' || coalesce(design, ''), ',' order by sku, id), ''))
    into after_sig
    from sku_catalog;

  if before_sig is distinct from after_sig then
    raise exception 'Garde-fou : les codes PK ou les acronymes auraient change. Rien n''est enregistre.';
  end if;

  return total;
end;
$$;

revoke all on function set_legacy_design_colors(jsonb) from public, anon;
grant execute on function set_legacy_design_colors(jsonb) to authenticated;
