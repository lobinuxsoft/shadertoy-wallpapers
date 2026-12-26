# Atribuciones

| Qué | De dónde | Licencia |
|---|---|---|
| Encabezado GLSL 440 y limpiezas del adaptador (`app/src-tauri/src/convert.rs`) | [y4my4my4m/kde-shader-wallpaper](https://github.com/y4my4my4m/kde-shader-wallpaper), `src/import/shaderconverter.cpp` | GPL-3.0-or-later |
| Detección de ventanas a pantalla completa (`plasma/package/contents/ui/WindowWatcher.qml`) | [y4my4my4m/kde-shader-wallpaper](https://github.com/y4my4my4m/kde-shader-wallpaper), `package/contents/ui/WindowModel.qml` (Rog131, adhe, Luis Bocanegra) | GPL-2.0-or-later |
| Editor por nodos (`app/src/graph/`): catálogo de nodos, forma de generar el código, funciones de ruido y formas (pasadas de WGSL a GLSL) y el ordenado automático | Kóoch (`lobinuxsoft/kooch`), `crates/kooch_editor_core/src/shader_graph`, de Matias Galarza (lobinuxsoft) | Kóoch tiene todos los derechos reservados; su autor autorizó adaptar acá esta parte, que en este repo es GPL-3.0-or-later |
| Tipografías Unbounded y Figtree (`app/src/assets/`, `docs/fonts/`) | [Unbounded](https://github.com/googlefonts/unbounded), [Figtree](https://github.com/erikdkennedy/figtree) | SIL OFL 1.1 (`app/src/assets/OFL.txt`) |

Los shaders que baja la app son de sus autores y se usan con la licencia que cada uno puso en
Shadertoy (por defecto, CC BY-NC-SA 3.0). Por eso el autor se muestra siempre, en la app y en el fondo.
