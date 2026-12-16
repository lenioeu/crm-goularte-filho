-- =====================================================================
-- 023 · Estúdio: logo do escritório enviado pelo CRM (pasta marca/)
-- A equipe pode trocar ou remover o logo. Pode rodar mais de uma vez.
-- =====================================================================
drop policy if exists estudio_equipe_apaga_marca on storage.objects;
create policy estudio_equipe_apaga_marca on storage.objects for delete to authenticated
  using (bucket_id = 'estudio' and name like 'marca/%' and public.meu_papel() is not null);
