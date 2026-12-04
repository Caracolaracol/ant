// Agregar imágenes a la nota visible, arrastrándolas o pegándolas:
//   · Arrastrar: Tauri recibe los archivos que se sueltan sobre la ventana (con sus rutas, que el
//     navegador no daría) y avisa con `onDragDropEvent`. Cada imagen de fuera del hormiguero se
//     copia a `Images/` junto a la nota; una que ya está en el hormiguero se enlaza donde está, sin
//     copiarla. Los enlaces van debajo de la línea donde se soltó. Soltar una nota (.md, .txt) la abre.
//   · Pegar (una captura, una imagen copiada): el editor pasa los archivos y se guardan en
//     `Images/` junto a la nota.
// La nota tiene que tener archivo (las rutas de sus imágenes son relativas a su carpeta).

import { useCallback, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { folderContaining, isInside } from "../folderTree";
import { useUiText } from "../language";
import type { ControlDelEditor } from "./Editor";
import { imageLink, isImageFile, relativePathFrom } from "./imagesInText";

/** Extensiones de las notas que se abren al soltarlas sobre la ventana. */
const NOTE_FILE_PATTERN = /\.(md|markdown|txt)$/i;

interface Params {
  controlDelEditor: { current: ControlDelEditor | null };
  visibleNotePath: string | null;
  anthillFolder: string | null;
  openNoteFromFile(filePath: string): Promise<void>;
  /** Corre una acción y muestra su error en la barra de estado si falla. */
  runShowingErrors(action: Promise<unknown>): void;
}

/** Fecha y hora para el nombre de una imagen pegada: `2026-11-22 10.30.05`. */
function dateForName(): string {
  const now = new Date();
  const twoDigitsOf = (numero: number) => String(numero).padStart(2, "0");
  return `${now.getFullYear()}-${twoDigitsOf(now.getMonth() + 1)}-${twoDigitsOf(now.getDate())} ${twoDigitsOf(now.getHours())}.${twoDigitsOf(now.getMinutes())}.${twoDigitsOf(now.getSeconds())}`;
}

export function useNoteImages({ controlDelEditor, visibleNotePath: rutaDeLaNotaVisible, anthillFolder: carpetaDelHormiguero, openNoteFromFile: abrirNotaDeArchivo, runShowingErrors: ejecutarMostrandoErrores }: Params) {
  const uiText = useUiText();
  const current = useRef({ rutaDeLaNotaVisible, carpetaDelHormiguero, abrirNotaDeArchivo, ejecutarMostrandoErrores, textosDeLaInterfaz: uiText });
  current.current = { rutaDeLaNotaVisible, carpetaDelHormiguero, abrirNotaDeArchivo, ejecutarMostrandoErrores, textosDeLaInterfaz: uiText };

  /** Carpeta de la nota visible; falla con un aviso si la nota todavía no tiene archivo. */
  const visibleNoteFolder = () => {
    const { rutaDeLaNotaVisible: notePath, textosDeLaInterfaz: texts } = current.current;
    if (!notePath) throw new Error(texts.imageWithoutFile);
    return folderContaining(notePath);
  };

  /** Agrega imágenes que están en el disco (arrastradas), debajo de la línea donde se soltaron. */
  const addImagesFromDisk = useCallback(async (imagePaths: string[], coordinates: { x: number; y: number }) => {
    const noteFolder = visibleNoteFolder();
    const { carpetaDelHormiguero: anthill } = current.current;
    const links: string[] = [];
    for (const imagePath of imagePaths) {
      const isAlreadyInAnthill = anthill && isInside(imagePath, anthill);
      const relativePath = isAlreadyInAnthill
        ? relativePathFrom(noteFolder, imagePath)
        : await invoke<string>("copiar_imagen_junto_a_la_nota", { rutaDeLaImagen: imagePath, carpetaDeLaNota: noteFolder });
      links.push(imageLink(relativePath));
    }
    controlDelEditor.current?.insertOnOwnLine(links.join("\n"), coordinates);
  }, [controlDelEditor]);

  // Archivos soltados sobre la ventana: imágenes a la nota visible, o abrir una nota.
  useEffect(() => {
    const stopListening = getCurrentWebview().onDragDropEvent(({ payload: dragEvent }) => {
      if (dragEvent.type !== "drop") return;
      const { ejecutarMostrandoErrores: execute, abrirNotaDeArchivo: openNote } = current.current;
      const images = dragEvent.paths.filter(isImageFile);
      const notes = dragEvent.paths.filter((ruta) => NOTE_FILE_PATTERN.test(ruta));
      // Tauri da la posición en píxeles físicos; el editor la quiere en los de la página.
      const scale = window.devicePixelRatio || 1;
      const coordinates = { x: dragEvent.position.x / scale, y: dragEvent.position.y / scale };
      if (images.length) execute(addImagesFromDisk(images, coordinates));
      else if (notes.length) execute(openNote(notes[0]));
    });
    return () => void stopListening.then((dejar) => dejar());
  }, [addImagesFromDisk]);

  /** Guarda imágenes pegadas en `Images/` junto a la nota y agrega sus enlaces debajo del cursor. */
  const pasteImages = useCallback((files: File[]) => {
    const saveAndLink = async () => {
      const noteFolder = visibleNoteFolder();
      const links: string[] = [];
      for (const file of files) {
        const extension = file.type.split("/")[1]?.replace("jpeg", "jpg").replace("svg+xml", "svg") || "png";
        // Las capturas llegan como «image.png»: se nombran con la fecha para no repetir.
        const fileName = file.name && file.name !== "image.png"
          ? file.name
          : `${current.current.textosDeLaInterfaz.pastedImage} ${dateForName()}.${extension}`;
        const imageBytes = new Uint8Array(await file.arrayBuffer());
        const relativePath = await invoke<string>("guardar_imagen_pegada", imageBytes, {
          headers: { carpeta: encodeURIComponent(noteFolder), nombre: encodeURIComponent(fileName) },
        });
        links.push(imageLink(relativePath));
      }
      controlDelEditor.current?.insertOnOwnLine(links.join("\n"));
    };
    current.current.ejecutarMostrandoErrores(saveAndLink());
  }, [controlDelEditor]);

  return { pasteImages: pasteImages };
}
