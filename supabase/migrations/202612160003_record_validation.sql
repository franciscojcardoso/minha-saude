-- Validate records even when a client bypasses the interface.
alter table public.health_records drop constraint health_records_kind_check;
alter table public.health_records add constraint health_records_kind_check check
  (kind in ('glucose','pressure','appointment','exam','exercise','medication','wellbeing','meal'));

create or replace function public.validate_health_record() returns trigger
language plpgsql set search_path = '' as $$
declare allowed text[]; required_fields text[]; numeric_fields text[]; field text; pair record; val text;
begin
  if jsonb_typeof(new.data) <> 'object' then raise exception 'Dados devem ser um objeto'; end if;
  case new.kind
    when 'glucose' then allowed:=array['value','context','notes']; required_fields:=array['value','context']; numeric_fields:=array['value'];
    when 'pressure' then allowed:=array['systolic','diastolic','pulse','context','notes']; required_fields:=array['systolic','diastolic']; numeric_fields:=array['systolic','diastolic','pulse'];
    when 'appointment' then allowed:=array['title','specialty','professional','status','followup','notes']; required_fields:=array['title','status']; numeric_fields:=array[]::text[];
    when 'exam' then allowed:=array['title','status','result','location','reference','notes']; required_fields:=array['title','status']; numeric_fields:=array[]::text[];
    when 'exercise' then allowed:=array['activity','duration','intensity','notes']; required_fields:=array['activity','duration']; numeric_fields:=array['duration'];
    when 'medication' then allowed:=array['title','quantity','status','notes']; required_fields:=array['title','status']; numeric_fields:=array[]::text[];
    when 'wellbeing' then allowed:=array['sleep','weight','mood','symptoms','notes']; required_fields:=array[]::text[]; numeric_fields:=array['sleep','weight'];
    when 'meal' then allowed:=array['description','notes']; required_fields:=array['description']; numeric_fields:=array[]::text[];
    else raise exception 'Categoria inválida';
  end case;
  for pair in select key,value from jsonb_each(new.data) loop
    if not (pair.key=any(allowed)) or jsonb_typeof(pair.value) <> 'string' or length(pair.value #>> '{}') > 4000 then
      raise exception 'Campo inválido: %',pair.key;
    end if;
  end loop;
  foreach field in array required_fields loop
    if nullif(btrim(new.data->>field),'') is null then raise exception 'Campo obrigatório: %',field; end if;
  end loop;
  foreach field in array numeric_fields loop
    val:=new.data->>field;
    if coalesce(val,'') <> '' and (val !~ '^([0-9]+([.,][0-9]+)?|[.,][0-9]+)$' or length(val)>30) then raise exception 'Valor numérico inválido: %',field; end if;
  end loop;
  val:=new.data->>'context';
  if new.kind='glucose' and not (val=any(array['Em jejum','Antes do café','Após o café','Antes do almoço','Após o almoço','Antes do jantar','Após o jantar','Ao deitar','Outro'])) then raise exception 'Contexto inválido'; end if;
  if new.kind='pressure' and coalesce(val,'')<>'' and not (val=any(array['Em repouso','Após atividade','Ao acordar','Ao deitar','Outra'])) then raise exception 'Contexto inválido'; end if;
  val:=new.data->>'status';
  if new.kind='appointment' and not (val=any(array['Agendado','Realizado','Pendente','Cancelado'])) then raise exception 'Status inválido'; end if;
  if new.kind='exam' and not (val=any(array['Agendado','Realizado','Pendente','Resultado recebido','Cancelado'])) then raise exception 'Status inválido'; end if;
  if new.kind='medication' and not (val=any(array['Tomado','Não tomado','Agendado'])) then raise exception 'Status inválido'; end if;
  if new.kind='exercise' and not ((new.data->>'activity')=any(array['Caminhada','Musculação','Alongamento','Pausa do tempo sentado','Bicicleta','Corrida','Natação','Outro'])) then raise exception 'Atividade inválida'; end if;
  if new.kind='exercise' and coalesce(new.data->>'intensity','')<>'' and not ((new.data->>'intensity')=any(array['Leve','Moderada','Intensa','Não avaliada'])) then raise exception 'Intensidade inválida'; end if;
  if new.kind='wellbeing' and coalesce(new.data->>'mood','')<>'' and not ((new.data->>'mood')=any(array['Bem','Regular','Cansado','Com desconforto','Outro'])) then raise exception 'Humor inválido'; end if;
  new.updated_at:=now();
  return new;
end $$;
create trigger validate_health_record before insert or update on public.health_records
for each row execute function public.validate_health_record();

-- A private bucket; the first path segment must be the authenticated user ID.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('health-documents','health-documents',false,12582912,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;
create policy health_document_select on storage.objects for select to authenticated
using (bucket_id='health-documents' and (storage.foldername(name))[1]=auth.uid()::text);
-- No direct INSERT policy: uploads remain disabled until a server function validates magic bytes.
create policy health_document_delete on storage.objects for delete to authenticated
using (bucket_id='health-documents' and (storage.foldername(name))[1]=auth.uid()::text);
