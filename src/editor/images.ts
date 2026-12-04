// Imágenes dentro del editor: cada imagen escrita en la nota (`![…](…)` o `![[…]]`, ver
// `imagesInText.ts`) se muestra debajo de su línea, sin esconder el Markdown (como el resto
// de la nota, que se ve tal cual se escribe).
//
// Las rutas relativas se resuelven desde la carpeta de la nota visible, que el editor conoce por
// `cambiarLugarDeLaNota` (también el hormiguero, para buscar las de Obsidian por nombre). Los
// archivos se leen con el protocolo `asset:` de Tauri, que solo deja leer las carpetas permitidas:
// antes de mostrar una imagen se permite su carpeta (`permitir_mostrar_imagenes_de`). Una imagen de
// una cámara cifrada no se puede leer así: se piden sus bytes descifrados a Rust y se muestra
// desde la memoria (una dirección `blob:`, que se libera al quitar la imagen).
//
// Rendimiento: las imágenes se buscan en toda la nota solo al abrirla; al escribir, solo se
// vuelven a buscar en las líneas que cambiaron (las demás decoraciones se corren con el cambio).

import { EditorState, Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { folderContaining } from "../folderTree";
import { isWebUrl, lineImages, fullImagePath } from "./imagesInText";

/** Dónde está la nota visible: su archivo (o `null` si no tiene) y el hormiguero. */
export interface NoteLocation {
  notePath: string | null;
  anthillFolder: string | null;
}

/** Efecto para avisar al editor dónde está la nota visible (al abrirla o al guardarla con otro nombre). */
export const changeNoteLocation = StateEffect.define<NoteLocation>();

/** Dónde está la nota de este estado del editor. */
const noteLocation = StateField.define<NoteLocation>({
  create: () => ({ notePath: null, anthillFolder: null }),
  update(lugar, transaction) {
    for (const effect of transaction.effects) if (effect.is(changeNoteLocation)) lugar = effect.value;
    return lugar;
  },
});

// Carpetas ya permitidas para el protocolo `asset:` y búsquedas de Obsidian ya hechas, para no
// repetir llamadas a Rust cada vez que una imagen se vuelve a dibujar.
const allowedFolders = new Map<string, Promise<void>>();
const foundObsidianImages = new Map<string, string>();

/** Permite (una vez) que la ventana lea las imágenes de una carpeta. */
function allowFolder(folder: string): Promise<void> {
  let permission = allowedFolders.get(folder);
  if (!permission) {
    permission = invoke<void>("permitir_mostrar_imagenes_de", { carpeta: folder });
    allowedFolders.set(folder, permission);
    permission.catch(() => allowedFolders.delete(folder));
  }
  return permission;
}

/**
 * Dirección con que la ventana puede mostrar una imagen, o `null` si no se encuentra (una ruta
 * relativa en una nota sin archivo, o un nombre de Obsidian que no está en el hormiguero).
 */
async function imageUrl(image: NoteImage): Promise<string | null> {
  if (isWebUrl(image.target)) return image.target;
  if (!image.noteFolder) return null;
  let filePath: string | null;
  if (image.esDeObsidian) {
    const searchKey = `${image.anthillFolder}\n${image.noteFolder}\n${image.target}`;
    filePath = foundObsidianImages.get(searchKey) ?? null;
    if (!filePath) {
      filePath = await invoke<string | null>("buscar_imagen_en_el_hormiguero", {
        nombre: image.target,
        carpetaDeLaNota: image.noteFolder,
        hormiguero: image.anthillFolder,
      });
      // Solo se recuerda lo encontrado: si falta, se vuelve a buscar (quizás se agregó después).
      if (filePath) foundObsidianImages.set(searchKey, filePath);
    }
  } else {
    filePath = fullImagePath(image.target, image.noteFolder);
  }
  if (!filePath) return null;
  if (await invoke<boolean>("es_imagen_cifrada", { ruta: filePath })) {
    const imageBytes = await invoke<ArrayBuffer>("leer_imagen_cifrada", { ruta: filePath });
    return URL.createObjectURL(new Blob([imageBytes], { type: imageType(filePath) }));
  }
  await allowFolder(folderContaining(filePath));
  return convertFileSrc(filePath);
}

/** Tipo de una imagen por su extensión (para mostrar bien las SVG desde la memoria). */
function imageType(ruta: string): string {
  const extension = ruta.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "svg") return "image/svg+xml";
  if (extension === "jpg") return "image/jpeg";
  return `image/${extension}`;
}

/** La imagen que se dibuja debajo de su línea. */
class NoteImage extends WidgetType {
  constructor(
    readonly target: string,
    readonly esDeObsidian: boolean,
    readonly noteFolder: string | null,
    readonly anthillFolder: string | null,
  ) {
    super();
  }

  /** Dos imágenes iguales no se vuelven a dibujar (así no parpadean al escribir en otra línea). */
  eq(other: NoteImage) {
    return other.target === this.target && other.esDeObsidian === this.esDeObsidian && other.noteFolder === this.noteFolder && other.anthillFolder === this.anthillFolder;
  }

  toDOM(vista: EditorView) {
    const container = document.createElement("div");
    container.className = "cm-imagen";
    /** Si no se encuentra o no se puede leer, muestra su nombre tenue en lugar de la imagen. */
    const showNotFound = () => {
      container.className = "cm-imagen no-encontrada";
      container.textContent = `⚠ ${this.target}`;
      vista.requestMeasure();
    };
    const image = document.createElement("img");
    image.alt = "";
    image.draggable = false;
    // Al cargar cambia el alto de la línea: CodeMirror tiene que volver a medir.
    image.onload = () => vista.requestMeasure();
    image.onerror = showNotFound;
    container.append(image);
    imageUrl(this).then((direction) => (direction ? (image.src = direction) : showNotFound()), showNotFound);
    return container;
  }

  /** Al quitar la imagen se libera su copia en memoria, si venía de una cámara cifrada. */
  destroy(container: HTMLElement) {
    const direction = container.querySelector("img")?.src;
    if (direction?.startsWith("blob:")) URL.revokeObjectURL(direction);
  }

  /** Los clics en la imagen llegan al editor (llevan el cursor a esa línea). */
  ignoreEvent() {
    return false;
  }
}

/** Decoraciones de las imágenes de las líneas `primeraLinea`…`ultimaLinea` (numeradas desde 1). */
function lineDecorations(estado: EditorState, firstLine: number, ultimaLinea: number): Range<Decoration>[] {
  const { notePath: rutaDeLaNota, anthillFolder: carpetaDelHormiguero } = estado.field(noteLocation);
  const noteFolder = rutaDeLaNota ? folderContaining(rutaDeLaNota) : null;
  const decorationSet: Range<Decoration>[] = [];
  for (let numeroDeLinea = firstLine; numeroDeLinea <= ultimaLinea; numeroDeLinea++) {
    const linea = estado.doc.line(numeroDeLinea);
    for (const image of lineImages(linea.text)) {
      const widget = new NoteImage(image.target, image.esDeObsidian, noteFolder, carpetaDelHormiguero);
      decorationSet.push(Decoration.widget({ widget, block: true, side: 1 }).range(linea.to));
    }
  }
  return decorationSet;
}

/** Todas las imágenes de la nota (al abrirla o al cambiar dónde está). */
const wholeNoteDecorations = (estado: EditorState) => Decoration.set(lineDecorations(estado, 1, estado.doc.lines));

/** Imágenes de la nota, al día con cada cambio (revisando solo las líneas que cambiaron). */
const noteImages = StateField.define<DecorationSet>({
  create: wholeNoteDecorations,
  update(decorationSet, transaction) {
    if (transaction.effects.some((effect) => effect.is(changeNoteLocation))) return wholeNoteDecorations(transaction.state);
    if (!transaction.docChanged) return decorationSet;
    let updatedDecorations = decorationSet.map(transaction.changes);
    const doc = transaction.state.doc;
    transaction.changes.iterChangedRanges((_desdeAntes, _hastaAntes, from, hasta) => {
      const firstLine = doc.lineAt(from);
      const ultimaLinea = doc.lineAt(hasta);
      updatedDecorations = updatedDecorations.update({
        filterFrom: firstLine.from,
        filterTo: ultimaLinea.to,
        filter: (fromDecoration) => fromDecoration < firstLine.from || fromDecoration > ultimaLinea.to,
        add: lineDecorations(transaction.state, firstLine.number, ultimaLinea.number),
      });
    });
    return updatedDecorations;
  },
  provide: (campo) => EditorView.decorations.from(campo),
});

/**
 * Dónde está la nota (va siempre en el editor, así se sabe aunque las imágenes estén apagadas) y
 * las imágenes a la vista (solo con «Ver las imágenes» activo en las opciones de la cámara).
 */
export const editorNoteLocation = noteLocation;
export const visibleImages = noteImages;
