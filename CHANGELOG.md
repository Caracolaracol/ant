# Changelog

All notable changes to Ant are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

To publish a new version: bump the version in `package.json`, `src-tauri/tauri.conf.json` and
`src-tauri/Cargo.toml`, add its section here and push the `vX.Y.Z` tag. The
`.github/workflows/release.yml` workflow builds for macOS, Windows and Linux and publishes the
release with that section as its notes, so this file is always written in English.

Each version also has a `<!-- web … -->` block, hidden on GitHub and left out of the release
notes: the same news in plain words, in English (`en:`) and Spanish (`es:`), one pair per item,
for the "What's new" page of the website (`website/src/lib/novedades.ts`).

## [Unreleased]

### Added

- Settings → Editor → Tasks now has an Off option that hides task lists in every chamber without removing their files or settings. New installations start with tasks off.

### Changed

- Ant's current source is now licensed under GPLv3 only. Releases through v0.5.5 remain under MIT.
- Task priorities A, B, and C are now red, amber, and blue across light and dark themes.

### Fixed

- Existing tasks open in Normal mode when edited with the mouse or `e`. Normal mode blocks typing, pasting and native deletion; press `i` to write, including the letter `o` without adding a subtask.

## [0.5.5] - 2026-12-04

<!-- web
en: When you create your anthill you can fill it with an example: three chambers with notes, pinned items, a diary and a task list, to see how everything works.
es: Al crear tu hormiguero puedes llenarlo con un ejemplo: tres cámaras con notas, fijados, un diario y una lista de tareas, para ver cómo funciona todo.

en: Ant now credits Tuxedo, the app its task list is based on, and includes its license.
es: Ant ahora da crédito a Tuxedo, la app en la que se basa su lista de tareas, e incluye su licencia.
-->

### Added

- An example anthill: when you create a new anthill in the welcome screens, tick "Fill it with an example" to get three chambers to look around (notes with a diary, pinned notes and folders; a novel with chapters; work projects with a task list). Nothing is written in a folder you already have.
- `THIRD_PARTY_LICENSES.md` with the MIT license of [Tuxedo](https://github.com/webstonehq/tuxedo) (Webstone Technologies Inc), whose code the task list partly ports, also included inside the app. The README credits it next to Tuxedo Task.

## [0.5.4] - 2026-12-04

<!-- web
en: Ant now has a task list, made after Tuxedo Task and using the same todo.txt file, with the same keyboard shortcuts. Turn it on per chamber or for the whole anthill in Settings → Editor → Tasks, and open it with the button next to the chamber selector or ⌘T.
es: Ant ahora tiene una lista de tareas, hecha a partir de Tuxedo Task y con el mismo archivo todo.txt y los mismos atajos. Actívala por cámara o para todo el hormiguero en Ajustes → Editor → Tareas, y ábrela con el botón junto al selector de cámaras o ⌘T.

en: The task list can also gather the checkboxes you write in your notes, and ticking one there ticks it in the note.
es: La lista de tareas también puede juntar las casillas que escribes en tus notas, y al marcar una ahí se marca en la nota.

en: A gear button next to the chamber selector opens Settings.
es: Un botón con un engranaje junto al selector de cámaras abre los Ajustes.

en: Notes in the sidebar line up with the names of the folders beside them.
es: Las notas de la barra lateral quedan alineadas con los nombres de las carpetas de su mismo nivel.
-->

### Added

- A task list, built after [Tuxedo Task](https://github.com/Caracolaracol/tuxedo-task) and stored in the same `todo.txt` format (archived tasks go to `done.txt`), so either app can open it. In Settings → Editor → Tasks choose one list per chamber (each chamber turns it on; its `todo.txt` goes in a `Tasks` folder inside the chamber, hidden from the sidebar) or one list for the whole anthill (shown in every chamber, kept in `Queen's chamber/Tasks`). The folders are created when the list is turned on (an existing `Tasks` folder and its files are used as they are) and are never deleted when it is turned off. The Tasks button next to the chamber selector (or ⌘T / Ctrl+T) shows it where the text is, across the whole width.
  - Priorities, creation and due dates, `+projects`, `@contexts`, `::persona` assignments, recurrence (`rec:`, strict with `+`) that creates the next one on completion, and threshold dates (`t:`) that hide a task until its day.
  - Subtasks with two spaces of indentation: a task and its subtasks are completed, deleted, indented and edited together.
  - Three panels: filters with counts and saved searches, the list (sorted by priority, due date with Overdue / Today / This week groups, file order or project) and the details of the chosen task with its raw line and actions. An Archive view restores or permanently deletes archived tasks.
  - Tuxedo's keyboard: `j`/`k`, `gg`/`G`, `n`, `e`/`i`, `x`, `dd`, `p`, `r`, `+`, `c`, `m`, `>`/`<`, `yy`/`yb`, `u`, `/`, `fp`/`fc`/`fm`/`ff`/`fs`, `S`, `v` and space, `a`/`A`, `H`/`F`, `[`/`]`, `D`, `L`, `o`/`O`, `:` (command palette), `?` (help) and `q`.
  - The task editor has Insert and Normal modes like Tuxedo's, suggestions for `+`, `@` and `::`, a `/` menu for due date, recurrence, threshold, priority, project and context, and understands plain words in English and Spanish ("pay rent every month on the 5th, show 3 days before, project home").
  - `O` creates a note for the task in the chamber's `Tasks/` folder and links it with `note:`; `o` opens it in the editor.
  - Changes are saved at once; if the file changed in another app, Ant shows the new one instead of overwriting it. In an encrypted chamber the task files are encrypted too.
  - Optionally, the list also gathers the tasks you write in your notes as checkboxes (`- [ ]`), from the chamber or the whole anthill, with the note's name. Ticking one in the list ticks it in the note, and `o` opens the note on that line.
- A gear button next to the chamber selector opens Settings.

### Changed

- Notes in the sidebar tree are indented by the width of the folder arrow, so they line up with the names of the folders at their level instead of with the arrows.

## [0.5.3] - 2026-12-02

<!-- web
en: You can keep several notes open at once, as tabs at the top of the window. Turn it on in Settings → Editor.
es: Puedes tener varias notas abiertas a la vez, como pestañas arriba de la ventana. Actívalo en Ajustes → Editor.

en: The calendar is cleaner: the daily note you open is simply its marked day.
es: El calendario queda más limpio: la nota del día que abres se ve solo como su día marcado.

en: The editor settings use the whole width, with less empty space on the sides.
es: Los ajustes del editor aprovechan todo el ancho, con menos espacio vacío a los lados.
-->

### Added

- Notes in tabs (Settings → Editor → On this computer): when it is on, opening a note keeps the others open as tabs in the strip at the top of the window, so the text does not move. Each tab has an × to close it, ⌘W (Ctrl+W) closes the one you see, and the open notes are highlighted in the sidebar.

### Changed

- The open daily note is no longer listed under the calendar: its day is already marked there.
- Settings → Editor no longer wastes space on the sides: the chamber you configure spans the panel and its options line up with the title.

## [0.5.2] - 2026-12-02

<!-- web
en: Task checkboxes appear as soon as you type “- [ ]”, and you can tick them right away.
es: Las casillas de tareas aparecen apenas escribes «- [ ]», y puedes marcarlas de inmediato.

en: Checkboxes are bigger, easier to click and lined up with the text.
es: Las casillas son más grandes, más fáciles de marcar y quedan alineadas con el texto.
-->

### Fixed

- Task checkboxes (`- [ ]`) now appear as soon as you type them, also on the line where the cursor is, and can be checked right there; `- [ ]` only shows again when the cursor touches it. Chambers whose editor options were saved before checkboxes existed now get them on (they can still be turned off in Settings → Editor).
- Task checkboxes are bigger and easier to click, sized with the text so they line up with it at any font and size, and task lines are a little taller.

## [0.5.1] - 2026-12-01

<!-- web
en: A note’s headings stay folded in the sidebar; a small arrow next to its name shows them.
es: Los títulos de una nota quedan plegados en la barra lateral; una flechita junto a su nombre los muestra.

en: The chamber selector looks tidier.
es: El selector de cámaras se ve más ordenado.
-->

### Changed

- **Headings fold away**: opening a note no longer unfolds its headings in the sidebar. The open
  note has a small arrow at the end of its name that shows or hides them.
- The chamber selector in the sidebar has less padding, so its dug shape looks tidier.

## [0.5.0] - 2026-12-01

<!-- web
en: Give each chamber its own colors, background and fonts.
es: Dale a cada cámara sus propios colores, fondo y letras.

en: Choose the font and size of the text, the headings, the sidebar and the status bar.
es: Elige la letra y el tamaño del texto, los títulos, la barra lateral y la barra de estado.

en: Hide folders that are not chambers, like attachments or templates.
es: Oculta las carpetas que no son cámaras, como adjuntos o plantillas.

en: Appearance settings are clearer, with a tiny Ant that previews your choices.
es: Los ajustes de apariencia son más claros, con una Ant en miniatura que muestra lo que eliges.

en: Set the width of the text by dragging a line, and watch your note change as you drag.
es: Ajusta el ancho del texto arrastrando una línea y mira cómo cambia tu nota mientras arrastras.

en: Settings are more compact, and the sidebar text is a little larger.
es: Los ajustes son más compactos y el texto de la barra lateral, un poco más grande.
-->

### Added

- **Each chamber with its own look**: in Settings → Appearance, turn on "Each chamber with its own
  look", pick a chamber and give it its own colors, background and fonts. It is saved with its
  notes, and chambers without one use the look of the whole anthill.
- **Typography**: choose the font and size of the editor, the headings, the sidebar and the status
  bar (system fonts: monospaced, sans, rounded, book serif, typewriter).

- **Hide folders that are not chambers**: every folder in your anthill is still a chamber, even one
  you create outside Ant, but in Settings → General you can hide one with the crossed-out eye
  (attachments, templates…). It stays on disk, Ant stops offering it anywhere, and it comes back
  from "Hidden folders". The list travels with your notes, in `.ant/hormiguero.json`.

### Changed

- **Settings → Appearance, redesigned**: a small Ant previews the look as you change it. The
  background is either a solid color (one picker for the window and one for the bars) or a
  gradient from the color wheel, never both. Text colors say "auto" while they follow the
  background to stay readable; change one by hand and it stays fixed until you set it back to auto.
- **Text width is a line you drag**: it shows the width in pixels and the text behind Settings
  changes while you drag, with guides at the edges of the column. Its right end is the full width,
  and "Automatic" goes back to the width based on the font.
- **Settings → Editor shows the chamber as a chamber**: the chamber you are setting up is drawn as
  a dug chamber of the anthill, like on the website, with its name in large type and everything
  that belongs to it inside. What belongs to this computer (the text width) sits outside it.
- **The chamber selector in the sidebar is a chamber** too, dug like the ones on the website, with
  rougher edges.
- **Settings is more compact**, with the layout of the design: at most 920 × 680 px.
- The sidebar text is a little larger, and so are the pinned items.

## [0.4.3] - 2026-11-30

<!-- web
en: Change the editor of any chamber without opening it. Its options are grouped in tabs, with a search box.
es: Cambia el editor de cualquier cámara sin abrirla. Sus opciones van en pestañas, con un buscador.
-->

### Changed

- **Settings → Editor, redesigned**: it starts with the chamber you are setting up, the open one
  by default, and you can pick any other chamber to change its editor and diary without opening
  it. Presets are a row of chips, and the options are grouped in tabs (Diary, Writing, Page,
  Markdown, Code) that show how many are on, with a switch and an example on each row. A search
  box finds an option across all tabs.

## [0.4.2] - 2026-11-30

<!-- web
en: One diary for your whole anthill, with the calendar always at hand.
es: Un solo diario para todo tu hormiguero, con el calendario siempre a mano.

en: Paint the background with any color, or a gradient of up to three. The text adjusts so it stays easy to read.
es: Pinta el fondo con cualquier color o un degradado de hasta tres. El texto se ajusta para que se siga leyendo bien.
-->

### Added

- **One diary for the whole anthill**: in Settings → Editor → Diary, choose between one diary per
  chamber (each chamber turns it on or off) or one diary for the whole anthill. With the latter,
  the calendar is always in the sidebar, in every chamber, and daily notes go in a `Daily` folder
  at the root of the anthill, apart from the chambers (it is not listed as a chamber).
- **Your background**: a color wheel in Settings → Appearance. Pick a color and its lightness, or
  add up to three colors for a gradient and turn its direction. Text, titles, dimmed text, the
  accent and code colors adjust on their own so they stay readable on it, and you can still
  change each one below.

## [0.4.1] - 2026-11-29

<!-- web
en: Each chamber decides whether it keeps a diary. Without one, the calendar folds away smoothly.
es: Cada cámara decide si lleva diario. Sin él, el calendario se pliega suavemente.

en: Clicking a day in the calendar opens its note again.
es: Hacer clic en un día del calendario vuelve a abrir su nota.
-->

### Changed

- **Diary mode is per chamber**: turn it on for the open chamber in Settings → Editor (the
  separate Diary area is gone). Switching to a chamber without it folds the calendar away with a
  smooth animation, and the rest of the sidebar slides up. Chambers that never chose keep the
  previous global setting.

### Fixed

- Clicking a day in the daily-notes calendar no longer fails with "missing required key
  carpetaDelHormiguero"; the daily note opens (or is created) in the open chamber.

## [0.4.0] - 2026-11-26

<!-- web
en: Rename a chamber without losing its notes or its pins.
es: Renombra una cámara sin perder sus notas ni sus fijados.

en: Drag or paste images into your notes: they show right below their line.
es: Arrastra o pega imágenes en tus notas: se ven justo debajo de su línea.

en: Change any keyboard shortcut in Settings.
es: Cambia cualquier atajo de teclado en los Ajustes.

en: Each chamber has its own editor: for writers, for programmers, simple, or your own mix.
es: Cada cámara tiene su propio editor: para escritores, para programadores, simple o a tu medida.

en: Notes look the way they will end up: headings, bold, links, lists and tasks without their marks.
es: Las notas se ven como quedarán: títulos, negritas, enlaces, listas y tareas sin sus marcas.

en: Choose how wide the text is.
es: Elige qué tan ancho es el texto.
-->

### Added

- **Rename chambers**: use the pencil next to a chamber in Settings → General. Its notes, pins,
  and options move with it. Encrypted chambers must be unlocked again after renaming.
- **Text width**: choose an automatic width, a fixed maximum width, or the full editor width in
  Settings → Editor → Page. The preference applies to all chambers on this computer.
- **Images in notes**: drag images onto a note or paste them (a screenshot, a copied image), and
  they show up right below their line. Images from outside the anthill are copied to an `Images`
  folder next to the note; one that is already in the anthill is linked where it is. The note
  keeps a plain Markdown link (`![](Images/photo.png)`). Obsidian-style `![[photo.png]]` embeds
  show too. Dropping a note file on the window opens it.
- **Shortcuts in Settings**: a new Shortcuts area lists every action with its shortcut. Click one
  and press the new keys to change it; Ant warns when the keys are already taken by another action,
  the editor or the system, and each change can go back to the default. The editor's fixed
  shortcuts are listed too.

### Changed

- **Settings** grows with the app window, and its larger checkboxes use an ant antenna instead of
  a checkmark.
- **Editor settings per chamber**: each chamber has its own editor settings (Settings → Editor).
  Three quick presets (**Writer**, **Programmer**, **Simple**) check a set of options at once, and
  every option can then be changed on its own, so a chamber can be a writer's and a programmer's
  at the same time. New code options: type ``` and Enter and the code block closes itself,
  brackets close themselves, the matching bracket is highlighted, and code blocks stand out.
- **Markdown view** (part of the Writer preset, each piece with its own checkbox): text looks the
  way it ends up, without its marks. Headings without `#`; bold, italic and strikethrough without
  `**`, `*` or `~~`; inline code without backticks; links showing only their text; quotes with a
  line; bullets in lists; checkboxes in tasks that you click to check; `---` as a line; and images.
  On the line where the cursor is, the marks show again so you can edit them. Bold text is also a
  bit brighter, so it stands out in the book font.
- **One chamber at a time**: switching chambers saves the current note and clears it from the
  editor. The sidebar shows only the active chamber, with no Open section or close buttons.
- **No empty note out of nowhere**: Ant opens the last note you had open. With no note open, the
  editor shows an invitation to start one at the root of the active chamber.

## [0.3.0] - 2026-11-21

<!-- web
en: A short welcome the first time you open Ant.
es: Una bienvenida corta la primera vez que abres Ant.

en: Your notes live in an anthill, a folder on your computer, split into chambers: one for each part of your life.
es: Tus notas viven en un hormiguero, una carpeta de tu computador, dividido en cámaras: una para cada parte de tu vida.

en: Lock a chamber with a password to keep private things, like your passwords.
es: Protege una cámara con contraseña para guardar cosas privadas, como tus contraseñas.

en: Pin what you use most, as icons at the top of the sidebar.
es: Fija lo que más usas, como iconos arriba de la barra lateral.

en: Ant saves on its own, a moment after you stop typing.
es: Ant guarda sola, un momento después de que dejas de escribir.

en: Right-click to create notes and folders where you need them.
es: Clic derecho para crear notas y carpetas donde las necesites.

en: If a note changes in another app, Ant shows the new text and never overwrites your changes.
es: Si una nota cambia en otra app, Ant muestra el texto nuevo y nunca pisa tus cambios.
-->

### Added

- **Welcome**: the first time you open Ant, a short tour in the style of the website, chamber by
  chamber along a tunnel, that ends by choosing your anthill and digging your first chamber. It
  can be seen again from Ant → Welcome to Ant….
- **Anthill and chambers**: all your notes live in one anthill, a folder on your computer (a new
  one, or one you already have, like an Obsidian vault). Inside it, each chamber is a folder for
  one context: your personal notes, everything about one novel, your work and its projects. The
  sidebar shows one chamber at a time, with its own pins and its own Daily folder. Switch chambers
  from the chamber name at the top of the sidebar (or in Settings → General, where you can also
  change the anthill), and dig a new one from that list, File → New Chamber… or
  Cmd+Shift+N. Loose notes at the root of the anthill are the **Entrance**, a
  chamber that only shows up while there are loose notes. If you already had a working folder, it
  becomes your anthill and Ant asks you to pick or dig its first chamber.
- **Encrypted chambers**: a chamber can be encrypted with a password (Settings → General →
  Chambers → Encrypt…), for example to keep passwords. Every note and image in it is stored
  encrypted on disk with the standard age format, so whoever uses your computer or gets into the
  cloud where you sync it can't read them. Ant asks for the password to open it and locks it again
  when you close Ant, switch chambers or choose Lock now. Before encrypting, Ant warns clearly:
  if you forget the password, everything in that chamber is lost. Encryption can be removed later
  with the password. Note and folder names stay visible on disk.
- **The `.ant` folder**: pins, their icons and the Compile and Export options now live inside the
  anthill, in a hidden `.ant/` folder (like `.obsidian/` in a vault) with one file per chamber and
  paths relative to it. They travel with your notes when you move, sync or back up the anthill.
  What you had pinned before moves there by itself the first time you open each chamber.
- **Right-click menu**: Ant's own menu in the sidebar, with icons, keyboard navigation and the
  options that make sense where you click. On a note or folder: new note, new folder (next to it
  or inside), pin, and show in its folder; on the empty space, create in the chamber. Empty
  folders now show in the tree so you can fill them.
- **New note** (Cmd+N or right-click → New note…): asks for a name and creates the note right
  away next to the note you are reading (or in the chamber), so it is saved automatically from
  the first word. It never overwrites a note with the same name.
- **Pinned icons**: pins are now a grid of icons, like pinned tabs in Zen or Arc, with the name
  in a tooltip when you hover. Each one starts with the icon of its kind (folder, note or
  chapter); right-click → Change icon… to pick another from about a hundred (Lucide icons). A
  pinned folder unfolds below the grid.
- Chapters can be pinned too: right-click a heading under the open note → Pin to top. Clicking
  the pin opens the note at that heading.

### Changed

- **Ant theme by default**: the yellow-on-dark theme of the app icon is now the default one.

- **Automatic saving**: notes are saved a moment after you stop typing, and also when you open
  another note, leave the window or quit Ant. Only a new note that was never saved still needs
  Cmd+S the first time.
- One note at a time: opening a note replaces the one that was open (it is saved first), instead
  of leaving every note you opened highlighted in the sidebar. Coming back to a note keeps its
  cursor position and its undo history.
- Typing stays fast in very long notes (a whole novel in one note): the word count and the
  headings in the sidebar update a moment after you pause, instead of on every key. Large
  chambers are read in the background, so the window never freezes while Ant reads them.
- If a note changes outside Ant (in another app, or through a sync service), Ant shows the new
  text when you come back to the window. If it also has changes in Ant, Ant never overwrites the
  file: it warns in the status bar, and Cmd+S keeps your version.
- Settings are saved safely (written to a temporary file first), and if the settings file is ever
  damaged, Ant keeps a copy of it (`ajustes-ilegibles.json`) instead of losing your anthill and the rest of your settings.
- The sidebar has no separator lines: sections are separated by space only.
- Settings open inside the main window instead of a separate window. Escape, Cmd+W or a click
  outside closes them.
- The blank note Ant opens with no longer shows up in the sidebar as "Untitled" under "Open"; it
  appears there only once you start writing in it.

## [0.2.0] - 2026-11-20

<!-- web
en: Ant speaks English by default, and Spanish if you choose it.
es: Ant viene en inglés y, si lo eliges, en español.

en: Turn a folder of notes into a book in Word or PDF, ready to send to a publisher or to print.
es: Convierte una carpeta de notas en un libro en Word o PDF, listo para enviar a una editorial o imprimir.

en: Writer mode: curly quotes, dashes and a book font as you type, plus spell checking.
es: Modo escritor: comillas, rayas y letra de libro mientras escribes, además del corrector ortográfico.

en: A diary with a calendar: one note for each day.
es: Un diario con calendario: una nota para cada día.

en: Color themes, and a sidebar you can make wider or narrower.
es: Temas de colores, y una barra lateral que puedes ensanchar o achicar.
-->

### Changed

- Ant is now in English by default: menus, sidebar, dialogs and Settings. Spanish can be chosen
  in Settings → General → Language.

### Added

- **Compile and Export** (File → Compile and Export…, Cmd+Shift+E): joins the notes of a folder
  as the chapters of a book and exports it to **Word** or **PDF**, with no external programs.
  Choose which notes go in and in what order, the title, the author and the style: **standard
  manuscript** (Times 12, double spacing, "Surname / Title / page" header, title page with word
  count) or **book** (A5, justified, page number in the footer). Each chapter's title comes from
  the note's first `#` heading or from the file name; `***` marks a scene break; anything between
  `%% … %%` is left out; and the typography of the whole text can be fixed on export. Ant
  remembers the options for each folder.
- Settings split into areas: **General** (language and working folder), **Editor**, **Diary**
  and **Appearance** (Cmd+,).
- Writer mode (Settings → Editor, on by default): typography as you type (curly quotes “ ” or
  « » depending on the language, `--` → em dash `—`, `...` → `…`, `<<` `>>` → `« »`, `->` `<-` →
  `→ ←`; Backspace right after undoes the change, and nothing changes inside code), a serif book
  font in a narrower column, and spell checking. Each part can be turned off separately.
- The sidebar can be made wider or narrower by dragging its right edge (the pointer changes to
  ↔); the width is remembered, and double-clicking the edge restores the default.
- Diary mode (Settings → Diary): shows a calendar at the top of the sidebar. Clicking a day opens
  its note, `Daily/YYYY-MM-DD.md` inside the working folder; if the note or the `Daily` folder
  don't exist, they are created; if there is already a `Daily` folder (even spelled `daily`), that
  one is used. Days with a note show a dot. In this mode the `Daily` folder is hidden from the
  tree: daily notes are reached from the calendar, and the open ones are listed below it.
- Colors (Settings → Appearance): ready-made themes (Dark, Ant, Night, Paper and Sepia) and each
  color separately. Changes show instantly in every window.

## [0.1.0] - 2026-11-18

<!-- web
en: The first version of Ant: a simple place to write, with your notes saved as plain text files on your computer.
es: La primera versión de Ant: un lugar simple para escribir, con tus notas guardadas como archivos de texto en tu computador.

en: Find and replace, a sidebar with your notes and their headings, and a word count.
es: Buscar y reemplazar, una barra lateral con tus notas y sus títulos, y un conteo de palabras.

en: For macOS, Windows and Linux.
es: Para macOS, Windows y Linux.
-->

First public release.

### Added

- Markdown editor built on CodeMirror 6: text is saved exactly as written, as `.md` files on
  disk, with no database or accounts.
- Highlighting for Markdown and code blocks.
- Find and replace (Cmd+F), undo and redo with per-note history.
- Sidebar (`Cmd+\`) with:
  - "Pinned": notes and folders pinned to the top with a right-click;
  - "Open": notes outside the folder or not yet saved;
  - the working folder's tree, with collapsible folders;
  - the active note's headings, to jump between sections.
- Several notes open at once; switch between them with Cmd+Shift+] and Cmd+Shift+[.
- Status bar with words, lines and characters.
- Settings window (Cmd+,) to choose the working folder.
- Atomic saving: the note is written to a temporary file and then renamed, so it is never left
  half-saved.
- Custom menu in Spanish. Cmd+W doesn't close the main window, so an unsaved note isn't lost.
- Selecting by dragging to the edge scrolls the text on every screen frame, faster and without
  jumps (a CodeMirror patch in `patches/`).
- Icon: a yellow ant face (`#e5ea15`) on a dark background (`#1d1d20`).
- Downloads for macOS (universal: Apple Silicon and Intel), Windows and Linux.
- Website and documentation in English and Spanish: https://caracolaracol.github.io/ant/
- MIT license.

[Unreleased]: https://github.com/Caracolaracol/ant/compare/v0.5.3...HEAD
[0.5.3]: https://github.com/Caracolaracol/ant/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/Caracolaracol/ant/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/Caracolaracol/ant/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/Caracolaracol/ant/compare/v0.4.3...v0.5.0
[0.4.3]: https://github.com/Caracolaracol/ant/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/Caracolaracol/ant/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/Caracolaracol/ant/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/Caracolaracol/ant/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Caracolaracol/ant/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Caracolaracol/ant/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Caracolaracol/ant/releases/tag/v0.1.0
