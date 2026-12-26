# Ñandutí

Fondos de pantalla animados con shaders para KDE Plasma 6, inspirado en
[Shadertoy](https://www.shadertoy.com). El nombre es el del encaje guaraní, "tela de araña". Antes se
llamaba Shadertoy Wallpapers, y algunos [nombres técnicos](#nombres-técnicos) siguen siendo esos.
Proyecto aparte; más adelante se suma a YaguareteOS.

Esta app no es oficial de Shadertoy ni está afiliada a Shadertoy. Cada shader es de su autor y
conserva la licencia que eligió en Shadertoy (si no dice nada, CC BY-NC-SA 3.0).

Son dos piezas:

- **App** (`app/`, Rust + Tauri 2 + SolidJS): trae shaders de Shadertoy, los muestra en una vista
  previa WebGL, adapta el GLSL a Qt 6, lo compila a `.qsb` con `qsb` y lo guarda en una caché con
  nombre y autor. Desde ahí lo ponés de fondo. También trae [ejemplos](#ejemplos) listos para usar y un
  [editor por nodos](#crear-un-shader) para armar shaders propios sin escribir código.
- **Plugin de fondo** (`plasma/package/`, QML): reproduce las pasadas compiladas con `ShaderEffect`,
  les pasa tiempo, resolución y mouse, respeta un límite de FPS y se pausa con ventanas a pantalla
  completa.

Funciona con los shaders complejos de Shadertoy: **Buffer A a D** (incluso los que se leen a sí
mismos del cuadro anterior), la pestaña **Common**, **texturas**, **cubemaps**, **texturas 3D**
(volúmenes), **videos**, el **buffer cubemap** (Cube A) y el **buffer de volumen** (Volume A). Un fondo no tiene teclado ni sonido, así
que el **teclado** queda siempre sin teclas apretadas, y la **música**, el **micrófono** y la
**cámara** quedan en silencio (canal negro), igual que en Shadertoy mientras no les das permiso. En
la vista previa de la app el teclado sí responde, salvo mientras escribís en un campo de texto: si el
shader lee el teclado, las flechas y el espacio van para él y no mueven la página.
Volume A se dibuja con 64 vóxeles por lado: Shadertoy no publica su tamaño, y los shaders lo leen
de `iResolution`, así que se adaptan.

**El autor del shader se muestra siempre**: en la lista, en la vista previa y en una etiqueta
sobre el fondo. No es una opción.

## Estado

| Pieza | Estado |
|---|---|
| App: compila, `cargo clippy` sin avisos, pruebas de conversión y `qsb` | Probado en la nube |
| Conversión con 267 shaders reales | Compilan con `qsb` y pasan por el driver de OpenGL los 267 (en la nube) |
| Vista previa WebGL multipasada (buffers, texturas, cubemaps, Cube A, Volume A, volúmenes, teclado) | Probada en WebKitGTK con shaders de prueba; el video no, porque ese WebKitGTK no reproduce video |
| Editor por nodos: cada nodo y cada opción compilan con `qsb` y con el driver; armar, guardar, reabrir y aplicar | Probado en la nube, también dentro de Plasma 6.6.7 con OpenGL por software; falta en una PC con placa de video |
| Ejemplos incluidos: compilan con `qsb` y con el driver, se dibujan y se mueven | Probado en la nube; uno hecho con nodos y uno con buffers, también de fondo en Plasma 6.6.7 |
| Escena QML del plugin multipasada, con Cube A, Volume A, volúmenes, teclado y video | Probada fuera de Plasma con los mismos shaders |
| Plugin dentro de Plasma, marcador del navegador, aplicar fondo por pantalla | Probado en una PC con KDE Plasma 6.8 y una Radeon (shaders multipasada como NfVGDm) |
| Releases, actualizador firmado y paquetes | Publicados desde la 0.2.0, con las firmas verificadas |

Diferencia conocida con Shadertoy: si un buffer lee a otro que va después (A lee B), en el plugin
puede ver a B un cuadro más nuevo que en Shadertoy. Lo normal (B lee A, un buffer se lee a sí
mismo) se comporta igual.

## Instalación

Las versiones están en la página de
[releases](https://github.com/lobinuxsoft/nanduti/releases) como AppImage (cualquier
distro, y lo más simple en Bazzite y YaguareteOS), `.rpm` (Fedora) y `.deb` (Debian, Ubuntu). La
app se actualiza sola. También se puede compilar desde el código (ver [Desarrollo](#desarrollo)).

No hace falta instalar el plugin de Plasma aparte: la app lo trae adentro y lo pone en su lugar
cada vez que se abre, si falta o si es de otra versión.

## Primeros pasos

La primera vez, la app se abre en los [ejemplos](#ejemplos): con *Usar de fondo* ya tenés uno puesto. Para
usar uno de Shadertoy:

1. **Traé un shader.** La forma más simple es el marcador del navegador: en *Traer un shader* →
   *Shadertoy*, arrastrá el enlace *Shadertoy → fondo* a la barra de marcadores de tu navegador.
   Con *Abrir Shadertoy* se abre el sitio en tu navegador predeterminado: entrá a un shader, tocá
   el marcador y se baja un archivo `<id>.shadertoy-wallpapers.json`. En la app, *Elegir archivo* y
   elegilo. Los otros caminos están en [Cómo traer un shader](#cómo-traer-un-shader).
2. **Miralo en la vista previa.** El shader aparece en el monitor, con su nombre y su autor. Si
   Shadertoy no dejó bajar alguna imagen del shader, elegí una tuya para ese canal (PNG o JPEG;
   para un cubemap, las seis caras juntas, nombradas en orden +X, -X, +Y, -Y, +Z, -Z).
3. **Elegí cómo se dibuja:** en qué **pantallas** (la que ya tiene un shader lo dice), cuántos
   **FPS** (15, 24, 30 o 60) y con qué **resolución** (completa, 75 %, 50 % o 33 %). Ver
   [Cuánto consume](#cuánto-consume).
4. **Tocá *Guardar y usar de fondo*.** La app adapta y compila cada pasada, lo guarda en *Mis
   shaders* y lo pone de fondo en las pantallas elegidas. Con *Guardar* solo, queda guardado para
   después. Si una pasada no compila, el error aparece abajo, con la pasada y la línea.

La primera vez que la app instala o actualiza el plugin, Plasma lo toma después de reiniciarse:
cerrá sesión y volvé a entrar (o corré `plasmashell --replace`).

La ventana se abre maximizada la primera vez y, desde ahí, como la dejaste: maximizada, a pantalla
completa o con tu tamaño (lo recuerda en `~/.local/share/shadertoy-wallpapers/window.json`, así
que sobrevive a las actualizaciones). El lugar lo elige Plasma: en Wayland las apps no pueden.

## Ejemplos

Están en *Mis shaders* → *Ejemplos*, vienen con la app y andan sin conexión:

- **Hechos con nodos:** Dunas, Encaje ñandutí, Aurora, Planeta, Lámpara de lava, Agua, Vitral, Túnel y
  Puntos. *Editar una copia* abre el grafo en el editor, para ver cómo está hecho o cambiarlo.
- **Hechos con código:** Coral, una reacción-difusión con dos buffers que se leen entre sí.
- **Juegos:** cuatro clásicos hechos enteros con shaders. De fondo se juegan solos. En la vista previa, apenas
  tocás una tecla jugás vos, y si la dejás un rato siguen solos.

| Juego | Qué es | Teclas |
|---|---|---|
| Tembleque | Bloques de gelatina que se aplastan, rebotan y revientan en gotas al completar filas | Flechas, Z gira al revés, Espacio suelta |
| Abismo | Un submarino contra un cardumen luminoso, por oleadas | Flechas, Espacio dispara |
| Yarará | Una víbora que caza luciérnagas y crece | Flechas |
| Rompevitrales | Una pelota contra ventanas de vidrio de colores | Flechas, Espacio lanza |

En todos, P pausa y R empieza de nuevo.

*Usar de fondo* lo guarda en *Mis shaders* y lo aplica. El ejemplo queda siempre como vino: lo que cambies
se guarda como un shader aparte.

## Crear un shader

*Crear un shader* es un editor por nodos: cada nodo hace una cosa (un ruido, un círculo, una mezcla),
los cables llevan el resultado de uno a otro, y lo que llega a *Salida* es lo que se ve. La vista previa
se actualiza con cada cambio, sin volver a empezar el tiempo.

- **Agregar un nodo:** *Agregar nodo*, clic derecho en el lienzo o la barra espaciadora, y escribís lo que
  buscás. Si soltás un cable en el vacío, el nodo que elijas queda conectado.
- **Conectar:** arrastrá de una salida a una entrada. Para sacar un cable, agarralo de la entrada y soltalo
  en el vacío. Una entrada sin cable usa el valor que tiene al lado: arrastralo o hacé clic y escribilo.
- **Lo demás:** *Ordenar* acomoda los nodos en columnas, y *Atajos* muestra los del teclado (copiar, pegar,
  duplicar, deshacer).

Ponele nombre y autor, y *Guardar y usar de fondo* hace lo mismo que con un shader traído. En *Mis
shaders*, los que hiciste con nodos tienen *Editar*, que los vuelve a abrir como los dejaste. Lo que
estás armando se conserva aunque cierres la app sin guardarlo.

| Grupo | Nodos |
|---|---|
| Entrada | UV, tiempo, resolución, mouse, número, color, textura (una imagen tuya) |
| Matemática | sumar, restar, multiplicar, dividir, potencia, seno, mínimo y máximo (también suaves), limitar, escalón, rampa suave, cambiar de rango, mezclar y otros |
| Vectores | armar, separar, reordenar, largo, distancia, producto escalar y vectorial, normalizar |
| Coordenadas | mosaico, desplazar, rotar, polares, remolino, corte radial, esfera |
| Ruido | fractal (Perlin, Simplex o de valor), blanco, Voronoi |
| Formas | círculo, rectángulo, anillo, polígono, damero |
| Color | fundir, desaturar, luminosidad, arcoíris |

Esta primera versión arma shaders de una sola pasada. Quedan para después los buffers A a D, los
subgrafos, los grupos y notas, y exportar el GLSL
([issue 19](https://github.com/lobinuxsoft/nanduti/issues/19)).

## Mis shaders

*Mis shaders* lista lo que guardaste, al lado de los ejemplos, y la app se abre ahí cuando ya hay alguno. Tocá uno para verlo
en la vista previa (la primera vez, la app le saca la imagen de su tarjeta); *Usar de fondo* lo
aplica con las pantallas, FPS y resolución de *En tu escritorio*, y *Guardar de nuevo*
lo vuelve a compilar (sirve después de actualizar la app). *Borrar* pide confirmación y no borra un
shader que esté de fondo en alguna pantalla; las imágenes que comparte con otro shader guardado
quedan.

También podés cambiar FPS, resolución y pausa de un fondo ya puesto desde Plasma: clic derecho en
el escritorio → *Configurar escritorio y fondo de pantalla*, con el tipo de fondo *Ñandutí*. Ahí
también se elige si se pausa con una ventana a pantalla completa (activado por defecto) o maximizada.

## Actualizaciones

Con las versiones publicadas, la app busca una nueva al abrirse y con el botón *Buscar
actualización*; la baja, verifica la firma y se reinicia. Instalada en el sistema de imagen
(YaguareteOS, Bazzite), solo avisa: la versión nueva llega con la próxima actualización del
sistema. *Acerca de* muestra la versión que tenés.

## Problemas comunes

- **"No encontré qsb":** falta Qt Shader Tools (`qt6-qtshadertools` en Fedora/Bazzite,
  `qt6-shader-baker` en Debian/Ubuntu). Sin eso la app no puede guardar shaders.
- **El fondo no cambia o se ve el plugin viejo:** Plasma toma el plugin nuevo después de cerrar
  sesión (o con `plasmashell --replace`).
- **El fondo dice "Este shader necesita OpenGL 4.2…":** el shader usa funciones que tu placa no
  tiene; el fondo no lo dibuja para no reintentar sin parar. Elegí otro.
- **Un shader guardado con una versión vieja de la app no se ve:** abrilo en *Mis shaders* y tocá
  *Guardar de nuevo*.
- **La vista previa dice que no hay WebGL2:** ver [más abajo](#si-la-vista-previa-dice-que-no-hay-webgl2).
  El fondo de Plasma no usa WebGL, así que el shader se puede guardar y usar igual.
- **AppImage:** corre igual que instalada. Los programas del sistema que la app usa (`qsb`, tu navegador) arrancan
  sin las librerías propias de la AppImage, que podrían ser más viejas que las del sistema.
- **El ícono de la ventana sale genérico:** KDE busca el ícono en el archivo `.desktop` con el
  nombre de la app (`shadertoy-wallpapers.desktop`). Los paquetes lo instalan; corriendo la app
  desde el código, la app crea uno oculto en `~/.local/share/applications/` al abrirse. Si la
  primera vez sigue genérico, cerrá y volvé a abrir la app.

## Reportar un problema

El botón *Reportar un problema* está abajo a la derecha, al lado de donde la app muestra los errores, y
en *Acerca de*. Junta el error que hay en pantalla, el enlace del shader y los datos del sistema
(versión de la app y cómo está instalada, distro, Plasma, `qsb`, placa de video), te los muestra, y
con *Abrir GitHub* abre en tu navegador una issue con todo eso ya puesto. Ahí contás qué pasó y la
enviás vos, desde tu cuenta: la app no envía nada ni te pide datos de GitHub. *Proponer una idea* abre
el otro formulario.

Las issues son públicas. Por eso la app saca antes tu carpeta personal, tu usuario y los parámetros de
las direcciones (ahí viaja la API key), y del shader pone solo el enlace, nunca el código. Un error muy
largo entra cortado, porque GitHub limita el largo de la dirección; con *Copiar los datos* lo tenés
entero, y también sirve si no se abre ningún navegador.

Los formularios están en `.github/ISSUE_TEMPLATE/`. La app los abre por el nombre del archivo y completa
los campos `error`, `shader` y `sistema` (`report.rs`), así que esos nombres no se cambian de un solo lado.

## Cómo traer un shader

No hace falta API key. En *Traer un shader* hay cuatro caminos:

- **Marcador en tu navegador** (pestaña *Shadertoy*, recomendado): arrastrás el enlace
  *Shadertoy → fondo* a la barra de marcadores. En la página de un shader en shadertoy.com lo
  tocás y baja `<id>.shadertoy-wallpapers.json` con el shader que la página ya cargó y sus
  imágenes, volúmenes y videos; lo cargás en la app. Corre en tu navegador de siempre, así que Shadertoy funciona
  como siempre. El código está en `app/src/bookmarklet.ts`.
- **Pegar código**: copiás cada pestaña del editor (Common, Buffer A–D, Image) y elegís qué lee
  cada canal (un buffer, una imagen o un cubemap de tu disco).
- **Archivo**: el JSON del botón *Export* de tu perfil de Shadertoy (trae tus shaders).
- **Buscar (API)**: sólo si tenés API key. Shadertoy las da a cuentas Plata u Oro, con 1000
  consultas por mes.

En cualquier shader con texturas podés cambiar la imagen de un canal por una tuya (PNG o JPEG).

*Abrir Shadertoy*, en la pestaña *Shadertoy*, abre el sitio en tu navegador predeterminado, donde tenés el
marcador y tu cuenta. La app no tiene una ventana propia con Shadertoy: el sitio rechaza los
navegadores embebidos.

Si Shadertoy cambia su sitio y el marcador deja de encontrar el shader, lo único que hay que
ajustar es `app/src/bookmarklet.ts`.

## Requisitos

- KDE Plasma 6 y Qt 6 con **Qt Shader Tools** (`qsb`). En Fedora/Bazzite viene en
  `qt6-qtshadertools` y queda en `/usr/lib64/qt6/bin/qsb`; la app lo busca ahí también.
- Para los shaders con video, **Qt Multimedia** (`qt6-qtmultimedia` en Fedora/Bazzite; Plasma
  suele traerlo).
- Para compilar la app: Rust estable, Node.js y las dependencias de sistema de
  [Tauri 2 en Linux](https://v2.tauri.app/start/prerequisites/#linux).
- Opcional, una **API key de Shadertoy** para buscar desde la app: la creás en shadertoy.com → tu
  perfil → *Apps* (pide cuenta Plata u Oro). La app la guarda en el llavero del sistema (KWallet /
  Secret Service), nunca en un archivo. La API sólo devuelve los shaders que su autor publicó
  como *Public + API*.

## Si la vista previa dice que no hay WebGL2

La vista previa usa WebGL2 de WebKitGTK; el fondo de Plasma no (lo dibuja Qt), así que un shader
se puede guardar y usar de fondo igual. Si WebKit no da WebGL2, la app se vuelve a abrir sola una
vez con `WEBKIT_DISABLE_DMABUF_RENDERER=1`, que lo arregla en muchos equipos (sobre todo con
NVIDIA), y desde ahí arranca siempre así (lo recuerda con el archivo
`~/.local/share/shadertoy-wallpapers/webkit-dmabuf-off`; borralo para volver atrás). Si sigue sin
andar, la barra de abajo muestra el motivo que dio WebKit y lo que la app ve de la placa de video
(por ejemplo, si corre dentro de un contenedor sin los drivers de NVIDIA).

## Cuánto consume

Cada cuadro, el shader corre una vez por píxel en cada pasada (Image, cada buffer, Cube A, Volume
A), así que el costo crece con la resolución, los FPS y la cantidad de pantallas: cada pantalla
elegida dibuja el shader por su cuenta. Para bajarlo, al poner el fondo (o en la configuración
del fondo de Plasma):

- **FPS:** 30 por defecto; 15 o 24 alcanzan para la mayoría.
- **Resolución:** el shader se dibuja con menos píxeles y se agranda. Al 50 % cuesta cerca de la
  cuarta parte, y en shaders borrosos o con grano casi no se nota.
- **Pantallas:** elegí solo las que querés con shader.
- **Pausa:** con una ventana a pantalla completa (activada por defecto) o maximizada.

## Desarrollo

La app trae adentro el plugin de Plasma: al abrirse, si el que está instalado en
`~/.local/share/plasma/wallpapers/ar.lobinux.shadertoywallpaper/` no es el suyo (o no hay
ninguno), lo pone en su lugar y compila el shader de muestra. Así, actualizar la app actualiza el
plugin, se haya instalado como se haya instalado. Plasma toma el plugin nuevo después de
reiniciarse (cerrar sesión o `plasmashell --replace`).

Para probar el plugin sin la app, en desarrollo:

```bash
scripts/install_plasma.sh
```

Correr la app en modo desarrollo:

```bash
cd app && npm ci && npm run tauri dev
```

Generar los paquetes (AppImage, deb, rpm) en tu máquina, sin firmar:

```bash
cd app && npm run tauri build
```

## Releases y actualizaciones

- **Versiones:** release-please mira los commits que llegan a `main` (con el formato de
  Conventional Commits: `feat:`, `fix:`…) y mantiene abierto un PR de release con el changelog y
  la versión nueva en `app/package.json`, `tauri.conf.json`, `Cargo.toml` y el `metadata.json` del
  plugin. Al mergear ese PR se crea la release, y `.github/workflows/release.yml` le sube el
  AppImage, el `.deb`, el `.rpm`, sus firmas (`.sig`) y `latest.json`.
- **Actualizador:** la app busca una versión nueva al abrirse y con el botón *Buscar
  actualización*, en el `latest.json` de la última release, y verifica la firma antes de
  instalarla. Si la app está en el `/usr` de un sistema de imagen (YaguareteOS, Bazzite), avisa que
  hay una versión nueva y que llega con la próxima actualización del sistema, porque ahí no se
  puede escribir.
- **Clave de firma (una sola vez):**
  1. `cd app && npx tauri signer generate -w ~/.tauri/shadertoy-wallpapers.key` (pide una
     contraseña; guardá la clave y la contraseña, sin ellas no se pueden publicar más
     actualizaciones).
  2. Copiá el contenido de `~/.tauri/shadertoy-wallpapers.key.pub` en
     `app/src-tauri/tauri.conf.json` → `plugins.updater.pubkey`, y commitealo.
  3. `gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/shadertoy-wallpapers.key` y
     `gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (escribí la contraseña).
  Sin esto, el workflow de release se detiene con un aviso en vez de publicar algo sin firmar.
- **Nombre en el escritorio:** el que se ve en el menú sale de `app/src-tauri/linux/desktop.hbs`.
  YaguareteOS copia ese `.desktop` una sola vez, al instalar la AppImage; al abrirse, la app le
  cambia el nombre viejo por el nuevo (`desktop.rs`).
- **Paquete para una imagen:** el `.rpm` depende de `qt6-qtshadertools` (para `qsb`) y de
  WebKitGTK. Instalado en la imagen, la app pone el plugin de Plasma de cada usuario la primera vez
  que la abre, y lo cambia cuando una imagen nueva trae otra versión.

### Nombres técnicos

La app se llamaba Shadertoy Wallpapers. Estos identificadores no se ven al usarla y quedan como
estaban, porque cambiarlos rompería lo que ya está instalado:

| Identificador | Qué pasaría al cambiarlo |
|---|---|
| `productName` `shadertoy-wallpapers`: nombre de los paquetes, del programa, del `.desktop` y del ícono | El `.deb` y el `.rpm` nuevos serían otro paquete y no reemplazarían al instalado. El instalador de YaguareteOS busca la AppImage y el `.desktop` con ese nombre. KDE busca el ícono en el `.desktop` que se llama como el programa que GTK anuncia (`APP_ID`) |
| `identifier` `ar.lobinux.shadertoywallpapers` | Decide la carpeta donde la ventana guarda lo suyo, como las imágenes de las tarjetas; empezaría vacía |
| `~/.local/share/shadertoy-wallpapers/` | Ahí están los shaders guardados y el estado de la ventana, y los fondos puestos leen los archivos de esa ruta |
| Id del plugin, `ar.lobinux.shadertoywallpaper` | Plasma recuerda el fondo por ese id: el escritorio se quedaría sin él |
| Servicio del llavero, `ar.lobinux.shadertoywallpapers` | La API key guardada no aparecería |
| Clave `shadertoyWallpapers` de los archivos `.shadertoy-wallpapers.json` | Los que ya bajaste, y los que baja un marcador guardado antes, dejarían de cargar |
| Clave de firma | Las versiones instaladas rechazarían la actualización |

El repo también se llamaba `shadertoy-wallpapers`. GitHub redirige esa dirección, y por ahí buscan
su actualización las versiones hasta la 0.2.2: no hay que crear otro repo con ese nombre, porque
cortaría la redirección.

## Cómo funciona

1. El shader llega como JSON (de la página de Shadertoy, del archivo exportado, del formulario de
   pegar o de la API, que usan casi el mismo formato).
2. `shadertoy.rs` arma una **descripción** del shader (`description.rs`): las pasadas en orden
   (Volume A, Buffer A a D, Cube A, después Image), el código Common y, por canal, qué lee (un buffer, una
   textura, un cubemap, el Cube A, el Volume A, un volumen, un video, el teclado, sonido o nada) con su filtro,
   repetición y `vflip`. La misma descripción la usan la vista previa y
   el plugin.
3. La vista previa (`preview.ts`) dibuja cada buffer en dos texturas float que se alternan, así un
   buffer lee su cuadro anterior; las texturas las baja la app y quedan en
   `~/.local/share/shadertoy-wallpapers/media/`.
4. Al guardar, `convert.rs` adapta cada pasada a GLSL 440 para Qt 6 (bloque uniforme con
   `iTime`, `iFrame`, `iMouse`, `iDate`, `iResolution`, `iChannelResolution`…, un sampler por canal
   y un `main()` con el eje Y dado vuelta) y `qsb --glsl "300 es,330"` la compila (SPIR-V va
   siempre). No se usa `--qt6` porque también pide GLSL 100 es, que no acepta `uint` y otras cosas
   comunes en Shadertoy.
5. Queda todo en `~/.local/share/shadertoy-wallpapers/shaders/<id>/`: `shader.json` (la descripción
   con el código), `<pasada>.frag` y `.frag.qsb` por pasada, `scene.json` (la copia del plugin, con
   rutas locales) y `meta.json` con nombre, autor y enlace. Si se hizo con nodos, también `graph.json`
   con el grafo. En `scene.json` cada `.qsb` lleva un `?` con la huella de su contenido, para que el
   fondo se redibuje al guardar de nuevo el mismo shader.
6. *Usar de fondo* llama por D-Bus a `org.kde.PlasmaShell.evaluateScript`, que pone el plugin en
   los escritorios de las pantallas elegidas (de la actividad actual) y le escribe la escena, el
   nombre, el autor, el límite de FPS y la resolución. La app le pregunta a Plasma qué pantallas
   hay con el mismo método.
7. En el plugin, `scene/ShadertoyScene.qml` arma un `ShaderEffect` por pasada. Cada buffer se
   dibuja en un `ShaderEffectSource` float con `recursive: true` (eso deja leer el cuadro anterior)
   y `live: false`: se redibuja solo cuando el reloj del plugin avanza un cuadro, al ritmo del
   límite de FPS. Con `live: true` Qt lo redibujaba en cada cuadro de la pantalla.
   Qt Quick no tiene cubemaps: las seis caras se acomodan en una sola textura de 3×2 y el shader
   convertido las lee con sobrecargas de `texture()`. El Cube A dibuja sus seis caras en esa misma
   forma (caras de 1024 px, float, con realimentación). Tampoco tiene texturas 3D: la app pasa el
   `.bin` del volumen a un PNG con las capas una al lado de la otra, y el shader lo lee con
   `texture()` y `texelFetch()` de tres coordenadas, con interpolación hecha a mano. El Volume A
   dibuja su volumen en esa misma forma (64 capas de 64×64, float, con realimentación); en la
   vista previa es una textura 3D de verdad, dibujada capa por capa. El teclado es
   una textura negra de 256×3, el sonido una de 512×2 y la cámara una de 1×1.

### El editor por nodos

Está en `app/src/graph/`: `nodes.ts` es el catálogo (qué entradas, salidas y opciones tiene cada nodo, y
qué GLSL escribe), `generate.ts` recorre el grafo desde *Salida* y escribe un `mainImage` común de
Shadertoy, y de ahí en más el shader sigue el mismo camino que uno traído. Un nodo que no llega a la salida
no se escribe. Si el código de un nodo no compila, el error aparece en ese nodo.

El grafo se guarda así:

```json
{ "version": 1,
  "passes": [{ "kind": "image",
    "nodes": [{ "id": 1, "type": "output", "x": 400, "y": 0 },
              { "id": 2, "type": "fractalNoise", "x": 0, "y": 0, "fields": { "basis": "simplex" }, "pins": { "scale": [3] } }],
    "wires": [{ "from": [2, "value"], "to": [1, "color"] }] }] }
```

`passes` ya es una lista para que los buffers entren sin cambiar lo guardado. Los nodos, sus entradas y
sus opciones van por nombre: un nombre publicado no se cambia, porque hay grafos guardados que lo usan. Un
grafo de una versión más nueva, o con un nodo que esta app no conoce, no se abre y la app lo dice, para no
perder nada al guardarlo de nuevo.

### Los ejemplos incluidos

Cada uno es una carpeta en `app/src/examples/`; la app las junta sola, sin una lista que mantener:

- `example.json`: `id` (`local-` y 12 dígitos hexadecimales; no se cambia, porque lo guardado va por ahí),
  `name`, `author`, `description`, `group` (el título bajo el que aparece) y `order`.
- `thumb.jpg`: su imagen. La saca `THUMBS=1 ONLY="Nombre" app/tests/examples/run.sh`.
- Lo que dibuja, de una de dos formas:
  - `graph.json`, un grafo del editor. El de un shader guardado está en
    `~/.local/share/shadertoy-wallpapers/shaders/<id>/graph.json`.
  - GLSL como en Shadertoy, un archivo por pasada: `common.glsl`, `buffer-a.glsl` a `buffer-d.glsl`,
    `cube-a.glsl`, `volume-a.glsl` e `image.glsl`. En `example.json`, `channels` dice qué lee cada una
    desde `iChannel0`: `{ "buffer-a": ["B", "keyboard"], "image": ["A"] }`. Un canal puede ser un buffer
    (`A` a `D`), `cube`, `volume`, `keyboard`, `null` si queda vacío, o
    `{ "from": "A", "filter": "nearest", "wrap": "repeat" }` para cambiarle el filtro o la repetición.

Tienen que ser propios: los de otros autores no van en el repo. Por ahora un ejemplo no puede traer imágenes.

## Pruebas

```bash
cd app/src-tauri && cargo test            # conversión y qsb (si está instalado)
plasma/tests/run_scene_test.sh            # escena del plugin con Qt, fuera de Plasma
app/tests/preview/run.sh                  # vista previa WebGL en WebKitGTK
app/tests/browser/run.sh                  # marcador, contra un Shadertoy falso
```

```bash
app/tests/layout/run.sh                   # la ventana de la app en varios tamaños, sin desbordes
app/tests/corpus/run.sh                   # cuántos shaders reales compilan con qsb y con el driver
app/tests/graph/run.sh                    # editor por nodos: el GLSL que genera y el editor en uso
app/tests/examples/run.sh                 # los ejemplos incluidos: sus archivos, qsb, driver y vista previa
app/tests/games/run.sh                    # los juegos: sus reglas, jugados con teclas a 15, 30 y 60 FPS
```

`app/tests/graph/run.sh` arma un grafo por cada nodo y cada opción (143), los compila con `qsb` y con el
driver, y después usa el editor en WebKitGTK: agrega nodos, los conecta, cambia valores, guarda, reabre
y aplica.

`app/tests/corpus/run.sh` sin argumentos toma prestados los 267 shaders de Shadertoy de una sola
pasada que trae kde-shader-wallpaper (no se suman a este repo), los compila con qsb y después
los pasa uno por uno por el driver de OpenGL con la escena del plugin, porque qsb no avisa de
todo lo que el driver rechaza. Los 267 andan en los dos pasos. La conversión
cubre lo que WebGL acepta y GLSL 4.40 no: nombres de variables de Shadertoy usados como
parámetros o redefinidos con `#define` (`float f(vec3 iResolution)`), palabras que en 4.40 son
reservadas (`sampler`, `buffer`, `shared`…), `#define EPS.001`, líneas `#extension`,
`gl_FragCoord`, canales sin nada conectado y funciones propias con el nombre de una que GLSL 4.40
ya trae (`fma`, `max3`…). Los shaders salen en GLSL 330 y 420: Qt usa 420 donde la placa lo tiene,
porque funciones de GLSL ES como `packHalf2x16` recién existen en 4.20; en una placa más vieja el
plugin no dibuja un shader que las use y dice por qué. Las pruebas lo verifican con
`app/src-tauri/tests/fixtures/glsl.json`.

`cargo test` también prueba los permisos: que sólo la ventana principal pueda llamar a los comandos
de la app, y ninguna página de la web.

La escena del plugin y la vista previa dibujan los shaders de prueba
`app/src-tauri/tests/fixtures/multipass.json` (dos buffers con realimentación, Common, una textura y
un cubemap), `inputs.json` (Cube A, un volumen, teclado, video, música y cámara) y `volume.json`
(Volume A, escrito como lo manda la página de Shadertoy) y revisan
píxeles: que el buffer se lea a sí mismo y guarde floats, que la textura y las caras del cubemap
queden derechas, que cada dirección llegue a su cara del Cube A, que el volumen dé el vóxel justo
que el teclado quede en reposo y que el Volume A dé el vóxel justo.

Para probar a mano un shader real (por ejemplo un archivo del marcador), sin sumarlo al repo:
`SCENE_OUT=/tmp/escena SCENE_EXTRA=archivo.json cargo test fixtures_compile_with_qsb` lo arma en
`/tmp/escena/extra/`, y `plasma/tests/SceneTest.qml` lo dibuja.

## Licencia

GPL-3.0-or-later. Parte del adaptador GLSL y de la detección de ventanas está portada de
[kde-shader-wallpaper](https://github.com/y4my4my4m/kde-shader-wallpaper); el detalle está en
[ATTRIBUTION.md](ATTRIBUTION.md).

Cada shader es de su autor y conserva la licencia que eligió en Shadertoy (si no dice nada,
CC BY-NC-SA 3.0).

Esta app no es oficial de Shadertoy ni está afiliada a Shadertoy; Shadertoy es de sus autores
(Beautypi). El ícono de la app es propio (`app/src-tauri/icons/icon.svg`) y no usa la marca de
Shadertoy. La app muestra lo mismo en "Acerca de".
