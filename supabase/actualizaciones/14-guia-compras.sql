-- =====================================================================
--  Actualización 14: guía de compras (lo que piden y no hay).
--  Pega este archivo en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin perder datos.
-- =====================================================================

-- ---------------------------------------------------------------------
--  Guía de compras: lo que piden y no hay
--    pedidos_perdidos → lo que un cliente pidió en la tienda o por WhatsApp
--                       y no había (lo anota el equipo con "Me pidieron").
--    demanda_dia      → búsquedas del catálogo que no encontraron nada,
--                       contadas por día. No guarda datos de nadie.
-- ---------------------------------------------------------------------
create table if not exists public.pedidos_perdidos (
  id         uuid primary key default gen_random_uuid(),
  fecha      timestamptz not null default now(),
  categoria  text,
  talla      text,
  genero     text check (genero in ('hombre', 'mujer', 'unisex')),
  marca      text,
  nota       text,
  cantidad   integer not null default 1 check (cantidad between 1 and 50),
  creado_por text default (auth.jwt() ->> 'email')
);
create index if not exists pedidos_perdidos_fecha_idx on public.pedidos_perdidos(fecha);

create table if not exists public.demanda_dia (
  dia      date not null,
  tipo     text not null check (tipo in ('busqueda_sin')),
  valor    text not null,
  cantidad integer not null default 0,
  primary key (dia, tipo, valor)
);

-- El catálogo (sin sesión) suma 1 al contador; no puede leer nada.
create or replace function public.registrar_demanda(p_tipo text, p_valor text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v text := left(lower(regexp_replace(trim(coalesce(p_valor, '')), '\s+', ' ', 'g')), 40);
begin
  if p_tipo not in ('busqueda_sin') or length(v) < 3 then
    return;
  end if;
  insert into public.demanda_dia (dia, tipo, valor, cantidad)
  values ((now() at time zone 'America/Bogota')::date, p_tipo, v, 1)
  on conflict (dia, tipo, valor) do update set cantidad = public.demanda_dia.cantidad + 1;
end;
$$;

alter table public.pedidos_perdidos enable row level security;
alter table public.demanda_dia      enable row level security;
drop policy if exists "solo equipo" on public.pedidos_perdidos;
create policy "solo equipo" on public.pedidos_perdidos for all to authenticated
  using (public.es_equipo()) with check (public.es_equipo());
drop policy if exists "solo equipo" on public.demanda_dia;
create policy "solo equipo" on public.demanda_dia for all to authenticated
  using (public.es_equipo()) with check (public.es_equipo());
revoke all on public.pedidos_perdidos, public.demanda_dia from anon;
grant select, insert, update, delete on public.pedidos_perdidos, public.demanda_dia to authenticated;

revoke all on function public.registrar_demanda(text, text) from public;
grant execute on function public.registrar_demanda(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
