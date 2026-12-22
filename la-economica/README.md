# La Mejor Lechonería · Pedidos de lechona

Página para que el cliente pida su lechona tolimense desde el celular, en 3 pasos:

1. **Tamaño**: elige para cuántas personas (10 a 150) y ve el precio. Desde 70 personas se suma sola la
   línea aparte **Finca lata $30.000**. Ve su cotización (lechona + Finca lata + envío = total), la
   **vigencia de 3 días** y puede **descargarla en PDF**.
2. **Entrega**: nombre, celular, dirección en Bogotá, **punto exacto en el mapa**, día y hora.
   El cliente marca el lugar con **"Estoy en el lugar"** (GPS del celular), con **"Buscar mi dirección"**
   (entiende direcciones de Bogotá como "Cra 68 # 10-20" y lo pone en la esquina de la Carrera 68 con
   Calle 10) o tocando el mapa; luego arrastra el pin a la puerta. **Solo aparecen horarios válidos**: cada
   lechona se prepara con 14 horas de anticipación, en hora de Colombia, usando la hora del servidor
   (aunque el reloj del celular esté corrido). Si mientras llena el pedido la hora elegida deja de alcanzar,
   se borra sola y le pide otra.
3. **Pago**: Nequi o transferencia, con botones para **copiar el número/cuenta y el valor**, el **QR** de
   Nequi y **subir el comprobante** (foto, captura o PDF; las fotos se achican solas).
   Al tocar **Enviar pedido por WhatsApp** el pedido queda guardado en la nube, se abre WhatsApp con el
   mensaje listo y se muestra la **confirmación** con el número de pedido y el PDF.

**Panel del administrador** (`/admin`), en vivo: todos los celulares ven lo mismo al instante. Tiene tres pestañas:

- **Hoy**: una sola lista con lo que toca hacer: pagos por revisar, mensajes por enviar, lechonas por hornear,
  entregas y pedidos de otros días sin cerrar. Cada tarea tiene un botón y desaparece al hacerla; el número
  junto a "Hoy" dice cuántas faltan. Lo que va en marcha o toca mañana se ve abajo y no cuenta.
- **Pedidos**: lista corta con búsqueda (N.°, nombre, celular, barrio o dirección). Al tocar uno se abre todo: en
  qué va, dirección con Maps, Waze y **Compartir** (para quien entrega), conductor, comprobante, cobro del saldo, mensajes y enlace
  de seguimiento. **Corregir estado o cancelar** pide confirmación en lo delicado. Aquí también está el **Calendario**.
- **Más**: Rutas, Ventas, Calendario, Ajustes, el sonido, los avisos de este celular y Salir.

**Agregar pedido** (Pedidos): para los que llegan por WhatsApp o llamada, o los que ya iban andando. Pide lo
mismo que la página, propone el total (se puede cambiar por el acordado), permite cualquier fecha, avisa si el
día está lleno o cerrado y deja decir si ya va en el horno o en camino. Queda como cualquier otro pedido y,
como lo escribió el equipo, tiene **Corregir los datos**. El abono en efectivo no existe en la base: solo Nequi o transferencia.

**Mensajes a clientes**: el panel arma los mensajes de WhatsApp según cómo va cada pedido y se mandan con un
toque (se abre el chat con el texto listo). Los botones **Pago OK y avisar**, **Ya salió y avisar** y **Entregada y dar las
gracias** cambian el estado y abren el mensaje a la vez; el último pregunta cómo pagó el saldo. Si el conductor
ya avisó desde su página, no se pide otra vez. Quedan marcados para todo el equipo; si WhatsApp se abrió pero
no se mandó, **No salió** lo devuelve a pendientes.

| Cuándo | Mensaje |
| --- | --- |
| Se toca **✅ Pago OK y avisar** (o pasa a *Pago confirmado*) | Pago confirmado, con valor, fecha y dirección |
| El día antes de la entrega (si pidió con más de un día) | Recordatorio |
| Pasa a *En camino* | Tu lechona va en camino (lo manda el conductor al salir; solo queda pendiente si se marcó desde el panel) |
| Pasa a *Entregado* | Gracias por tu compra |
| Pasa a *Cancelado* | Pedido cancelado |

Un pedido nuevo no genera mensaje: la página ya le dice al cliente que se recibió. El recordatorio no sale si la
confirmación se mandó hace menos de 12 horas, y solo sale el mensaje del estado actual, no los viejos.
Más adelante estos mismos mensajes se pueden enviar solos con la API oficial de WhatsApp de Meta (Cloud
API), directo desde Supabase y sin intermediario: hace falta verificar la empresa en Meta Business,
registrar el número y aprobar las plantillas. En **Ajustes** se cambia a mano el **envío** ($30.000), los precios, la Finca lata,
los datos de Nequi/QR y de la cuenta bancaria, el WhatsApp que recibe pedidos, los horarios y la vigencia.

**Cocina y calendario**:

- En **Hoy**, cada lechona sale el día que hay que comprar y hornear, con la hora (entrega − 14 horas) y desde
  cuándo comprar. En rojo, la que ya debía haber empezado. Con conductor asignado, él marca la salida y la entrega.
- **Calendario del mes**: cuántas lechonas hay cada día y, si hay cupo, de cuántas (1/1), y qué días están cerrados.
- **Detalle del día**: total de lechonas y personas, cuántas de cada tamaño, Finca latas y la lista por
  hora con cuándo empezar cada una. Desde ahí se **cierra un día** (festivo, descanso) o se vuelve a abrir.
  Cerrar un día no cancela los pedidos que ya tiene: solo deja de recibir nuevos.
- **Cupo diario** (en Ajustes → Horarios): máximo de lechonas por día de entrega; 0 = sin límite. Los días
  llenos le salen al cliente como **Agotado** y los cerrados como **Cerrado**, sin poder elegirlos. El
  servidor también lo revisa, de a un pedido a la vez por día: dos clientes no se pueden quedar con el
  último cupo. Un pedido cancelado libera su cupo.

**Rutas y conductores (Más → Rutas)**:

- Se elige el día (Hoy, Mañana o una fecha) y se ven las entregas **sin conductor** con un selector para asignarlas.
  Si hay **un solo conductor activo**, la entrega se le asigna sola al confirmar el pago.
- Cada conductor tiene su tarjeta con las paradas numeradas, la distancia desde la anterior, flechas para
  cambiar el orden y **Ordenar por hora y cercanía** (por hora de entrega y, dentro de la misma hora, la más cercana).
- **Enviar ruta** abre WhatsApp con la lista de paradas y su enlace; **Ruta en Maps** abre toda la ruta en Google Maps.
- **Conductores**: se agregan con nombre y celular. Cada uno tiene un **enlace privado** (`/conductor/…`) sin
  cuenta ni contraseña. Si se pierde o se comparte, **Cambiar enlace** deja inservible el anterior;
  **Apagar** lo desactiva sin borrarlo.
- **Página del conductor**: entregas de hoy y mañana en orden, con Google Maps, Waze, llamar y WhatsApp al
  cliente. **Salí, avisar al cliente** pasa el pedido a *En camino* y abre el WhatsApp con el mensaje y el enlace
  de seguimiento; **Entregado** lo cierra (con 15 minutos para deshacer). El panel lo ve en vivo. Si el pago no
  está confirmado, no puede despacharlo. En *Hoy* también sale lo que quedó sin marcar de los últimos 7 días.

**Abono para separar el pedido**: el cliente separa su lechona con un **abono** (de fábrica $50.000; se cambia en
Ajustes → "Abono para separar el pedido", 0 = se paga todo antes) o, si quiere, paga todo. El resto se paga
**al recibir**, en efectivo o por Nequi. Así aparece en todas partes:

- **Cliente**: la cotización dice cuánto es el abono y el saldo; en el pago elige *Abono* o *Todo*; la
  confirmación, el PDF, el WhatsApp y la página de seguimiento muestran el saldo por pagar.
- **Mensajes**: *confirmado* dice "Confirmamos tu abono… el saldo de $X lo pagas al recibir"; el
  recordatorio y *en camino* recuerdan tener listo el saldo.
- **Conductor**: cada entrega dice cuánto cobrar. Al llegar anota cómo le pagaron (efectivo, Nequi o
  transferencia) y solo entonces puede marcar *Entregado*. Arriba ve cuánto le falta cobrar y cuánto
  efectivo trae para entregar en la lechonería. La ruta que se le manda por WhatsApp dice cuánto cobrar en
  cada parada y en total.
- **Panel**: cada pedido dice "saldo por cobrar" o "cobrado en efectivo/Nequi"; se puede marcar a mano (por
  ejemplo si el cliente transfirió directo) y deshacer. Rutas muestra cuánto cobra cada conductor.
- **Ventas**: suma el valor total de los pedidos confirmados y muestra aparte los saldos por cobrar y lo
  recibido por Nequi, transferencia y efectivo (cada abono y cada saldo donde de verdad entró). El archivo de Excel trae abono, saldo y si ya se cobró.

**Aviso de pedido nuevo (todo el panel)**: cuando entra un pedido suena una campanita, vibra (Android), sale
de primero en Hoy (en las otras pantallas, un aviso arriba) y la pestaña del navegador dice "(1) Pedido nuevo".
En **Más** se prende o apaga el sonido en ese aparato (al prenderlo suena una vez de prueba; el navegador
solo deja sonar después de tocar la página). Funciona con el panel **abierto**: con el celular bloqueado o el
navegador cerrado no suena; al volver a abrirlo, avisa de lo que llegó mientras tanto.

**Seguimiento del cliente (`/seguimiento/…`)**: cada pedido tiene un enlace privado donde el cliente ve en qué
va (recibido → pago confirmado → preparando → en camino → entregado), con la fecha, la dirección y un botón
para escribir por WhatsApp. Se actualiza sola. El enlace sale en la confirmación ("Ver cómo va mi pedido"),
en el mensaje de WhatsApp del pedido y en los mensajes de *confirmado*, *recordatorio* y
*en camino*. En cada pedido del panel está **Copiar enlace de seguimiento**.

**Ventas (Más → Ventas)**: por semana, mes o año (con ‹ › para ver los anteriores): total vendido y cuánto
cambió frente al periodo anterior, lechonas, personas, venta promedio, Finca latas, envíos, pagos sin
confirmar y cancelados; gráfica por día (o por mes en el año), ventas por tamaño, Nequi o transferencia y
barrios que más piden. **Descargar para Excel** baja todos los pedidos del periodo. Cuenta por el **día de
entrega** y solo suma los pedidos con el pago confirmado.

Seguridad: los precios, el envío, la Finca lata, la hora mínima, el cupo y los días cerrados **se vuelven a calcular en el servidor**
(`crear_pedido`), así que nadie puede cambiar lo que paga. Los comprobantes van a un espacio **privado**:
el cliente solo puede subir; solo el equipo los ve. El conductor solo ve, con su enlace, sus propias entregas
de hoy y mañana, y solo puede marcarlas en camino o entregadas (`conductor_entregas`, `conductor_marcar`).
El cliente, con el código de su pedido, solo ve el estado de ese pedido (`seguimiento`), sin su celular ni el comprobante.
El abono también lo calcula el servidor: el cliente no puede escoger un abono menor. El conductor solo anota el cobro
de sus entregas confirmadas (`conductor_cobrar`) y puede deshacerlo en los primeros 15 minutos.

**Más simple de usar (auditoría de diseño)**: en los pasos 2 y 3 la cotización va plegada (se ve el total y
"Ver detalle"). Ajustes va en secciones plegables con un resumen de cada una, e incluye el **nombre del negocio**.

**Avisos push de pedidos nuevos** (aunque el celular esté bloqueado o el panel cerrado): en el panel, botón
**Activar avisos** (en iPhone, solo con el panel instalado en la pantalla de inicio). Cuando el cliente crea el
pedido, la página llama a la función de Vercel `api/avisar-pedido`, que pide a Supabase `aviso_push(id)` (responde
una sola vez y solo en los primeros 10 minutos) y manda la notificación a cada celular guardado en
`push_suscripciones`. Las llaves se crean una vez en el panel (**Más → Avisos de pedidos nuevos → Crear llaves**):
la pública queda en `ajustes.vapid_publica` y la privada se muestra una sola vez para pegarla en Vercel como
**`VAPID_PRIVATE_KEY`** (después: Redeploy). "Probar aviso" manda una prueba por el servidor a todos los celulares
activos (solo el equipo, con `push_prueba()`). El service worker `public/sw-panel.js` solo muestra los
avisos; no guarda nada en caché.

**Dirección desde el mapa**: al marcar el punto ("Estoy en el lugar", tocar el mapa o arrastrar el pin) se
escriben solas la dirección y el barrio. Si OpenStreetMap tiene la placa registrada, sale exacta; si no, se
estima con las vías alrededor ("Calle 22 # 7-22": la vía más cercana, la que cruza antes y los metros hasta la
esquina) y se le pide al cliente revisar el número. Lo que el cliente ya escribió no se cambia.

**Tiempos de cocina**: 2 h de compras + 14 h de cocina. Al cliente se le piden **18 h de anticipación** (el
margen sobra para imprevistos). En Hoy cada lechona dice a qué hora comprar y a
qué hora empezar a cocinar. Las tres cifras se cambian en Ajustes → Horarios y cupo.

**Otras mejoras**: en Rutas, lo ya entregado sin conductor no sale en "Sin conductor", y el panel se puede **instalar como app** en el celular (Más → "Ten el
panel como app en el celular"; en iPhone: Compartir → Agregar a inicio).

El negocio se llama **La Mejor Lechonería** (antes "La Económica"). El repositorio, la dirección de Vercel y
las claves guardadas en el celular conservan el nombre viejo a propósito, para no perder nada.

Stack: React 19 + TypeScript + Vite, Supabase (base de datos, archivos y tiempo real) y Vercel.

## Puesta en marcha

### 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. **SQL Editor → New query**: pega todo `supabase/schema.sql` y dale **Run** (se puede repetir sin perder datos).
   Cada vez que cambie ese archivo, vuelve a ejecutarlo completo: agrega lo nuevo y no borra nada.
3. **Authentication → Users → Add user**: crea el usuario del administrador (correo y contraseña).
4. En el SQL Editor agrega ese correo al equipo:
   ```sql
   insert into public.equipo (email, nombre) values ('correo@ejemplo.com', 'Administrador');
   ```
5. **Project Settings → API**: copia la *Project URL* y la *anon public key*.

### 2. Vercel

1. **Add New → Project** e importa el repositorio `la-economica`.
2. **Framework Preset**: Vite (lo detecta solo). **Root Directory**: déjalo como viene.
3. **Environment Variables**: `VITE_SUPABASE_URL` (la Project URL) y `VITE_SUPABASE_ANON_KEY` (la clave
   *publishable* `sb_publishable_…` o la *anon public*; nunca la *secret* ni la *service_role*).
4. Deploy. Luego entra a `tu-dominio/admin` → **Ajustes** y llena el WhatsApp, Nequi (número y QR) y la
   cuenta bancaria. Hasta que no estén, la página le dice al cliente que los pida por WhatsApp.

### En el computador

```bash
cd la-economica
cp .env.example .env   # y llena los datos de Supabase
npm install
npm run dev            # http://localhost:5173 y http://localhost:5173/admin
npm test               # pruebas de precios, Finca lata, vigencia y horarios
```

El mapa usa OpenStreetMap (gratis, sin clave): los mapas de `tile.openstreetmap.org` y la búsqueda de
direcciones de `overpass-api.de` y `nominatim.openstreetmap.org`. Son servicios comunitarios con límites de
uso razonables; para un negocio de este tamaño alcanzan. Si algún día no bastan, se cambian por Google Maps
(con clave y facturación) sin tocar el resto.

Sin `.env` la página abre en modo de prueba con los precios de fábrica, pero no deja enviar pedidos.

## Archivos

| Archivo | Qué tiene |
| --- | --- |
| `src/lib/reglas.ts` | Precios, cotización, Finca lata, vigencia, hora de Colombia y horarios válidos |
| `src/lib/reglas.test.ts` | Pruebas de esas reglas (`npm test`) |
| `src/pages/Pedido.tsx` | Los 3 pasos del cliente y la confirmación |
| `src/pages/Admin.tsx` | Panel: entrada, pestañas y pantallas |
| `src/panel/` | Pantallas del panel: Hoy, Pedidos, detalle, agregar pedido, calendario, Más y Ajustes; `usePanel.ts` carga y guarda todo |
| `src/panel.css` | Estilo del panel (sobre la base de `cliente.css`) |
| `src/lib/hoy.ts` | Las tareas de Hoy, sin repetir (con pruebas) |
| `src/lib/manual.ts` | Pedidos agregados a mano (con pruebas) |
| `src/lib/cocina.ts` | Hora de empezar, resumen por día y calendario (con pruebas) |
| `src/pages/Rutas.tsx` | Panel: entregas por conductor, orden de la ruta y conductores |
| `src/pages/Conductor.tsx` | Página del conductor (enlace privado) |
| `src/lib/rutas.ts` | Orden sugerido, distancias, enlace de ruta y mensaje al conductor (con pruebas) |
| `src/pages/Seguimiento.tsx` | Página del cliente para ver cómo va su pedido |
| `src/lib/seguimiento.ts` | Pasos del pedido y textos para el cliente (con pruebas) |
| `src/pages/Ventas.tsx` | Panel: reporte de ventas y archivo para Excel |
| `src/lib/ventas.ts` | Periodos, totales, gráfica y archivo CSV (con pruebas) |
| `src/components/AlertaPedidos.tsx` | Aviso de pedido nuevo con sonido en el panel |
| `src/lib/ubicacion.ts` | Enlaces de Google Maps/Waze y lectura de direcciones de Bogotá (con pruebas) |
| `src/components/Mapa.tsx` | Mapa para marcar el punto de entrega (OpenStreetMap) |
| `src/lib/avisos.ts` | Qué mensaje le toca a cada cliente y su texto (con pruebas) |
| `src/lib/pdf.ts` | PDF de la cotización y del pedido |
| `src/lib/mensaje.ts` | Mensaje de WhatsApp del pedido |
| `supabase/schema.sql` | Tablas, precios iniciales, reglas del servidor y permisos |

## Siguientes fases

- ~~**Fase 2 · Cocina**~~: lista (ver arriba). Para activarla en un proyecto que ya existía, vuelve a correr
  `supabase/schema.sql` completo en el SQL Editor: agrega el cupo y los días cerrados sin borrar nada.
- ~~**Fase 3 · Rutas**~~: lista (ver arriba). Igual que la fase 2: vuelve a correr `supabase/schema.sql`
  completo; agrega los conductores y las columnas de ruta sin borrar nada.
- ~~**Fase 4 · Aviso, seguimiento y ventas**~~: lista (ver arriba). También hay que volver a correr
  `supabase/schema.sql`: le da su código de seguimiento a cada pedido, también a los que ya existían.
- ~~**Fase 5 · Abono**~~: lista (ver arriba). Vuelve a correr `supabase/schema.sql`: los pedidos que ya
  existían quedan como pagados completos.
- Más adelante: avisos con el celular bloqueado (notificaciones push) y mensajes automáticos con la API de
  WhatsApp de Meta.

## Ubicación en vivo de los conductores

- **Conductor** (`/conductor/<enlace>`): botón «Compartir mi ubicación». Mientras la página está abierta manda su posición (cada 25 s, o antes si se movió más de 80 m) con `conductor_ubicacion()`. Solo se acepta si le quedan entregas hoy; al entregar la última se borra.
- **Panel → Rutas** (día de hoy): mapa con cada conductor y las entregas que le faltan, «en vivo, hace 1 min» o «sin señal desde…», y a cuánto está de su próxima entrega. Se actualiza cada 15 s.
- **Cliente** (`/seguimiento/<codigo>`): cuando va en camino ve «Juan está a 2,3 km de tu casa» y cuántas entregas tiene antes. Nunca ve el punto exacto del conductor.
- Límite: una página web no manda la ubicación con el celular bloqueado o con Waze encima. Para eso, la ubicación en tiempo real de WhatsApp.
- Requiere volver a correr `supabase/schema.sql` (tabla `conductores_ubicacion`).

## Ayudas para decidir (auditoría 2)

- Cada tamaño muestra el precio por persona («$ 4.800 c/u») y el más pedido de los últimos 6 meses lleva «⭐ Más pedido» (`info_publica().mas_pedido`, con al menos 3 pedidos).
- Los días de entrega con 1 a 3 cupos libres dicen «¡Queda 1!» / «Quedan 2» (`info_publica().cupos`, según el cupo diario de Ajustes).
- Debajo de los tamaños: «¿Más de 150 personas o un evento de empresa? Cotiza por WhatsApp».
- En el paso 1, el botón de abajo («Elige un tamaño ↓») baja hasta los tamaños.
- Panel → Pedidos: buscador por N.°, nombre, celular, barrio o dirección (busca en todos los pedidos).
