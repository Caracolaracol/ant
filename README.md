<div align="center">

<img src="marca/ant-icono.svg" width="112" alt="Icono de Ant: la cara de una hormiga amarilla sobre fondo oscuro">

# Ant

**Un lugar simple y sin distracciones para escribir.**<br>
Notas en Markdown, guardadas como archivos de texto en tu computador.

[![Última versión](https://img.shields.io/github/v/release/Caracolaracol/ant?label=versi%C3%B3n&color=e5ea15&labelColor=1d1d20)](https://github.com/Caracolaracol/ant/releases/latest)
[![Plataformas](https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-1d1d20?logo=tauri&logoColor=e5ea15)](https://github.com/Caracolaracol/ant/releases/latest)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-e5ea15?labelColor=1d1d20)](LICENSE)

[**Descargar**](https://github.com/Caracolaracol/ant/releases/latest) ·
[Sitio](https://caracolaracol.github.io/ant/es/) ·
[Documentación](https://caracolaracol.github.io/ant/es/documentacion/) ·
[Novedades](https://caracolaracol.github.io/ant/es/novedades/)

<br>

<img src=".github/capturas/ventana.png" alt="Ant con una novela abierta: a la izquierda la cámara «Novela» con su calendario, sus fijados y sus capítulos; arriba, las notas abiertas en pestañas; al centro, un capítulo con títulos, diálogos y una lista de tareas" width="900">

</div>

---

Ant es una app de escritorio para tomar notas, pensada primero para quienes escriben (cuentos,
novelas, diarios) y después para cualquiera que tome notas o programe. Una ventana, el texto y una
barra lateral: nada más a la vista mientras escribes.

- **Tus notas son tuyas.** Son archivos `.md` normales en una carpeta de tu computador. Sin base
  de datos, sin cuentas, sin nube obligatoria: los abres con cualquier editor y los sincronizas
  como quieras.
- **Liviana y rápida.** Está hecha con [Tauri](https://tauri.app), que usa el navegador del sistema
  en vez de traer uno propio: pesa unos pocos MB y escribir sigue siendo fluido aunque tengas una
  novela entera en una sola nota.
- **Se adapta a lo que escribes.** Cada contexto de tu vida tiene su propio espacio, con su propio
  editor: letra de libro y comillas tipográficas para la novela, bloques de código que se cierran
  solos para el trabajo.

## Lo que trae

### 🐜 Un hormiguero con cámaras

Todas tus notas viven en un **hormiguero**: una carpeta de tu computador, nueva o una que ya
tengas (como tu bóveda de Obsidian). Dentro, cada **cámara** es una carpeta para un contexto: tus
notas personales, una novela, tu trabajo. La barra lateral muestra una cámara a la vez, con sus
propios fijados, su diario, su editor y hasta sus propios colores.

```text
Hormiguero/
├── Novela/                 ← una cámara
│   ├── Libro I/
│   │   ├── 01 - El hormiguero.md
│   │   └── 02 - La lluvia.md
│   └── personajes.md
├── Personal/
│   └── Daily/2026-12-02.md ← su diario
├── Bóveda/                 ← una cámara cifrada
└── .ant/                   ← fijados y opciones de cada cámara
```

### ✍️ Para escribir

- **Vista del Markdown**: los títulos sin `#`, las negritas sin `**`, los enlaces con solo su texto,
  viñetas, separadores, imágenes y casillas de tareas que se marcan con un clic. En la línea del
  cursor las marcas vuelven a verse para editarlas.
- **Modo escritor**: comillas tipográficas (“ ” o « » según el idioma), raya de diálogo, puntos
  suspensivos y flechas mientras escribes, con letra de libro y corrector ortográfico. Backspace
  justo después deshace el cambio.
- **Guardado automático**, un momento después de que dejas de escribir. Si la nota cambia en otra
  app, Ant muestra el texto nuevo y nunca pisa tus cambios.
- **Imágenes**: arrástralas o pégalas y se ven bajo su línea, con un enlace de Markdown normal.
- **Notas en pestañas** (opcional), para tener varias abiertas a la vez.
- **Diario** con calendario: una nota por día, por cámara o para todo el hormiguero.

### 📚 De notas a libro

**Compilar y exportar** (<kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>E</kbd>) une las notas de una carpeta como
capítulos de un libro y lo exporta a **Word** o **PDF**, sin programas externos: en formato de
**manuscrito estándar** (el que piden editoriales y concursos) o de **libro** (A5, justificado).
Ant recuerda las opciones de cada carpeta.

### 🔒 Cámaras cifradas

Una cámara puede protegerse con contraseña, por ejemplo para guardar tus contraseñas. Cada nota e
imagen se guarda cifrada en el disco con el formato estándar [age](https://age-encryption.org), así
que nadie que use tu computador o entre a tu nube puede leerlas. Si olvidas la contraseña, no hay
forma de recuperarla: Ant lo avisa bien claro antes de cifrar.

### 🎨 A tu gusto

<table>
  <tr>
    <td width="50%"><img src=".github/capturas/ajustes-editor.png" alt="Ajustes → Editor: la cámara Novela dibujada como una cámara cavada en la tierra, con sus presets y sus opciones en pestañas"></td>
    <td width="50%"><img src=".github/capturas/ajustes-apariencia.png" alt="Ajustes → Apariencia: una Ant en miniatura que muestra los colores, los temas y el fondo"></td>
  </tr>
  <tr>
    <td><b>Editor por cámara.</b> Tres presets (Escritor, Programador, Simple) para empezar, y cada opción se cambia por separado.</td>
    <td><b>Apariencia.</b> Temas, un fondo sólido o en degradado, letras y tamaños, para todo el hormiguero o cámara por cámara.</td>
  </tr>
</table>

Además: fijados con iconos arriba de la barra lateral, menú de clic derecho propio, buscar y
reemplazar, atajos de teclado que puedes cambiar, y la interfaz en **inglés** o **español**.

## Descargar

Baja la última versión desde [**Releases**](https://github.com/Caracolaracol/ant/releases/latest):

| Sistema | Archivo |
|---|---|
| **macOS** (Apple Silicon e Intel) | `Ant_x.y.z_universal.dmg`: ábrelo y arrastra Ant a Aplicaciones |
| **Windows** | `Ant_x.y.z_x64-setup.exe` o `.msi` |
| **Linux** | `.AppImage`, `.deb` (Debian, Ubuntu) o `.rpm` (Fedora) |

> [!NOTE]
> Ant no está firmada por Apple ni por Microsoft, así que la primera vez el sistema avisa.
> **macOS**: intenta abrirla y luego ve a Ajustes del Sistema → Privacidad y seguridad → Abrir
> igualmente. **Windows**: Más información → Ejecutar de todas formas.

Lo que trae cada versión está en las [**Novedades**](https://caracolaracol.github.io/ant/es/novedades/),
en palabras sencillas, y con todo el detalle técnico en el [CHANGELOG](CHANGELOG.md).

## Atajos

Son los de por defecto: se cambian en Ajustes → Atajos. En Windows y Linux, <kbd>Ctrl</kbd> en
lugar de <kbd>⌘</kbd>.

| Atajo | Acción | | Atajo | Acción |
|---|---|---|---|---|
| <kbd>⌘</kbd> <kbd>N</kbd> | Nota nueva | | <kbd>⌘</kbd> <kbd>\\</kbd> | Mostrar u ocultar la barra lateral |
| <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>N</kbd> | Cámara nueva | | <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>]</kbd> / <kbd>[</kbd> | Nota siguiente / anterior |
| <kbd>⌘</kbd> <kbd>O</kbd> | Abrir una nota | | <kbd>⌘</kbd> <kbd>W</kbd> | Cerrar la pestaña (con notas en pestañas) |
| <kbd>⌘</kbd> <kbd>S</kbd> | Guardar ahora | | <kbd>⌘</kbd> <kbd>F</kbd> | Buscar y reemplazar |
| <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>S</kbd> | Guardar como | | <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>E</kbd> | Compilar y exportar |
| <kbd>⌘</kbd> <kbd>,</kbd> | Ajustes | | <kbd>⌘</kbd> <kbd>Z</kbd> / <kbd>⇧</kbd> <kbd>Z</kbd> | Deshacer / rehacer |

## Desarrollo

Necesitas [Rust](https://www.rust-lang.org/tools/install) estable, Node.js 22 o superior y
[pnpm](https://pnpm.io/installation).

```sh
git clone https://github.com/Caracolaracol/ant.git
cd ant
pnpm install
pnpm tauri dev      # abre la app con recarga en caliente
```

| Comando | Qué hace |
|---|---|
| `pnpm build` | Revisa los tipos y compila solo la interfaz (rápido para verificar cambios) |
| `pnpm test` | Pruebas de la lógica de la interfaz (`prueba/automaticas/`) |
| `cd src-tauri && cargo test` | Pruebas del lado Rust |
| `pnpm tauri build` | Genera los instaladores en `src-tauri/target/release/bundle/` |
| `cd website && npm run dev` | El sitio (Astro), con su propio `package-lock.json` |

### Cómo está hecha

| Parte | Con qué | Dónde |
|---|---|---|
| Ventana, disco, menús y cifrado | [Tauri 2](https://tauri.app) (Rust) | `src-tauri/` |
| Interfaz | React 19 + TypeScript + Vite | `src/` |
| Editor | [CodeMirror 6](https://codemirror.net) | `src/editor/` |
| Sitio y documentación | [Astro](https://astro.build), en GitHub Pages | `website/` |
| Icono | SVG plano | `marca/` |

[`AGENTS.md`](AGENTS.md) describe cada archivo y las convenciones del proyecto: nombres
descriptivos en español, un comentario al inicio de cada archivo y función, y los cambios visibles
anotados en el CHANGELOG (en inglés, con su versión sencilla para el sitio).

Para publicar una versión se sube el número en `package.json`, `src-tauri/tauri.conf.json` y
`src-tauri/Cargo.toml`, se pasa lo de «Unreleased» a su sección del CHANGELOG y se empuja la
etiqueta `vX.Y.Z`: GitHub Actions compila para macOS, Windows y Linux y publica la versión.

## Agradecimientos

La idea de una ventana, el texto y una barra lateral viene de
[Left](https://github.com/hundredrabbits/Left), de [Hundred Rabbits](https://100r.co). Ant está
escrita desde cero y no comparte código con Left. Los iconos son de [Lucide](https://lucide.dev) y
el cifrado usa el formato [age](https://age-encryption.org).

## Licencia

[MIT](LICENSE) © 2026 Agustín Rojas
