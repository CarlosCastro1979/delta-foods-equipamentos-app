-- =============================================================================
-- Fase 2 — RLS autenticado + allowlist delta_equipa
-- =============================================================================
-- ORDEM (obrigatória):
--   1) Publicar a app Fase 2 (JWT em todas as leituras/escritas; sync só após Auth).
--   2) Correr ESTE SQL no SQL Editor do Supabase.
-- Antes do passo 2 a app já funciona com JWT; depois do passo 2 o anon deixa de ler.
-- =============================================================================

create table if not exists public.delta_equipa (
  email text primary key,
  nome text not null default '',
  papel text not null default 'user',
  activo boolean not null default true,
  actualizado_em timestamptz not null default now()
);

comment on table public.delta_equipa is
  'Allowlist da equipa Delta Foods. RLS exige JWT authenticated cujo email esteja aqui.';

-- Seed (idempotente). Actualizar se entrarem novos emails na app.
insert into public.delta_equipa (email, nome, papel) values
  ('carlos.castro@deltafoodsbrasil.com.br', 'Carlos Castro', 'master'),
  ('christian.souza@deltafoodsbrasil.com.br', 'Christian Souza', 'master'),
  ('andrea.albuquerque@deltafoodsbrasil.com.br', 'Andrea Albuquerque', 'master'),
  ('daniela.kucinski@deltafoodsbrasil.com.br', 'Daniela Kucinski', 'financeiro'),
  ('paulo.fontes@deltafoodsbrasil.com.br', 'Paulo Fontes', 'vendedor'),
  ('daniela.silva@deltafoodsbrasil.com.br', 'Daniela Santos', 'vendedor'),
  ('helcio.gregio@deltafoodsbrasil.com.br', 'Hélcio Grégio', 'vendedor'),
  ('filipe.neves@deltafoodsbrasil.com.br', 'Filipe Neves', 'vendedor'),
  ('marcio.gorga@deltafoodsbrasil.com.br', 'Marcio Gorga', 'vendedor'),
  ('diogo.oliveira@deltafoodsbrasil.com.br', 'Diogo Oliveira', 'vendedor'),
  ('eduardo.moreira@deltafoodsbrasil.com.br', 'Eduardo Madeira', 'vendedor'),
  ('massimo.bottello@deltafoodsbrasil.com.br', 'Massimo Bottello', 'vendedor'),
  ('fernando@deltafoodsbrasil.com.br', 'Fernando', 'at'),
  ('ricardo.vicentesilva@deltafoodsbrasil.com.br', 'Ricardo Vicente Silva', 'at'),
  ('marcelo@deltafoodsbrasil.com.br', 'Marcelo', 'at'),
  ('mesquitammc@gmail.com', 'Álvaro Mesquita', 'rc'),
  ('emanuelvalle@outlook.com', 'Emanuel Valle', 'rc'),
  ('vendas@ricardomirandarepresentacoes.com', 'Ricardo Miranda', 'rc'),
  ('essencerepresentacao@gmail.com', 'Jacson', 'rc'),
  ('representantegourmet@gmail.com', 'Jocinei Neves', 'rc'),
  ('fabricio.fernandes@hotmail.com.br', 'Fabricio Fernandes', 'rc'),
  ('frbrepresentacao@outlook.com', 'Fabricio Bertasini', 'rc')
on conflict (email) do update
  set nome = excluded.nome,
      papel = excluded.papel,
      activo = true,
      actualizado_em = now();

create or replace function public.delta_email_na_equipa()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.delta_equipa e
    where e.activo
      and lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.delta_email_na_equipa() from public;
grant execute on function public.delta_email_na_equipa() to authenticated;

alter table public.delta_equipa enable row level security;

drop policy if exists "equipa_select_delta_equipa" on public.delta_equipa;
drop policy if exists "anon all delta_equipa" on public.delta_equipa;
create policy "equipa_select_delta_equipa"
  on public.delta_equipa
  for select
  to authenticated
  using (public.delta_email_na_equipa());
-- Escritas na equipa só via SQL Editor / service role (não pela app).

-- Tabelas usadas pela app (ignora as que ainda não existirem).
do $$
declare
  t text;
  pol record;
  tabelas text[] := array[
    'registos',
    'lista_clientes',
    'utilizador_pins',
    'vendas',
    'vendas_historico',
    'dividas_historico',
    'clientes_encerrados',
    'clientes_contencioso',
    'contencioso_escritorios',
    'chamados_at',
    'pecas_at',
    'visitas_horeca',
    'prospeccao',
    'prospeccao_historico',
    'cod_relacionados',
    'equipamentos_comodato',
    'dist_equip_carga',
    'logistica_occ_params',
    'logistica_stock',
    'logistica_vendas',
    'margens',
    'delta_equipa'
  ];
begin
  foreach t in array tabelas loop
    if to_regclass('public.' || t) is null then
      raise notice 'Fase2: tabela ausente, skip %', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);

    for pol in
      select policyname
      from pg_policies
      where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy if exists %I on public.%I', pol.policyname, t);
    end loop;

    if t = 'delta_equipa' then
      execute $p$
        create policy "equipa_select_delta_equipa"
          on public.delta_equipa
          for select to authenticated
          using (public.delta_email_na_equipa())
      $p$;
    else
      execute format(
        'create policy %I on public.%I for all to authenticated using (public.delta_email_na_equipa()) with check (public.delta_email_na_equipa())',
        'equipa_all_' || t,
        t
      );
    end if;

    -- Anon sem grants efectivos via RLS (sem policies = deny). Mantém GRANT se existir.
    begin
      execute format('revoke all on table public.%I from anon', t);
    exception when others then
      raise notice 'Fase2: revoke anon em %: %', t, sqlerrm;
    end;
    begin
      execute format(
        'grant select, insert, update, delete on table public.%I to authenticated',
        t
      );
    exception when others then
      raise notice 'Fase2: grant authenticated em %: %', t, sqlerrm;
    end;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Storage bucket «contratos» — deixa de ser público
-- -----------------------------------------------------------------------------
update storage.buckets
set public = false
where id = 'contratos';

do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and (
        coalesce(qual::text, '') ilike '%contratos%'
        or coalesce(with_check::text, '') ilike '%contratos%'
        or policyname ilike '%contratos%'
        or policyname ilike '%anon%storage%'
        or policyname ilike '%public%contratos%'
      )
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end $$;

drop policy if exists "equipa_select_contratos" on storage.objects;
drop policy if exists "equipa_insert_contratos" on storage.objects;
drop policy if exists "equipa_update_contratos" on storage.objects;
drop policy if exists "equipa_delete_contratos" on storage.objects;

create policy "equipa_select_contratos"
  on storage.objects for select to authenticated
  using (bucket_id = 'contratos' and public.delta_email_na_equipa());

create policy "equipa_insert_contratos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'contratos' and public.delta_email_na_equipa());

create policy "equipa_update_contratos"
  on storage.objects for update to authenticated
  using (bucket_id = 'contratos' and public.delta_email_na_equipa())
  with check (bucket_id = 'contratos' and public.delta_email_na_equipa());

create policy "equipa_delete_contratos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'contratos' and public.delta_email_na_equipa());

-- Smoke (correr como authenticated no SQL Editor não aplica JWT da app).
-- Na app: after login, GET /rest/v1/registos?select=id&limit=1 deve 200;
-- sem sessão / só anon deve 401 ou [].
