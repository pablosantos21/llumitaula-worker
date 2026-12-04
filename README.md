# Llumitaula

Base web de Llumitaula con Astro, React, TypeScript estricto y Supabase.

Consulta el [diagrama del flujo de la aplicación](docs/flujo-aplicacion.md)
para ver la vinculación del dispositivo, la autenticación del monitor, la
carga de datos, el registro de comidas y el comportamiento offline de la PWA.

## Requisitos

- Node.js `>=22.12.0`
- pnpm `>=10`
- Docker Desktop o un runtime compatible para ejecutar Supabase localmente
- Supabase CLI

Comprueba las versiones antes de empezar:

```sh
node --version
pnpm --version
pnpm dlx supabase --version
```

## Instalacion

Instala las dependencias exactamente desde el lockfile:

```sh
pnpm install --frozen-lockfile
```

Crea la configuracion local a partir del ejemplo:

```sh
cp .env.example .env
```

Obtén la URL y la clave pública desde el dashboard del proyecto Supabase, en `Project Settings > API`. Usa la `publishable key` recomendada o la `legacy anon key` si el proyecto todavía la utiliza. Nunca uses la `service_role key`.

Coloca esos valores en `.env` como variables públicas para el cliente del navegador:

```dotenv
PUBLIC_SUPABASE_URL=<project-url>
PUBLIC_SUPABASE_ANON_KEY=<publishable-o-legacy-anon-key>
```

Para desarrollo local, sustituye `PUBLIC_SUPABASE_URL` por `http://127.0.0.1:54321` y usa la clave pública/anon que proporcione la instancia local. Nunca pongas una `service_role` key, una clave secreta ni ningún token con privilegios elevados en `.env`, en el frontend o en variables `PUBLIC_*`. La service-role key omite las políticas RLS y solo puede usarse en un entorno backend protegido cuando una tarea futura lo requiera.

## Supabase local

El desarrollo normal usa la instancia local definida en `supabase/config.toml`, no el proyecto remoto. Con Docker en ejecucion, arranca los servicios desde la raiz del repositorio:

```sh
pnpm dlx supabase start
```

La API local queda disponible en `http://127.0.0.1:54321` y Studio en `http://127.0.0.1:54323`.

Aplica las migraciones y carga el seed determinista con un reset local:

```sh
pnpm dlx supabase db reset
```

`pnpm dlx supabase db reset` es destructivo para la base local: recrea el esquema y vuelve a ejecutar `supabase/seed.sql`. No lo ejecutes contra una base de datos de produccion. El seed crea cuentas Auth de desarrollo, pero no contiene credenciales productivas ni secretos.

### Configuracion del dispositivo

Abre `/setup` en la aplicacion para vincular el dispositivo. En el entorno local, despues de ejecutar `pnpm dlx supabase db reset`, usa el codigo `123456`. Este codigo es solo para desarrollo local y no es una credencial valida para produccion.

El formulario envia el codigo a la RPC `claim_device` de Supabase y recupera el contexto operativo mediante `get_device_monitors`. La validacion, caducidad, limite de usos y vinculacion con el colegio ocurren en Supabase; el navegador no consulta ni modifica directamente las tablas de codigos. En un entorno que no sea local debe usarse un codigo de configuracion emitido para ese entorno, nunca el codigo del seed local.

La RPC aplica una defensa global basica de 30 intentos por ventana de 15 minutos,
ademas del limite de 5 intentos por identificador. Esto dificulta la rotacion de
`device_identifier`, pero no constituye una proteccion perfecta contra abuso;
los controles de red o una Edge Function quedan fuera de este flujo.

Tras una vinculacion correcta, el navegador conserva en `localStorage` un contexto operativo no sensible: identificadores del dispositivo y del colegio, nombre del colegio y la lista publica de monitores. No guardes contrasenas, tokens, claves API, datos de menores ni otros secretos en ese contexto o en `localStorage`. El contexto no sustituye la validacion de Supabase ni las politicas RLS.

La clave `service_role` esta terminantemente prohibida en el navegador, en el frontend y en variables `PUBLIC_*`. El cliente solo debe usar la URL de Supabase y la clave publishable/anon; `service_role` omite RLS y solo puede existir en un backend protegido.

### Auth y roles locales

El seed de desarrollo crea cuentas email/password en dos colegios. Todas usan la
contraseña `password` y estos emails:

```text
parent.1@local.test, parent.2@local.test, parent.3@local.test, parent.4@local.test
admin.a@local.test, admin.b@local.test
monitor.101@llumitaula.local, monitor.102@llumitaula.local, monitor.103@llumitaula.local,
monitor.104@llumitaula.local, monitor.105@llumitaula.local
```

Estas credenciales son exclusivamente locales y de desarrollo: no son
contraseñas productivas y no deben reutilizarse fuera del entorno local.

Los perfiles usan los roles `admin`, `monitor` y `parent`. `admin` gestiona los
datos de su colegio; `monitor` registra comidas e incidencias de los alumnos de
sus colegios; `parent` consulta la información de sus hijos.

Comprueba las políticas RLS con la instancia local:

```sh
pnpm dlx supabase test db
```

Este flujo usa únicamente Supabase local. No ejecuta migraciones ni cambios
contra el proyecto remoto; tampoco usa `service_role` en el navegador.

Para detener los servicios locales:

```sh
pnpm dlx supabase stop
```

El proyecto Supabase remoto de referencia es `hjrxyobgukrwrcaslhok`. Se conserva como fuente del esquema existente, pero no se usa para el desarrollo normal ni se debe ejecutar ninguna migracion remota como parte de este flujo.

## Tipos de base de datos

Con Supabase local iniciado y las migraciones aplicadas, regenera los tipos TypeScript:

```sh
pnpm dlx supabase gen types typescript --local > src/types/database.ts
```

Revisa el diff antes de confirmar cambios. El archivo generado representa las tablas, relaciones y enums del esquema local.

## Scripts

```sh
pnpm run dev
pnpm run build
pnpm run test:pwa
pnpm run test:public-data
pnpm run check
pnpm run lint
pnpm run format:check
```

- `pnpm run dev`: inicia el servidor de desarrollo Astro.
- `pnpm run build`: crea la salida de produccion en `dist/`.
- `pnpm run test:pwa`: ejecuta la verificacion automatizada completa mediante `test:pwa:contract`.
- `pnpm run test:pwa:contract`: ejecuta build, datos publicos y tests PWA.
- `pnpm run test:pwa:unit`: ejecuta solo los tests PWA sin reconstruir.
- `pnpm run test:public-data`: comprueba que el build no expone datos sensibles y que sus recursos PWA requeridos son validos.
- `pnpm run check`: comprueba Astro y TypeScript.
- `pnpm run lint`: ejecuta ESLint.
- `pnpm run format:check`: comprueba el formato con Prettier sin modificar archivos.

Para formatear archivos localmente usa `pnpm run format`.

## Despliegue y verificacion PWA

Despliega `dist/` mediante HTTPS. Para instalar Llumitaula en Safari de iPad:

1. Abre la URL HTTPS en Safari.
2. Pulsa **Compartir** y selecciona **Añadir a pantalla de inicio**.
3. Abre Llumitaula desde el nuevo icono y comprueba que se inicia en modo independiente, sin la interfaz de pestañas de Safari.
4. Prueba la aplicación en orientación vertical y horizontal.
5. Con el app shell cargado, activa el modo avión y vuelve a abrir la aplicación para verificar que la carcasa de la interfaz arranca sin conexión.

El modo avión solo permite comprobar el app shell cacheado. Las vistas protegidas no muestran datos fabricados cuando están offline. Los datos de Supabase y las mutaciones no están disponibles sin conexión y no se guardan ni se cachean offline; las vistas y operaciones que los necesitan requieren red.

## Estructura

```text
src/
├── pages/
│   ├── app/workers.astro
│   ├── index.astro
│   ├── setup.astro
│   └── workers.astro
├── components/       Componentes Astro reutilizables
├── layouts/          Layout principal
├── lib/              Cliente Supabase, entorno y mocks
├── stores/           Estado compartido futuro
└── types/            Tipos TypeScript generados
supabase/
├── migrations/       Esquema y politicas versionadas
├── functions/        Edge Functions futuras
├── config.toml       Configuracion de Supabase local
└── seed.sql          Datos deterministas de desarrollo
```

Esta fase no añade logica de negocio a `stores/` ni implementa Edge Functions.
