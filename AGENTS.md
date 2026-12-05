# Ant

Ant: app de escritorio para tomar notas, simple, rápida y centrada en el texto.

## Referencia

El punto de partida es **Left** (`/Applications/Left.app`, de Hundred Rabbits, código en
`Contents/Resources/app/`). De Left tomamos la idea, no el código:

- Una sola ventana con un área de texto a pantalla completa y una barra lateral de navegación
  (archivos abiertos y marcadores `#`/`##` del documento).
- Las notas son archivos de texto plano en disco, sin base de datos.
- Barra de estado con conteo de palabras, líneas y caracteres.
- Todo se maneja con atajos de teclado (nuevo, abrir, guardar, buscar, reemplazar, ir a línea,
  siguiente/anterior archivo o marcador, tamaño de letra, modo lectura).
- Temas de color definidos con pocas variables.

Left está hecho con Electron 7 y pesa ~150 MB; esta app debe ser bastante más liviana y rápida.

## Stack

- **Tauri 2**: la ventana de escritorio. Usa el WebView del sistema en vez de traer Chromium, así
  la app pesa unos MB y no ~150 MB como Left. El lado Rust (`src-tauri/`) se encarga del disco
  (abrir, guardar, vigilar la carpeta de notas), los menús y los atajos globales.
- **CodeMirror 6**: el editor de texto. Las notas se guardan como Markdown/texto plano, tal cual
  se escriben, sin conversiones. Partimos mostrando el Markdown a la vista (como Left) y más
  adelante se puede agregar una vista previa en vivo estilo Obsidian con decoraciones de
  CodeMirror.
- **React + TypeScript + Vite**: la interfaz que rodea al editor (barra de estado y, más
  adelante, navegación, ajustes, etc.). CodeMirror maneja su propio DOM: React no debe
  re-renderizar el texto en cada tecla; se habla con el editor por la ref `ControlDelEditor`.
  Tampoco guardar en el estado de React lo que cambia en cada movimiento (como la posición del
  cursor al seleccionar con el mouse): va en una ref, y solo se actualiza el estado cuando cambia
  algo visible. El editor tampoco copia el texto en cada tecla: solo avisa que cambió, y lo que
  recorre la nota entera (conteo, títulos) se recalcula tras una pausa
  (`PAUSA_ANTES_DE_CONTAR`), con `useMemo` sobre ese texto. Nada de lo que pasa en
  cada tecla debe crecer con el largo de la nota (una novela entera puede estar en una sola).
- En Rust, lo que toca el disco y puede tardar (leer notas, listar el hormiguero) va en comandos
  `async` con `en_segundo_plano` (`lib.rs`): los comandos sin `async` corren en el hilo principal
  y trabarían la ventana.
- Gestor de paquetes: **pnpm**.

## Comandos

- `pnpm install` — instala las dependencias de la interfaz (las de Rust las baja Cargo solo).
- `pnpm tauri dev` — abre la app en desarrollo, con recarga en caliente de la interfaz.
- `pnpm build` — revisa los tipos y compila solo la interfaz (rápido para verificar cambios).
- `cd src-tauri && cargo check` — verifica que compile el lado Rust.
- `pnpm test` — pruebas automáticas de la lógica de la interfaz (`test/unit/`, con
  `node --test`, sin dependencias). `cd src-tauri && cargo test` — las de Rust. Las dos corren en
  el workflow de publicación antes de compilar: si fallan, no se publica.
- `.github/workflows/ci.yml` corre en cada pull request (y en `main`) las pruebas, `pnpm build` y
  la compilación del sitio; la regla de `main` en GitHub lo pide para unir un PR (el dueño puede
  saltársela). Para quien contribuye: `CONTRIBUTING.md`, `SECURITY.md` (reportes privados),
  `CODE_OF_CONDUCT.md` y las plantillas de `.github/ISSUE_TEMPLATE/` y
  `PULL_REQUEST_TEMPLATE.md`. Si cambian los comandos o las convenciones, ponerlos al día ahí.
- `pnpm tauri build` — genera la app final (`.app` y `.dmg`) en `src-tauri/target/release/bundle/`.
- Publicar una versión: subir la versión en `package.json`, `src-tauri/tauri.conf.json` y
  `src-tauri/Cargo.toml`, mover lo de «Unreleased» a una sección nueva en `CHANGELOG.md`,
  y empujar la etiqueta `vX.Y.Z`. `.github/workflows/release.yml` compila en macOS (universal),
  Windows y Linux, crea la versión como borrador con esa sección del CHANGELOG como notas y la
  publica si compilaron los tres. La app no está firmada (en macOS, firma ad-hoc `-`).
- Anotar en `CHANGELOG.md` («Unreleased») cada cambio visible para quien usa la app, **siempre en
  inglés**: esa sección son las notas de la versión en GitHub.
- Al publicar, bajo el título de la versión va también un bloque `<!-- web … -->` con lo mismo en
  palabras sencillas, sin detalles técnicos, en inglés y español: un par `en:` / `es:` por
  novedad, separados por una línea en blanco. GitHub no lo muestra, `release.yml` lo saca de las
  notas (y no publica si falta) y el sitio lo muestra en su página de novedades: si falta en una
  versión, el sitio no compila.

## Estructura del proyecto

- `src/main.tsx` — punto de entrada: lee los ajustes y monta `App` (la app tiene una sola
  ventana; Ajustes, la bienvenida y los diálogos se abren dentro). Aplica colores e idioma
  antes de montar y cada vez que cambian los ajustes.
- `src/App.tsx` — ventana principal. Solo junta las piezas: barra lateral, editor, barra de
  estado y, encima, la bienvenida (sin hormiguero o sin cámara, o con el evento
  `abrir-bienvenida`), los Ajustes, «Cámara nueva» y «Compilar y exportar» (eventos que manda Rust desde el menú,
  `EVENTOS_DE_RUST` en `src/useRustEvent.ts`). Al entrar vuelve a abrir la última nota (`Ajustes.ultima_nota_abierta`, que se pone al día al
  cambiar de nota). La lógica vive en hooks:
  - `src/settings/useSavedSettings.ts` — los ajustes vigentes y `cambiarAjustes` (aplica y guarda).
  - `src/anthill/useAnthillChambers.ts` — las cámaras del hormiguero (para la bienvenida,
    Ajustes y saber si la abierta sigue existiendo) y las carpetas ocultas (`ignorarCarpeta`); se
    releen al cambiar de hormiguero y al volver el foco a la ventana. `App` ofrece solo
    `camarasVisibles` (sin las ocultas ni el `Daily` para todo, salvo la abierta).
  - `src/anthill/useChamberTree.ts` — árbol de la cámara abierta; se relee al cambiar de
    cámara y al volver el foco a la ventana.
  - `src/anthill/useChamberData.ts` — datos de la cámara abierta en `.ant/` (fijados,
    iconos, compilaciones): se leen al abrirla y al volver el foco, y se guardan al cambiar.
  - `src/openNotes/useOpenNotes.ts` — las notas abiertas (`NotaAbierta`, en
    `openNote.ts`): puede no haber ninguna (así arranca y así queda al cambiar de cámara; nunca
    se crea una de la nada, y en lugar del editor va `notasAbiertas/InvitacionANotaNueva.tsx`, con
    un botón que crea una nota en la raíz de la cámara), una sola con archivo a la vez
    (`dejarComoUnicaNotaAbierta`) o, con `Ajustes.notas_en_pestanas`, varias en pestañas
    (`notasConLaQueSeAbre`, `cerrarNota`; las dibuja `notasAbiertas/Pestanas.tsx` dentro de la
    franja `.arrastre`, sobre la columna del editor, así no mueven el texto; Cmd+W cierra la
    visible y la barra resalta las abiertas con `.en-pestana`), guardado
    automático (`guardarNotaEnDiscoAhora`, tras `PAUSA_ANTES_DE_GUARDAR`, al cambiar de nota o cámara, al
    perder el foco, al cerrar la ventana y al salir: Rust avisa con `antes-de-salir` y espera a
    `salir`), no pisar cambios hechos fuera de Ant (cada nota recuerda `textoQueHayEnDisco`; al
    volver el foco se recargan las que cambiaron) y el último texto conocido para contar
    (`ultimoTextoConocido`, al día tras `PAUSA_ANTES_DE_CONTAR`). Las notas con archivo tienen
    id fijo por ruta (`idDeNotaConArchivo`), así el editor las reconoce al volver a abrirlas.
  - `src/useKeyboardShortcuts.ts` — los atajos de la ventana (nota nueva, abrir, guardar, guardar
    como, nota siguiente / anterior, panel), con las teclas de `src/shortcuts.ts`.
- `src/shortcuts.ts` — atajos de teclado: acciones con su atajo por defecto (`ACCIONES_CON_ATAJO`),
  los que el usuario cambió (`Ajustes.atajos_de_teclado`, solo los distintos), los reservados y
  los fijos del editor, leer una tecla pulsada, mostrarlos (`⇧⌘N` / `Ctrl+Shift+N`) y saber si uno
  está libre. Formato del menú de Tauri con la tecla física (`KeyboardEvent.code`):
  `CmdOrCtrl+Shift+KeyN`. Los del menú (ajustes, cámara nueva, compilar) los aplica Rust
  (`menu.rs`, con los mismos ids y valores por defecto: una prueba de Rust lo comprueba). Para
  agregar un atajo: la acción en `ACCIONES_CON_ATAJO`, su nombre en `accionesConAtajo`
  (`language.tsx`) y su efecto en `useAtajosDeTeclado` (o en el menú). Probado en
  `test/unit/shortcuts.test.ts`.
- `src/anthill/NewNoteOrFolder.tsx` — ventanita «Nota nueva» o «Carpeta nueva»: pide el
  nombre y crea la nota vacía (`crear_nota_nueva`) o la carpeta (`crear_carpeta_nueva`), sin pisar
  nada. La nota de Cmd+N va junto a la nota visible si es de la cámara, o en la
  cámara; con clic derecho, donde se pidió.
- `src/anthill/RenameChamber.tsx` — lápiz en Ajustes → General → Cámaras. Renombra la
  carpeta y su archivo de `.ant/`, actualiza las rutas locales y vuelve a abrir la nota visible
  si se movió. Una cámara cifrada vuelve a quedar bloqueada. La Entrada no se renombra.
- `src/StatusBar.tsx` — nombre de la nota visible y conteo de palabras, líneas y caracteres
  (o el último error); el conteo está en `src/textCount.ts`.
- **Hormiguero y cámaras**: el hormiguero es una sola carpeta con todas las notas del usuario (lo
  que en Obsidian es la bóveda), en `Ajustes.hormiguero`. Sus carpetas de primer nivel son las
  **cámaras**: cada una un contexto (notas personales, una novela, el trabajo y sus proyectos). La
  barra lateral, los fijados, el diario (`Daily/`) y «Compilar y exportar» trabajan sobre la cámara
  abierta (`Ajustes.camara_abierta`, guardada por nombre, no por ruta). Se cambia de cámara con el
  selector de arriba de la barra lateral (o en Ajustes → General, donde también se cambia de
  hormiguero) y se cava una desde el selector, File → New Chamber… (Cmd+Shift+N) o desde
  ahí. Las notas sueltas en la raíz del hormiguero son la **Entrada** (`CAMARA_DE_ENTRADA = "."`,
  la primera de la lista): una cámara más que solo aparece mientras haya notas sueltas; su árbol
  son solo esas notas, sin diario, y lo de las subcarpetas es de las otras cámaras
  (`estaEnLaCamara`). Si la cámara abierta falta o ya no existe, la bienvenida se abre en su
  página de cámaras. Los ajustes
  de antes (`carpeta`, o `hormiguero_abierto` con la lista `hormigueros`) pasan a ser el hormiguero.
  - **Cámaras cifradas** (para guardar contraseñas, por ejemplo): protegen contra quien use el
    computador o entre a la nube. Rust (`src-tauri/src/encrypted_chambers.rs`) cifra cada archivo
    con el formato estándar age (`Banco.md` → `Banco.md.age`) con una llave X25519 propia de la
    cámara, guardada en `<cámara>/.ant-llave.age` y protegida con la contraseña (scrypt). Para el
    resto de la app nada cambia de nombre: `leer_archivo` / `escribir_archivo` resuelven el
    `.age` (las notas, la nota nueva, el diario y las imágenes pasan por ahí), así fijados, última
    nota y enlaces siguen sirviendo. La llave desbloqueada vive solo en memoria
    (`LlavesAbiertas`); bloqueada, leer o escribir da `camara-bloqueada`. Olvidar la contraseña es
    perder la cámara (sin recuperación, a pedido del usuario): la ventanita de cifrar
    (`src/anthill/EncryptChamber.tsx`) lo avisa en grande y pide marcar que se entiende.
    `useChamberEncryption.ts` sigue el estado y bloquea sola la cámara que se deja; al bloquear se
    cierran sus notas y el editor olvida su texto (`olvidarNotasDentroDe`). Bloqueada, la barra
    muestra solo el selector y en lugar del editor va `UnlockChamber.tsx`. Las imágenes
    cifradas se muestran desde la memoria (`leer_imagen_cifrada`, `blob:`). Los nombres siguen
    visibles en el disco. Lo que se agregue y lea o escriba archivos de una cámara tiene que pasar
    por `leer_archivo` / `escribir_archivo`.
  - **Carpeta `.ant/`** en la raíz del hormiguero (como `.obsidian/`): lo que es de las notas y no
    de este computador, para que viaje con el hormiguero. Un archivo por cámara,
    `.ant/camaras/<nombre>.json` (`.entrada.json` para la Entrada), con fijados, iconos y opciones
    de compilación, las opciones de su editor (`opciones_del_editor`), si tiene modo diario
    (`modo_diario`; sin elegir, vale el de `ajustes.json`, de cuando era uno para todas), si tiene
    lista de tareas y cómo se ve (`modo_tareas`, `opciones_de_tareas`, ver `src/tasks/`), su
    apariencia propia (`apariencia`, ver `src/appearance.ts`), y rutas **relativas a la cámara con `/`** (`.` es la cámara). En la app se usan
    completas: `src/anthill/chamberData.ts` convierte en los dos sentidos y pasa al archivo
    lo que cada cámara tenía en `ajustes.json` la primera vez que se abre (y lo quita de ahí). En
    `ajustes.json` queda solo lo de este computador. Lo de todo el hormiguero va en
    `.ant/hormiguero.json` (`src/anthill/anthillData.ts`): las carpetas que el usuario
    ocultó porque no son cámaras (`carpetas_ignoradas`, Ajustes → General, ojo tachado) y las
    opciones de la lista de tareas de todo el hormiguero (`opciones_de_tareas`). Rust: `src-tauri/src/anthill_data.rs`
    (un archivo dañado se deja a un lado como `….ilegible.json`). Lo nuevo que sea de una cámara
    (por ejemplo, su contraseña) va ahí, no en los ajustes.
  - `src/DugHollow.tsx` — una cámara cavada como las del sitio (`cavarHuecos` de
    `website/src/lib/cavar.ts`): el selector de cámaras de la barra, el de Ajustes → Apariencia y,
    en Ajustes → Editor, la cámara que se configura (sobre la tierra de `tierra.svg`). Con
    `irregularidad` (`data-irregularidad` en el hueco) los chicos tienen bordes más cavados.
  - `src/anthill/anthill.ts` — crear carpetas (`crear_carpeta_nueva`), listar las cámaras
    (`listar_camaras`), elegir una carpeta, la «Entrada» (`esLaEntrada`, `nombreVisibleDeLaCamara`),
    la ruta de una cámara y la carpeta de la cámara abierta.
  - `src/anthill/ChooseAnthill.tsx` — formulario: crear la carpeta del hormiguero (nombre y
    dónde, «Hormiguero» en Documentos por defecto) o usar una que existe. Lo usa la bienvenida.
    Al crear uno nuevo, la casilla «Llenarlo con un ejemplo» (sin marcar) escribe el hormiguero de
    ejemplo: `src/anthill/exampleAnthill.ts` arma el contenido en inglés o español (tres
    cámaras: Notas con diario y fijados, Novela con capítulos y un capítulo fijado, Trabajo con lista
    de tareas) y `llenarHormigueroDeEjemplo` (`anthill.ts`) lo escribe sin pisar nada. Si se
    cambia el formato de los datos de `.ant/` o del `todo.txt`, revisar el ejemplo (tiene su prueba).
  - `src/anthill/ChooseChamber.tsx` — formulario para cavar una cámara (nombre con ejemplos que
    se tocan) y, en la bienvenida, abrir una que ya existe. Lo usan la bienvenida y
    `NewChamber.tsx` (ventanita «Cámara nueva»). Estilos en `Anthill.css`.
- `src/welcome/` — bienvenida (onboarding) con el diseño del sitio: cámaras unidas por un
  túnel que se recorre en horizontal (una por página: Ant, archivos, el hormiguero y la primera
  cámara), la hormiga y los hoyos abajo, y EN / ES arriba. Reusa del sitio
  `website/src/lib/cavar.ts` (bordes cavados) y `website/src/assets/tierra.svg`: si se cambian
  allá, revisar también la bienvenida. Por eso compilar la app necesita las dependencias del sitio
  (`website/tsconfig.json` extiende la de Astro); el workflow de publicación las instala. `test/welcome.html` la muestra fuera de Tauri.
- `src/sidebar/` — la barra lateral (el «panel»), minimalista a propósito y sin líneas
  separadoras. De arriba abajo: en una fila, el selector de cámaras y, a su derecha, «Tareas» con
  la cuenta de abiertas si hay lista y el engranaje de los Ajustes (`TopButtons.tsx`); el selector de cámaras (`ChamberSelector.tsx`, el nombre de la
  abierta dentro de una cámara cavada, `HuecoCavado`; al tocarlo, la lista para cambiar y «Cámara nueva…», con `MenuContextual`), el
  calendario si hay modo diario, los fijados y el árbol de la cámara. Solo se muestra contenido de
  la cámara abierta, sin lista de «Abiertas» ni botones de cerrar. La nota visible lleva al final un botoncito que despliega o pliega sus títulos debajo (empiezan plegados; `notasConTitulosDesplegados`). Clic derecho en una
  nota o carpeta: nota nueva y carpeta nueva (junto a ella o dentro), fijar y mostrar en su
  carpeta; en el espacio libre, crear en la cámara (en la Entrada no hay carpeta nueva).
  - `Sidebar.tsx` — junta las secciones y provee `ContextoDeLaBarraLateral`
    (`sidebarContext.ts`): nota visible, carpetas desplegadas, qué está fijado, menú de
    clic derecho… que leen las filas con `useBarraLateral()`.
  - `TreeRows.tsx` — `FilaDeNota` (con sus títulos si es la visible), las carpetas y
    `EntradasDelArbol` (recursivo, se salta lo fijado).
  - `Pinned.tsx` — grilla de iconos sin texto, al estilo de Zen/Arc, con el nombre en un globo
    (`src/Tooltip.tsx`); clic derecho → Cambiar icono… (`ChoosePinIcon.tsx`). Una carpeta
    fijada se despliega bajo la grilla (sola, si contiene la nota visible). Se guardan con su icono
    en los datos de la cámara (`.ant/`; claves: ruta, o `ruta#título` para un capítulo, ver
    `pinKeys.ts`), y solo se muestran los de la cámara abierta.
  - `Calendar.tsx` — calendario del modo diario: un mes, semana desde el lunes, punto en los
    días con nota. El diario es uno por cámara (cada una lo activa, Ajustes → Editor) o uno para
    todo el hormiguero (`Ajustes.diario_para_todo_el_hormiguero`): entonces el calendario está
    siempre y las notas van en `Daily` de la raíz del hormiguero, que `App` lee aparte
    (`useArbolDeLaCamara` sobre esa carpeta) y saca de las cámaras que se muestran
    (`camarasVisibles`; «Cámara nueva» sí la cuenta). Con él, `Daily/` no
    aparece en el árbol y la nota diaria abierta se ve como su día marcado en el calendario. Al cambiar a una cámara
    sin diario, el calendario se pliega con una animación (`CollapsibleSection.tsx`: grilla de
    `0fr` a `1fr`) y lo de abajo sube suave; `App` mantiene el modo de antes mientras se leen los
    datos de la nueva cámara (`sonDeLaCamaraAbierta` de `useDatosDeLaCamara`).
  - `useEdgeDrag.ts` — el ancho se cambia arrastrando el borde derecho (`.barra-tirador`,
    invisible, puntero `col-resize`); se guarda en `Ajustes.ancho_de_la_barra_lateral` al soltar.
  `test/sidebar.html` la muestra con fijados de ejemplo (con `?diario`, el calendario; la tecla D
  lo pliega y despliega; y los Ajustes, `?ajustes`; con
  `&captura`, solo los Ajustes a todo su alto: de ahí sale la captura del sitio).
- `src/tasks/` — **lista de tareas** de cada cámara, hecha a partir de Tuxedo Task
  (`~/Code/tuxedo`, la app de tareas del usuario, TUI y web): el mismo formato y las mismas
  teclas, para que el `todo.txt` se pueda abrir con las dos. En Ajustes → Editor → Tareas se
  elige, como con el diario, una por cámara (cada una la activa: `modo_tareas` en sus datos de
  `.ant/`; la Entrada no puede) o una para todo el hormiguero
  (`Ajustes.tareas_para_todo_el_hormiguero`, sus opciones en `.ant/hormiguero.json`,
  `useCamarasDelHormiguero`). El `todo.txt`, el `done.txt` y las notas de las tareas van en una
  carpeta `Tasks` dentro de la cámara o de la «Queen's chamber» (una cámara más, visible); la
  crea Rust al activar la lista (`preparar_carpeta_de_tareas`: usa la `Tasks` que ya exista, nunca
  pisa sus archivos, muda el `todo.txt` de donde iba antes) y no se muestra en el árbol.
  Desactivar la lista nunca borra carpetas ni archivos. El botón Tareas de la barra o Cmd+T
  (`mostrar_tareas`) la ponen en el lugar del editor, a todo su ancho; abrir una nota (cambia
  `notaVisible.id`) o `q` vuelven a las notas. Con `tareas_de_las_notas`, la lista suma las
  casillas `- [ ]` de las notas (de la cámara o del hormiguero): `noteTasks.ts` las vuelve
  tareas (van después de las de `todo.txt`) y Rust las busca y marca
  (`src-tauri/src/note_checkboxes.rs`, comprobando que la línea no cambió); desde la lista
  solo se marcan o se abren en su línea (`abrirNotaEnLaLinea` de `useNotasAbiertas`), guardando
  antes las notas con cambios y recargándolas después.
  - `todoTxt.ts` — leer y escribir líneas de todo.txt con las extensiones de Tuxedo (`::persona`,
    `rec:`, `t:`, `note:`, subtareas con dos espacios de sangría), fechas en UTC y los cambios
    sobre la lista (completar con su familia y la vez siguiente de una recurrente, borrar, meter
    y sacar, reemplazar una familia, archivar). Lógica pura.
  - `listView.ts` — filtros (la raíz de la familia decide; la persona puede estar en una
    subtarea), los cuatro órdenes con sus grupos y las etiquetas con su cuenta.
  - `naturalLanguage.ts` — «escribirla como se dice», portado del `nl.rs` de Tuxedo y ampliado al
    español (hoy, mañana, el viernes, el 20, cada mes, todos los días, mostrar 3 días antes,
    proyecto X, prioridad alta…).
  - `useTaskList.ts` — el disco: lee con `leer_texto_si_existe` y guarda con
    `guardar_nota_en_el_disco` (las dos entienden las cámaras cifradas); antes de escribir vuelve a
    leer y, si cambió fuera, no escribe (`cambio_fuera`). Deshacer guarda 50 textos. Recibe un
    `AlmacenDeTareas` para que la página de prueba use la memoria.
  - `TasksView.tsx` (+ `.css`) — la vista: cabecera, tres cámaras cavadas (filtros, lista,
    detalles), el pie con el modo, y el teclado de Tuxedo (atajos de dos teclas con 600 ms).
    `TaskDraft.tsx` es el borrador de una familia (modos Insertar y Normal, sugerencias de
    `+ @ ::`, menú `/`, vista previa del lenguaje natural) y `TaskDialogs.tsx` las
    ventanitas (fecha con el `Calendario` del diario, recurrencia, prioridad, etiqueta, filtros,
    paleta, ayuda, opciones). Cómo se ve la lista (orden, filtros, paneles, búsquedas guardadas)
    se guarda en `opciones_de_tareas` de la cámara (`taskOptions.ts`).
  - `useOpenTaskCount.ts` — la cuenta del botón de la barra.
  - Las notas enlazadas (`O`) se crean en `Tasks/` de la cámara con `crear_archivo_si_no_existe`.
  - Probado en `test/unit/tasks.test.ts`; `test/sidebar.html?tareas` la muestra con un
    `todo.txt` de ejemplo en memoria (`?tareas=borrador`, `?tareas=ayuda`). Si Tuxedo cambia su
    formato o sus teclas, revisar aquí.
- `src/icons.ts` — iconos que se pueden elegir para los fijados: una selección de Lucide
  (ISC) copiada aquí, por grupos, más los de los menús (fuera de los grupos);
  `src/Icon.tsx` los dibuja.
- `src/diary.ts` — fechas `AAAA-MM-DD`, título inicial de cada nota diaria, días con nota
  (desde el árbol) y llamada a `abrir_o_crear_nota_del_dia`. Las notas diarias van en `Daily/` de la cámara abierta.
- `src/language.tsx` — textos de la interfaz en inglés (por defecto) y español. Los componentes
  los leen con `useTextos()`; `main.tsx` provee `ContextoTextos` según `Ajustes.idioma`. Todo
  texto visible nuevo va aquí, en los dos idiomas (los comentarios del código siguen en español).
- `src/appearance.ts` — la apariencia (colores, fondo y tipografía) de todo el hormiguero
  (`ajustes.json`: `colores_elegidos`, `fondo_propio`, `colores_fijos`, `tipografia`) o de una
  cámara (`apariencia` de sus datos en `.ant/`, si `Ajustes.apariencia_por_camara`). `App` aplica
  la que se ve (`aparienciaQueSeVe` → `aplicarApariencia`; `main.tsx` solo la del hormiguero al
  abrir). El fondo es sólido (`fondo` y `fondo-bajo`) o degradado (`fondo_propio`), nunca los
  dos; los colores del texto siguen al fondo salvo los de `colores_fijos`. La tipografía son
  variables CSS por parte (`--fuente-del-editor`, `--tamano-de-la-barra`…) que leen `App.css`,
  `editor/tema.ts` y `editor/escritor.ts`. Probado en `test/unit/appearance.test.ts`.
  El panel es `src/settings/AppearancePanel.tsx` (diseño de Claude Design: de quién es, en una
  cámara cavada, una vista previa y las pestañas Colores y Tipografía); lo de otra cámara se lee y
  guarda con `useOpcionesDeLaCamaraElegida`.
- `src/colors.ts` — variables de color que se pueden cambiar, temas listos (`TEMAS`; el primero,
  «Ant», es el de por defecto y el de `App.css`) y
  `aplicarColores` (la llama `aplicarApariencia` de `appearance.ts`). También el
  fondo propio (`Ajustes.fondo_propio`: uno a tres colores de la rueda y la dirección del
  degradado, en `--fondo-de-la-ventana` sobre `body`; el editor es transparente encima) y
  `paletaParaElFondo`, que ajusta texto, tenue, título, acento y código por contraste (WCAG)
  al cambiar el fondo. La rueda es `src/settings/ColorWheel.tsx` (Ajustes → Apariencia); se
  aplica al instante y se guarda tras una pausa.
- `src/ContextMenu.tsx` — menú de clic derecho propio, con diseño de Ant: opciones con icono o
  ✓, separadas en grupos, ↑ ↓ y Enter, sin salirse de la ventana; se cierra con clic fuera,
  scroll o Escape. También es la lista del selector de cámaras. `App` bloquea el menú del sistema
  salvo en el editor y los campos de texto (ahí trae cortar, copiar, pegar y el corrector).
- `src/noteHeadings.ts` — extrae los títulos `#`…`######` de una nota (ignorando bloques de
  código) y dice en qué título está el cursor.
- `src/folderTree.ts` — tipo `EntradaDelArbol` y llamada a `leer_arbol_de_carpeta`;
  utilidades de rutas y del árbol (`estaDentroDe`, `carpetasQueContienenA`, `buscarEntradaPorRuta`,
  `marcarComoTextoDeIzquierdaADerecha` para mostrar rutas cortadas
  por el principio).
- `src/settings.ts` — tipo `Ajustes` (igual al de Rust), leer, guardar y escuchar cambios.
- `src/settings/SettingsModal.tsx` y `.css` — Ajustes como ventanita sobre la principal (no es
  otra ventana), con una cabecera a todo el ancho (título y × para cerrar) y debajo dos columnas: áreas a la izquierda (`AREAS`: General —idioma, hormiguero y
  cámaras—, Editor —`EditorPanel.tsx`: lo de cada cámara, ver abajo—, Apariencia —`AppearancePanel.tsx`, ver `appearance.ts`—, Atajos —`ShortcutsPanel.tsx`: clic en un atajo y
  pulsar las teclas nuevas—) y el panel del área elegida a la
  derecha. Si la ventana es angosta, las áreas van arriba. El área Editor
  (`EditorPanel.tsx`) dibuja la cámara que se configura como una cámara cavada en la tierra
  (`HuecoCavado`) con todo lo suyo adentro: su nombre grande (la abierta, o cualquier otra sin
  abrirla: `useChosenChamberOptions.ts` lee y guarda directo su archivo de `.ant/`), los
  presets como chips y pestañas (Diario, Escritura, Página, Markdown, Código) con filas de
  interruptores (`role="switch"`) y su ejemplo; arriba, un buscador que filtra entre todas.
  Una opción nueva del editor es una fila más en `filas`, con su pestaña. Fuera de la cámara,
  «De este computador»: el ancho del texto (`TextWidth.tsx`, `Ajustes.ancho_del_texto`, CSS
  `--ancho-del-texto`), una línea que se arrastra en píxeles y aplica en vivo (los Ajustes se
  vuelven transparentes mientras, `.mirando-el-texto`); `null` es automático según la letra y
  `0`, todo el ancho. Y «Notas en pestañas» (`Ajustes.notas_en_pestanas`). El cuadro mide como máximo 920 × 680 (el diseño de Claude Design). Los cambios se
  guardan al instante; Escape, Cmd+W o clic fuera la cierran. El marco de las ventanitas (`.modal-fondo`, `.modal`) está en `App.css`.
  Para agregar un ajuste: campo en `Ajustes` (TS y Rust, con `#[serde(default)]`) y su control
  en el panel.
- `src/App.css` — variables de color del tema (`--fondo`, `--texto`, `--acento`, …) y la
  distribución. Para cambiar colores, tocar las variables, no los componentes. Los colores que
  elige el usuario (`Ajustes.colores_elegidos`) pisan estas variables; un tema nuevo va en `TEMAS`.
- `src/editor/Editor.tsx` — monta CodeMirror 6 con historial, búsqueda (Cmd+F), Markdown y
  resaltado de bloques de código. Una sola vista para todas las notas: cada nota guarda su
  `EditorState` (texto, cursor, historial) y se intercambia al cambiar de nota; se recuerdan
  hasta `LIMITE_DE_NOTAS_RECORDADAS` notas aunque estén cerradas. Expone (`ControlDelEditor`)
  `mostrarNota`, `olvidarNota`, `obtenerTextoDeNota`, `reemplazarTextoDesdeDisco` (cambio mínimo,
  fuera del historial y sin avisar como si se hubiera escrito), `llevarCursorA` y `enfocar`.
- `src/editor/writer.ts` — modo escritor (Ajustes → Editor, activo por defecto): reemplazos
  tipográficos al teclear (`reemplazo`, probada aparte), Backspace que los deshace, letra de
  libro y corrector.
- `src/editor/markdownView.ts` — vista del Markdown: esconde las marcas (títulos `#`, `**`,
  `*`, `~~`, comillas invertidas, `[…](…)`, `>`) y dibuja viñetas, casillas de tareas (se marcan
  con un clic) y separadores; en la línea del cursor las marcas vuelven a verse, salvo la casilla, que
  sigue ahí mientras el cursor no toque `- [ ]` (aparece apenas se escribe). Sale del árbol de
  sintaxis y solo de las líneas a la vista. Cada parte es una opción del editor de la cámara. Va en un `Compartment` de `Editor.tsx` (prop `escritor`); nunca toca texto
  ya escrito ni código, HTML, URLs o el encabezado YAML.
- `src/editor/programmer.ts` — ayudas para código: al escribir ``` y Enter cierra el bloque de
  código solo (si no estaba cerrado, según el árbol de sintaxis; probado en
  `test/unit/programmer.test.ts`), cierra paréntesis (y comillas si no están las
  tipográficas; `@codemirror/autocomplete`), marca el par y da fondo a los bloques de código a la
  vista. Cada una por separado.
- **Opciones del editor por cámara** (`OpcionesDelEditor` en `settings.ts`): tipografía y página del
  escritor más las ayudas de código, todas independientes y sumables; se guardan en los datos de la
  cámara (`opciones_del_editor`; sin ellas, las de `modo_escritor` de los ajustes; la forma de antes,
  `editor: { modo }`, se convierte con `opcionesDelEditorDeLaCamara`). Los presets
  (`PRESETS_DEL_EDITOR`: escritor, programador, simple) solo las marcan de una vez; `presetQueCoincide`
  dice cuál está elegido (probado en `test/unit/editorOptions.test.ts`). Ajustes →
  Editor muestra los presets arriba y todas las opciones abajo. `Editor.tsx` las monta en un
  `Compartment` (`extensionesDelModo`: las del escritor y las del programador que estén activas).
- `src/editor/theme.ts` — tema de CodeMirror y colores del Markdown, leyendo las variables CSS.
- **Imágenes en las notas**: se arrastran a la ventana o se pegan, y se ven debajo de su línea sin
  esconder el Markdown.
  - `src/editor/imagesInText.ts` — encontrar imágenes en una línea (`![…](…)`, con `< >` o
    `%20`, y `![[…]]` de Obsidian), resolver su ruta desde la carpeta de la nota y escribir el
    enlace de una nueva (probado en `test/unit/images.test.ts`).
  - `src/editor/images.ts` — extensión de CodeMirror: un widget de bloque por imagen. Solo se
    revisan las líneas que cambian. El editor sabe dónde está la nota visible
    (`cambiarLugarDeLaNota`, prop `rutaDeLaNotaVisible`). Lee los archivos con el protocolo
    `asset:` de Tauri, permitiendo antes la carpeta de cada imagen.
  - `src/editor/useNoteImages.ts` — lo arrastrado (Tauri `onDragDropEvent`, con rutas) y lo
    pegado: copia o guarda en `Images/` junto a la nota (una imagen que ya está en el hormiguero se
    enlaza donde está) e inserta el enlace con `insertarEnLineaPropia`. Soltar una nota la abre.
  - `src-tauri/src/images.rs` — copiar, guardar lo pegado (bytes crudos, como
    `guardar_archivo_binario`), permitir carpetas al protocolo `asset:` y buscar por nombre las de
    Obsidian. Nunca pisa una imagen (`-2`, `-3`…). Requiere el feature `protocol-asset` de `tauri`
    y `assetProtocol.enable` en `tauri.conf.json` (con alcance vacío: se permite carpeta por carpeta).
  - «Compilar y exportar» todavía no incluye las imágenes en el Word o el PDF.
- `src/compile/` — «Compilar y exportar» (menú File, Cmd+Shift+E; Rust emite
  `abrir-compilar` y `App` abre el diálogo). Sin dependencias ni programas externos:
  - `Compile.tsx` y `.css` — el diálogo: carpeta, capítulos (incluir, ordenar), título, autor,
    formato, estilo y opciones; recuerda todo por carpeta en los datos de la cámara (`.ant/`).
  - `model.ts` — Markdown → libro (capítulos, párrafos con estilos, títulos, escenas) con el
    analizador de Lezer; cada línea es un párrafo, `%% %%` y YAML se omiten, tipografía opcional.
  - `docx.ts` — Word escrito a mano (WordprocessingML), con estilos de Word (Title, Heading 1…).
  - `pdf.ts` — PDF escrito a mano con las fuentes Times de PDF (sin incrustar): maquetación,
    justificado, huérfanas, encabezado o folio. `metrics.ts` tiene los anchos (AFM de Adobe).
  - `format.ts` — estilos «manuscrito» y «libro», tamaños de página y textos de portada.
  - `zip.ts` — ZIP mínimo (CRC-32, `CompressionStream`) para el .docx.
  Para probar sin la app: `node --experimental-strip-types` puede importar estos módulos (usan
  `.ts` explícito), y `test/compile.html` muestra el diálogo con datos de ejemplo.
- `src/noteFiles.ts` — diálogos de abrir/guardar y llamadas a `leer_nota_del_disco`,
  `guardar_nota_en_el_disco`, `guardar_archivo_binario` y `mostrar_archivo_en_su_carpeta`.
- `src-tauri/src/lib.rs` — arma la app: plugin de diálogos, menú (cada ítem propio emite su
  evento a la ventana principal), comandos `leer_nota_del_disco`, `leer_texto_si_existe` (`None`
  si falta; el `todo.txt`), `crear_archivo_si_no_existe` (con sus carpetas; las notas de las
  tareas), `guardar_nota_en_el_disco`
  (guardado atómico con archivo temporal + renombrar), `guardar_archivo_binario` (bytes crudos en
  el cuerpo y la ruta en el encabezado `ruta`), `mostrar_archivo_en_su_carpeta` y `salir`. Los
  argumentos de los comandos van en snake_case en Rust y en camelCase desde la interfaz
  (`ruta_del_archivo` ↔ `rutaDelArchivo`), como los convierte Tauri. Al pedir salir (Cmd+Q, Dock) no sale
  enseguida: emite `antes-de-salir` para que la interfaz guarde, y sale cuando llama a `salir`
  (o a los 3 s).
- `src-tauri/src/menu.rs` — menú propio en inglés o español según `Ajustes.idioma` (Ant con
  «Welcome to Ant…» y «Settings…» Cmd+, · File con «New Chamber…» Cmd+Shift+N y «Compile and Export…»
  Cmd+Shift+E · Edit · Window); `EVENTOS` dice qué evento emite cada ítem y `rehacer` lo vuelve a
  armar al guardar otro idioma u otros atajos (los suyos, de `Ajustes.atajos_de_teclado`). No
  incluye «Cerrar ventana»: Cmd+W no cierra la ventana principal.
- `src-tauri/src/settings.rs` — ajustes en `ajustes.json` de la carpeta de configuración de la
  app, escritos con `escribir_atomico`; al guardar emite `ajustes-cambiados`. Si el archivo está
  dañado, guarda una copia (`ajustes-ilegibles.json`) antes de usar los valores por defecto. Los
  campos que cambiaron de nombre se siguen leyendo con su nombre anterior (`#[serde(alias)]`:
  `carpeta` y `hormiguero_abierto` → `hormiguero`, `iconos` → `iconos_de_fijados`, `autor` →
  `nombre_del_autor`, `compilaciones` → `opciones_de_compilacion_por_carpeta`…; la lista
  `hormigueros` de antes se ignora), con tests. `fijados`, `iconos_de_fijados` y
  `opciones_de_compilacion_por_carpeta` quedan solo para pasarlos a `.ant/` de cada cámara.
- `src-tauri/src/diary.rs` — `abrir_o_crear_nota_del_dia`: usa la carpeta `Daily` que ya exista (sin importar
  mayúsculas) o la crea, y crea `AAAA-MM-DD.md` si no existe
  (nunca pisa una nota) y devuelve la ruta. Solo acepta fechas `AAAA-MM-DD`. Tiene tests (`cargo test`).
- `src-tauri/src/anthill_data.rs` — `leer_datos_de_la_camara` y
  `guardar_datos_de_la_camara`: el archivo de cada cámara en `.ant/camaras/` del hormiguero (ver
  «Carpeta `.ant/`» arriba), con tests.
- `src-tauri/src/folders.rs` — `leer_arbol_de_carpeta`: árbol de notas (.md, .markdown, .txt),
  sin ocultas, `node_modules` ni `target`, omitiendo carpetas sin notas salvo las del todo vacías
  (una recién creada tiene que verse) (`EntradaDelArbol`, en
  camelCase hacia la interfaz), o solo las notas sueltas (`solo_notas_sueltas`, la «Entrada»).
  `listar_camaras`: las carpetas de primer nivel del hormiguero, aunque estén vacías, y antes
  «.» si hay notas sueltas en la raíz. `crear_carpeta_nueva`: crea la carpeta del hormiguero o de
  una cámara (nunca usa una que ya existe). `renombrar_camara`: cambia el nombre de la carpeta y
  sus datos en `.ant/`, sin pisar una cámara o datos existentes. `crear_nota_nueva`: crea una nota
  vacía sin pisar otra (`create_new`). Con tests.
- `src-tauri/tauri.conf.json` — nombre, identificador y ventana principal. La barra de título
  nativa está oculta (`titleBarStyle: "Overlay"`, `hiddenTitle`): los botones de la ventana
  flotan sobre la franja `.arrastre`, que sirve para arrastrarla.
- `src-tauri/capabilities/default.json` — permisos de la ventana `main` (la única). Al
  agregar un plugin o una ventana, sumarlos aquí.

- `patches/` — parches de dependencias (`pnpm patch`, registrados en `pnpm-workspace.yaml`).
  `@codemirror/view`: al seleccionar arrastrando hasta el borde, CodeMirror desplaza a saltos
  cada 50 ms (`setInterval`, ~20 fps, se ve entrecortado); el parche lo hace en cada cuadro con
  `requestAnimationFrame`, y 2,5 veces más rápido (`VELOCIDAD_ARRASTRE`). Al actualizar `@codemirror/view` hay que rehacer el parche
  (`pnpm patch @codemirror/view@<versión>`, buscar `Parche de Ant` en `dist/index.js` y `.cjs`).
- `test/editor.html` — página de prueba fuera de Tauri (`pnpm dev`, luego
  `http://localhost:1420/test/editor.html`): el mismo editor con una nota larga, medidor de
  fps y casillas para apagar extensiones. Sirve para comparar motores (Safari/Chrome/Firefox).
- `test/unit/*.prueba.ts` — pruebas automáticas (`pnpm test`) de la lógica que no
  depende de la ventana: títulos y conteo de una nota, claves de fijados, notas abiertas,
  hormiguero y cámaras, árbol de carpetas, diario, colores, modo escritor y «Compilar y exportar» (del
  Markdown al libro, ZIP, PDF y Word). Al cambiar esa lógica, agregar o ajustar su prueba. Node
  las corre sin compilar (`--experimental-strip-types`), así que los módulos que prueban deben
  importar los tipos con `import type` / `type …` y los otros módulos de `src/` con su `.ts`
  explícito; la lógica que se quiera probar va en un `.ts`, no dentro de un componente `.tsx`
  (por eso existe `src/textCount.ts`).
- `test/compile.html` — el diálogo «Compilar y exportar» con una carpeta de ejemplo (`?es` en
  español, `?libro` con opciones guardadas). Para revisar su diseño; exportar no funciona fuera de Tauri.
- `test/images.html` — el editor con una nota con imágenes: una en línea (se ve) y dos que fuera
  de Tauri no se pueden leer (quedan con su nombre tenue).

- `website/` — sitio en GitHub Pages (https://caracolaracol.github.io/ant/), hecho con Astro y
  npm (no pnpm; tiene su propio `package-lock.json`). `npm run dev` / `npm run build` dentro de
  `website/`. Se publica solo con `.github/workflows/website.yml` al subir cambios a `main`.
  - **Idiomas**: inglés por defecto (`/ant/`, `/ant/documentation/`) y español bajo `/ant/es/`,
    con selector EN / ES. Los textos de los dos idiomas van juntos en cada componente con
    `t('english', 'español')` (`lib/sitio.ts`); las páginas de `pages/` solo eligen el idioma.
  - **Mensaje**: Ant es un lugar simple, inteligente y sin distracciones para escribir: primero
    para escritores (cuentos, novelas), luego para cualquiera que tome notas y para
    desarrolladores. Left se puede mencionar como inspiración (con crédito a Hundred Rabbits), pero
    nunca como competencia ni en comparaciones.
  - **Portada** (`components/Portada.astro`): temática de hormiguero. Cada
    `<section class="camara">` es una cámara unida por un túnel. En pantallas anchas
    `lib/hormiguero.ts` las acomoda en pisos de tres en zigzag (derecha, baja, izquierda, baja…)
    y la rueda, el trackpad y las flechas mueven la vista por un camino que sigue el túnel
    (`lib/camino.ts`) y dobla suavemente hacia abajo al final de cada piso; no hay scroll a mano.
    Una cámara con `data-ramal` («Cámaras cifradas») queda en un ramal sin salida al costado de la
    anterior: se llega con un chevron (`.desvio`, en `layouts/Nido.astro`) y sin hoyo propio. En
    pantallas angostas (≤ 720 px) todo va en una columna con el scroll vertical normal; sin
    JavaScript, una fila horizontal. El túnel lo dibuja `dibujarTunel` (`lib/cavar.ts`) por las
    líneas que le pasa el recorrido.
  - **Novedades** (`components/Novedades.astro`, `/ant/changelog/` y `/ant/es/novedades/`): lo
    que trajo cada versión, en palabras sencillas, con la forma de la documentación (índice de
    versiones a la izquierda). `lib/novedades.ts` lo lee al compilar del bloque `<!-- web -->` de
    cada versión de `CHANGELOG.md` (por eso `website.yml` también se publica al cambiar el
    CHANGELOG).
  - **Documentación** (`components/Documentacion.astro`): vertical, una sola cámara gigante
    (`.hueco.gigante`) pegada a los bordes de la ventana, con índice fijo y un tema tras otro.
    Al cambiar algo de la app (atajos, ajustes, comandos), actualizarla en los dos idiomas.
  - Los bordes de las cámaras y del túnel son imperfectos, como cavados: los dibuja
    `lib/cavar.ts` en SVG (con semilla fija por cámara); sin JavaScript quedan los bordes
    redondeados del CSS.
  - La cámara «El hormiguero» de la portada muestra una captura del hormiguero y las cámaras de Ajustes → General
    (`src/assets/ajustes-camaras-en.png` y `-es.png`, a 2x). Si cambian esos Ajustes, volver a
    sacarla con Chrome sin ventana: `--headless=new --force-device-scale-factor=2
    --window-size=540,600 --default-background-color=00000000 --screenshot=…` sobre
    `http://localhost:1420/test/sidebar.html?ajustes&captura` (y `&es`), con `pnpm dev` corriendo.
  - **Afuera** (`components/Exterior.astro`): la portada empieza en la superficie, con «Enter the
    nest» y un botón para bajar sobre el montículo, sin la superficie de arriba ni el recorrido.
    Lo de afuera es una pantalla de puntos (`lib/afueraDePuntos.ts`): una grilla pareja de puntos
    iguales y quietos sobre fondo oscuro, con un borde sutil de su mismo color; solo cambia el
    color de cada uno, y WebGL lo calcula. La vista es a ras del suelo, como por un lente gran angular
    (`alLente` y `GRAN_ANGULAR`, también en el sombreador: el centro del lente está en el suelo junto
    al montículo, así lo de HTML sigue calzando; el horizonte se curva en cúpula; el sol y la luna
    se miden casi en la pantalla, `desdeElLente` y `DEFORMACION_DE_LOS_DISCOS`, para que no queden ovalados): pasto gigante que se mece
    adelante, el montículo, un prado hasta el horizonte (la boca del hormiguero también es
    de puntos: `enLaBoca`, del ancho del túnel, con borde de tierra removida y hormigas que entran y
    salen, `hayUnaHormiga`; el SVG `.exterior-agujero` queda solo sin WebGL) y la cordillera nevada muy a lo lejos (con
    algunas nubes bajas pegadas a los cerros), con ruido de luz y matiz en cada zona (ninguna de un solo
    color); el sol con núcleo casi blanco, borde anaranjado y corona, la luna con un halo tenue,
    luz direccional desde el sol o la luna (`uFuenteDeLuz`, `iluminarDesde`: cada cosa se aclara del
    lado que mira a la fuente) y un rastro de luz bajo ella en el prado (`rastroDeLuz`; de noche, la
    luz de luna plateada), y una sola vez, al llegar, una mantis verde que cruza caminando a tirones
    entre el pasto de adelante (algunas briznas le quedan delante; su tamaño la deja bajo el título);
    pasa un día en dos minutos (con sus colores; empieza en la hora de quien visita) y el título
    cambia de color según el cielo. Sin WebGL queda un cielo liso. Bajo el suelo va una franja de
    tierra con el túnel y la colonia queda justo debajo, fuera de la vista; el túnel de la colonia
    nace arriba al centro (`lib/hormiguero.ts`) para seguir al de afuera. El estado es la clase
    `afuera` en `<html>` (la pone un script en línea de `Nido.astro`, salvo con #ancla),
    `entrando` durante la bajada y `saliendo` durante la subida (al bajar, el recorrido vuelve a la
    primera cámara con el evento `entrar-a-la-colonia` y la rueda sigue bloqueada mientras dure el
    gesto que hizo bajar, para que la inercia del trackpad no avance por el túnel): un chevron en el túnel que baja a
    la primera cámara (`.subir-a-la-superficie`, lo ubica `lib/hormiguero.ts`) vuelve afuera. Los
    estilos de los estados están en `global.css`. Sin JavaScript se empieza adentro.
  - **Pantallas grandes**: pasando de unos 1500 × 940 todo crece. Un script en línea de
    `Nido.astro` pone `--escala` (de 1 a 2) y `--escala-de-la-portada` (la primera cámara, un poco
    más) en `<html>`; el contenido de cada cámara, la superficie y el recorrido crecen con `zoom`
    (en los hijos del hueco, no en el hueco: así el recorrido sigue midiendo en píxeles reales con
    `offsetWidth`), y el túnel (`cavar.ts`), el montículo y el agujero de afuera se agrandan con la
    misma escala. Un `zoom` nuevo en un elemento que el recorrido mide lo descuadra.
  - En la portada, los contornos de las cámaras se dibujan en el mismo SVG que el túnel, bajo una
    sola sombra (`dibujarTunel` con `conLasCamaras`, con `<use>`): así el túnel entra a cada cámara
    sin la raya de la sombra del borde. La bienvenida de la app no lo usa.
  - La primera cámara de la portada muestra la cabeza del icono hecha de puntos de texto (`•` y
    `·`), animada: `lib/cabezaDePuntos.ts` la calcula con las mismas formas de
    `marca/ant-icono.svg` (si cambia el icono, cambiarlas allá también); el cuadro quieto sale al
    compilar y el script de `Portada.astro` la anima a 12 cuadros por segundo mientras se ve.
  - La tierra de fondo es `src/assets/tierra.svg`: granos y piedritas al azar (semilla fija) que
    genera `website/scripts/tierra.mjs`; para cambiarla, editar el script y correrlo con node.

- `marca/` — icono de la app (cara de hormiga plana en SVG, PNG de 1024 y script); ver `marca/README.md` para
  regenerar `src-tauri/icons/`. Sigue el sistema visual de Mantis (`~/Code/meeting-recorder`).

Mantener esta sección al día cuando se agreguen carpetas o módulos.

## Interfaz

- Simple y minimalista: la ventana principal es para escribir. Lo que no es escribir (cambiar
  de hormiguero, opciones, modos) va en Ajustes o en el menú, no como botones en la barra
  lateral, el editor o la barra de estado. No agregar barras de herramientas.
- Excepción pedida a propósito: el selector de cámaras arriba de la barra lateral, con el
  botón Tareas (solo si hay lista de tareas) y el engranaje de los Ajustes a su derecha, en la misma fila. Los
  botones que se probaron en la franja de arriba se quitaron a pedido: crear notas y carpetas va
  con Cmd+N y el clic derecho. No sumar botones sin pedirlo. La lista de tareas sí tiene su
  barra de botones (como Tuxedo), dentro de su vista.

## Nombres en el código

- El código está pasando de español a inglés: `docs/glossary.md` tiene el vocabulario (anthill,
  chamber, entrance, pinned…) y lo que falta. Los nombres de TypeScript ya están en inglés; los
  comentarios, las clases CSS y el lado Rust todavía en español. Los nombres nuevos van en inglés.
  (Algunos nombres citados más abajo en este archivo son todavía los de antes, en español.)
- Variables, constantes, funciones, componentes, tipos y archivos con nombres **descriptivos**,
  aunque queden largos: que se entienda qué es o qué hace sin leer el código que lo usa. Mejor
  `saveNoteToDiskNow` que `saveNow`, `uiText` que `tx`, `openNote` que `n`, `event` que `e`,
  `hasUnsavedChanges` que `dirty`.
- Sin abreviaturas ni letras sueltas, tampoco en funciones flecha cortas
  (`(note) => note.path`, no `(n) => n.path`). Únicas excepciones: `i` / `j` como índice de un
  bucle de pocas líneas y `x` / `y` para coordenadas.
- Los booleanos se leen como pregunta (`isOpen`, `hasFile`, `hasChambers`) y las funciones
  empiezan con un verbo (`openDailyNote`, `removeAnthillFromList`).
- Al tocar código que todavía tiene nombres cortos o en español, renombrarlos en ese momento.
- Lo que se guarda en disco (los campos de `ajustes.json` y de `.ant/`, y los valores guardados en
  ellos: nombres de colores, ids de atajos y de temas, opciones) no se renombra sin migrar los
  archivos existentes: en Rust, `#[serde(alias = "nombre_viejo")]` para seguir leyendo el nombre
  anterior. Por eso conservan su nombre en español también en los tipos de TypeScript que los
  reflejan. Ojo con `as Record<string, …>`: esconde al compilador las claves que ya no calzan.

## Comentarios en el código

- Al inicio de cada archivo, un comentario que diga qué hace ese archivo y qué papel cumple en la app.
- Sobre cada función, componente y bloque no trivial, un comentario que explique qué hace y,
  cuando no sea obvio, por qué lo hace así.
- Escribe los comentarios en español.
- Cuando modifiques código, actualiza sus comentarios para que sigan describiendo lo que el
  código hace realmente.

## Licencia

- MIT (`LICENSE`), © 2026 Agustin Rojas. También declarada en `package.json`,
  `website/package.json` y `src-tauri/Cargo.toml`.
- Código de otros: su licencia va en `THIRD_PARTY_LICENSES.md` (hoy, Tuxedo de Webstone
  Technologies Inc, MIT: `src/tasks/` porta parte de su código) y los archivos que lo portan
  empiezan con un aviso `/*! … */` (Vite lo quita al compilar: por eso la licencia va como
  archivo). `tauri.conf.json` copia
  `LICENSE` y `THIRD_PARTY_LICENSES.md` dentro de la app (`bundle.resources`).

## Git

- No agregar líneas `Co-Authored-By` de asistentes de IA en los commits ni en los PR.
