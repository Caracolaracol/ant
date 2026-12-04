// El hormiguero de ejemplo: lo que se escribe en un hormiguero recién cavado si en la bienvenida se
// marca «Llenarlo con un ejemplo» (`ElegirHormiguero.tsx`). Son tres cámaras para mostrar lo que
// hace Ant sin explicarlo todo: «Notas» (diario con la nota de hoy, una guía, casillas de tareas y
// una carpeta fijada), «Novela» (capítulos en carpetas y un capítulo fijado, para «Compilar y
// exportar») y «Trabajo» (proyectos y la lista de tareas con su `todo.txt`). Los fijados, sus
// iconos y los modos de cada cámara van en sus datos de `.ant/`, con rutas relativas a la cámara.
//
// Aquí solo se arma el contenido (lógica pura, probada en `prueba/automaticas/hormigueros.prueba.ts`);
// escribirlo le toca a `llenarHormigueroDeEjemplo`, que nunca pisa un archivo que ya exista.

import type { DatosDeLaCamara } from "./datosDeLaCamara.ts";

/** Un archivo del ejemplo, con su ruta relativa al hormiguero (con `/`). */
export interface ArchivoDelEjemplo {
  ruta: string;
  texto: string;
}

/** Todo lo del ejemplo: los archivos y los datos de `.ant/` de cada cámara (por su nombre). */
export interface HormigueroDeEjemplo {
  archivos: ArchivoDelEjemplo[];
  datosDeLasCamaras: { nombreDeLaCamara: string; datos: DatosDeLaCamara }[];
}

/** Suma días a una fecha `AAAA-MM-DD` (en UTC, así no la mueve la hora local). */
function sumarDiasAFecha(fecha: string, dias: number): string {
  const dia = new Date(`${fecha}T00:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}

/**
 * Arma el hormiguero de ejemplo en el idioma de la interfaz. `hoy` (`AAAA-MM-DD`) da el nombre de
 * la nota del diario y las fechas de las tareas, para que el ejemplo se vea vivo el día que se crea.
 */
export function hormigueroDeEjemplo(idioma: "en" | "es", hoy: string): HormigueroDeEjemplo {
  const manana = sumarDiasAFecha(hoy, 1);
  const enUnaSemana = sumarDiasAFecha(hoy, 7);
  const ayer = sumarDiasAFecha(hoy, -1);
  return idioma === "es" ? ejemploEnEspanol(hoy, manana, enUnaSemana, ayer) : ejemploEnIngles(hoy, manana, enUnaSemana, ayer);
}

/** Datos de una cámara con fijados (y su icono) y lo demás vacío. */
function datosConFijados(fijados: [clave: string, icono: string][], extra: Partial<DatosDeLaCamara> = {}): DatosDeLaCamara {
  return {
    fijados: fijados.map(([clave]) => clave),
    iconos_de_fijados: Object.fromEntries(fijados),
    opciones_de_compilacion_por_carpeta: {},
    ...extra,
  };
}

function ejemploEnIngles(hoy: string, manana: string, enUnaSemana: string, ayer: string): HormigueroDeEjemplo {
  return {
    archivos: [
      {
        ruta: "Notes/Welcome to Ant.md",
        texto: `# Welcome to Ant

This is an example anthill. Look around, change anything, delete what you don't need: these are plain text files in a folder on your computer.

## How it's organized

- The **anthill** is the folder with all your notes.
- Each top-level folder is a **chamber**: a context of its own. This one is *Notes*; there are also *Novel* and *Work*. Switch chambers with the selector at the top of the sidebar.
- The icons under the selector are **pinned** notes and folders. Right-click any note or folder to pin it.

## Things to try

- [ ] Press ⌘N to create a note next to this one.
- [ ] Click a day in the calendar to open its daily note.
- [ ] Write \`- [ ] something\` to make a checkbox, and click it.
- [ ] Open the *Work* chamber and press ⌘T to see its task list.
- [ ] Open Settings (⌘,) and try another theme.

## Writing

Headings like the ones in this note appear under the note in the sidebar: use them to jump around long texts. **Bold**, *italics* and [links](https://caracolaracol.github.io/ant/) are written in Markdown and shown without the marks.
`,
      },
      {
        ruta: "Notes/Ideas.md",
        texto: `# Ideas

- [ ] A garden journal with a page per plant
- [ ] Learn to bake sourdough
- [x] Try Ant
- [ ] Plan a weekend by the sea

## Quotes

> The secret of getting ahead is getting started.
`,
      },
      {
        ruta: "Notes/Recipes/Lentil soup.md",
        texto: `# Lentil soup

## Ingredients

- 1 cup of lentils
- 1 onion, 2 carrots, 1 celery stalk
- 1 litre of stock
- Cumin, salt and pepper

## Steps

1. Fry the onion, carrots and celery until soft.
2. Add the lentils, the stock and the cumin.
3. Simmer for 30 minutes and season.
`,
      },
      {
        ruta: "Notes/Recipes/Pancakes.md",
        texto: `# Pancakes

- 1 cup of flour, 1 egg, 1 cup of milk, a pinch of salt.
- Whisk, rest 10 minutes, cook in a hot pan.
`,
      },
      {
        ruta: `Notes/Daily/${hoy}.md`,
        texto: `# ${hoy}

Today I started using Ant.

- [ ] Explore the example anthill
- [ ] Create my first chamber
`,
      },
      {
        ruta: "Novel/Characters.md",
        texto: `# Characters

## Clara

Lighthouse keeper, 40. Counts the ships at night and never tells anyone the number.

## Tomás

Her younger brother. Comes back to the island after twenty years with a sealed letter.
`,
      },
      {
        ruta: "Novel/Part I/01 The island.md",
        texto: `# The island

The ferry came only on Thursdays, and this Thursday it brought a man nobody expected.

Clara saw him from the top of the lighthouse: a coat too warm for the season, a suitcase held with both hands, as if it could still be taken from him.
`,
      },
      {
        ruta: "Novel/Part I/02 The letter.md",
        texto: `# The letter

"You haven't opened it," she said.

Tomás put the envelope on the table, between the bread and the salt. "It isn't mine to open."
`,
      },
      {
        ruta: "Novel/Outline.md",
        texto: `# Outline

1. Tomás arrives on the island.
2. The letter.
3. The night of the storm.

%% Notes between double percent signs are left out when you compile the book. %%
`,
      },
      {
        ruta: "Work/Projects/Website/Plan.md",
        texto: `# Website plan

## Goals

- A home page that explains the product in one sentence.
- A documentation page.

## Open questions

- [ ] Which hosting?
- [ ] Who writes the copy?
`,
      },
      {
        ruta: `Work/Meetings/${ayer} Kickoff.md`,
        texto: `# Kickoff

- Present: Ana, Luis, me.
- We agreed on the scope of the website.
- [ ] Send the summary to the team
`,
      },
      {
        ruta: "Work/Tasks/todo.txt",
        texto: [
          `(A) ${ayer} Send the summary to the team +website @email due:${hoy}`,
          `(B) ${ayer} Write the home page copy +website ::ana due:${enUnaSemana}`,
          `  ${ayer} First draft +website`,
          `  ${ayer} Review with Luis +website ::luis`,
          `${ayer} Choose a hosting provider +website due:${manana}`,
          `${ayer} Weekly review @office rec:1w due:${enUnaSemana}`,
          `x ${ayer} ${ayer} Set up the project folder +website`,
          "",
        ].join("\n"),
      },
    ],
    datosDeLasCamaras: [
      {
        nombreDeLaCamara: "Notes",
        datos: datosConFijados([["Welcome to Ant.md", "star"], ["Recipes", "coffee"], ["Ideas.md", "lightbulb"]], { modo_diario: true }),
      },
      {
        nombreDeLaCamara: "Novel",
        datos: datosConFijados([["Part I", "book-open"], ["Characters.md", "users"], ["Part I/02 The letter.md#The letter", "feather"]]),
      },
      {
        nombreDeLaCamara: "Work",
        datos: datosConFijados([["Projects/Website", "rocket"], ["Meetings", "calendar"]], { modo_tareas: true }),
      },
    ],
  };
}

function ejemploEnEspanol(hoy: string, manana: string, enUnaSemana: string, ayer: string): HormigueroDeEjemplo {
  return {
    archivos: [
      {
        ruta: "Notas/Bienvenida a Ant.md",
        texto: `# Bienvenida a Ant

Este es un hormiguero de ejemplo. Recórrelo, cambia lo que quieras y borra lo que no te sirva: son archivos de texto en una carpeta de tu computador.

## Cómo se ordena

- El **hormiguero** es la carpeta con todas tus notas.
- Cada carpeta de primer nivel es una **cámara**: un contexto propio. Esta es *Notas*; también están *Novela* y *Trabajo*. Cambia de cámara con el selector de arriba de la barra lateral.
- Los iconos bajo el selector son notas y carpetas **fijadas**. Haz clic derecho en una nota o carpeta para fijarla.

## Cosas para probar

- [ ] Pulsa ⌘N para crear una nota junto a esta.
- [ ] Toca un día del calendario para abrir su nota diaria.
- [ ] Escribe \`- [ ] algo\` para hacer una casilla, y márcala.
- [ ] Abre la cámara *Trabajo* y pulsa ⌘T para ver su lista de tareas.
- [ ] Abre los Ajustes (⌘,) y prueba otro tema.

## Escribir

Los títulos como los de esta nota aparecen bajo la nota en la barra lateral: sirven para moverse por textos largos. La **negrita**, la *cursiva* y los [enlaces](https://caracolaracol.github.io/ant/es/) se escriben en Markdown y se ven sin las marcas.
`,
      },
      {
        ruta: "Notas/Ideas.md",
        texto: `# Ideas

- [ ] Un diario del huerto con una página por planta
- [ ] Aprender a hacer pan de masa madre
- [x] Probar Ant
- [ ] Planear un fin de semana en la playa

## Citas

> El secreto para salir adelante es empezar.
`,
      },
      {
        ruta: "Notas/Recetas/Sopa de lentejas.md",
        texto: `# Sopa de lentejas

## Ingredientes

- 1 taza de lentejas
- 1 cebolla, 2 zanahorias, 1 rama de apio
- 1 litro de caldo
- Comino, sal y pimienta

## Pasos

1. Sofríe la cebolla, las zanahorias y el apio hasta que estén blandos.
2. Agrega las lentejas, el caldo y el comino.
3. Cocina a fuego bajo 30 minutos y sazona.
`,
      },
      {
        ruta: "Notas/Recetas/Panqueques.md",
        texto: `# Panqueques

- 1 taza de harina, 1 huevo, 1 taza de leche y una pizca de sal.
- Bate, deja reposar 10 minutos y cocina en un sartén caliente.
`,
      },
      {
        ruta: `Notas/Daily/${hoy}.md`,
        texto: `# ${hoy}

Hoy empecé a usar Ant.

- [ ] Recorrer el hormiguero de ejemplo
- [ ] Cavar mi primera cámara
`,
      },
      {
        ruta: "Novela/Personajes.md",
        texto: `# Personajes

## Clara

Farera, 40 años. Cuenta los barcos de noche y nunca le dice a nadie el número.

## Tomás

Su hermano menor. Vuelve a la isla después de veinte años con una carta cerrada.
`,
      },
      {
        ruta: "Novela/Parte I/01 La isla.md",
        texto: `# La isla

La barcaza llegaba solo los jueves, y ese jueves trajo a un hombre que nadie esperaba.

Clara lo vio desde lo alto del faro: un abrigo demasiado grueso para la época, una maleta tomada con las dos manos, como si todavía se la pudieran quitar.
`,
      },
      {
        ruta: "Novela/Parte I/02 La carta.md",
        texto: `# La carta

—No la has abierto —dijo ella.

Tomás dejó el sobre en la mesa, entre el pan y la sal.

—No me toca a mí abrirla.
`,
      },
      {
        ruta: "Novela/Esquema.md",
        texto: `# Esquema

1. Tomás llega a la isla.
2. La carta.
3. La noche de la tormenta.

%% Lo que va entre dobles signos de porcentaje queda fuera al compilar el libro. %%
`,
      },
      {
        ruta: "Trabajo/Proyectos/Sitio web/Plan.md",
        texto: `# Plan del sitio web

## Objetivos

- Una portada que explique el producto en una frase.
- Una página de documentación.

## Preguntas abiertas

- [ ] ¿Qué hosting?
- [ ] ¿Quién escribe los textos?
`,
      },
      {
        ruta: `Trabajo/Reuniones/${ayer} Inicio.md`,
        texto: `# Inicio

- Presentes: Ana, Luis y yo.
- Acordamos el alcance del sitio web.
- [ ] Mandar el resumen al equipo
`,
      },
      {
        ruta: "Trabajo/Tasks/todo.txt",
        texto: [
          `(A) ${ayer} Mandar el resumen al equipo +sitio @correo due:${hoy}`,
          `(B) ${ayer} Escribir los textos de la portada +sitio ::ana due:${enUnaSemana}`,
          `  ${ayer} Primer borrador +sitio`,
          `  ${ayer} Revisarlo con Luis +sitio ::luis`,
          `${ayer} Elegir el hosting +sitio due:${manana}`,
          `${ayer} Revisión semanal @oficina rec:1w due:${enUnaSemana}`,
          `x ${ayer} ${ayer} Crear la carpeta del proyecto +sitio`,
          "",
        ].join("\n"),
      },
    ],
    datosDeLasCamaras: [
      {
        nombreDeLaCamara: "Notas",
        datos: datosConFijados([["Bienvenida a Ant.md", "star"], ["Recetas", "coffee"], ["Ideas.md", "lightbulb"]], { modo_diario: true }),
      },
      {
        nombreDeLaCamara: "Novela",
        datos: datosConFijados([["Parte I", "book-open"], ["Personajes.md", "users"], ["Parte I/02 La carta.md#La carta", "feather"]]),
      },
      {
        nombreDeLaCamara: "Trabajo",
        datos: datosConFijados([["Proyectos/Sitio web", "rocket"], ["Reuniones", "calendar"]], { modo_tareas: true }),
      },
    ],
  };
}
