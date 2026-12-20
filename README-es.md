# pi-img-preview

[English](README.md) · [한국어](README-ko.md) · [日本語](README-ja.md) · [简体中文](README-zh-CN.md) · [Français](README-fr.md) · **Español** · [Português (Brasil)](README-pt-BR.md)

Previsualiza imágenes locales encima del editor del [agente de programación Pi](https://pi.dev) sin depender de un protocolo gráfico del terminal. Las rutas de imágenes del borrador aparecen como etiquetas en una sola fila. Pulsa **F8** para abrir una vista previa o haz clic en una etiqueta en el modo de pantalla completa.

**Estado:** la versión 0.2.0 está disponible en npm. Funciona en macOS y Linux y requiere Node.js 22.19 o posterior. Se desarrolló con Pi 1.5.2 y no admite el formato nativo de rutas de Windows.

## Instalación

```sh
pi install npm:pi-img-preview
```

Para desinstalar la extensión, ejecuta `pi remove npm:pi-img-preview`.

### Probar desde el código fuente

Desde el directorio del código fuente, ejecuta:

```sh
npm ci --ignore-scripts
npm run build
pi -e ./dist/index.js
```

`-e` solo carga la extensión durante esa ejecución de Pi. Para seguir usando la extensión compilada desde el código fuente, ejecuta `pi install /absolute/path/to/checkout` después de compilar. Para desinstalarla, ejecuta `pi remove /absolute/path/to/checkout`. Reinicia Pi después de recompilar o actualizar: en la versión probada, `/reload` puede dejar en memoria módulos cargados anteriormente.

## Uso

1. Pega una imagen en Pi con **Ctrl+V**, arrastra un archivo de imagen local al terminal o escribe su ruta.
2. Pulsa **F8** para abrir la primera vista previa. Púlsalo otra vez para la siguiente imagen y una vez más tras la última para cerrarla. En teclados con teclas multimedia puede hacer falta **Fn+F8**.
3. En el modo de pantalla completa (`pi --tui-mode fullscreen`), haz clic en una etiqueta para abrir o cerrar su vista previa. Si hay etiquetas fuera de la vista, haz clic en `←` o `→` en el borde de la fila para verlas. En el modo normal, usa **F8**.

Ilustración de los controles, sin la zona de la imagen:

```text
[expanded image]
▾ landscape.png  ▸ portrait.png  ▸ with spaces.png  ▸ tiny.png
```

Las etiquetas siguen el orden del borrador y ocupan una sola fila. Si no caben todas, puedes pasar de página. Solo se puede abrir una vista previa a la vez:

```text
[expanded image]
← ▸ portrait.png  ▾ with spaces.png  →
```

Se muestran etiquetas para un máximo de cuatro imágenes. Al abrir una vista previa con **F8**, se pasa a la página de su etiqueta si hace falta. La vista previa se ajusta al ancho disponible y deja espacio para el editor y el pie de página. Al quitar una ruta o enviar el borrador, se borra su vista previa. La extensión **no modifica el borrador ni el contenido enviado**. Tampoco lee el portapapeles ni adjunta imágenes a las solicitudes enviadas al modelo.

### Ejemplos de rutas

```text
./screenshot.png
@./photo.jpg
"/Users/me/Pictures/photo with spaces.png"
/Users/me/Pictures/photo\ with\ spaces.png
~/Pictures/animation.gif
file:///Users/me/Pictures/photo%20one.webp
Compare ./overview.png, then ./detail.png.
![overview](./overview.png)
--image=./photo.jpg
'./overview.png''./detail.png'
```

Las rutas relativas se resuelven a partir del directorio de trabajo de la sesión. Si escribes una ruta con espacios dentro de una frase, pon la ruta completa entre comillas o añade una `\` antes de cada espacio. Las rutas absolutas de Finder se reconocen sin comillas si ocupan una línea por sí solas. La extensión no ejecuta comandos de shell ni expande variables o comodines. Si el nombre de una imagen termina con un signo de puntuación, se prueba primero la ruta tal cual. Solo si no existe, se prueba sin la puntuación final.

Al arrastrar un archivo desde Finder, a veces aparece `comappleCloudDocs` en la ruta. En ese caso, la extensión puede usar el archivo que exista en `com~apple~CloudDocs`. Esta corrección solo afecta a la vista previa. Si Pi necesita leer el archivo después del envío, corrige la ruta en el borrador. La extensión no obtiene imágenes de URL remotas. Si usas SSH, la ruta debe existir en la máquina que ejecuta Pi.

### ¿No aparece la vista previa?

Espera a que se decodifique la imagen. Guarda el borrador si quieres conservarlo y luego ejecuta `/img-preview-status` con el editor vacío. El comando indica si la extensión está activa, cuántas imágenes hay en la lista y el resultado de la última decodificación, incluido si se usó una ruta alternativa. No muestra rutas locales ni nombres de archivos.

El formato de imagen se identifica a partir del contenido del archivo. Se admiten PNG, JPEG (con orientación EXIF aplicada), WebP estático y el primer fotograma de los GIF. Se omiten SVG, HEIC, WebP animado y otros archivos no compatibles o ilegibles.

## Cómo se renderiza

La vista previa es texto en color. Cada carácter de medio bloque superior `▀` representa dos píxeles: el color de primer plano corresponde al de arriba y el color de fondo al de abajo. El motor de renderizado fija ambos colores con una secuencia de escape SGR cuando cambia el par. Una vista previa de 90×50 píxeles ocupa 90 columnas y 25 filas. Solo necesitas un terminal con colores SGR, una fuente que incluya `▀` (U+2580) y espacio suficiente.

| Modo de color | Aspecto de la vista previa |
| --- | --- |
| Color de 24 bits (`COLORTERM=truecolor`, iTerm2, Kitty, WezTerm, Ghostty, VS Code, Windows Terminal o `PI_TRUE_COLOR=1`) | colores cercanos a los del original |
| 256 colores (Apple Terminal, `screen`/`tmux` sin indicación de color de 24 bits, terminales no reconocidos o `PI_TRUE_COLOR=0`) | colores adaptados a la paleta de xterm, lo que puede producir bandas en los degradados |
| Sin color (`NO_COLOR` o `TERM=dumb`) | vistas previas desactivadas |

## Colores y transparencia

| Variable | Valor predeterminado | Valores |
| --- | --- | --- |
| `PI_IMG_PREVIEW_COLOR` | `auto` | `auto`, `truecolor`, `256` |
| `PI_IMG_PREVIEW_BACKGROUND` | `#1e1e1e` | `#RRGGBB` |

Si la detección automática no elige el modo adecuado, define `PI_IMG_PREVIEW_COLOR=truecolor` o `PI_IMG_PREVIEW_COLOR=256`. Ambos tienen prioridad sobre `PI_TRUE_COLOR` de Pi. Si la transparencia no se ve bien, usa el mismo fondo que en tu terminal. Para un fondo blanco, por ejemplo, usa `PI_IMG_PREVIEW_BACKGROUND='#ffffff'`. Definir `NO_COLOR` o `TERM=dumb` desactiva las vistas previas sea cual sea el modo de color.

## Límites y desarrollo

- Solo en la interfaz de terminal interactiva. La extensión comprueba el borrador cada 300 ms, a los que se suma el tiempo de decodificación. No consulta periódicamente el portapapeles ni vigila los archivos. Tampoco comprueba periódicamente el borrador en los modos de salida de texto, JSON o RPC.
- Archivos regulares de hasta 10 MiB y 16 millones de píxeles. Solo se ejecuta un worker de Photon WASM a la vez por sesión, con un límite de 5 segundos para la decodificación. Los archivos se abren en modo de solo lectura y se descartan si cambian durante el procesamiento. Estos límites son medidas de protección, no un entorno aislado de seguridad.
- Se guardan en cachés independientes ocho imágenes decodificadas y hasta 32 fallos de decodificación, según la ruta y los metadatos del archivo. La búsqueda se limita a 32 rutas candidatas y a borradores de hasta 65.536 unidades de código UTF-16.

```sh
npm run check
npm test
npm run demo
npm pack --dry-run --ignore-scripts
```

`npm run demo` crea imágenes de prueba en `.demo/` y muestra el widget con el mismo motor de renderizado, sin ejecutar Pi. Consulta la [guía de verificación](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/verification.md) y la [lista de comprobaciones manuales en el terminal](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/manual-testing.md) en el repositorio del código fuente.

[MIT](LICENSE). Para decodificar imágenes se usa [Photon](https://github.com/silvia-odwyer/photon), con licencia Apache-2.0. Las etiquetas se distribuyen con las utilidades de Pi para calcular el ancho en el terminal.
