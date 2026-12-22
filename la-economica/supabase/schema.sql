-- =====================================================================
--  La Mejor Lechonería · Pedidos de lechona
--  Pega este archivo completo en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin perder datos.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
--  Equipo: correos que pueden entrar al panel (/admin)
-- ---------------------------------------------------------------------
create table if not exists public.equipo (
  email      text primary key,
  nombre     text,
  created_at timestamptz not null default now()
);

create or replace function public.es_equipo()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.equipo where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------------
--  Ajustes del negocio (una sola fila). El administrador los cambia en /admin.
-- ---------------------------------------------------------------------
create table if not exists public.ajustes (
  id                 integer primary key default 1 check (id = 1),
  nombre_negocio     text    not null default 'La Mejor Lechonería',
  whatsapp           text,                                       -- número que recibe los pedidos
  envio              integer not null default 30000 check (envio >= 0),
  anticipacion_horas integer not null default 18 check (anticipacion_horas between 0 and 240),
  hora_desde         integer not null default 8  check (hora_desde between 0 and 23),
  hora_hasta         integer not null default 18 check (hora_hasta between 0 and 23),  -- última hora de entrega
  intervalo_min      integer not null default 60 check (intervalo_min in (30, 60, 120)),
  dias_adelante      integer not null default 30 check (dias_adelante between 1 and 120),
  vigencia_dias      integer not null default 3  check (vigencia_dias between 1 and 60),
  incluye            text    not null default 'Incluye platos, tenedores y arepas.',
  lata_nombre        text    not null default 'Finca lata',
  lata_precio        integer not null default 30000 check (lata_precio >= 0),
  lata_desde         integer not null default 70 check (lata_desde > 0),
  nequi_numero       text,
  nequi_titular      text,
  nequi_qr           text,                                       -- ruta en el bucket "publico"
  banco_nombre       text,
  banco_tipo         text default 'Ahorros',
  banco_numero       text,
  banco_titular      text,
  banco_documento    text,
  updated_at         timestamptz not null default now(),
  check (hora_hasta >= hora_desde)
);
insert into public.ajustes (id) values (1) on conflict (id) do nothing;
-- El negocio cambió de nombre: La Económica → La Mejor Lechonería (solo si no se había cambiado a mano).
update public.ajustes set nombre_negocio = 'La Mejor Lechonería' where nombre_negocio = 'La Económica';
-- Fase 2: máximo de lechonas por día de entrega (0 = sin límite).
alter table public.ajustes add column if not exists cupo_diario integer not null default 0 check (cupo_diario between 0 and 500);
-- Fase 5: abono para separar el pedido; el resto se paga al recibir (0 = se paga todo antes).
alter table public.ajustes add column if not exists abono integer not null default 50000 check (abono >= 0);
-- Cocina: 14 h cocinando y 2 h de compras antes. Al cliente se le piden 18 h de anticipación.
-- La primera vez que se agregan estas columnas, la anticipación de 14 h (la de antes) pasa a 18 h;
-- después se cambia solo desde Ajustes.
alter table public.ajustes alter column anticipacion_horas set default 18;
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'ajustes' and column_name = 'horas_cocina') then
    alter table public.ajustes add column horas_cocina integer not null default 14 check (horas_cocina between 0 and 240);
    update public.ajustes set anticipacion_horas = 18 where anticipacion_horas = 14;
  end if;
end $$;
alter table public.ajustes add column if not exists horas_compras integer not null default 2 check (horas_compras between 0 and 48);

-- Días en que no se hacen entregas (festivos, descanso…). El equipo los cierra desde el calendario.
create table if not exists public.dias_cerrados (
  dia        date primary key,
  motivo     text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
--  Catálogo: tamaño (cojín para N personas) y precio en pesos
-- ---------------------------------------------------------------------
create table if not exists public.tamanos (
  personas integer primary key check (personas > 0),
  precio   integer not null check (precio > 0),
  activo   boolean not null default true
);

insert into public.tamanos (personas, precio) values
  (10, 160000), (20, 290000), (30, 340000), (40, 360000), (50, 410000),
  (60, 440000), (70, 470000), (80, 510000), (100, 580000), (120, 660000), (150, 720000)
on conflict (personas) do nothing;

-- ---------------------------------------------------------------------
--  Pedidos
-- ---------------------------------------------------------------------
create table if not exists public.pedidos (
  id              uuid primary key default gen_random_uuid(),
  numero          bigint generated always as identity (start with 1001) unique,
  created_at      timestamptz not null default now(),
  cliente_nombre  text not null,
  cliente_celular text not null,
  direccion       text not null,
  barrio          text,
  indicaciones    text,
  entrega         timestamptz not null,
  personas        integer not null,
  precio_lechona  integer not null,
  lata_nombre     text,
  lata_precio     integer not null default 0,
  envio           integer not null,
  total           integer not null,
  metodo_pago     text not null check (metodo_pago in ('nequi', 'transferencia')),
  comprobante     text,                                          -- ruta en el bucket "comprobantes"
  vigente_hasta   timestamptz not null,                          -- vigencia de la cotización
  estado          text not null default 'nuevo'
                  check (estado in ('nuevo', 'confirmado', 'preparando', 'en_camino', 'entregado', 'cancelado')),
  nota_interna    text
);
-- Punto exacto de entrega marcado en el mapa (para Google Maps / Waze).
alter table public.pedidos add column if not exists lat double precision;
alter table public.pedidos add column if not exists lng double precision;

create index if not exists pedidos_entrega_idx on public.pedidos(entrega);
create index if not exists pedidos_celular_idx on public.pedidos(cliente_celular, created_at);
-- Fase 4: código privado para que el cliente siga su pedido (/seguimiento/<codigo>).
-- Los pedidos que ya existían reciben cada uno su propio código al azar.
alter table public.pedidos add column if not exists codigo text
  not null default replace(gen_random_uuid()::text, '-', '') unique;
-- Fase 5: lo que el cliente pagó al pedir (abono o todo) y el cobro del saldo al entregar.
-- Los pedidos de antes del abono pagaron todo: su abono es el total.
alter table public.pedidos add column if not exists abono integer;
update public.pedidos set abono = total where abono is null;
alter table public.pedidos alter column abono set not null;
alter table public.pedidos add column if not exists saldo_metodo text
  check (saldo_metodo in ('efectivo', 'nequi', 'transferencia'));
alter table public.pedidos add column if not exists saldo_pagado_at timestamptz;

-- ---------------------------------------------------------------------
--  Mensajes de WhatsApp a clientes que el administrador ya envió (o decidió
--  no enviar). Los pendientes se calculan en el panel (pestaña Mensajes).
-- ---------------------------------------------------------------------
create table if not exists public.avisos_enviados (
  pedido_id   uuid not null references public.pedidos(id) on delete cascade,
  tipo        text not null
              check (tipo in ('recibido', 'confirmado', 'recordatorio', 'en_camino', 'entregado', 'cancelado')),
  omitido     boolean not null default false,
  enviado_at  timestamptz not null default now(),
  enviado_por text default (auth.jwt() ->> 'email'),
  primary key (pedido_id, tipo)
);

-- ---------------------------------------------------------------------
--  Fase 3 · Conductores y rutas. Cada conductor entra con un enlace privado
--  (/conductor/<token>), sin cuenta ni contraseña. Cambiar el token apaga
--  el enlace viejo.
-- ---------------------------------------------------------------------
create table if not exists public.conductores (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (length(btrim(nombre)) between 2 and 60),
  celular    text not null,
  activo     boolean not null default true,
  token      text not null unique
             default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
             check (length(token) >= 32),
  created_at timestamptz not null default now()
);

alter table public.pedidos add column if not exists conductor_id uuid references public.conductores(id) on delete set null;
alter table public.pedidos add column if not exists orden_ruta integer;      -- orden de la parada en la ruta del día
alter table public.pedidos add column if not exists entregado_at timestamptz;
create index if not exists pedidos_conductor_idx on public.pedidos(conductor_id, entrega);

-- Hora real de entrega: se anota sola al pasar a "entregado".
create or replace function public.anotar_entregado()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.estado = 'entregado' and old.estado is distinct from 'entregado' then
    new.entregado_at := now();
  elsif new.estado <> 'entregado' then
    new.entregado_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists pedidos_entregado_at on public.pedidos;
create trigger pedidos_entregado_at
  before update of estado on public.pedidos
  for each row execute function public.anotar_entregado();

-- Con un solo conductor activo, al confirmar el pago la entrega se le asigna sola.
-- (Con varios, se asigna a mano en Rutas.)
create or replace function public.asignar_conductor_unico()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.estado = 'nuevo' and new.estado in ('confirmado', 'preparando', 'en_camino') and new.conductor_id is null
     and (select count(*) from public.conductores where activo) = 1 then
    select id into new.conductor_id from public.conductores where activo;
  end if;
  return new;
end;
$$;
drop trigger if exists pedidos_conductor_unico on public.pedidos;
create trigger pedidos_conductor_unico
  before update of estado on public.pedidos
  for each row execute function public.asignar_conductor_unico();

-- ---------------------------------------------------------------------
--  Lo que ve el cliente: ajustes públicos, tamaños y la hora del servidor
--  (así los horarios salen bien aunque el reloj del celular esté corrido).
-- ---------------------------------------------------------------------
create or replace function public.info_publica()
returns json
language sql stable security definer
set search_path = public
as $$
  with a as (
    select * from public.ajustes where id = 1
  ),
  rango as (
    select (now() at time zone 'America/Bogota')::date as desde,
           (now() at time zone 'America/Bogota')::date + a.dias_adelante as hasta,
           a.cupo_diario
    from a
  ),
  cerrados as (
    select c.dia from public.dias_cerrados c, rango r where c.dia between r.desde and r.hasta
  ),
  llenos as (
    -- Solo las fechas, nunca datos de los pedidos.
    select (p.entrega at time zone 'America/Bogota')::date as dia
    from public.pedidos p, rango r
    where r.cupo_diario > 0
      and p.estado <> 'cancelado'
      and p.entrega >= r.desde::timestamp at time zone 'America/Bogota'
      and p.entrega < (r.hasta + 1)::timestamp at time zone 'America/Bogota'
    group by 1, r.cupo_diario
    having count(*) >= r.cupo_diario
  ),
  bloqueos as (
    select dia, 'cerrado' as motivo from cerrados
    union all
    select dia, 'lleno' from llenos where dia not in (select dia from cerrados)
  ),
  -- Días a los que les quedan pocos cupos (1 a 3): la página dice "Quedan 2".
  pocos as (
    select (p.entrega at time zone 'America/Bogota')::date as dia, r.cupo_diario - count(*) as quedan
    from public.pedidos p, rango r
    where r.cupo_diario > 0
      and p.estado <> 'cancelado'
      and p.entrega >= r.desde::timestamp at time zone 'America/Bogota'
      and p.entrega < (r.hasta + 1)::timestamp at time zone 'America/Bogota'
    group by 1, r.cupo_diario
    having r.cupo_diario - count(*) between 1 and 3
  )
  select json_build_object(
    'ahora', now(),
    'bloqueos', coalesce((select json_object_agg(dia::text, motivo) from bloqueos), '{}'::json),
    'cupos', coalesce((select json_object_agg(dia::text, quedan) from pocos where dia not in (select dia from cerrados)), '{}'::json),
    -- El tamaño que más se ha pedido en los últimos 6 meses (con al menos 3 pedidos), para marcarlo "Más pedido".
    'mas_pedido', (
      select p.personas from public.pedidos p
      join public.tamanos t on t.personas = p.personas and t.activo
      where p.estado <> 'cancelado' and p.created_at > now() - interval '180 days'
      group by p.personas
      having count(*) >= 3
      order by count(*) desc, p.personas
      limit 1),
    'ajustes', (
      select json_build_object(
        'nombre_negocio', nombre_negocio, 'whatsapp', whatsapp, 'envio', envio, 'abono', abono,
        'anticipacion_horas', anticipacion_horas, 'hora_desde', hora_desde, 'hora_hasta', hora_hasta,
        'intervalo_min', intervalo_min, 'dias_adelante', dias_adelante, 'vigencia_dias', vigencia_dias,
        'incluye', incluye, 'lata_nombre', lata_nombre, 'lata_precio', lata_precio, 'lata_desde', lata_desde,
        'nequi_numero', nequi_numero, 'nequi_titular', nequi_titular, 'nequi_qr', nequi_qr,
        'banco_nombre', banco_nombre, 'banco_tipo', banco_tipo, 'banco_numero', banco_numero,
        'banco_titular', banco_titular, 'banco_documento', banco_documento)
      from public.ajustes where id = 1
    ),
    'tamanos', coalesce((
      select json_agg(json_build_object('personas', personas, 'precio', precio) order by personas)
      from public.tamanos where activo
    ), '[]'::json)
  );
$$;

-- ---------------------------------------------------------------------
--  Crear pedido. Los precios, el envío y la hora se validan aquí, en el
--  servidor: lo que mande el celular no puede cambiar el valor a pagar.
-- ---------------------------------------------------------------------
create or replace function public.crear_pedido(p jsonb)
returns json
language plpgsql volatile security definer
set search_path = public
as $$
declare
  a          public.ajustes;
  t          public.tamanos;
  v_nombre   text := btrim(coalesce(p ->> 'nombre', ''));
  v_celular  text := regexp_replace(coalesce(p ->> 'celular', ''), '\D', '', 'g');
  v_dir      text := btrim(coalesce(p ->> 'direccion', ''));
  v_barrio   text := nullif(btrim(coalesce(p ->> 'barrio', '')), '');
  v_ind      text := nullif(btrim(coalesce(p ->> 'indicaciones', '')), '');
  v_metodo   text := p ->> 'metodo_pago';
  -- Sin el dato (página vieja abierta), el cliente pagó todo.
  v_pago     text := coalesce(p ->> 'pago', 'total');
  v_total    integer;
  v_abono    integer;
  v_comp     text := nullif(p ->> 'comprobante', '');
  v_lat      double precision;
  v_lng      double precision;
  v_entrega  timestamptz;
  v_local    timestamp;
  v_minutos  integer;
  v_lata     integer := 0;
  v_lata_n   text;
  r          public.pedidos;
begin
  select * into a from public.ajustes where id = 1;

  if length(v_nombre) < 2 or length(v_nombre) > 80 then
    raise exception 'Escribe tu nombre' using errcode = 'P0001';
  end if;
  if length(v_celular) < 7 or length(v_celular) > 15 then
    raise exception 'Revisa el número de celular' using errcode = 'P0001';
  end if;
  if length(v_dir) < 5 or length(v_dir) > 200 then
    raise exception 'Escribe la dirección de entrega' using errcode = 'P0001';
  end if;
  if length(coalesce(v_barrio, '')) > 100 or length(coalesce(v_ind, '')) > 300 then
    raise exception 'El barrio o las indicaciones son muy largos' using errcode = 'P0001';
  end if;
  -- Ubicación en el mapa: opcional (si el mapa no cargó), pero si viene debe ser en Bogotá.
  begin
    v_lat := nullif(p ->> 'lat', '')::double precision;
    v_lng := nullif(p ->> 'lng', '')::double precision;
  exception when others then
    v_lat := null;
    v_lng := null;
  end;
  if (v_lat is null) <> (v_lng is null) then
    v_lat := null;
    v_lng := null;
  end if;
  if v_lat is not null and not (v_lat between 4.45 and 4.85 and v_lng between -74.25 and -73.98) then
    raise exception 'La ubicación marcada queda fuera de Bogotá. Revisa el mapa o escríbenos por WhatsApp' using errcode = 'P0001';
  end if;

  if v_metodo is null or v_metodo not in ('nequi', 'transferencia') then
    raise exception 'Elige cómo vas a pagar' using errcode = 'P0001';
  end if;
  if v_pago not in ('abono', 'total') then
    raise exception 'Elige si pagas el abono o todo' using errcode = 'P0001';
  end if;

  select * into t from public.tamanos where personas = (p ->> 'personas')::integer and activo;
  if not found then
    raise exception 'Ese tamaño de lechona no está disponible' using errcode = 'P0001';
  end if;

  -- Hora de entrega: mínimo N horas de anticipación, dentro del horario y en un turno válido.
  begin
    v_entrega := (p ->> 'entrega')::timestamptz;
  exception when others then
    raise exception 'Elige la fecha y la hora de entrega' using errcode = 'P0001';
  end;
  if v_entrega is null then
    raise exception 'Elige la fecha y la hora de entrega' using errcode = 'P0001';
  end if;
  if v_entrega < now() + make_interval(hours => a.anticipacion_horas) then
    raise exception 'Esa hora ya no alcanza: cada lechona se prepara con % horas de anticipación. Elige otra hora.',
      a.anticipacion_horas using errcode = 'P0001';
  end if;
  v_local   := v_entrega at time zone 'America/Bogota';
  v_minutos := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;
  if v_minutos < a.hora_desde * 60 or v_minutos > a.hora_hasta * 60
     or (v_minutos - a.hora_desde * 60) % a.intervalo_min <> 0
     or extract(second from v_local) <> 0 then
    raise exception 'Esa hora de entrega no está disponible' using errcode = 'P0001';
  end if;
  if v_local::date > (now() at time zone 'America/Bogota')::date + a.dias_adelante then
    raise exception 'Solo tomamos pedidos hasta % días adelante', a.dias_adelante using errcode = 'P0001';
  end if;
  if exists (select 1 from public.dias_cerrados where dia = v_local::date) then
    raise exception 'Ese día no hacemos entregas. Elige otro día.' using errcode = 'P0001';
  end if;
  if a.cupo_diario > 0 then
    -- Un pedido a la vez por día: dos clientes no pueden quedarse con el último cupo.
    perform pg_advisory_xact_lock(hashtext('cupo:' || v_local::date::text));
    if (select count(*) from public.pedidos
        where estado <> 'cancelado'
          and entrega >= v_local::date::timestamp at time zone 'America/Bogota'
          and entrega < (v_local::date + 1)::timestamp at time zone 'America/Bogota') >= a.cupo_diario then
      raise exception 'Ese día ya no tiene cupo. Elige otro día.' using errcode = 'P0001';
    end if;
  end if;

  -- Comprobante: debe estar subido al bucket privado.
  if v_comp is null
     or v_comp !~ '^pedidos/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|heic|heif|pdf)$'
     or not exists (select 1 from storage.objects where bucket_id = 'comprobantes' and name = v_comp) then
    raise exception 'Sube el comprobante de pago' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.pedidos where comprobante = v_comp) then
    raise exception 'Ese comprobante ya se usó en otro pedido' using errcode = 'P0001';
  end if;

  -- Freno simple contra envíos repetidos.
  if (select count(*) from public.pedidos
      where cliente_celular = v_celular and created_at > now() - interval '10 minutes') >= 3 then
    raise exception 'Ya recibimos tus pedidos. Si necesitas algo más, escríbenos por WhatsApp' using errcode = 'P0001';
  end if;

  if t.personas >= a.lata_desde then
    v_lata   := a.lata_precio;
    v_lata_n := a.lata_nombre;
  end if;
  v_total := t.precio + v_lata + a.envio;
  v_abono := case when v_pago = 'abono' and a.abono > 0 and a.abono < v_total then a.abono else v_total end;

  insert into public.pedidos (
    cliente_nombre, cliente_celular, direccion, barrio, indicaciones, lat, lng, entrega, personas,
    precio_lechona, lata_nombre, lata_precio, envio, total, abono, metodo_pago, comprobante, vigente_hasta)
  values (
    v_nombre, v_celular, v_dir, v_barrio, v_ind, v_lat, v_lng, v_entrega, t.personas,
    t.precio, v_lata_n, v_lata, a.envio, v_total, v_abono, v_metodo, v_comp,
    now() + make_interval(days => a.vigencia_dias))
  returning * into r;

  return json_build_object(
    'id', r.id, 'numero', r.numero, 'creado', r.created_at, 'entrega', r.entrega,
    'personas', r.personas, 'precio_lechona', r.precio_lechona, 'lata_nombre', r.lata_nombre,
    'lata_precio', r.lata_precio, 'envio', r.envio, 'total', r.total, 'vigente_hasta', r.vigente_hasta,
    'lat', r.lat, 'lng', r.lng, 'codigo', r.codigo, 'abono', r.abono);
end;
$$;

-- ---------------------------------------------------------------------
--  Página del conductor: sus entregas de hoy y mañana (y lo que quedó
--  sin marcar de los últimos 7 días), y marcar
--  "salí" (en camino) o "entregado". Solo con un enlace activo.
-- ---------------------------------------------------------------------
create or replace function public.conductor_entregas(p_token text)
returns json
language sql stable security definer
set search_path = public
as $$
  with c as (
    select * from public.conductores
    where token = p_token and activo and length(coalesce(p_token, '')) >= 32
  ),
  hoy as (
    select ((now() at time zone 'America/Bogota')::date)::timestamp at time zone 'America/Bogota' as inicio
  )
  select json_build_object(
    'ahora', now(),
    'conductor', c.nombre,
    'negocio', (select nombre_negocio from public.ajustes where id = 1),
    'whatsapp_negocio', (select whatsapp from public.ajustes where id = 1),
    'entregas', coalesce((
      select json_agg(json_build_object(
        'id', p.id, 'numero', p.numero, 'entrega', p.entrega, 'personas', p.personas,
        'lata_nombre', p.lata_nombre, 'lata_precio', p.lata_precio,
        'cliente_nombre', p.cliente_nombre, 'cliente_celular', p.cliente_celular,
        'direccion', p.direccion, 'barrio', p.barrio, 'indicaciones', p.indicaciones,
        'lat', p.lat, 'lng', p.lng, 'estado', p.estado, 'orden_ruta', p.orden_ruta,
        'entregado_at', p.entregado_at, 'total', p.total, 'abono', p.abono,
        'saldo_metodo', p.saldo_metodo, 'saldo_pagado_at', p.saldo_pagado_at, 'codigo', p.codigo)
        order by (p.entrega at time zone 'America/Bogota')::date, p.orden_ruta nulls last, p.entrega, p.numero)
      from public.pedidos p, hoy
      where p.conductor_id = c.id
        and p.estado <> 'cancelado'
        and p.entrega < hoy.inicio + interval '2 days'
        and (p.entrega >= hoy.inicio
             or (p.entrega >= hoy.inicio - interval '7 days'
                 and (p.estado in ('confirmado', 'preparando', 'en_camino') or p.entregado_at >= hoy.inicio)))
    ), '[]'::json))
  from c;
$$;

create or replace function public.conductor_marcar(p_token text, p_pedido uuid, p_estado text)
returns json
language plpgsql volatile security definer
set search_path = public
as $$
declare
  c public.conductores;
  p public.pedidos;
begin
  select * into c from public.conductores
  where token = p_token and activo and length(coalesce(p_token, '')) >= 32;
  if not found then
    raise exception 'Este enlace ya no sirve. Pide uno nuevo a la lechonería.' using errcode = 'P0001';
  end if;
  select * into p from public.pedidos where id = p_pedido and conductor_id = c.id for update;
  if not found then
    raise exception 'Esta entrega ya no está asignada a ti.' using errcode = 'P0001';
  end if;
  if p_estado = 'en_camino' then
    if p.estado = 'entregado' then
      -- Deshacer un "entregado" tocado por error, solo en los primeros 15 minutos.
      if p.entregado_at < now() - interval '15 minutes' then
        raise exception 'Ya pasaron más de 15 minutos: pide a la lechonería que lo corrija.' using errcode = 'P0001';
      end if;
    elsif p.estado not in ('confirmado', 'preparando', 'en_camino') then
      raise exception 'Este pedido todavía no tiene el pago confirmado. Llama a la lechonería.' using errcode = 'P0001';
    end if;
  elsif p_estado = 'entregado' then
    if p.estado not in ('confirmado', 'preparando', 'en_camino', 'entregado') then
      raise exception 'Este pedido todavía no tiene el pago confirmado. Llama a la lechonería.' using errcode = 'P0001';
    end if;
  else
    raise exception 'Estado no válido' using errcode = 'P0001';
  end if;
  -- Al salir, su página abre el mensaje "voy en camino" para el cliente: el panel ya no lo pide.
  if p_estado = 'en_camino' and p.estado in ('confirmado', 'preparando') then
    insert into public.avisos_enviados (pedido_id, tipo, enviado_por) values (p.id, 'en_camino', c.nombre)
    on conflict (pedido_id, tipo) do nothing;
  end if;
  update public.pedidos set estado = p_estado where id = p.id and estado <> p_estado returning * into p;
  if not found then
    select * into p from public.pedidos where id = p_pedido;
  end if;
  -- Entregó la última del día: deja de compartir su ubicación.
  if p_estado = 'entregado' and not exists (
    select 1 from public.pedidos q
    where q.conductor_id = c.id
      and q.estado in ('confirmado', 'preparando', 'en_camino')
      and (q.entrega at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date
  ) then
    delete from public.conductores_ubicacion where conductor_id = c.id;
  end if;
  return json_build_object('id', p.id, 'estado', p.estado, 'entregado_at', p.entregado_at);
end;
$$;

-- Fase 5: el conductor anota que cobró el saldo (efectivo, Nequi o
-- transferencia). Con p_metodo vacío lo deshace, solo en los primeros 15 minutos.
create or replace function public.conductor_cobrar(p_token text, p_pedido uuid, p_metodo text)
returns json
language plpgsql volatile security definer
set search_path = public
as $$
declare
  c public.conductores;
  p public.pedidos;
begin
  select * into c from public.conductores
  where token = p_token and activo and length(coalesce(p_token, '')) >= 32;
  if not found then
    raise exception 'Este enlace ya no sirve. Pide uno nuevo a la lechonería.' using errcode = 'P0001';
  end if;
  select * into p from public.pedidos where id = p_pedido and conductor_id = c.id for update;
  if not found then
    raise exception 'Esta entrega ya no está asignada a ti.' using errcode = 'P0001';
  end if;
  if p_metodo is null or p_metodo = '' then
    if p.saldo_pagado_at is not null then
      if p.saldo_pagado_at < now() - interval '15 minutes' then
        raise exception 'Ya pasaron más de 15 minutos: pide a la lechonería que lo corrija.' using errcode = 'P0001';
      end if;
      update public.pedidos set saldo_metodo = null, saldo_pagado_at = null where id = p.id returning * into p;
    end if;
  elsif p_metodo not in ('efectivo', 'nequi', 'transferencia') then
    raise exception 'Forma de pago no válida' using errcode = 'P0001';
  elsif p.estado in ('nuevo', 'cancelado') then
    raise exception 'Este pedido no está confirmado. Llama a la lechonería.' using errcode = 'P0001';
  elsif p.abono >= p.total then
    raise exception 'Este pedido ya está pagado completo: no hay nada que cobrar.' using errcode = 'P0001';
  elsif p.saldo_pagado_at is null then
    update public.pedidos set saldo_metodo = p_metodo, saldo_pagado_at = now() where id = p.id returning * into p;
  end if;
  return json_build_object('id', p.id, 'saldo_metodo', p.saldo_metodo, 'saldo_pagado_at', p.saldo_pagado_at);
end;
$$;

-- ---------------------------------------------------------------------
--  Ubicación en vivo del conductor. La manda su página mientras está
--  abierta y solo si le quedan entregas hoy (al entregar la última se
--  borra). El equipo la ve en Rutas; el cliente solo ve a cuántos km va,
--  nunca el punto exacto.
-- ---------------------------------------------------------------------
create table if not exists public.conductores_ubicacion (
  conductor_id uuid primary key references public.conductores(id) on delete cascade,
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  precision_m  integer,
  at           timestamptz not null default now()
);

create or replace function public.conductor_ubicacion(p_token text, p_lat double precision, p_lng double precision, p_precision double precision default null)
returns json
language plpgsql volatile security definer
set search_path = public
as $$
declare
  c public.conductores;
  ultima timestamptz;
begin
  select * into c from public.conductores
  where token = p_token and activo and length(coalesce(p_token, '')) >= 32;
  if not found then
    raise exception 'Este enlace ya no sirve. Pide uno nuevo a la lechonería.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.pedidos q
    where q.conductor_id = c.id
      and q.estado in ('confirmado', 'preparando', 'en_camino')
      and (q.entrega at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date
  ) then
    delete from public.conductores_ubicacion where conductor_id = c.id;
    return json_build_object('compartiendo', false);
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Ubicación no válida' using errcode = 'P0001';
  end if;
  select at into ultima from public.conductores_ubicacion where conductor_id = c.id;
  if ultima is not null and ultima > now() - interval '5 seconds' then
    return json_build_object('compartiendo', true);
  end if;
  insert into public.conductores_ubicacion (conductor_id, lat, lng, precision_m, at)
  values (c.id, p_lat, p_lng, least(round(p_precision), 100000)::integer, now())
  on conflict (conductor_id) do update
    set lat = excluded.lat, lng = excluded.lng, precision_m = excluded.precision_m, at = excluded.at;
  return json_build_object('compartiendo', true);
end;
$$;

-- ---------------------------------------------------------------------
--  Fase 4 · Seguimiento: el cliente ve cómo va su pedido con su código
--  privado (sin teléfono, sin comprobante, sin datos del conductor salvo
--  su nombre cuando ya va en camino).
-- ---------------------------------------------------------------------
create or replace function public.seguimiento(p_codigo text)
returns json
language sql stable security definer
set search_path = public
as $$
  select json_build_object(
    'ahora', now(),
    'numero', p.numero,
    'estado', p.estado,
    'creado', p.created_at,
    'entrega', p.entrega,
    'entregado_at', p.entregado_at,
    'personas', p.personas,
    'lata_nombre', p.lata_nombre,
    'total', p.total,
    'abono', p.abono,
    'saldo_pagado', p.saldo_pagado_at is not null,
    'direccion', p.direccion,
    'barrio', p.barrio,
    'nombre', split_part(btrim(p.cliente_nombre), ' ', 1),
    'conductor', case when p.estado in ('en_camino', 'entregado') then split_part(btrim(c.nombre), ' ', 1) end,
    -- En camino: a cuántos km va el conductor (si su página mandó la ubicación hace menos de 15 min)
    -- y cuántas entregas tiene antes. Nunca su punto exacto.
    'conductor_km', case when p.estado = 'en_camino' and p.lat is not null and u.at > now() - interval '15 minutes' then
      round((2 * 6371 * asin(least(1, sqrt(
        power(sin(radians(u.lat - p.lat) / 2), 2) +
        cos(radians(p.lat)) * cos(radians(u.lat)) * power(sin(radians(u.lng - p.lng) / 2), 2)))))::numeric, 1) end,
    'conductor_visto', case when p.estado = 'en_camino' and u.at > now() - interval '15 minutes' then u.at end,
    'paradas_antes', case when p.estado = 'en_camino' and p.conductor_id is not null then (
      select count(*) from public.pedidos q
      where q.conductor_id = p.conductor_id and q.id <> p.id
        and q.estado in ('confirmado', 'preparando', 'en_camino')
        and (q.entrega at time zone 'America/Bogota')::date = (p.entrega at time zone 'America/Bogota')::date
        and (coalesce(q.orden_ruta, 999), q.entrega) < (coalesce(p.orden_ruta, 999), p.entrega)) end,
    'negocio', a.nombre_negocio,
    'whatsapp_negocio', a.whatsapp)
  from public.pedidos p
  cross join public.ajustes a
  left join public.conductores c on c.id = p.conductor_id
  left join public.conductores_ubicacion u on u.conductor_id = p.conductor_id
  where a.id = 1
    and length(coalesce(p_codigo, '')) >= 32
    and p.codigo = p_codigo;
$$;

-- ---------------------------------------------------------------------
--  Avisos push: los celulares del equipo que activaron "Avisos de pedidos
--  nuevos" en el panel. Cuando entra un pedido, el servidor (Vercel,
--  api/avisar-pedido) pide aviso_push() y les manda la notificación.
-- ---------------------------------------------------------------------
create table if not exists public.push_suscripciones (
  endpoint   text primary key,
  p256dh     text not null,
  auth       text not null,
  correo     text,                                   -- quién lo activó (para reconocer el celular)
  aparato    text,
  created_at timestamptz not null default now()
);
alter table public.pedidos add column if not exists push_enviado_at timestamptz;
-- Llave pública de los avisos: se genera en el panel (Ajustes). La privada solo va en Vercel.
alter table public.ajustes add column if not exists vapid_publica text;

-- Datos del aviso de un pedido recién creado, una sola vez y solo en los
-- primeros 10 minutos. Las direcciones de los celulares no sirven sin la
-- llave privada del servidor, que solo está en Vercel.
create or replace function public.aviso_push(p_pedido uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
begin
  update public.pedidos set push_enviado_at = now()
   where id = p_pedido and push_enviado_at is null and created_at > now() - interval '10 minutes'
  returning * into p;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'vapid_publica', (select vapid_publica from public.ajustes where id = 1),
    'numero', p.numero,
    'cliente', split_part(p.cliente_nombre, ' ', 1),
    'personas', p.personas,
    'lata', p.lata_precio > 0,
    'entrega', p.entrega,
    'barrio', p.barrio,
    'total', p.total,
    'abono', p.abono,
    'suscripciones', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_suscripciones s), '[]'::jsonb));
end;
$$;

-- Aviso de prueba desde el panel: solo para el equipo.
create or replace function public.push_prueba()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_equipo() then
    return null;
  end if;
  return jsonb_build_object(
    'vapid_publica', (select vapid_publica from public.ajustes where id = 1),
    'suscripciones', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_suscripciones s), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
--  Seguridad: el público solo usa info_publica() y crear_pedido(); los
--  conductores, conductor_entregas(), conductor_marcar(), conductor_cobrar() y conductor_ubicacion() con su enlace;
--  el cliente, seguimiento() con el código de su pedido.
--  El equipo (correos en "equipo") ve y cambia todo desde /admin.
-- ---------------------------------------------------------------------
alter table public.equipo  enable row level security;
alter table public.ajustes enable row level security;
alter table public.tamanos enable row level security;
alter table public.pedidos enable row level security;
alter table public.avisos_enviados enable row level security;
alter table public.dias_cerrados enable row level security;
alter table public.conductores enable row level security;
alter table public.push_suscripciones enable row level security;
alter table public.conductores_ubicacion enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['equipo', 'ajustes', 'tamanos', 'pedidos', 'avisos_enviados', 'dias_cerrados', 'conductores', 'push_suscripciones', 'conductores_ubicacion']
  loop
    execute format('drop policy if exists "solo equipo" on public.%I', t);
    execute format(
      'create policy "solo equipo" on public.%I for all to authenticated
         using (public.es_equipo()) with check (public.es_equipo())', t);
  end loop;
end;
$$;

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.info_publica() to anon;
grant execute on function public.crear_pedido(jsonb) to anon;
grant execute on function public.conductor_entregas(text) to anon;
grant execute on function public.conductor_marcar(text, uuid, text) to anon;
grant execute on function public.seguimiento(text) to anon;
grant execute on function public.conductor_cobrar(text, uuid, text) to anon;
grant execute on function public.aviso_push(uuid) to anon;
grant execute on function public.conductor_ubicacion(text, double precision, double precision, double precision) to anon;

-- ---------------------------------------------------------------------
--  Archivos
--  · "publico": el QR de Nequi (cualquiera lo ve; solo el equipo lo cambia).
--  · "comprobantes": privado. El cliente solo puede subir; solo el equipo lo ve.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('publico', 'publico', true)
on conflict (id) do update set public = true;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes', 'comprobantes', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "equipo sube publico" on storage.objects;
create policy "equipo sube publico" on storage.objects for insert to authenticated
  with check (bucket_id = 'publico' and public.es_equipo());
drop policy if exists "equipo edita publico" on storage.objects;
create policy "equipo edita publico" on storage.objects for update to authenticated
  using (bucket_id = 'publico' and public.es_equipo());
drop policy if exists "equipo borra publico" on storage.objects;
create policy "equipo borra publico" on storage.objects for delete to authenticated
  using (bucket_id = 'publico' and public.es_equipo());

drop policy if exists "clientes suben comprobante" on storage.objects;
create policy "clientes suben comprobante" on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'comprobantes'
    and name ~ '^pedidos/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|heic|heif|pdf)$'
  );
drop policy if exists "equipo ve comprobantes" on storage.objects;
create policy "equipo ve comprobantes" on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and public.es_equipo());
drop policy if exists "equipo borra comprobantes" on storage.objects;
create policy "equipo borra comprobantes" on storage.objects for delete to authenticated
  using (bucket_id = 'comprobantes' and public.es_equipo());

-- ---------------------------------------------------------------------
--  Pedidos en vivo en el panel (todos los celulares ven lo mismo al instante)
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['pedidos', 'avisos_enviados', 'dias_cerrados', 'conductores']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
exception when undefined_object then
  null;  -- el proyecto no tiene la publicación de tiempo real; el panel recarga solo
end;
$$;
