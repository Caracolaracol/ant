// Pestañas de las notas abiertas (Ajustes → Editor → «Notas en pestañas»). Van dentro de la franja
// de arriba de la ventana (`.arrastre`, la que reemplaza la barra de título), sobre la columna del
// editor: esa franja está siempre, así que abrir o cerrar pestañas no mueve el texto. Cada pestaña
// muestra el nombre de la nota (con `*` si es nueva y espera guardarse) y una × para cerrarla; la
// × se ve en la visible y al pasar el mouse. Clic con la rueda también cierra. El espacio libre
// entre pestañas sigue sirviendo para arrastrar la ventana.

import { useEffect, useRef } from "react";
import { Icono } from "../Icono";
import { useTextos } from "../idioma";
import { nombreDelArchivo } from "../archivosDeNotas";
import { nombreSinExtension } from "../barraLateral/FilasDelArbol";
import { esperaQueLaGuarden, type NotaAbierta } from "./notaAbierta";

interface Props {
  notasAbiertas: NotaAbierta[];
  idDeLaNotaVisible: string | null;
  alMostrarNota(idNota: string): void;
  alCerrarNota(idNota: string): void;
}

export function Pestanas({ notasAbiertas, idDeLaNotaVisible, alMostrarNota, alCerrarNota }: Props) {
  const textosDeLaInterfaz = useTextos();
  const contenedorDeLasPestanas = useRef<HTMLDivElement>(null);

  // La pestaña visible siempre a la vista (si hay más de las que caben, la fila se desplaza).
  useEffect(() => {
    contenedorDeLasPestanas.current?.querySelector(".pestana.visible")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [idDeLaNotaVisible, notasAbiertas.length]);

  return (
    <div className="pestanas" ref={contenedorDeLasPestanas} role="tablist" data-tauri-drag-region>
      {notasAbiertas.map((nota) => {
        const esLaVisible = nota.id === idDeLaNotaVisible;
        const nombreDeLaNota = nota.rutaDelArchivo ? nombreSinExtension(nombreDelArchivo(nota.rutaDelArchivo)) : textosDeLaInterfaz.sinTitulo;
        return (
          <div
            key={nota.id}
            role="tab"
            aria-selected={esLaVisible}
            className={`pestana${esLaVisible ? " visible" : ""}`}
            title={nota.rutaDelArchivo ?? nombreDeLaNota}
            onMouseDown={(evento) => {
              // Rueda del mouse: cerrar; botón principal: mostrarla.
              if (evento.button === 1) {
                evento.preventDefault();
                alCerrarNota(nota.id);
              } else if (evento.button === 0) alMostrarNota(nota.id);
            }}
          >
            <span className="pestana-nombre">
              {nombreDeLaNota}
              {esperaQueLaGuarden(nota) && " *"}
            </span>
            <button
              type="button"
              className="pestana-cerrar"
              aria-label={textosDeLaInterfaz.cerrarPestana(nombreDeLaNota)}
              // Sin mousedown: así tocar la × no muestra antes la nota que se cierra.
              onMouseDown={(evento) => evento.stopPropagation()}
              onClick={() => alCerrarNota(nota.id)}
            >
              <Icono nombreDelIcono="x" tamanoEnPixeles={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
