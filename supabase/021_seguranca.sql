-- 021 · Segurança (auditoria de 30/11/2026). Pode rodar mais de uma vez.

-- ---------------------------------------------------------------------
-- Ninguém vira administrador sozinho: todo cadastro novo entra como "atendimento" e inativo.
-- (Antes, se a tabela de perfis ficasse vazia, o próximo cadastro virava administrador.)
-- O administrador libera e escolhe o papel em Equipe e cargos.
-- ---------------------------------------------------------------------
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
