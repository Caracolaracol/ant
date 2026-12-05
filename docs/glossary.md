# Glossary: from Spanish to English code

**Status: approved (2026-12-04), move in progress.** Ant's code was written in Spanish. This
glossary fixes the English words the code uses, so that the move is consistent and so that new
code uses the same words afterwards.

## Principles

1. **The code speaks like the interface.** The English interface already names things (anthill,
   chamber, Entrance, Pinned, Diary, Tasks…): the code uses the same words, so a text on screen
   and its code are easy to match.
2. **The conventions stay, translated.** Descriptive names even if long, no abbreviations, booleans
   read as questions (`isOpen`, `hasFile`, `canEdit`), functions start with a verb
   (`saveNoteToDiskNow`). The Spanish connectors disappear naturally: `rutaDeLaNota` → `notePath`,
   `carpetaDeLaCamaraAbierta` → `openChamberFolder`.
3. **What is saved on disk does not change** (see [What keeps its name](#what-keeps-its-name)).
   Only names inside the code change; files written by any version of Ant keep working with any
   other version.
4. **Comments, `AGENTS.md`, `CONTRIBUTING.md` and test names** move to English too. Interface texts
   stay in both languages, as today.

## Core concepts

| Spanish (code today) | English (code) | Interface (EN) | Notes |
|---|---|---|---|
| hormiguero | `anthill` | Anthill | The folder with every note (an Obsidian vault). |
| cámara | `chamber` | Chamber | A top-level folder of the anthill. |
| cámara abierta | `openChamber` | | The one shown in the sidebar. |
| cavar (una cámara, el hormiguero) | `dig` | Dig | `digChamber`, `digAnthill`. |
| Entrada (`CAMARA_DE_ENTRADA = "."`) | `entrance` (`ENTRANCE_CHAMBER`) | Entrance | Loose notes at the root, like the interface. |
| Queen's chamber | `queensChamber` | Queen's chamber | Already English. |
| nota | `note` | Note | |
| nota abierta / notas abiertas | `openNote` / `openNotes` | | |
| nota visible | `visibleNote` | | The one in the editor. |
| nota suelta | `looseNote` | | A note at the root of a folder. |
| pestaña (de notas) | `tab` | Tab | `notes_in_tabs` stays on disk as `notas_en_pestanas`. |
| árbol (de carpetas) / entrada del árbol | `tree` / `TreeEntry` | | `TreeEntry` is unrelated to the Entrance. |
| título (`#`, `##` de una nota) | `heading` | Heading | Markdown headings. |
| título (de una ventana, un libro) | `title` | Title | Keep the two apart. |
| fijado / fijados / fijar | `pinned` / `pinnedItems` / `pin` | Pinned / Pin | A pinned folder, note or chapter. |
| clave de un fijado | `pinKey` | | `path` or `path#heading`. |
| capítulo | `chapter` | Chapter | A heading pinned or compiled. |
| diario / modo diario | `diary` / `diaryMode` | Diary | The feature. |
| nota del día / nota diaria | `dailyNote` | Daily notes | |
| carpeta `Daily` | `dailyFolder` | | Folder name `Daily` doesn't change. |
| calendario | `calendar` | Calendar | |
| barra lateral (el «panel») | `sidebar` | Sidebar | |
| barra de estado | `statusBar` | Status bar | |
| selector de cámaras | `chamberSelector` | | |
| hueco cavado (`HuecoCavado`) | `DugHollow` | | The dug-looking box. |
| ajustes | `settings` | Settings | |
| opciones del editor | `editorOptions` | | |
| preset (escritor, programador, simple) | `preset` (`writer`, `programmer`, `simple`) | Writer, Programmer, Simple | Not saved: derived from the options. |
| modo escritor | `writerMode` | | |
| apariencia | `appearance` | Look | |
| tema | `theme` | Theme | |
| tipografía | `typography` | Typography | |
| letra / fuente | `font` | Font | |
| bienvenida | `welcome` | Welcome | |
| compilar y exportar | `compile` / `export` | Compile and export | `compileBook`, `exportToPdf`. |
| maquetador / maquetar | `typesetter` / `typeset` | | The PDF layout. |
| libro / párrafo / escena | `book` / `paragraph` / `scene` | | |
| cámara cifrada / cifrar | `encryptedChamber` / `encrypt` | Encrypt | |
| bloquear / desbloquear | `lock` / `unlock` | Lock / Unlock | |
| llave (de cifrado) | `encryptionKey` | | Never just `key`: it clashes with keyboard keys and map keys. |
| contraseña | `password` | Password | |
| carpetas ignoradas / ocultas | `hiddenFolders` | Not a chamber | Saved as `carpetas_ignoradas`. |
| imagen / imágenes | `image` / `images` | | Folder `Images/` doesn't change. |

## Tasks (`src/tareas/` → `src/tasks/`)

Tuxedo's own words are used where they exist.

| Spanish | English | | Spanish | English |
|---|---|---|---|---|
| tarea / tareas | `task` / `tasks` | | lista de tareas | `taskList` |
| hecha / completar | `done` / `complete` | | archivar / archivadas | `archive` / `archived` |
| prioridad | `priority` | | vence / vencimiento | `due` / `dueDate` |
| umbral (`t:`) | `threshold` | | recurrencia (`rec:`) | `recurrence` |
| proyecto (`+`) | `project` | | contexto (`@`) | `context` |
| persona (`::`) | `persona` | | etiqueta | `tag` |
| subtarea / familia / sangría | `subtask` / `family` / `indent` | | borrador | `draft` |
| casilla (`- [ ]`) | `checkbox` | | tareas de las notas | `noteTasks` |
| búsqueda guardada | `savedSearch` | | filtro / orden | `filter` / `sort` |
| lenguaje natural | `naturalLanguage` | | almacén | `store` |

## Everyday words

| Spanish | English | | Spanish | English |
|---|---|---|---|---|
| carpeta | `folder` | | ruta | `path` |
| archivo | `file` | | disco | `disk` |
| texto | `text` | | línea | `line` |
| nombre | `name` | | datos | `data` |
| opciones / opción | `options` / `option` | | valor | `value` |
| cambiar | `change` / `set` | | elegir / elegido | `choose` / `chosen` |
| abrir / cerrar | `open` / `close` | | mostrar / ocultar | `show` / `hide` |
| guardar | `save` | | leer / releer | `read` / `reread` |
| escribir | `write` | | crear | `create` |
| borrar / quitar / agregar | `delete` / `remove` / `add` | | renombrar / mover | `rename` / `move` |
| buscar / reemplazar | `search` / `replace` | | deshacer | `undo` |
| ventanita (diálogo propio) | `dialog` | | globo de ayuda | `tooltip` |
| menú contextual | `contextMenu` | | botón / fila / campo | `button` / `row` / `field` |
| atajo (de teclado) | `shortcut` | | tecla | `key` |
| textos de la interfaz | `uiText` | | idioma | `language` |
| conteo / palabras / caracteres | `count` / `words` / `characters` | | posición / índice | `position` / `index` |
| ancho / alto | `width` / `height` | | fondo / tenue / acento | `background` / `muted` / `accent` |
| evento | `event` | | error / mensaje | `error` / `message` |
| ahora (sufijo: `guardarYaAhora`) | `Now` | | pausa antes de… | `delayBefore…` |
| hormiga / túnel / nido | `ant` / `tunnel` / `nest` | | prueba | `test` |

## Files and folders

| Today | After |
|---|---|
| `src/barraLateral/` | `src/sidebar/` |
| `src/hormigueros/` | `src/anthill/` |
| `src/notasAbiertas/` | `src/openNotes/` |
| `src/ajustes/` (+ `src/ajustes.ts`) | `src/settings/` (+ `src/settings.ts`) |
| `src/bienvenida/` | `src/welcome/` |
| `src/compilar/` | `src/compile/` |
| `src/tareas/` | `src/tasks/` |
| `src/editor/` | `src/editor/` (files inside renamed: `escritor.ts` → `writer.ts`, `programador.ts` → `programmer.ts`, `vistaDelMarkdown.ts` → `markdownView.ts`, `imagenes.ts` → `images.ts`…) |
| `src/idioma.tsx` | `src/language.tsx` |
| `src/BarraDeEstado.tsx`, `GloboDeAyuda.tsx`, `MenuContextual.tsx`, `HuecoCavado.tsx`, `Icono.tsx` | `StatusBar.tsx`, `Tooltip.tsx`, `ContextMenu.tsx`, `DugHollow.tsx`, `Icon.tsx` |
| `src/atajos.ts`, `colores.ts`, `apariencia.ts`, `diario.ts`, `iconos.ts` | `shortcuts.ts`, `colors.ts`, `appearance.ts`, `diary.ts`, `icons.ts` |
| `src/arbolDeCarpetas.ts`, `archivosDeNotas.ts`, `conteoDelTexto.ts`, `titulosDeLaNota.ts` | `folderTree.ts`, `noteFiles.ts`, `textCount.ts`, `noteHeadings.ts` |
| `prueba/` (pages) and `prueba/automaticas/*.prueba.ts` | `test/` (pages) and `test/unit/*.test.ts` |
| `src-tauri/src/ajustes.rs`, `carpeta.rs`, `camaras_cifradas.rs`, `datos_del_hormiguero.rs`, `diario.rs`, `imagenes.rs`, `tareas_en_las_notas.rs` | `settings.rs`, `folders.rs`, `encrypted_chambers.rs`, `anthill_data.rs`, `diary.rs`, `images.rs`, `note_checkboxes.rs` |
| Website: `website/src/lib/*.ts`, components | Same rule: `cavar.ts` → `dig.ts`, `hormiguero.ts` → `anthill.ts`, `Portada.astro` → `Home.astro`… Pages keep their Spanish file names, which are public URLs. |

Tauri commands (`guardar_nota_en_el_disco` → `save_note_to_disk`), Rust events
(`antes-de-salir` → `before-quit`) and CSS classes (`.barra-cabecera` → `.sidebar-header`) are
internal: the interface and Rust always ship together, so they are renamed like the rest.

## What keeps its name

Anything written to disk keeps its Spanish name, because `.ant/` travels with the anthill between
computers that may run different versions of Ant, and an older version would not understand new
names (it would lose pins, options or settings). In Rust these fields get
`#[serde(rename = "…")]`; in TypeScript, the types that mirror these files keep their field names
and say so in a comment.

- **File and folder names:** `ajustes.json` (app config folder), `.ant/`, `.ant/camaras/<name>.json`,
  `.ant/camaras/.entrada.json`, `.ant/hormiguero.json`, `.ant-llave.age`, `Daily/`, `Tasks/`,
  `Images/`, `todo.txt`, `done.txt`, `Queen's chamber`.
- **Fields of `ajustes.json`:** `hormiguero`, `camara_abierta`, `ultima_nota_abierta`, `idioma`,
  `modo_diario`, `diario_para_todo_el_hormiguero`, `tareas_para_todo_el_hormiguero`,
  `colores_elegidos`, `fondo_propio`, `colores_fijos`, `tipografia`, `apariencia_por_camara`,
  `ancho_de_la_barra_lateral`, `ancho_del_texto`, `notas_en_pestanas`, `atajos_de_teclado`,
  `nombre_del_autor` and the older ones kept for migration.
- **Fields of `.ant/` files:** `fijados`, `iconos_de_fijados`, `opciones_de_compilacion_por_carpeta`,
  `opciones_del_editor`, `modo_diario`, `modo_tareas`, `opciones_de_tareas`, `apariencia`,
  `carpetas_ignoradas`, and the fields inside each of those objects.
- **Values saved inside those fields:** the color names in `colores_elegidos` (`fondo`, `texto`,
  `tenue`, `acento`…), the action ids of `atajos_de_teclado` (`mostrar_tareas`…), the editor
  option names, theme ids, typography parts and task options. The CSS variables do become
  English (`--fondo` → `--background`): a small table maps each saved color name to its variable.

Renaming any of these later needs a migration that reads the old name (`#[serde(alias = "…")]`)
and a plan for older versions; it is not part of this move.

## Status of the move

- **Done:** files and folders; TypeScript and Rust identifiers; command names and parameters,
  events, error codes and encryption states shared by both sides; internal string values; CSS
  classes and variables; every comment; test names and messages; `AGENTS.md` and
  `CONTRIBUTING.md`. The rename commits are listed in `.git-blame-ignore-revs`.
- **Still in Spanish, on purpose:** everything in «What keeps its name» (in Rust, the fields of
  `Settings`, `WriterModeOptions`, `ChamberData` and `AnthillData` carry
  `#[serde(rename = "…")]`, and a test checks the names on disk; `CSS_VARIABLE_OF_COLOR` maps
  the saved color names to the CSS variables; `TAG_CLASS` maps the tag kinds, which are keys of
  the saved task options, to their CSS classes); the word tables of the natural-language parser
  (they are Spanish words); the URL switches of the test pages (`?tareas`, `?ajustes=apariencia`);
  the settings area ids (`apariencia`, `atajos`), which those switches use; the comments of the
  `@codemirror/view` patch in `patches/`.
- **Website:** done too (code, CSS, comments, the WebGL shader); its public URLs and anchors stay as they were (`/ant/es/novedades/`, `#instalar`).
