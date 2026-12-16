-- =====================================================================
-- 022 · Estúdio de conteúdo (roteiros e edição de vídeo)
-- Roteiros gerados a partir de um tema e pedidos de edição de vídeo.
-- O vídeo é editado por um programa que roda no computador do escritório
-- (pasta worker/), que busca os pedidos "na fila" e devolve o vídeo pronto.
-- Rode no Supabase › SQL Editor › New query. Pode rodar mais de uma vez.
-- =====================================================================
create table if not exists estudio_roteiros (
  id          uuid primary key default gen_random_uuid(),
  tema        text not null,
  opcoes      jsonb not null default '{}',   -- objetivo, público, duração, tom
  roteiro     jsonb not null,                -- gancho, blocos, chamada, legenda, hashtags
  criado_por  uuid references perfis (id) on delete set null,
  criado_em   timestamptz not null default now()
);

create table if not exists estudio_videos (
  id             uuid primary key default gen_random_uuid(),
  titulo         text not null,
  roteiro_id     uuid references estudio_roteiros (id) on delete set null,
  bruto_caminho  text not null,              -- vídeo gravado, no armazenamento "estudio"
  config         jsonb not null default '{}',-- o pedido montado na esteira
  situacao       text not null default 'na_fila' check (situacao in ('na_fila', 'processando', 'pronto', 'erro')),
  progresso      int not null default 0,
  mensagem       text,                       -- etapa atual ou motivo do erro
  final_caminho  text,
  transcricao    jsonb,
  criado_por     uuid references perfis (id) on delete set null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index if not exists estudio_videos_fila on estudio_videos (situacao, criado_em);

alter table estudio_roteiros enable row level security;
drop policy if exists equipe_usa on estudio_roteiros;
create policy equipe_usa on estudio_roteiros for all to authenticated
  using (meu_papel() is not null) with check (meu_papel() is not null);

alter table estudio_videos enable row level security;
drop policy if exists equipe_usa on estudio_videos;
create policy equipe_usa on estudio_videos for all to authenticated
  using (meu_papel() is not null) with check (meu_papel() is not null);

-- Armazenamento privado: brutos/, imagens/ e finais/
-- O limite real por arquivo também depende do plano do Supabase (Settings › Storage).
insert into storage.buckets (id, name, public, file_size_limit)
values ('estudio', 'estudio', false, 5368709120)  -- até 5 GB por arquivo
on conflict (id) do nothing;

drop policy if exists estudio_equipe_envia on storage.objects;
create policy estudio_equipe_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'estudio' and public.meu_papel() is not null);

drop policy if exists estudio_equipe_le on storage.objects;
create policy estudio_equipe_le on storage.objects for select to authenticated
  using (bucket_id = 'estudio' and public.meu_papel() is not null);
