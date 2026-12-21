# Shadertoy Wallpapers

Fondos de pantalla animados para KDE Plasma 6 con shaders de [Shadertoy](https://www.shadertoy.com).
Proyecto aparte; más adelante se suma a YaguareteOS.

Son dos piezas:

- **App** (`app/`, Rust + Tauri 2 + SolidJS): busca shaders con la API REST de Shadertoy, los
  muestra en una vista previa WebGL, adapta el GLSL a Qt 6, lo compila a `.qsb` con `qsb` y lo
  guarda en una caché con nombre y autor. Desde ahí lo ponés de fondo.
- **Plugin de fondo** (`plasma/package/`, QML): reproduce el `.qsb` con un `ShaderEffect`, le pasa
  tiempo, resolución y mouse, respeta un límite de FPS y se pausa con ventanas a pantalla completa.

**El autor del shader se muestra siempre**: en la lista, en la vista previa y en una etiqueta
sobre el fondo. No es una opción.

## Estado

| Pieza | Estado |
|---|---|
| Plugin Plasma: tiempo, resolución, `iMouse`, FPS, pausa, crédito | Escrito, **sin probar** |
| App: búsqueda, vista previa, adaptación, `qsb`, caché, aplicar fondo | Escrito, **sin compilar** |
| Shaders multipasada, con texturas o buffers | Fuera de alcance por ahora: se filtran |

Por verificar en la primera prueba: si el cursor le llega al fondo cuando la contención de
escritorio está arriba (si no llega, `iMouse` queda quieto).

## Requisitos

- KDE Plasma 6 y Qt 6 con **Qt Shader Tools** (`qsb`). En Fedora/Bazzite viene en
  `qt6-qtshadertools` y queda en `/usr/lib64/qt6/bin/qsb`; la app lo busca ahí también.
- Para compilar la app: Rust estable, Node.js y las dependencias de sistema de
  [Tauri 2 en Linux](https://v2.tauri.app/start/prerequisites/#linux).
- Una **API key de Shadertoy**: la creás en shadertoy.com → tu perfil → *Apps*. La app la guarda
  en el llavero del sistema (KWallet / Secret Service), nunca en un archivo.

La API pública sólo devuelve los shaders que su autor publicó como *Public + API*. Además la app
descarta los que tienen más de una pasada o usan entradas (texturas, buffers, audio), así que una
página de resultados puede traer menos de 12.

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
2. Se queda con los de una sola pasada `image` sin entradas.
3. Al guardar, `convert.rs` envuelve el código: `#version 440`, un bloque uniforme con
   `qt_Matrix`, `qt_Opacity`, `iTime`, `iTimeDelta`, `iFrame`, `iMouse`, `iDate` e `iResolution`,
   y un `main()` que llama a `mainImage` con el eje Y dado vuelta (Shadertoy arranca abajo).
4. `qsb --qt6` lo compila para GLSL, HLSL y MSL.
5. Todo queda en `~/.local/share/shadertoy-wallpapers/shaders/<id>/`: `source.glsl`, `qt6.frag`,
   `shader.frag.qsb` y `meta.json` con nombre, autor y enlace.
6. *Usar de fondo* llama por D-Bus a `org.kde.PlasmaShell.evaluateScript`, que pone el plugin en
   cada escritorio y le escribe la ruta, el nombre y el autor.

## Licencia

GPL-3.0-or-later. Parte del adaptador GLSL y de la detección de ventanas está portada de
[kde-shader-wallpaper](https://github.com/y4my4my4m/kde-shader-wallpaper); el detalle está en
[ATTRIBUTION.md](ATTRIBUTION.md).

Cada shader es de su autor y conserva la licencia que eligió en Shadertoy (si no dice nada,
CC BY-NC-SA 3.0).
