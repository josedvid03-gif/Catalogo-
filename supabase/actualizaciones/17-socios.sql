-- =====================================================================
--  Actualización 17: socios (revendedores).
--  Un cliente se puede marcar como socio con su propio descuento, y las
--  ventas a socios quedan marcadas para distinguirlas de las de la tienda.
--  Pega este archivo en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin perder datos.
-- =====================================================================

alter table public.clientes add column if not exists socio boolean not null default false;
alter table public.clientes add column if not exists descuento_socio smallint;
alter table public.clientes drop constraint if exists clientes_descuento_socio_check;
alter table public.clientes add constraint clientes_descuento_socio_check
  check (descuento_socio is null or descuento_socio between 1 and 90);

alter table public.ventas add column if not exists a_socio boolean not null default false;
create index if not exists ventas_a_socio_idx on public.ventas(a_socio) where a_socio;
