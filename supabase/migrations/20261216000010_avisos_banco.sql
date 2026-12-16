-- Registro automático desde los avisos del banco (SMS o correo), para la app
-- Atajos del iPhone. Cada persona genera en Buckme una clave por cuenta
-- ("los avisos de Davibank van a la cuenta davibank"). El atajo envía la
-- clave y el texto del aviso; aquí se reconoce la compra y se guarda como
-- gasto de esa cuenta. Sin clave válida no se guarda nada, y el mismo aviso
-- dos veces se guarda una sola vez.
--
-- Aditiva: tabla y funciones nuevas. Para revertir:
--   drop function public.registrar_desde_aviso(text, text);
--   drop function public.crear_clave_aviso(uuid);
--   drop table public.avisos_registrados; drop table public.claves_aviso;

create table public.claves_aviso (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  account_id  uuid not null references public.accounts (id) on delete cascade,
  token_hash  text not null unique,
  creada_en   timestamptz not null default now(),
  usada_en    timestamptz
);
alter table public.claves_aviso enable row level security;
-- Cada uno ve y borra solo sus claves (el hash, nunca la clave).
create policy claves_propias_ver on public.claves_aviso for select to authenticated using (user_id = auth.uid());
create policy claves_propias_borrar on public.claves_aviso for delete to authenticated using (user_id = auth.uid());

create table public.avisos_registrados (
  user_id        uuid not null references auth.users (id) on delete cascade,
  texto_hash     text not null,
  transaction_id uuid references public.transactions (id) on delete set null,
  creado_en      timestamptz not null default now(),
  primary key (user_id, texto_hash)
);
alter table public.avisos_registrados enable row level security;
create policy avisos_propios on public.avisos_registrados for select to authenticated using (user_id = auth.uid());

-- Genera una clave nueva para una cuenta propia y la devuelve UNA sola vez.
create or replace function public.crear_clave_aviso(p_cuenta uuid)
returns text language plpgsql security definer set search_path = public as $$
declare tok text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if not exists (select 1 from public.accounts where id = p_cuenta and owner_user_id = auth.uid() and not archivada) then
    raise exception 'Elige una de tus cuentas';
  end if;
  tok := 'bk_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.claves_aviso (user_id, account_id, token_hash)
  values (auth.uid(), p_cuenta, encode(extensions.digest(tok, 'sha256'), 'hex'));
  return tok;
end $$;
revoke all on function public.crear_clave_aviso(uuid) from public, anon;
grant execute on function public.crear_clave_aviso(uuid) to authenticated;

-- "12,900" / "$23.500,00" / "1.234.567" → centavos.
create or replace function public.leer_monto_aviso(t text)
returns bigint language plpgsql immutable as $$
declare s text := regexp_replace(t, '[^0-9.,]', '', 'g');
begin
  if s ~ '^\d{1,3}(\.\d{3})*(,\d{1,2})?$' then          -- 23.500,00
    return round(replace(replace(s, '.', ''), ',', '.')::numeric * 100);
  elsif s ~ '^\d{1,3}(,\d{3})*(\.\d{1,2})?$' then       -- 12,900 / 12,900.50
    return round(replace(s, ',', '')::numeric * 100);
  elsif s ~ '^\d+([.,]\d{1,2})?$' then                  -- 12900 / 12900,5
    return round(replace(s, ',', '.')::numeric * 100);
  end if;
  return null;
end $$;

-- Lo llama el atajo (sin sesión): clave + texto del aviso.
-- Devuelve {estado: guardado|repetido|ignorado, ...}.
create or replace function public.registrar_desde_aviso(p_clave text, p_texto text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k public.claves_aviso; cta public.accounts; texto text := trim(coalesce(p_texto, ''));
  m text[]; comercio text; monto bigint; fecha date; h text; tid uuid;
begin
  select * into k from public.claves_aviso
   where token_hash = encode(extensions.digest(coalesce(p_clave, ''), 'sha256'), 'hex');
  if not found then raise exception 'Clave no válida'; end if;
  select * into cta from public.accounts where id = k.account_id and owner_user_id = k.user_id and not archivada;
  if not found then raise exception 'La cuenta de esta clave ya no existe'; end if;
  if length(texto) = 0 or length(texto) > 1000 then raise exception 'Aviso vacío o demasiado largo'; end if;

  -- Solo compras. Devoluciones, dinero recibido y demás se ignoran.
  if texto ~* '(devoluci|recibiste|te lleg|abono|reverso|rechazad|declinad)' or texto !~* 'compra' then
    return jsonb_build_object('estado', 'ignorado', 'motivo', 'No es un aviso de compra');
  end if;
  -- "... en COMERCIO por 12,900 ..." o "... en COMERCIO por $23.500,00 ..."
  m := regexp_match(texto, '\men\s+(.+?)\s+por\s+\$?\s*([0-9][0-9.,]*)', 'i');
  if m is null then
    return jsonb_build_object('estado', 'ignorado', 'motivo', 'No se reconoció el comercio o el valor');
  end if;
  comercio := left(trim(m[1]), 120);
  monto := public.leer_monto_aviso(m[2]);
  if monto is null or monto <= 0 then
    return jsonb_build_object('estado', 'ignorado', 'motivo', 'No se reconoció el valor');
  end if;
  m := regexp_match(texto, '(\d{4})[/-](\d{2})[/-](\d{2})');
  fecha := coalesce(case when m is not null then make_date(m[1]::int, m[2]::int, m[3]::int) end,
                    (now() at time zone 'America/Bogota')::date);

  h := encode(extensions.digest(lower(texto), 'sha256'), 'hex');
  insert into public.avisos_registrados (user_id, texto_hash) values (k.user_id, h)
  on conflict do nothing;
  if not found then
    return jsonb_build_object('estado', 'repetido');
  end if;

  insert into public.transactions (owner_user_id, tipo, monto, fecha, descripcion, account_id,
                                   naturaleza, pagado_por, creado_por, notas)
  values (k.user_id, 'gasto', monto, fecha, comercio, cta.id, 'variable', k.user_id, k.user_id,
          'Registrado automáticamente desde un aviso del banco')
  returning id into tid;
  update public.avisos_registrados set transaction_id = tid where user_id = k.user_id and texto_hash = h;
  update public.claves_aviso set usada_en = now() where id = k.id;
  return jsonb_build_object('estado', 'guardado', 'descripcion', comercio, 'monto', monto, 'fecha', fecha, 'cuenta', cta.nombre);
end $$;
revoke all on function public.registrar_desde_aviso(text, text) from public;
grant execute on function public.registrar_desde_aviso(text, text) to anon, authenticated;
