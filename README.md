# Kiosko PepsiCo

Un solo ingreso para ver **Maquila** (PROYECTO-MQ-) y **3PD** (RECEPCION-INLO), separadas. Cada persona ve solo lo que su rol y su visión permiten. El kiosko no modifica ninguna de las dos aplicaciones: solo lee.

| | Maquila (naranja) | 3PD (azul) |
|---|---|---|
| Viene de | API de PROYECTO-MQ- | Supabase de RECEPCION-INLO |
| Qué incluye | Cumplimiento, averías, remisiones, inventario, vehículos del canal MQ | Muelles y patio, vehículos, citas y tiempos |
| Límite | Cuenta de solo lectura | Solo la bodega J3. Alkosto (J4) y B9 no salen |

## Roles

| Rol | Visión de entrada |
|---|---|
| Administrador | Todo, y la pantalla Usuarios |
| Gerencia | Todo |
| PepsiCo | Todo menos inventario |
| Maquila | Solo Maquila |
| 3PD | Solo 3PD |

El administrador puede ajustar la visión de cada persona, casilla por casilla.

## Puesta en marcha (una sola vez)

### 1. Supabase
1. Abra el proyecto de **RECEPCION-INLO** en supabase.com.
2. **SQL Editor** → **New query**. Pegue todo el archivo `supabase/kiosko.sql` → **Run**.

Quien ya es `administrador` activo en RECEPCION-INLO entra al kiosko como administrador, con su mismo correo y contraseña. Los demás no ven nada hasta que se les asigne visión.

### 2. Cuentas en Maquila
En el aplicativo de Maquila, **Usuarios**, cree dos cuentas nuevas solo para el kiosko:
- una con rol **Pantalla (televisor)**: cumplimiento, averías e inventario;
- una con rol **Consulta**: remisiones.

### 3. Netlify
1. **Add new project** → **Import an existing project** → GitHub → `kioskopepsico` → **Deploy**. No hay que cambiar nada: lo trae `netlify.toml`.
2. **Project configuration** → **Environment variables** → **Add a variable**:

| Variable | Valor |
|---|---|
| `MQ_API_URL` | Opcional. Ya viene `https://proyecto-mq.netlify.app`; solo se pone si cambia |
| `MQ_DOCUMENTO` y `MQ_CLAVE` | La cuenta Pantalla |
| `MQ_REM_DOCUMENTO` y `MQ_REM_CLAVE` | La cuenta Consulta |

3. **Deploys** → **Trigger deploy** → **Deploy project**.

Las claves van solo en Netlify: nunca en el código ni en un chat. Mientras falten, 3PD funciona y Maquila avisa que no está conectada.

### 4. Usuarios
1. Supabase → **Authentication** → **Users** → **Add user**, con **Auto Confirm User** marcado.
2. En el kiosko, **Usuarios**: abra la persona, elija el rol, ajuste la visión y **Guardar visión**.

Quitar "Puede entrar" le cierra el kiosko de inmediato. No cambia su acceso a RECEPCION-INLO.

## Panorama
Es el resumen. Cada tarjeta se puede tocar: las de arriba y los muelles abren su detalle; las demás llevan a su sección de Maquila o 3PD.
- **Vehículos gestionados**: entradas 3PD y MQ del periodo, sin cancelados ni vehículos sin canal.
- **Cumplimiento general**: promedio simple del cumplimiento de Maquila y la meta de muelle de 3PD.
- **Anillos y evolución**: en Maquila, cajas fabricadas contra programadas; en 3PD, vehículos que cumplieron su meta de muelle.
- **Las flechas** comparan con el periodo anterior de igual duración. Si incluye hoy, los vehículos se comparan hasta esta misma hora y Maquila no se compara, porque el día va a medias.
- **Novedades**: alta, media o baja según la gravedad. El día en curso de Maquila se juzga contra la meta acumulada a la última hora.

## Capacidad
La misma hoja para las dos operaciones. Maquila la ve quien tiene Cumplimiento; 3PD, quien tiene Vehículos.
- **Maquila**: ocupación = horas de línea programadas sobre horas de los turnos por las líneas activas. Capacidad máxima = cajas por hora por horas del bloque. Por día salen máximo los últimos 7 del periodo.
- **3PD**: ocupación de J3 ahora = muelles con vehículo (de 3PD o Maquila) sobre los muelles de J3; ocupación del periodo = tiempo ocupado de cada muelle sobre el transcurrido. La capacidad diaria sale de la configuración de J3 en RECEPCION-INLO; sin ella dice "Sin configurar".
- **Comparativo**: seis meses; la variación es por día cerrado, para no comparar un mes que empieza con uno completo.
- **Inconvenientes**: Maquila, faltantes con su motivo, averías, remisiones rechazadas, materiales y personal. 3PD, metas pasadas, esperas, llegadas tarde y cancelaciones con su motivo.
- Costos y año anterior (YAGO) no existen en ninguno de los dos aplicativos.

## Cómo cuenta
- El día va de 6:00 a 6:00, igual que en las dos aplicaciones.
- Cumplimiento, averías, remisiones e inventario los calcula Maquila. El kiosko solo los muestra.
- Las cifras de **Vehículos** y **Citas y tiempos** cuentan solo el canal 3PD. Los que quedaron sin canal se avisan aparte y se pueden filtrar. El tablero **Muelles y patio** muestra los 3PD y los sin canal, y marca como ocupado el muelle de un vehículo de Maquila.
- Cita en hora: 10 minutos antes o después. Lo cancelado no entra en ninguna cifra de desempeño.
- Las fórmulas de 3PD son las mismas de las estadísticas de RECEPCION-INLO: los promedios cuentan solo visitas terminadas que pasaron por patio o por muelle. Para comparar, filtre allá el canal 3PD y las mismas fechas.
- No se muestran conductor, cédula, operarios ni cobros.

## En el equipo
- `npm run dev` y abrir http://localhost:3200
- Con datos inventados: http://localhost:3200/?ejemplo. El correo es el rol (por ejemplo `pepsico@x.test`); la contraseña, cualquiera.
- Para ver Maquila en el equipo: complete `.env` (copia de `.env.example`) y reinicie. `npm run probar-maquila` dice qué falta.
- `npm test` corre las pruebas.
