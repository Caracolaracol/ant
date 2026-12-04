// Los botones de arriba de la barra lateral, en la fila del selector de cámaras: «Tareas» (si hay
// lista de tareas: la de la cámara o la de todo el hormiguero, Ajustes → Editor → Tareas), que
// cambia el editor por la lista y muestra cuántas quedan abiertas, y el engranaje, que abre los
// Ajustes. Son cajitas como los fijados, solo con su icono; el nombre va en el globo de ayuda.

import { useGloboDeAyuda } from "../GloboDeAyuda";
import { Icono } from "../Icono";
import { useTextos } from "../idioma";

/** El engranaje de los Ajustes, junto al selector de cámaras. */
export function BotonDeAjustes({ alAbrirAjustes }: { alAbrirAjustes(): void }) {
  const textosDeLaInterfaz = useTextos();
  const { mostrarGlobo, ocultarGlobo, globoParaDibujar } = useGloboDeAyuda();
  return (
    <>
      <button
        type="button"
        className="barra-boton-de-arriba barra-boton-ajustes"
        aria-label={textosDeLaInterfaz.ajustes}
        onMouseEnter={(evento) => mostrarGlobo(evento.currentTarget, textosDeLaInterfaz.ajustes)}
        onMouseLeave={ocultarGlobo}
        onClick={() => {
          ocultarGlobo();
          alAbrirAjustes();
        }}
      >
        <Icono nombreDelIcono="settings" tamanoEnPixeles={16} />
      </button>
      {globoParaDibujar}
    </>
  );
}

/** Lo que el botón Tareas necesita saber: si la lista se ve ahora y cuántas tareas hay abiertas. */
export interface EstadoDeLasTareas {
  estanAbiertas: boolean;
  cuantasAbiertas: number | null;
  alTocar(): void;
}

/** «Tareas», entre el selector de cámaras y el engranaje: su icono y la cuenta de las abiertas. */
export function BotonDeTareas({ tareas }: { tareas: EstadoDeLasTareas }) {
  const textosDeLaInterfaz = useTextos();
  const { mostrarGlobo, ocultarGlobo, globoParaDibujar } = useGloboDeAyuda();
  const ayuda = tareas.cuantasAbiertas !== null ? textosDeLaInterfaz.tareas.botonDeLaBarraAyuda(tareas.cuantasAbiertas) : textosDeLaInterfaz.tareas.titulo;
  return (
    <>
      <button
        type="button"
        className={`barra-boton-de-arriba barra-boton-tareas${tareas.estanAbiertas ? " activo" : ""}`}
        aria-pressed={tareas.estanAbiertas}
        aria-label={ayuda}
        onMouseEnter={(evento) => mostrarGlobo(evento.currentTarget, tareas.estanAbiertas ? textosDeLaInterfaz.tareas.volverALasNotas : ayuda)}
        onMouseLeave={ocultarGlobo}
        onClick={() => {
          ocultarGlobo();
          tareas.alTocar();
        }}
      >
        <Icono nombreDelIcono="list-todo" tamanoEnPixeles={16} />
        {tareas.cuantasAbiertas !== null && tareas.cuantasAbiertas > 0 && <span className="barra-boton-cuenta">{tareas.cuantasAbiertas}</span>}
      </button>
      {globoParaDibujar}
    </>
  );
}
