-- Registro automático desde avisos del banco, segunda versión (pedido de
-- Samuel, 17-dic-2026): además de compras, reconoce dinero recibido, nómina,
-- transferencias enviadas, pagos PSE, retiros y devoluciones.
--
-- Nuevo: "destinos_aviso". Cada persona dice qué textos de los avisos son
-- cuentas suyas (por ejemplo la llave "@3185605146" = su Nequi, o el comercio
-- "RAPPIPAY" = su tarjeta Rappi). Lo enviado a esos destinos se guarda como
-- traspaso entre sus cuentas (no como gasto), y lo recibido desde ellas
-- tampoco cuenta como ingreso. Un pago a una tarjeta de
-- crédito sigue contando como egreso del mes, como se acordó en la migración 9.
--
-- Si ya existe un movimiento igual escrito a mano (misma cuenta, tipo, valor
-- y fecha), el aviso no se guarda otra vez.
--
-- Aditiva: tabla nueva y nueva versión de registrar_desde_aviso. Para revertir:
--   drop table public.destinos_aviso;
--   y volver a ejecutar la función de 20261216000010_avisos_banco.sql.

create table public.destinos_aviso (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  texto       text not null check (length(trim(texto)) between 2 and 80),
  account_id  uuid not null references public.accounts (id) on delete cascade,
  creado_en   timestamptz not null default now()
);
create unique index destinos_aviso_unico on public.destinos_aviso (user_id, lower(ltrim(trim(texto), '@')));
alter table public.destinos_aviso enable row level security;
create policy destinos_propios_ver on public.destinos_aviso for select to authenticated using (user_id = auth.uid());
create policy destinos_propios_borrar on public.destinos_aviso for delete to authenticated using (user_id = auth.uid());
create policy destinos_propios_crear on public.destinos_aviso for insert to authenticated with check (
  user_id = auth.uid()
  and exists (select 1 from public.accounts a where a.id = account_id and a.owner_user_id = auth.uid() and not a.archivada)
);
grant select, insert, delete on public.destinos_aviso to authenticated;

create or replace function public.fecha_aviso(t text)
returns date language plpgsql stable as $$
declare m text[];
begin
  m := regexp_match(t, '(\d{4})[/-](\d{1,2})[/-](\d{1,2})');                    -- 2026/12/14
  if m is not null then
    begin return make_date(m[1]::int, m[2]::int, m[3]::int); exception when others then null; end;
  end if;
  m := regexp_match(t, '(\d{1,2})[/-](\d{1,2})[/-](\d{4})');                    -- 15-12-2026
  if m is not null then
    begin return make_date(m[3]::int, m[2]::int, m[1]::int); exception when others then null; end;
  end if;
  return (now() at time zone 'America/Bogota')::date;
end $$;

create or replace function public.registrar_desde_aviso(p_clave text, p_texto text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k public.claves_aviso; cta public.accounts; dest public.accounts;
  texto text := trim(coalesce(p_texto, ''));
  t text; m text[]; tipo_mov text; contraparte text; descr text; v_monto bigint; v_fecha date;
  h text; tid uuid; origen uuid; destino uuid; nota constant text := 'Registrado automáticamente desde un aviso del banco';
begin
  select * into k from public.claves_aviso
   where token_hash = encode(extensions.digest(coalesce(p_clave, ''), 'sha256'), 'hex');
  if not found then raise exception 'Clave no válida'; end if;
  select * into cta from public.accounts where id = k.account_id and owner_user_id = k.user_id and not archivada;
  if not found then raise exception 'La cuenta de esta clave ya no existe'; end if;
  if length(texto) = 0 or length(texto) > 1000 then raise exception 'Aviso vacío o demasiado largo'; end if;
  t := regexp_replace(texto, '\s+', ' ', 'g');

  -- Avisos que no son un movimiento hecho: códigos, rechazos, intentos fallidos.
  if t ~* '(rechaz|declinad|fallid|no exitos|no fue posible|no se pudo|c[oó]digo|clave din|otp|no compartas)' then
    return jsonb_build_object('estado', 'ignorado', 'motivo', 'No es un movimiento');
  end if;

  m := regexp_match(t, '(?:por(?: valor de)?|enviaste|recibiste|retiraste|transferiste|pagaste)\s*\$?\s*([0-9][0-9.,]*[0-9]|[0-9])', 'i');
  v_monto := case when m is null then null else public.leer_monto_aviso(m[1]) end;
  if v_monto is null or v_monto <= 0 then
    return jsonb_build_object('estado', 'ignorado', 'motivo', 'No se reconoció el valor');
  end if;
  v_fecha := public.fecha_aviso(t);

  if t ~* '(recibiste|te lleg|abono|n[oó]mina|consignaci|dep[oó]sito|devoluci|reembolso|reverso)' then
    tipo_mov := 'ingreso';
    contraparte := (regexp_match(t, '\mllave (@?\S+?)[.,]?(?: |$)', 'i'))[1];
    descr := case
      when t ~* 'n[oó]mina' then 'Nómina'
      when t ~* '(devoluci|reembolso|reverso)' then coalesce((regexp_match(t, '\mde (.+?) por ', 'i'))[1], 'Devolución')
      else 'Transferencia recibida' end;
  elsif t ~* '(enviaste|transferiste|transferencia a )' then
    tipo_mov := 'gasto';
    contraparte := coalesce((regexp_match(t, '\mllave (@?\S+?)[.,]?(?: |$)', 'i'))[1],
                            (regexp_match(t, '(?:enviaste|transferiste) \S+ a (.+?) (?:de manera|el |desde|por)', 'i'))[1]);
    descr := coalesce('Transferencia a ' || contraparte, 'Transferencia enviada');
  elsif t ~* '\mretir' then
    tipo_mov := 'gasto'; descr := 'Retiro';
    select * into dest from public.accounts
     where owner_user_id = k.user_id and tipo::text = 'efectivo' and not archivada and id <> cta.id
     order by creado_en limit 1;
  elsif t ~* '(compra|transacci|pago|pagaste|\mpse\M|d[eé]bito|cargo|cobro)' then
    tipo_mov := 'gasto';
    contraparte := coalesce((regexp_match(t, '\men (.+?) por ', 'i'))[1],
                            (regexp_match(t, '\mpago (?:a|de) (.+?) (?:por|mediante|con|desde) ', 'i'))[1]);
    descr := coalesce(contraparte, case when t ~* '\mpse\M' then 'Pago PSE' else 'Pago' end);
  else
    return jsonb_build_object('estado', 'ignorado', 'motivo', 'No se reconoció el tipo de movimiento');
  end if;
  descr := left(trim(descr), 120);

  -- ¿La otra punta es una cuenta propia? Entonces es un traspaso entre sus
  -- cuentas (enviado: de esta cuenta a la otra; recibido: de la otra a esta).
  if dest.id is null and contraparte is not null then
    select a.* into dest from public.destinos_aviso d join public.accounts a on a.id = d.account_id
     where d.user_id = k.user_id and a.owner_user_id = k.user_id and not a.archivada and a.id <> cta.id
       and lower(ltrim(trim(d.texto), '@')) = lower(ltrim(trim(contraparte), '@'))
     limit 1;
  end if;
  if dest.id is not null then
    if tipo_mov = 'ingreso' then
      origen := dest.id; destino := cta.id; descr := left('Traspaso desde ' || dest.nombre, 120);
    else
      origen := cta.id; destino := dest.id; descr := left('Traspaso a ' || dest.nombre, 120);
    end if;
    tipo_mov := 'traspaso';
  else
    origen := cta.id; destino := null;
  end if;

  h := encode(extensions.digest(lower(t), 'sha256'), 'hex');
  insert into public.avisos_registrados (user_id, texto_hash) values (k.user_id, h)
  on conflict do nothing;
  if not found then
    return jsonb_build_object('estado', 'repetido');
  end if;

  -- Ya lo había escrito a mano: no se duplica.
  select x.id into tid from public.transactions x
   where x.owner_user_id = k.user_id and x.account_id = origen and x.tipo::text = tipo_mov
     and x.monto = v_monto and x.fecha = v_fecha and x.to_account_id is not distinct from destino
     and coalesce(x.notas, '') <> nota
   limit 1;
  if tid is not null then
    update public.avisos_registrados set transaction_id = tid where user_id = k.user_id and texto_hash = h;
    return jsonb_build_object('estado', 'repetido', 'motivo', 'Ya estaba registrado');
  end if;

  insert into public.transactions (owner_user_id, tipo, monto, fecha, descripcion, account_id, to_account_id,
                                   naturaleza, pagado_por, creado_por, notas)
  values (k.user_id, tipo_mov::public.tipo_movimiento, v_monto, v_fecha, descr, origen, destino,
          'variable', k.user_id, k.user_id, nota)
  returning id into tid;
  update public.avisos_registrados set transaction_id = tid where user_id = k.user_id and texto_hash = h;
  update public.claves_aviso set usada_en = now() where id = k.id;
  return jsonb_build_object('estado', 'guardado', 'tipo', tipo_mov, 'descripcion', descr, 'monto', v_monto,
                            'fecha', v_fecha, 'cuenta', cta.nombre, 'destino', dest.nombre);
end $$;
revoke all on function public.registrar_desde_aviso(text, text) from public;
grant execute on function public.registrar_desde_aviso(text, text) to anon, authenticated;
revoke all on function public.fecha_aviso(text) from public, anon;
