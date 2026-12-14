-- Guarda el plan de independencia (supuestos + ítems) en una sola transacción.
create or replace function public.guardar_plan(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare pid uuid; h uuid := public.mi_hogar();
begin
  if h is null then raise exception 'Aún no tienes espacio compartido'; end if;
  update public.independence_plans set
    fecha_objetivo = nullif(p ->> 'fecha_objetivo', '')::date,
    meses_fondo_emergencia = (p ->> 'meses_fondo_emergencia')::numeric,
    supuestos = jsonb_build_object('personas', coalesce(p -> 'personas', '{}'::jsonb)),
    actualizado_en = now()
  where household_id = h
  returning id into pid;
  if pid is null then raise exception 'No se encontró el plan'; end if;
  delete from public.plan_items where plan_id = pid;
  insert into public.plan_items (plan_id, tipo, concepto, monto, esencial, orden)
  select pid, (i ->> 'tipo')::public.tipo_item_plan, i ->> 'concepto', (i ->> 'monto')::bigint,
         coalesce((i ->> 'esencial')::boolean, true), (n - 1)::int
    from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) with ordinality as t(i, n);
  return pid;
end $$;
revoke all on function public.guardar_plan(jsonb) from public, anon;
grant execute on function public.guardar_plan(jsonb) to authenticated;

-- Auditoría también del plan
create trigger audit_plan after update on public.independence_plans
  for each row execute function public.registrar_cambio();
