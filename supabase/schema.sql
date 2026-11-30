-- =====================================================================
-- CRM Goularte Filho Advocacia · estrutura do banco de dados (Supabase)
--
-- Como usar: no painel do Supabase, abra "SQL Editor", cole todo este
-- arquivo e clique em "Run". Pode rodar de novo sem problema: o script
-- só cria o que ainda não existe.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
do $$ begin
  create type papel_acesso as enum ('administrador', 'advogado', 'estagiario', 'atendimento');
exception when duplicate_object then null; end $$;

do $$ begin
  create type etapa_funil as enum ('primeiro_contato', 'triagem', 'consulta_agendada', 'proposta', 'contrato_assinado', 'nao_viavel');
exception when duplicate_object then null; end $$;

do $$ begin
  create type status_conversa as enum ('bot', 'aguardando', 'em_atendimento', 'resolvida');
exception when duplicate_object then null; end $$;

do $$ begin
  create type tipo_agendamento as enum ('lembrete_audiencia', 'follow_up', 'livre');
exception when duplicate_object then null; end $$;

do $$ begin
  create type status_agendamento as enum ('programada', 'enviada', 'cancelada', 'falhou');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Configurações gerais do escritório (chave → valor)
-- ex.: pasta_clientes_drive_id, numero_whatsapp, horario_lembrete
-- ---------------------------------------------------------------------
create table if not exists configuracoes (
  chave       text primary key,
  valor       jsonb not null,
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Áreas de atuação (cada uma vira opção do bot e pasta no Drive)
-- ---------------------------------------------------------------------
create table if not exists areas (
  id                 uuid primary key default gen_random_uuid(),
  nome               text not null unique,
  cor                text not null default '#1967d2',
  ordem_bot          int  not null,
  documentos_pedidos text,
  pasta_drive_id     text,
  ativa              boolean not null default true,
  criado_em          timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Cargos (aparecem abaixo do nome da pessoa)
-- ---------------------------------------------------------------------
create table if not exists cargos (
  id   uuid primary key default gen_random_uuid(),
  nome text not null unique
);

-- ---------------------------------------------------------------------
-- Pessoas da equipe (ligadas ao login do Supabase)
-- ---------------------------------------------------------------------
create table if not exists perfis (
  id         uuid primary key references auth.users (id) on delete cascade,
  nome       text not null,
  cargo_id   uuid references cargos (id),
  papel      papel_acesso not null default 'atendimento',
  oab        text,
  telefone   text,
  assinatura text,
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);

create table if not exists perfis_areas (
  perfil_id uuid references perfis (id) on delete cascade,
  area_id   uuid references areas (id) on delete cascade,
  primary key (perfil_id, area_id)
);

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
create table if not exists clientes (
  id                uuid primary key default gen_random_uuid(),
  nome              text not null,
  cpf_cnpj          text,
  telefone_whatsapp text unique,
  email             text,
  area_id           uuid references areas (id),
  responsavel_id    uuid references perfis (id),
  pasta_drive_id    text,
  pasta_drive_url   text,
  origem            text,
  observacoes       text,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Casos (cartões do funil)
-- ---------------------------------------------------------------------
create table if not exists casos (
  id                uuid primary key default gen_random_uuid(),
  cliente_id        uuid not null references clientes (id) on delete cascade,
  area_id           uuid references areas (id),
  titulo            text not null,
  resumo            text,
  parte_contraria   text,
  etapa             etapa_funil not null default 'primeiro_contato',
  motivo_nao_viavel text,
  responsavel_id    uuid references perfis (id),
  sigiloso          boolean not null default false,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);

create table if not exists casos_historico (
  id         uuid primary key default gen_random_uuid(),
  caso_id    uuid not null references casos (id) on delete cascade,
  de_etapa   etapa_funil,
  para_etapa etapa_funil not null,
  por        uuid references perfis (id),
  em         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Processos (atualizados pela API pública do CNJ / DataJud)
-- ---------------------------------------------------------------------
create table if not exists processos (
  id                       uuid primary key default gen_random_uuid(),
  caso_id                  uuid not null references casos (id) on delete cascade,
  numero_cnj               text not null unique,
  tribunal                 text,
  vara                     text,
  fase                     text,
  ultima_movimentacao      text,
  ultima_movimentacao_em   date,
  sincronizado_em          timestamptz,
  arquivado                boolean not null default false,
  criado_em                timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Audiências (espelhadas no Google Agenda)
-- ---------------------------------------------------------------------
create table if not exists audiencias (
  id              uuid primary key default gen_random_uuid(),
  caso_id         uuid not null references casos (id) on delete cascade,
  processo_id     uuid references processos (id) on delete set null,
  tipo            text not null,
  inicio          timestamptz not null,
  local           text,
  modalidade      text not null default 'presencial' check (modalidade in ('presencial', 'video')),
  responsavel_id  uuid references perfis (id),
  google_event_id text,
  observacoes     text,
  criado_em       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Conversas e mensagens do WhatsApp
-- ---------------------------------------------------------------------
create table if not exists conversas (
  id                 uuid primary key default gen_random_uuid(),
  cliente_id         uuid not null references clientes (id) on delete cascade,
  numero_conexao     text not null,
  status             status_conversa not null default 'bot',
  area_id            uuid references areas (id),
  atendente_id       uuid references perfis (id),
  ultima_mensagem_em timestamptz,
  criado_em          timestamptz not null default now()
);

create table if not exists mensagens (
  id               uuid primary key default gen_random_uuid(),
  conversa_id      uuid not null references conversas (id) on delete cascade,
  direcao          text not null check (direcao in ('entrada', 'saida')),
  autor_id         uuid references perfis (id),
  enviada_pelo_bot boolean not null default false,
  nota_interna     boolean not null default false,
  texto            text,
  midia_url        text,
  midia_tipo       text,
  whatsapp_id      text unique,
  criado_em        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Documentos salvos no Google Drive
-- ---------------------------------------------------------------------
create table if not exists documentos (
  id              uuid primary key default gen_random_uuid(),
  cliente_id      uuid not null references clientes (id) on delete cascade,
  mensagem_id     uuid references mensagens (id) on delete set null,
  nome_original   text,
  nome_salvo      text not null,
  tipo_documento  text,
  drive_file_id   text not null,
  drive_url       text,
  salvo_por       uuid references perfis (id),
  salvo_em        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Mensagens agendadas
-- ---------------------------------------------------------------------
create table if not exists mensagens_agendadas (
  id                    uuid primary key default gen_random_uuid(),
  cliente_id            uuid not null references clientes (id) on delete cascade,
  audiencia_id          uuid references audiencias (id) on delete cascade,
  tipo                  tipo_agendamento not null,
  texto                 text not null,
  enviar_em             timestamptz not null,
  cancelar_se_responder boolean not null default false,
  automatico            boolean not null default false,
  status                status_agendamento not null default 'programada',
  criado_por            uuid references perfis (id),
  enviada_em            timestamptz,
  erro                  text,
  criado_em             timestamptz not null default now()
);

create index if not exists mensagens_agendadas_fila
  on mensagens_agendadas (enviar_em) where status = 'programada';

-- ---------------------------------------------------------------------
-- Tarefas
-- ---------------------------------------------------------------------
create table if not exists tarefas (
  id             uuid primary key default gen_random_uuid(),
  titulo         text not null,
  caso_id        uuid references casos (id) on delete cascade,
  cliente_id     uuid references clientes (id) on delete cascade,
  responsavel_id uuid references perfis (id),
  revisor_id     uuid references perfis (id),
  coluna         text not null default 'a_fazer' check (coluna in ('a_fazer', 'em_andamento', 'revisao', 'concluida')),
  vence_em       date,
  criado_em      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Atualiza "atualizado_em" sozinho
-- ---------------------------------------------------------------------
create or replace function tocar_atualizado_em() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

drop trigger if exists clientes_atualizado on clientes;
create trigger clientes_atualizado before update on clientes
  for each row execute function tocar_atualizado_em();

drop trigger if exists casos_atualizado on casos;
create trigger casos_atualizado before update on casos
  for each row execute function tocar_atualizado_em();

-- Guarda o histórico de mudança de etapa do funil
create or replace function registrar_etapa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.etapa is distinct from old.etapa then
    insert into casos_historico (caso_id, de_etapa, para_etapa, por)
    values (new.id, case when tg_op = 'UPDATE' then old.etapa end, new.etapa, auth.uid());
  end if;
  return new;
end $$;

drop trigger if exists casos_etapa on casos;
create trigger casos_etapa after insert or update of etapa on casos
  for each row execute function registrar_etapa();

-- Cria o perfil de quem entra no sistema pela primeira vez: sempre como "atendimento" e inativo.
-- Ninguém vira administrador sozinho; o administrador libera e escolhe o papel em Equipe e cargos.
-- (Num banco novo, sem ninguém, promova a primeira pessoa à mão no SQL Editor:
--  update perfis set papel = 'administrador', ativo = true where id = '<id da pessoa>';)
create or replace function criar_perfil_novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfis (id, nome, papel, ativo)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'nome', new.email),
    'atendimento'::papel_acesso,
    false
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function criar_perfil_novo_usuario();

-- ---------------------------------------------------------------------
-- Permissões (Row Level Security)
-- ---------------------------------------------------------------------
create or replace function meu_papel() returns papel_acesso
language sql stable security definer set search_path = public as $$
  select papel from perfis where id = auth.uid() and ativo
$$;

create or replace function sou_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(meu_papel() = 'administrador', false)
$$;

-- Pode ver o caso: administrador sempre; o resto da equipe em casos não
-- sigilosos ou nos seus (mesmo conteúdo de 014_equipe_ve_processos.sql).
create or replace function posso_ver_caso(c casos) returns boolean
language sql stable security definer set search_path = public as $$
  select case meu_papel()
    when 'administrador' then true
    when 'advogado'      then (not c.sigiloso) or c.responsavel_id = auth.uid()
    when 'estagiario'    then (not c.sigiloso) or c.responsavel_id = auth.uid()
    when 'atendimento'   then (not c.sigiloso) or c.responsavel_id = auth.uid()
    else false
  end
$$;

alter table configuracoes        enable row level security;
alter table areas                enable row level security;
alter table cargos               enable row level security;
alter table perfis               enable row level security;
alter table perfis_areas         enable row level security;
alter table clientes             enable row level security;
alter table casos                enable row level security;
alter table casos_historico      enable row level security;
alter table processos            enable row level security;
alter table audiencias           enable row level security;
alter table conversas            enable row level security;
alter table mensagens            enable row level security;
alter table documentos           enable row level security;
alter table mensagens_agendadas  enable row level security;
alter table tarefas              enable row level security;

-- Tabelas de cadastro: toda a equipe lê, só o administrador altera
do $$
declare t text;
begin
  foreach t in array array['configuracoes', 'areas', 'cargos', 'perfis', 'perfis_areas'] loop
    execute format('drop policy if exists equipe_le on %I', t);
    execute format('create policy equipe_le on %I for select to authenticated using (meu_papel() is not null)', t);
    execute format('drop policy if exists admin_altera on %I', t);
    execute format('create policy admin_altera on %I for all to authenticated using (sou_admin()) with check (sou_admin())', t);
  end loop;
end $$;

-- Cada pessoa pode editar o próprio perfil (nome, telefone, assinatura)
drop policy if exists edita_proprio_perfil on perfis;
create policy edita_proprio_perfil on perfis for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and papel = meu_papel());

-- Casos: visibilidade conforme o papel e o sigilo
drop policy if exists ver_casos on casos;
create policy ver_casos on casos for select to authenticated using (posso_ver_caso(casos));
drop policy if exists criar_casos on casos;
create policy criar_casos on casos for insert to authenticated with check (meu_papel() is not null);
drop policy if exists alterar_casos on casos;
create policy alterar_casos on casos for update to authenticated
  using (posso_ver_caso(casos)) with check (meu_papel() is not null);
drop policy if exists apagar_casos on casos;
create policy apagar_casos on casos for delete to authenticated using (sou_admin());

-- Tabelas ligadas a um caso herdam a visibilidade do caso
drop policy if exists ver_historico on casos_historico;
create policy ver_historico on casos_historico for select to authenticated
  using (exists (select 1 from casos c where c.id = caso_id and posso_ver_caso(c)));

do $$
declare t text;
begin
  foreach t in array array['processos', 'audiencias'] loop
    execute format('drop policy if exists ver_por_caso on %I', t);
    execute format('create policy ver_por_caso on %I for select to authenticated using (exists (select 1 from casos c where c.id = caso_id and posso_ver_caso(c)))', t);
    execute format('drop policy if exists alterar_por_caso on %I', t);
    execute format('create policy alterar_por_caso on %I for all to authenticated using (exists (select 1 from casos c where c.id = caso_id and posso_ver_caso(c))) with check (meu_papel() is not null)', t);
  end loop;
end $$;

-- Operação do dia a dia: toda a equipe ativa lê e registra.
-- (Clientes e conversas aparecem para o atendimento antes de existir caso.)
do $$
declare t text;
begin
  foreach t in array array['clientes', 'conversas', 'mensagens', 'documentos', 'mensagens_agendadas', 'tarefas'] loop
    execute format('drop policy if exists equipe_le on %I', t);
    execute format('create policy equipe_le on %I for select to authenticated using (meu_papel() is not null)', t);
    execute format('drop policy if exists equipe_registra on %I', t);
    execute format('create policy equipe_registra on %I for insert to authenticated with check (meu_papel() is not null)', t);
    execute format('drop policy if exists equipe_altera on %I', t);
    execute format('create policy equipe_altera on %I for update to authenticated using (meu_papel() is not null) with check (meu_papel() is not null)', t);
    execute format('drop policy if exists admin_apaga on %I', t);
    execute format('create policy admin_apaga on %I for delete to authenticated using (sou_admin())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Dados iniciais
-- ---------------------------------------------------------------------
insert into areas (nome, cor, ordem_bot, documentos_pedidos) values
  ('Trabalhista',     '#1967d2', 1, 'CTPS, holerites, TRCT, extrato do FGTS, RG e comprovante de endereço'),
  ('Cível',           '#8430ce', 2, 'Contratos, comprovantes, notificações, RG e comprovante de endereço'),
  ('Criminal',        '#c2185b', 3, 'Boletim de ocorrência, decisão de prisão, documentos pessoais'),
  ('Previdenciário',  '#00796b', 4, 'CNIS, laudos médicos, carta de indeferimento, RG e CPF'),
  ('Família',         '#e37400', 5, 'Certidões de casamento e nascimento, comprovantes de renda'),
  ('Execução Fiscal', '#546e7a', 6, 'CDA, notificação, comprovantes de pagamento')
on conflict (nome) do nothing;

insert into cargos (nome) values
  ('Advogado(a) · Sócio(a)'), ('Advogado(a)'), ('Estagiário(a)'), ('Secretário(a)')
on conflict (nome) do nothing;

insert into configuracoes (chave, valor) values
  ('nome_escritorio', '"Goularte Filho Advocacia"'),
  ('horario_lembrete_audiencia', '"18:00"'),
  ('padrao_nome_arquivo', '"AAAA-MM-DD TIPO - NOME DO CLIENTE"')
on conflict (chave) do nothing;

-- ---------------------------------------------------------------------
-- Ligação com o Google (mesmo conteúdo de 002_google.sql)
-- ---------------------------------------------------------------------
create table if not exists google_conexao (
  id             int primary key default 1 check (id = 1),
  refresh_token  text not null,
  email          text,
  conectado_por  uuid references perfis (id),
  conectado_em   timestamptz not null default now()
);

alter table google_conexao enable row level security;

-- ---------------------------------------------------------------------
-- Processos: dados que vêm do DataJud (CNJ)
-- ---------------------------------------------------------------------
alter table processos add column if not exists classe text;
alter table processos add column if not exists movimentos jsonb;

-- ---------------------------------------------------------------------
-- WhatsApp (mesmo conteúdo de 003_whatsapp.sql, menos o relógio do pg_cron,
-- que precisa do CRON_SECRET e fica só no 003)
-- ---------------------------------------------------------------------
alter type status_agendamento add value if not exists 'enviando';
alter table mensagens add column if not exists midia_nome text;
create index if not exists conversas_cliente on conversas (cliente_id, criado_em desc);
create index if not exists conversas_fila on conversas (status, ultima_mensagem_em desc);
create index if not exists mensagens_conversa on mensagens (conversa_id, criado_em);
insert into configuracoes (chave, valor) values ('whatsapp_bot', 'true') on conflict (chave) do nothing;

-- Qualificação do cliente para os modelos (mesmo conteúdo de 004_modelos.sql)
alter table clientes add column if not exists rg            text;
alter table clientes add column if not exists nacionalidade text;
alter table clientes add column if not exists estado_civil  text;
alter table clientes add column if not exists profissao     text;
alter table clientes add column if not exists endereco      text;
alter table clientes add column if not exists cep           text;
alter table clientes add column if not exists genero        text check (genero in ('m', 'f'));

-- Modelos editáveis (mesmo conteúdo de 005_modelos_editaveis.sql)
create table if not exists modelos (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  arquivo       text not null,              -- começo do nome do arquivo: "PROCURAÇÃO"
  descricao     text,
  conteudo      text not null,
  ordem         int not null default 0,
  rodape        boolean not null default true, -- false: sai sem telefone, e-mail e endereço no fim
  ativo         boolean not null default true,
  criado_por    uuid references perfis (id),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

drop trigger if exists modelos_atualizado on modelos;
create trigger modelos_atualizado before update on modelos
  for each row execute function tocar_atualizado_em();

-- Toda a equipe usa; administradores e advogados criam e editam
alter table modelos enable row level security;
drop policy if exists equipe_le on modelos;
create policy equipe_le on modelos for select to authenticated using (meu_papel() is not null);
drop policy if exists advogados_editam on modelos;
create policy advogados_editam on modelos for all to authenticated
  using (meu_papel() in ('administrador', 'advogado'))
  with check (meu_papel() in ('administrador', 'advogado'));

-- Excluir pessoas sem perder o histórico (mesmo conteúdo de 006_excluir_pessoas.sql)
alter table clientes drop constraint if exists clientes_responsavel_id_fkey, add constraint clientes_responsavel_id_fkey foreign key (responsavel_id) references perfis (id) on delete set null;
alter table casos drop constraint if exists casos_responsavel_id_fkey, add constraint casos_responsavel_id_fkey foreign key (responsavel_id) references perfis (id) on delete set null;
alter table casos_historico drop constraint if exists casos_historico_por_fkey, add constraint casos_historico_por_fkey foreign key (por) references perfis (id) on delete set null;
alter table audiencias drop constraint if exists audiencias_responsavel_id_fkey, add constraint audiencias_responsavel_id_fkey foreign key (responsavel_id) references perfis (id) on delete set null;
alter table conversas drop constraint if exists conversas_atendente_id_fkey, add constraint conversas_atendente_id_fkey foreign key (atendente_id) references perfis (id) on delete set null;
alter table mensagens drop constraint if exists mensagens_autor_id_fkey, add constraint mensagens_autor_id_fkey foreign key (autor_id) references perfis (id) on delete set null;
alter table documentos drop constraint if exists documentos_salvo_por_fkey, add constraint documentos_salvo_por_fkey foreign key (salvo_por) references perfis (id) on delete set null;
alter table mensagens_agendadas drop constraint if exists mensagens_agendadas_criado_por_fkey, add constraint mensagens_agendadas_criado_por_fkey foreign key (criado_por) references perfis (id) on delete set null;
alter table tarefas drop constraint if exists tarefas_responsavel_id_fkey, add constraint tarefas_responsavel_id_fkey foreign key (responsavel_id) references perfis (id) on delete set null;
alter table tarefas drop constraint if exists tarefas_revisor_id_fkey, add constraint tarefas_revisor_id_fkey foreign key (revisor_id) references perfis (id) on delete set null;
alter table google_conexao drop constraint if exists google_conexao_conectado_por_fkey, add constraint google_conexao_conectado_por_fkey foreign key (conectado_por) references perfis (id) on delete set null;
alter table modelos drop constraint if exists modelos_criado_por_fkey, add constraint modelos_criado_por_fkey foreign key (criado_por) references perfis (id) on delete set null;

-- Arquivos do WhatsApp (mesmo conteúdo de 007_arquivos_whatsapp.sql; precisa do Storage do Supabase)
insert into storage.buckets (id, name, public, file_size_limit)
values ('whatsapp', 'whatsapp', false, 67108864)  -- 64 MB por arquivo
on conflict (id) do nothing;

drop policy if exists whatsapp_equipe_envia on storage.objects;
create policy whatsapp_equipe_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'whatsapp' and public.meu_papel() is not null);

drop policy if exists whatsapp_equipe_le on storage.objects;
create policy whatsapp_equipe_le on storage.objects for select to authenticated
  using (bucket_id = 'whatsapp' and public.meu_papel() is not null);

-- Onde o arquivo da mensagem ficou guardado (caminho dentro do armazenamento)
alter table mensagens add column if not exists arquivo_caminho text;

-- Avisos de mensagem nova (mesmo conteúdo de 008_avisos.sql)
-- A última mensagem da conversa foi do cliente e ninguém respondeu ainda
alter table conversas add column if not exists aguardando_resposta boolean not null default false;

-- Celulares e computadores que pediram notificação (cada pessoa vê e apaga só os seus)
create table if not exists push_inscricoes (
  id        uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references perfis (id) on delete cascade,
  endpoint  text not null unique,
  p256dh    text not null,
  auth      text not null,
  criado_em timestamptz not null default now()
);
alter table push_inscricoes enable row level security;
drop policy if exists minhas_inscricoes on push_inscricoes;
create policy minhas_inscricoes on push_inscricoes for all to authenticated
  using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());

-- Chaves de assinatura das notificações: só o servidor lê (sem políticas = ninguém de fora)
create table if not exists chaves_push (
  id      int primary key default 1 check (id = 1),
  publica text not null,
  privada text not null
);
alter table chaves_push enable row level security;

-- Clientes sempre em maiúsculas, CPF e CEP formatados (mesmo conteúdo de 009_clientes_maiusculas.sql)
create or replace function clientes_maiusculas() returns trigger
language plpgsql as $$
declare d text;
begin
  new.nome          := upper(btrim(new.nome));
  -- CPF 000.000.000-00 · CNPJ 00.000.000/0000-00 · CEP 00000-000
  d := regexp_replace(coalesce(new.cpf_cnpj, ''), '\D', '', 'g');
  if length(d) = 11 then
    new.cpf_cnpj := substr(d, 1, 3) || '.' || substr(d, 4, 3) || '.' || substr(d, 7, 3) || '-' || substr(d, 10, 2);
  elsif length(d) = 14 then
    new.cpf_cnpj := substr(d, 1, 2) || '.' || substr(d, 3, 3) || '.' || substr(d, 6, 3) || '/' || substr(d, 9, 4) || '-' || substr(d, 13, 2);
  else
    new.cpf_cnpj := nullif(upper(btrim(new.cpf_cnpj)), '');
  end if;
  d := regexp_replace(coalesce(new.cep, ''), '\D', '', 'g');
  if length(d) = 8 then new.cep := substr(d, 1, 5) || '-' || substr(d, 6, 3); end if;
  new.rg            := upper(new.rg);
  new.nacionalidade := upper(new.nacionalidade);
  new.estado_civil  := upper(new.estado_civil);
  new.profissao     := upper(new.profissao);
  new.endereco      := upper(new.endereco);
  new.origem        := upper(new.origem);
  new.observacoes   := upper(new.observacoes);
  return new;
end $$;

drop trigger if exists clientes_maiusculas on clientes;
create trigger clientes_maiusculas before insert or update on clientes
  for each row execute function clientes_maiusculas();

-- Tiques e notas sobre o cliente (mesmo conteúdo de 010_tiques_e_notas.sql)
alter table mensagens add column if not exists status_envio text check (status_envio in ('enviada', 'entregue', 'lida'));

create table if not exists notas_cliente (
  id         uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes (id) on delete cascade,
  autor_id   uuid references perfis (id) on delete set null,
  texto      text not null,
  criado_em  timestamptz not null default now()
);
create index if not exists notas_cliente_cliente on notas_cliente (cliente_id, criado_em desc);
alter table notas_cliente enable row level security;
drop policy if exists equipe_le on notas_cliente;
create policy equipe_le on notas_cliente for select to authenticated using (meu_papel() is not null);
drop policy if exists equipe_escreve on notas_cliente;
create policy equipe_escreve on notas_cliente for insert to authenticated with check (meu_papel() is not null and autor_id = auth.uid());
drop policy if exists autor_ou_admin_apaga on notas_cliente;
create policy autor_ou_admin_apaga on notas_cliente for delete to authenticated using (autor_id = auth.uid() or sou_admin());

-- Contatos que ainda não são clientes (mesmo conteúdo de 012_contatos.sql)
alter table clientes add column if not exists situacao text not null default 'cliente'
  check (situacao in ('cliente', 'contato'));
alter table clientes add column if not exists contato_tipo text;
create index if not exists clientes_situacao on clientes (situacao);

-- Modelos de mensagem programada (mesmo conteúdo de 013_modelos_mensagem.sql)
create table if not exists modelos_mensagem (
  id                    uuid primary key default gen_random_uuid(),
  nome                  text not null,
  texto                 text not null,
  gatilho               text not null default 'livre'
    check (gatilho in ('antes_audiencia', 'depois_audiencia', 'depois_de_hoje', 'livre')),
  dias                  int not null default 0 check (dias between 0 and 365),
  hora                  text not null default '10:00' check (hora ~ '^\d{2}:\d{2}$'),
  marcado               boolean not null default false, -- já vem marcado ao agendar audiência
  cancelar_se_responder boolean not null default false,
  ordem                 int not null default 0,
  criado_em             timestamptz not null default now()
);

-- Toda a equipe usa, cria e edita
alter table modelos_mensagem enable row level security;
drop policy if exists equipe_usa on modelos_mensagem;
create policy equipe_usa on modelos_mensagem for all to authenticated
  using (meu_papel() is not null) with check (meu_papel() is not null);

-- Modelos de fábrica (só na primeira vez, com a tabela vazia)
insert into modelos_mensagem (nome, texto, gatilho, dias, hora, marcado, cancelar_se_responder, ordem)
select * from (values
  ($q$Pré-audiência: orientações$q$, $q$Olá, {nome}! A sua audiência de {tipo_audiencia} está marcada para {dia_semana}, {data_audiencia}, às {hora_audiencia}. Local: {local}.

Algumas orientações:
• Leve um documento oficial com foto.
• Use roupa discreta (evite bermuda, chinelo e boné).
• Se tiver testemunhas, avise a gente e confirme que elas poderão ir.
• Chegue com 30 minutos de antecedência.

Qualquer dúvida, é só responder aqui.
Goularte Filho Advocacia$q$, $q$antes_audiencia$q$, 5, $q$10:00$q$, false, false, 10),
  ($q$Lembrete 3 dias antes$q$, $q$Olá, {nome}! Passando para lembrar que a sua audiência de {tipo_audiencia} é na {dia_semana}, {data_audiencia}, às {hora_audiencia}. Local: {local}. Se tiver algum documento ou testemunha para a audiência, fale com a gente por aqui até a véspera.
Goularte Filho Advocacia$q$, $q$antes_audiencia$q$, 3, $q$10:00$q$, true, false, 20),
  ($q$Confirmação de presença$q$, $q$Olá, {nome}! Você confirma presença na audiência de {data_audiencia}, às {hora_audiencia}? Responda SIM para confirmar.
Goularte Filho Advocacia$q$, $q$antes_audiencia$q$, 2, $q$10:00$q$, false, false, 30),
  ($q$Lembrete na véspera$q$, $q$Olá, {nome}! Passando para lembrar da sua audiência de {tipo_audiencia} amanhã, {data_audiencia}, às {hora_audiencia}. Local: {local}. Chegue com 30 minutos de antecedência e leve um documento com foto. Qualquer dúvida, é só responder aqui.
Goularte Filho Advocacia$q$, $q$antes_audiencia$q$, 1, $q$18:00$q$, true, false, 40),
  ($q$Pós-audiência$q$, $q$Olá, {nome}! Obrigado por comparecer à audiência. Assim que sair a decisão ou houver novidade no processo, avisamos por aqui.
Goularte Filho Advocacia$q$, $q$depois_audiencia$q$, 1, $q$10:00$q$, false, false, 50),
  ($q$Cobrança de documentos$q$, $q$Olá, {nome}! Tudo bem? Ainda estamos aguardando os documentos para dar andamento ao seu caso. Pode enviar por aqui mesmo, foto serve.
Goularte Filho Advocacia$q$, $q$depois_de_hoje$q$, 3, $q$10:00$q$, false, true, 60)
) as v(nome, texto, gatilho, dias, hora, marcado, cancelar_se_responder, ordem)
where not exists (select 1 from modelos_mensagem);

-- Mensagens apagadas e editadas (mesmo conteúdo de 015_mensagens_apagadas_editadas.sql)
alter table mensagens add column if not exists apagada_em     timestamptz;
alter table mensagens add column if not exists apagada_por    text check (apagada_por in ('cliente', 'escritorio'));
alter table mensagens add column if not exists editada_em     timestamptz;
alter table mensagens add column if not exists texto_original text;

-- Transcrição dos áudios (mesmo conteúdo de 016_transcricao_audio.sql)
alter table mensagens add column if not exists transcricao text;

-- Publicações do Recorte Digital (mesmo conteúdo de 017_publicacoes.sql)
create table if not exists publicacoes (
  id                 uuid primary key default gen_random_uuid(),
  chave              text not null unique,            -- impressão digital: a mesma publicação não entra duas vezes
  origem             text not null default 'recorte',
  numero_cnj         text,
  processo_id        uuid references processos (id) on delete set null,
  cliente_id         uuid references clientes (id) on delete set null,
  disponibilizada_em date,
  publicada_em       date,
  jornal             text,
  caderno            text,
  orgao              text,
  texto              text not null,
  link               text,
  tipo               text not null default 'outro' check (tipo in ('intimacao', 'audiencia', 'distribuicao', 'outro')),
  audiencia_em       timestamptz,                     -- audiência marcada/remarcada que o texto cita
  situacao           text not null default 'nova' check (situacao in ('nova', 'ciencia', 'tarefa', 'audiencia')),
  tratada_por        uuid references perfis (id) on delete set null,
  tratada_em         timestamptz,
  criado_em          timestamptz not null default now()
);
create index if not exists publicacoes_situacao on publicacoes (situacao, publicada_em desc);
create index if not exists publicacoes_processo on publicacoes (processo_id);

-- Um registro por e-mail recebido (para avisar quando o do dia não chegar)
create table if not exists recortes_recebidos (
  dia          date primary key,
  assunto      text,
  publicacoes  int not null default 0,
  recebido_em  timestamptz not null default now()
);

-- A equipe lê e trata; quem grava é o próprio Órion (chave secreta). Publicação de processo
-- de caso sigiloso segue a regra do caso.
alter table publicacoes enable row level security;
drop policy if exists equipe_le on publicacoes;
create policy equipe_le on publicacoes for select to authenticated using (
  meu_papel() is not null
  and (processo_id is null or exists (select 1 from processos p join casos c on c.id = p.caso_id where p.id = processo_id and posso_ver_caso(c)))
);
drop policy if exists equipe_trata on publicacoes;
create policy equipe_trata on publicacoes for update to authenticated using (
  meu_papel() is not null
  and (processo_id is null or exists (select 1 from processos p join casos c on c.id = p.caso_id where p.id = processo_id and posso_ver_caso(c)))
) with check (meu_papel() is not null);

alter table recortes_recebidos enable row level security;
drop policy if exists equipe_le on recortes_recebidos;
create policy equipe_le on recortes_recebidos for select to authenticated using (meu_papel() is not null);

-- Prazos processuais (mesmo conteúdo de 018_prazos.sql)
create table if not exists prazos (
  id              uuid primary key default gen_random_uuid(),
  descricao       text not null,                    -- ex.: Contestação, Recurso ordinário
  processo_id     uuid references processos (id) on delete cascade,
  cliente_id      uuid references clientes (id) on delete set null,
  publicacao_id   uuid references publicacoes (id) on delete set null,
  publicado_em    date not null,                    -- publicação ou intimação: a contagem começa no dia útil seguinte
  dias            int not null check (dias between 0 and 365),
  contagem        text not null default 'uteis' check (contagem in ('uteis', 'corridos')),
  vence_em        date not null,                    -- prazo fatal
  vence_interno   date not null,                    -- prazo interno da equipe
  responsavel_id  uuid references perfis (id) on delete set null,
  situacao        text not null default 'aberto' check (situacao in ('aberto', 'cumprido', 'cancelado')),
  cumprido_em     timestamptz,
  cumprido_por    uuid references perfis (id) on delete set null,
  observacao      text,
  google_event_id text,
  criado_por      uuid references perfis (id) on delete set null,
  criado_em       timestamptz not null default now()
);
create index if not exists prazos_abertos on prazos (situacao, vence_em);
create index if not exists prazos_processo on prazos (processo_id);

-- Dias sem expediente do escritório (forenses do tribunal, estaduais, municipais).
-- Os feriados nacionais e o recesso de 20/12 a 20/01 o Órion já conhece.
create table if not exists feriados (
  dia        date primary key,
  descricao  text not null,
  criado_por uuid references perfis (id) on delete set null,
  criado_em  timestamptz not null default now()
);

-- Publicação tratada como prazo
alter table publicacoes drop constraint if exists publicacoes_situacao_check;
alter table publicacoes add constraint publicacoes_situacao_check check (situacao in ('nova', 'ciencia', 'tarefa', 'audiencia', 'prazo'));

-- A equipe vê, cria e cumpre; prazo de processo de caso sigiloso segue a regra do caso
alter table prazos enable row level security;
drop policy if exists equipe_usa on prazos;
create policy equipe_usa on prazos for all to authenticated using (
  meu_papel() is not null
  and (processo_id is null or exists (select 1 from processos p join casos c on c.id = p.caso_id where p.id = processo_id and posso_ver_caso(c)))
) with check (meu_papel() is not null);

alter table feriados enable row level security;
drop policy if exists equipe_le on feriados;
create policy equipe_le on feriados for select to authenticated using (meu_papel() is not null);
drop policy if exists equipe_cadastra on feriados;
create policy equipe_cadastra on feriados for all to authenticated using (meu_papel() is not null) with check (meu_papel() is not null);

-- =====================================================================
-- 019 · Calendário (compromissos além das audiências), parte contrária por processo e processos vinculados
-- (agravo, recurso, cumprimento de sentença… ligados ao processo principal). Pode rodar mais de uma vez.

-- ---------------------------------------------------------------------
-- Compromissos do calendário: reunião, atendimento, diligência, compromisso, outro.
-- Audiências continuam na tabela "audiencias"; prazos e tarefas aparecem no calendário pelas próprias tabelas.
-- ---------------------------------------------------------------------
create table if not exists compromissos (
  id              uuid primary key default gen_random_uuid(),
  tipo            text not null default 'compromisso' check (tipo in ('reuniao', 'atendimento', 'diligencia', 'compromisso', 'outro')),
  titulo          text not null,
  inicio          timestamptz not null,
  fim             timestamptz,
  local           text,
  observacoes     text,
  cliente_id      uuid references clientes (id) on delete set null,
  processo_id     uuid references processos (id) on delete set null,
  responsavel_id  uuid references perfis (id) on delete set null,
  google_event_id text,
  criado_por      uuid references perfis (id) on delete set null default auth.uid(),
  criado_em       timestamptz not null default now()
);
create index if not exists compromissos_inicio on compromissos (inicio);

alter table compromissos enable row level security;
drop policy if exists equipe_usa on compromissos;
create policy equipe_usa on compromissos for all to authenticated using (
  meu_papel() is not null
  and (processo_id is null or exists (select 1 from processos p join casos c on c.id = p.caso_id where p.id = processo_id and posso_ver_caso(c)))
) with check (meu_papel() is not null);

-- ---------------------------------------------------------------------
-- Partes contrárias de cada processo (um processo pode ter várias: reclamadas, réus, agravados…)
-- ---------------------------------------------------------------------
create table if not exists processo_partes (
  id          uuid primary key default gen_random_uuid(),
  processo_id uuid not null references processos (id) on delete cascade,
  nome        text not null,
  cpf_cnpj    text,
  papel       text,            -- ex.: reclamada, ré, agravado, executado
  advogado    text,            -- advogado da parte contrária (nome e OAB), se souber
  criado_em   timestamptz not null default now()
);
create index if not exists processo_partes_processo on processo_partes (processo_id);
create index if not exists processo_partes_doc on processo_partes (regexp_replace(coalesce(cpf_cnpj, ''), '\D', '', 'g'));

alter table processo_partes enable row level security;
drop policy if exists equipe_usa on processo_partes;
create policy equipe_usa on processo_partes for all to authenticated using (
  meu_papel() is not null
  and exists (select 1 from processos p join casos c on c.id = p.caso_id where p.id = processo_id and posso_ver_caso(c))
) with check (
  meu_papel() is not null
  and exists (select 1 from processos p join casos c on c.id = p.caso_id where p.id = processo_id and posso_ver_caso(c))
);

-- Nome em maiúsculas e CPF/CNPJ formatado, como no cadastro de clientes
create or replace function padronizar_parte() returns trigger
language plpgsql as $$
declare d text;
begin
  new.nome := upper(btrim(new.nome));
  new.papel := nullif(btrim(new.papel), '');
  new.advogado := nullif(upper(btrim(new.advogado)), '');
  d := regexp_replace(coalesce(new.cpf_cnpj, ''), '\D', '', 'g');
  if length(d) = 11 then
    new.cpf_cnpj := substr(d, 1, 3) || '.' || substr(d, 4, 3) || '.' || substr(d, 7, 3) || '-' || substr(d, 10, 2);
  elsif length(d) = 14 then
    new.cpf_cnpj := substr(d, 1, 2) || '.' || substr(d, 3, 3) || '.' || substr(d, 6, 3) || '/' || substr(d, 9, 4) || '-' || substr(d, 13, 2);
  else
    new.cpf_cnpj := nullif(btrim(new.cpf_cnpj), '');
  end if;
  return new;
end $$;
drop trigger if exists padronizar_parte on processo_partes;
create trigger padronizar_parte before insert or update on processo_partes
  for each row execute function padronizar_parte();

-- A parte contrária que estava no caso (texto livre) vira a primeira parte de cada processo do caso
insert into processo_partes (processo_id, nome)
select p.id, c.parte_contraria
from processos p join casos c on c.id = p.caso_id
where coalesce(btrim(c.parte_contraria), '') <> ''
  and not exists (select 1 from processo_partes x where x.processo_id = p.id);

-- ---------------------------------------------------------------------
-- Processos vinculados: o agravo, o recurso ou o cumprimento ficam "dentro" do processo principal
-- ---------------------------------------------------------------------
alter table processos add column if not exists processo_pai_id uuid references processos (id) on delete set null;
alter table processos add column if not exists tipo_vinculo text;
create index if not exists processos_pai on processos (processo_pai_id);
-- 020 · Conta Google de cada pessoa da equipe (Agenda e Gmail), ligada em Meu perfil.
-- A autorização (refresh token) só é lida pelo servidor: a tabela não tem regra de leitura para a equipe.

create table if not exists google_usuarios (
  perfil_id     uuid primary key references perfis (id) on delete cascade,
  email         text,
  refresh_token text not null,
  agenda        boolean not null default false,
  gmail         boolean not null default false,
  conectado_em  timestamptz not null default now(),
  gmail_lido_em timestamptz          -- última vez que o Órion procurou o Recorte nesse Gmail
);
alter table google_usuarios enable row level security;

-- E-mails do Recorte já levados do Gmail para Publicações (para não ler duas vezes)
create table if not exists recorte_gmail_lidos (
  mensagem_id text primary key,
  perfil_id   uuid references perfis (id) on delete set null,
  lido_em     timestamptz not null default now()
);
alter table recorte_gmail_lidos enable row level security;

-- Cópia do evento na agenda de quem vai (além da agenda do escritório)
alter table audiencias   add column if not exists google_event_resp text;
alter table audiencias   add column if not exists google_resp_id uuid references perfis (id) on delete set null;
alter table compromissos add column if not exists google_event_resp text;
alter table compromissos add column if not exists google_resp_id uuid references perfis (id) on delete set null;

-- =====================================================================
-- 021 · Segurança
-- ---------------------------------------------------------------------
-- Juntar o contato provisório (criado sozinho pelo WhatsApp) num cliente já cadastrado.
-- Só apaga o cadastro provisório quando ele é mesmo provisório: veio do WhatsApp, não tem pasta no
-- Drive, não tem caso e ainda é "contato". Cliente de verdade só o administrador apaga (regra admin_apaga).
-- ---------------------------------------------------------------------
create or replace function juntar_contato_provisorio(p_de uuid, p_para uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c clientes;
begin
  if meu_papel() is null then raise exception 'sem permissão'; end if;
  if p_de = p_para then raise exception 'é o mesmo cadastro'; end if;
  select * into c from clientes where id = p_de for update;
  if not found then raise exception 'contato não encontrado'; end if;
  if not exists (select 1 from clientes where id = p_para) then raise exception 'cliente não encontrado'; end if;
  if upper(coalesce(c.origem, '')) <> 'WHATSAPP'
     or c.pasta_drive_id is not null
     or exists (select 1 from casos where cliente_id = p_de)
     or (c.situacao <> 'contato' and not sou_admin()) then
    raise exception 'só o administrador apaga cadastros de clientes';
  end if;

  update conversas           set cliente_id = p_para where cliente_id = p_de;
  update documentos          set cliente_id = p_para where cliente_id = p_de;
  update mensagens_agendadas set cliente_id = p_para where cliente_id = p_de;
  update tarefas             set cliente_id = p_para where cliente_id = p_de;
  update notas_cliente       set cliente_id = p_para where cliente_id = p_de;
  update publicacoes         set cliente_id = p_para where cliente_id = p_de;
  update prazos              set cliente_id = p_para where cliente_id = p_de;
  update compromissos        set cliente_id = p_para where cliente_id = p_de;
  delete from clientes where id = p_de;
end $$;

revoke all on function juntar_contato_provisorio(uuid, uuid) from public, anon;
grant execute on function juntar_contato_provisorio(uuid, uuid) to authenticated;
