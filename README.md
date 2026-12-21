# Shadertoy Wallpapers

Fondos de pantalla animados para KDE Plasma 6 con shaders de [Shadertoy](https://www.shadertoy.com).
Proyecto aparte; más adelante se suma a YaguareteOS.

Son dos piezas:

- **App** (`app/`, Rust + Tauri 2 + SolidJS): busca shaders con la API REST de Shadertoy, los
  muestra en una vista previa WebGL, adapta el GLSL a Qt 6, lo compila a `.qsb` con `qsb` y lo
  guarda en una caché con nombre y autor. Desde ahí lo ponés de fondo.
- **Plugin de fondo** (`plasma/package/`, QML): reproduce las pasadas compiladas con `ShaderEffect`,
  les pasa tiempo, resolución y mouse, respeta un límite de FPS y se pausa con ventanas a pantalla
  completa.

Funciona con los shaders complejos de Shadertoy: **Buffer A a D** (incluso los que se leen a sí
mismos del cuadro anterior), la pestaña **Common**, **texturas** y **cubemaps**. Los que usan
teclado, video, música, cámara, micrófono, texturas 3D o un buffer cubemap (Cube A) aparecen en la
búsqueda marcados como no disponibles, con el motivo.

**El autor del shader se muestra siempre**: en la lista, en la vista previa y en una etiqueta
sobre el fondo. No es una opción.

## Estado

| Pieza | Estado |
|---|---|
| App: compila, `cargo clippy` sin avisos, pruebas de conversión y `qsb` | Probado en la nube |
| Vista previa WebGL multipasada (buffers, texturas, cubemaps) | Probada en WebKitGTK con un shader de prueba |
| Escena QML del plugin multipasada | Probada con Qt 6.4 fuera de Plasma con el mismo shader |
| Plugin dentro de Plasma, búsqueda real en Shadertoy, aplicar fondo por D-Bus | **Sin probar** |

Por verificar en la primera prueba: si el cursor le llega al fondo cuando la contención de
escritorio está arriba (si no llega, `iMouse` queda quieto).

Diferencia conocida con Shadertoy: si un buffer lee a otro que va después (A lee B), en el plugin
puede ver a B un cuadro más nuevo que en Shadertoy. Lo normal (B lee A, un buffer se lee a sí
mismo) se comporta igual.

## Requisitos

- KDE Plasma 6 y Qt 6 con **Qt Shader Tools** (`qsb`). En Fedora/Bazzite viene en
  `qt6-qtshadertools` y queda en `/usr/lib64/qt6/bin/qsb`; la app lo busca ahí también.
- Para compilar la app: Rust estable, Node.js y las dependencias de sistema de
  [Tauri 2 en Linux](https://v2.tauri.app/start/prerequisites/#linux).
- Una **API key de Shadertoy**: la creás en shadertoy.com → tu perfil → *Apps*. La app la guarda
  en el llavero del sistema (KWallet / Secret Service), nunca en un archivo.

La API pública sólo devuelve los shaders que su autor publicó como *Public + API*.

## Uso

Instalar el plugin (también compila el shader de muestra que se ve mientras no elegiste ninguno):

```bash
scripts/install_plasma.sh
```

Correr la app en modo desarrollo:

```bash
cd app && npm ci && npm run tauri dev
```

Generar los paquetes (AppImage, deb, rpm):

```bash
cd app && npm run tauri build
```

## Cómo funciona

1. La app pide a `/api/v1/shaders/query/<texto>` una página de ids y baja cada shader.
2. `shadertoy.rs` arma una **descripción** del shader (`description.rs`): las pasadas en orden
   (Buffer A a D, después Image), el código Common y, por canal, qué lee (un buffer, una textura o
   un cubemap) con su filtro, repetición y `vflip`. La misma descripción la usan la vista previa y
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
   rutas locales) y `meta.json` con nombre, autor y enlace.
6. *Usar de fondo* llama por D-Bus a `org.kde.PlasmaShell.evaluateScript`, que pone el plugin en
   cada escritorio y le escribe la escena, el nombre y el autor.
7. En el plugin, `scene/ShadertoyScene.qml` arma un `ShaderEffect` por pasada. Cada buffer se
   dibuja en un `ShaderEffectSource` float con `recursive: true` (eso deja leer el cuadro anterior).
   Qt Quick no tiene cubemaps: las seis caras se acomodan en una sola textura de 3×2 y el shader
   convertido las lee con sobrecargas de `texture()`.

## Pruebas

```bash
cd app/src-tauri && cargo test            # conversión y qsb (si está instalado)
plasma/tests/run_scene_test.sh            # escena del plugin con Qt, fuera de Plasma
app/tests/preview/run.sh                  # vista previa WebGL en WebKitGTK
```

Las dos últimas dibujan el shader de prueba `app/src-tauri/tests/fixtures/multipass.json` (dos
buffers con realimentación, Common, una textura y un cubemap) y revisan píxeles: que el buffer se
lea a sí mismo y guarde floats, que la textura y las caras del cubemap queden derechas.

## Licencia

GPL-3.0-or-later. Parte del adaptador GLSL y de la detección de ventanas está portada de
[kde-shader-wallpaper](https://github.com/y4my4my4m/kde-shader-wallpaper); el detalle está en
[ATTRIBUTION.md](ATTRIBUTION.md).

Cada shader es de su autor y conserva la licencia que eligió en Shadertoy (si no dice nada,
CC BY-NC-SA 3.0).
