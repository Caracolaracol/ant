// Árbol de subcarpetas y notas de la cámara abierta, para la barra lateral y «Compilar y
// exportar». Se lee al cambiar de cámara y cada vez que la ventana recupera el foco, por si se
// crearon, borraron o movieron notas desde fuera de la app (Finder, Obsidian…). Rust lo lee fuera
// del hilo principal, así una cámara grande no traba la ventana. En la «Entrada» (`soloNotasSueltas`)
// son solo las notas sueltas de la raíz del hormiguero: sus carpetas son las otras cámaras.

import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TreeEntry, readFolderTree } from "../folderTree";

const EMPTY_TREE: TreeEntry[] = [];

/** Mantiene el árbol de la carpeta vigente a medida que se abre o se actualiza. */
export function useChamberTree(
  chamberFolder: string | null,
  onlyLooseNotes: boolean,
  showError: (error: unknown) => void,
) {
  // Etiqueta cada lectura: mientras llega el árbol nuevo no se muestra el de la cámara anterior.
  const [readTree, setReadTree] = useState<{ folder: string; onlyLoose: boolean; entries: TreeEntry[] } | null>(null);
  const chamberTree = readTree?.folder === chamberFolder && readTree.onlyLoose === onlyLooseNotes
    ? readTree.entries : EMPTY_TREE;
  const latestFolder = useRef(chamberFolder);
  latestFolder.current = chamberFolder;
  const latestOnlyLooseNotes = useRef(onlyLooseNotes);
  latestOnlyLooseNotes.current = onlyLooseNotes;

  /** Vuelve a leer el árbol (tras crear una nota, o al volver a la ventana). */
  const rereadChamberTree = useCallback(() => {
    const carpeta = latestFolder.current;
    if (!carpeta) return setReadTree(null);
    const soloLasSueltas = latestOnlyLooseNotes.current;
    readFolderTree(carpeta, soloLasSueltas).then(
      (entradas) => {
        // Si mientras se leía se cambió de cámara, este árbol ya no sirve.
        if (latestFolder.current === carpeta && latestOnlyLooseNotes.current === soloLasSueltas) setReadTree({ folder: carpeta, onlyLoose: soloLasSueltas, entries: entradas });
      },
      (error) => {
        if (latestFolder.current !== carpeta || latestOnlyLooseNotes.current !== soloLasSueltas) return;
        setReadTree(null);
        showError(error);
      },
    );
  }, [showError]);

  useEffect(rereadChamberTree, [chamberFolder, onlyLooseNotes, rereadChamberTree]);
  useEffect(() => {
    const stopListening = getCurrentWindow().onFocusChanged(({ payload: windowHasFocus }) => {
      if (windowHasFocus) rereadChamberTree();
    });
    return () => void stopListening.then((dejar) => dejar());
  }, [rereadChamberTree]);

  return { chamberTree: chamberTree, rereadChamberTree: rereadChamberTree };
}
