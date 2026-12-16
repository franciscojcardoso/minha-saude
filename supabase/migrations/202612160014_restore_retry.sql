-- Bind a retry to the exact bytes originally submitted for this reservation.
alter table public.restore_staged_files add column sha256 text check(sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
create function public.register_restore_file_v2(p_batch uuid,p_owner uuid,p_source uuid,p_document uuid,p_filename text,p_mime text,p_size bigint,p_uploaded_at timestamptz,p_sha256 text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.role() is distinct from 'service_role' or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'Serviço ou assinatura inválida'; end if;
 perform public.register_restore_file(p_batch,p_owner,p_source,p_document,p_filename,p_mime,p_size,p_uploaded_at);
 update public.restore_staged_files set sha256=p_sha256 where batch_id=p_batch and owner_id=p_owner and document_id=p_document;
end $$;
revoke all on function public.register_restore_file_v2(uuid,uuid,uuid,uuid,text,text,bigint,timestamptz,text) from public,anon,authenticated;
grant execute on function public.register_restore_file_v2(uuid,uuid,uuid,uuid,text,text,bigint,timestamptz,text) to service_role;
-- Recovery needs the source id to find the matching file in a selected ZIP.
drop function public.pending_restore_uploads(uuid);
create function public.pending_restore_uploads(p_batch uuid) returns table(document_id uuid,source_id uuid) language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if not exists(select 1 from public.restore_batches where id=p_batch and owner_id=v_owner and status='active') then raise exception 'Lote não encontrado'; end if;
 return query select f.document_id,f.source_id from public.restore_staged_files f where f.batch_id=p_batch and f.owner_id=v_owner and f.state='uploading';
end $$;
revoke all on function public.pending_restore_uploads(uuid) from public,anon;
grant execute on function public.pending_restore_uploads(uuid) to authenticated;
