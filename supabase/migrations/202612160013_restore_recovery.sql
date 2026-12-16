-- Expose only identifiers owned by the current user, never storage paths.
create function public.pending_restore_uploads(p_batch uuid) returns table(document_id uuid) language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if not exists(select 1 from public.restore_batches where id=p_batch and owner_id=v_owner and status='active') then raise exception 'Lote não encontrado'; end if;
 return query select f.document_id from public.restore_staged_files f where f.batch_id=p_batch and f.owner_id=v_owner and f.state='uploading';
end $$;
revoke all on function public.pending_restore_uploads(uuid) from public,anon;
grant execute on function public.pending_restore_uploads(uuid) to authenticated;
