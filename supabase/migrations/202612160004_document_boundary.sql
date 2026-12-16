-- Document metadata and binary writes must go through the authenticated function,
-- which validates file contents and enforces the owner path.
drop policy if exists documents_owner on public.health_documents;
create policy documents_read_owner on public.health_documents for select to authenticated using (auth.uid()=owner_id);
drop policy if exists health_document_delete on storage.objects;
