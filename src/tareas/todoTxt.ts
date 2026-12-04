/*! Ant: recurrencia y umbral portados de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// Las tareas de una cámara en formato todo.txt (http://todotxt.org), con las extensiones de Tuxedo
// Task (`~/Code/tuxedo`), así el mismo `todo.txt` se puede abrir con las dos apps:
//   (A) 2026-04-28 Llamar al dentista @teléfono +salud ::ana due:2026-05-08 rec:+1m t:-3d
// · `(A)` prioridad, la fecha de creación, `+proyecto`, `@contexto`, `::persona` (a quién le toca),
//   `due:` vence, `rec:` recurrencia, `t:` desde cuándo se muestra (umbral) y `note:` una nota
//   enlazada (una ruta) o `note:"…"` notas escritas en la misma línea.
// · Hecha: `x 2026-05-05 2026-05-01 …` (fecha en que se terminó y la de creación).
// · Subtareas: dos espacios de sangría por nivel. Una tarea y las que tiene debajo con más
//   sangría son una familia: se completan, borran, mueven y editan juntas.
// Todo aquí es lógica pura (sin la ventana ni el disco) para probarla aparte
// (`prueba/automaticas/tareas.prueba.ts`); por eso importa con `.ts` explícito.

/** Una línea de `todo.txt` ya interpretada. `linea` es el texto sin la sangría. */
export interface Tarea {
  linea: string;
  hecha: boolean;
  fechaDeTermino: string | null;
  prioridad: string | null;
  fechaDeCreacion: string | null;
  proyectos: string[];
  contextos: string[];
  personas: string[];
  vence: string | null;
  /** Valor de `rec:` tal cual (por ejemplo `+1m`); se interpreta solo al completar. */
  recurrencia: string | null;
  /** Valor de `t:` tal cual (`2026-08-01` o `-3d`). */
  umbral: string | null;
  /** Lo escrito en `note:"…"`, separado en oraciones. */
  notasEnLaLinea: string[];
  /** Ruta de `note:ruta` (una nota de la cámara), o `null`. */
  enlaceANota: string | null;
  /** Niveles de sangría (dos espacios cada uno). */
  nivel: number;
}

// ── Fechas: siempre como texto `AAAA-MM-DD`, con cuentas en UTC para que la zona horaria no mueva el día ──

const FORMATO_DE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** El día de hoy en la zona del computador, como `AAAA-MM-DD`. */
export function fechaDeHoy(ahora = new Date()): string {
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

/** Interpreta `AAAA-MM-DD` como un día real (el 2026-02-30 no lo es), o `null`. */
export function interpretarFecha(texto: string): Date | null {
  if (!FORMATO_DE_FECHA.test(texto)) return null;
  const [anio, mes, dia] = texto.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia ? fecha : null;
}

/** Un día (de `interpretarFecha` o las cuentas de abajo) como `AAAA-MM-DD`. */
export function escribirFecha(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

/** El día `cantidad` días después (o antes, si es negativa). */
export function sumarDias(fecha: Date, cantidad: number): Date {
  return new Date(fecha.getTime() + cantidad * 86_400_000);
}

/** El día `cantidad` meses después (o antes); el 31 de enero más un mes es el último de febrero. */
export function sumarMeses(fecha: Date, cantidad: number): Date {
  const anio = fecha.getUTCFullYear();
  const mes = fecha.getUTCMonth() + cantidad;
  const ultimoDiaDelMes = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(fecha.getUTCDate(), ultimoDiaDelMes)));
}

/** Si el día es sábado o domingo. */
const esFinDeSemana = (fecha: Date) => fecha.getUTCDay() === 0 || fecha.getUTCDay() === 6;

/** Avanza (o retrocede) `cantidad` días hábiles, de lunes a viernes. */
export function sumarDiasHabiles(fecha: Date, cantidad: number): Date {
  const paso = cantidad < 0 ? -1 : 1;
  let quedan = Math.abs(cantidad);
  let resultado = fecha;
  while (quedan > 0) {
    resultado = sumarDias(resultado, paso);
    if (!esFinDeSemana(resultado)) quedan--;
  }
  return resultado;
}

/** Días que van de `desde` a `hasta` (negativo si `hasta` es antes); `null` si alguna no es fecha. */
export function diasEntre(desde: string, hasta: string): number | null {
  const inicio = interpretarFecha(desde), fin = interpretarFecha(hasta);
  return inicio && fin ? Math.round((fin.getTime() - inicio.getTime()) / 86_400_000) : null;
}

// ── Leer una línea ──

/** Niveles de sangría de una línea: dos espacios por nivel (los tabuladores no cuentan). */
export function nivelDeSangria(lineaCruda: string): number {
  return Math.floor((lineaCruda.length - lineaCruda.replace(/^ +/, "").length) / 2);
}

/** Si la línea empieza con `x ` (hecha): devuelve lo que sigue, o `null`. */
function quitarMarcaDeHecha(texto: string): string | null {
  return /^x[ \t]/.test(texto) ? texto.slice(2).trimStart() : null;
}

/** Si el texto empieza con una fecha real `AAAA-MM-DD` seguida de un espacio (o nada): [fecha, resto]. */
function tomarFechaDelPrincipio(texto: string): [string, string] | null {
  const candidata = texto.slice(0, 10);
  if (!interpretarFecha(candidata)) return null;
  if (texto.length === 10) return [candidata, ""];
  return /[ \t]/.test(texto[10]) ? [candidata, texto.slice(11).trimStart()] : null;
}

/** Si el texto empieza con una prioridad `(A) `: [letra, resto]. */
function tomarPrioridadDelPrincipio(texto: string): [string, string] | null {
  const coincidencia = /^\(([A-Z])\)[ \t]/.exec(texto);
  return coincidencia ? [coincidencia[1], texto.slice(4).trimStart()] : null;
}

/**
 * Las palabras de la línea que no están dentro de comillas: solo esas pueden ser etiquetas (así un
 * `::nombre` escrito dentro de `note:"…"` no asigna a nadie). Devuelve cada palabra con su posición.
 */
export function palabrasSinComillas(texto: string): { palabra: string; inicio: number }[] {
  const palabras: { palabra: string; inicio: number }[] = [];
  let estaEntreComillas = false;
  for (const coincidencia of texto.matchAll(/\S+/g)) {
    const palabra = coincidencia[0];
    const estabaEntreComillas = estaEntreComillas;
    if ((palabra.match(/"/g)?.length ?? 0) % 2 !== 0) estaEntreComillas = !estaEntreComillas;
    if (!estabaEntreComillas && !palabra.includes('"')) palabras.push({ palabra, inicio: coincidencia.index });
  }
  return palabras;
}

/** Si el nombre sirve para un `+proyecto` o `@contexto`: sin espacios ni `+`, `@` o `:`. */
export function esNombreDeEtiquetaValido(nombre: string): boolean {
  return nombre.length > 0 && !/[\s+@:]/.test(nombre);
}

/**
 * Si el nombre sirve para una `::persona`: una palabra que empieza con letra o `_`, sin comillas
 * ni barras, y que con `::` delante no sea una dirección IPv6 (`::1`, `::abcd`): por eso `ed` no
 * sirve y `_ed` sí.
 */
export function esNombreDePersonaValido(nombre: string): boolean {
  return esNombreDeEtiquetaValido(nombre)
    && /^[\p{L}_]/u.test(nombre)
    && !/["'/\\]/.test(nombre)
    && !/^[0-9a-f]{1,4}$/i.test(nombre);
}

/** El nombre de una palabra `::persona` válida, o `null`. */
export function nombreDePersona(palabra: string): string | null {
  return palabra.startsWith("::") && esNombreDePersonaValido(palabra.slice(2)) ? palabra.slice(2) : null;
}

/** Si una clave de `clave:valor` es válida: empieza con letra y sigue con letras, números, `_` o `-`. */
const esClaveValida = (clave: string) => /^[A-Za-z][A-Za-z0-9_-]*$/.test(clave);

/** El primer valor de `clave:valor` (sin comillas) de la línea, o `null`. */
function buscarValor(texto: string, clave: string): string | null {
  for (const palabra of texto.split(/\s+/)) {
    const separador = palabra.indexOf(":");
    if (separador <= 0) continue;
    const valor = palabra.slice(separador + 1);
    if (palabra.slice(0, separador) === clave && valor && !valor.startsWith('"')) return valor;
  }
  return null;
}

/** Lo escrito en `note:"…"`, separado en oraciones (como Tuxedo), o una lista vacía. */
function buscarNotasEnLaLinea(texto: string): string[] {
  const coincidencia = /(?:^|[ \t])note:"([^"]*)"/.exec(texto);
  return coincidencia ? coincidencia[1].split(". ") : [];
}

/** Interpreta una línea de `todo.txt` (con su sangría), o `null` si está vacía. */
export function interpretarLinea(lineaCruda: string): Tarea | null {
  const nivel = nivelDeSangria(lineaCruda);
  const linea = lineaCruda.trim();
  if (!linea) return null;
  let resto = linea;
  let hecha = false;
  let fechaDeTermino: string | null = null;
  const sinMarca = quitarMarcaDeHecha(resto);
  if (sinMarca !== null) {
    hecha = true;
    resto = sinMarca;
    const conFecha = tomarFechaDelPrincipio(resto);
    if (conFecha) [fechaDeTermino, resto] = conFecha;
  }
  let prioridad: string | null = null;
  const conPrioridad = tomarPrioridadDelPrincipio(resto);
  if (conPrioridad) [prioridad, resto] = conPrioridad;
  let fechaDeCreacion: string | null = null;
  const conCreacion = tomarFechaDelPrincipio(resto);
  if (conCreacion) [fechaDeCreacion, resto] = conCreacion;

  const palabras = resto.split(/\s+/).filter(Boolean);
  const conSigno = (signo: string) => palabras.filter((palabra) => palabra.startsWith(signo) && palabra.length > 1).map((palabra) => palabra.slice(1));
  const personas: string[] = [];
  for (const { palabra } of palabrasSinComillas(resto)) {
    const nombre = nombreDePersona(palabra);
    if (nombre && !personas.includes(nombre)) personas.push(nombre);
  }
  const enlace = palabrasSinComillas(resto).map(({ palabra }) => palabra).find((palabra) => palabra.startsWith("note:") && palabra.length > 5);
  return {
    linea,
    hecha,
    fechaDeTermino,
    prioridad,
    fechaDeCreacion,
    proyectos: conSigno("+"),
    contextos: conSigno("@"),
    personas,
    vence: buscarValor(resto, "due"),
    recurrencia: buscarValor(resto, "rec"),
    umbral: buscarValor(resto, "t"),
    notasEnLaLinea: buscarNotasEnLaLinea(resto),
    enlaceANota: enlace ? enlace.slice(5) : null,
    nivel,
  };
}

/** Todas las tareas de un `todo.txt` (las líneas vacías se saltan). */
export function interpretarArchivo(texto: string): Tarea[] {
  return texto.split(/\r?\n/).map(interpretarLinea).filter((tarea): tarea is Tarea => tarea !== null);
}

/** El texto del archivo: cada tarea con su sangría, una por línea. */
export function escribirArchivo(tareas: Tarea[]): string {
  return tareas.map((tarea) => "  ".repeat(tarea.nivel) + tarea.linea + "\n").join("");
}

/** La línea sin `x`, fechas ni prioridad del principio. */
export function cuerpoSinPrefijos(linea: string): string {
  let resto = linea;
  const sinMarca = quitarMarcaDeHecha(resto);
  if (sinMarca !== null) {
    resto = sinMarca;
    resto = tomarFechaDelPrincipio(resto)?.[1] ?? resto;
  }
  resto = tomarPrioridadDelPrincipio(resto)?.[1] ?? resto;
  return tomarFechaDelPrincipio(resto)?.[1] ?? resto;
}

/** Si una palabra es una etiqueta o un `clave:valor` (lo que no es texto de la tarea). */
function esPalabraDeMetadatos(palabra: string): boolean {
  if (nombreDePersona(palabra)) return true;
  if (/^[+@]./.test(palabra)) return true;
  const separador = palabra.indexOf(":");
  return separador > 0 && esClaveValida(palabra.slice(0, separador)) && separador < palabra.length - 1;
}

/** Solo el texto de la tarea: sin prefijos, etiquetas, `clave:valor` ni `note:"…"`. */
export function soloElTexto(linea: string): string {
  const sinNotas = linea.replace(/(?:^|[ \t])[A-Za-z][A-Za-z0-9_-]*:"[^"]*"/g, " ");
  return cuerpoSinPrefijos(sinNotas.trim()).split(/\s+/).filter((palabra) => palabra && !esPalabraDeMetadatos(palabra)).join(" ");
}

// ── Cambiar una tarea: siempre se arma la línea nueva y se vuelve a interpretar, conservando la sangría ──

/** La tarea con otra línea (la sangría queda igual). */
export function conLinea(tarea: Tarea, linea: string): Tarea {
  const nueva = interpretarLinea(linea) ?? interpretarLinea("tarea")!;
  return { ...nueva, nivel: tarea.nivel };
}

/** La tarea marcada como hecha hoy: `x HOY CREACIÓN cuerpo` (sin la prioridad, como manda todo.txt). */
export function marcarHecha(tarea: Tarea, hoy: string): Tarea {
  if (tarea.hecha) return tarea;
  return conLinea(tarea, `x ${hoy} ${tarea.fechaDeCreacion ?? hoy} ${cuerpoSinPrefijos(tarea.linea)}`);
}

/** La tarea sin completar: sin la `x` ni la fecha en que se terminó (la prioridad no vuelve). */
export function desmarcarHecha(tarea: Tarea): Tarea {
  if (!tarea.hecha) return tarea;
  let resto = tarea.linea.replace(/^x[ \t]+/, "");
  if (tarea.fechaDeTermino) resto = tomarFechaDelPrincipio(resto)?.[1] ?? resto;
  return conLinea(tarea, resto);
}

/** La tarea con otra prioridad (o sin ninguna). En una hecha va después de la `x` y su fecha. */
export function ponerPrioridad(tarea: Tarea, prioridad: string | null): Tarea {
  let prefijo = "";
  let contenido = tarea.linea;
  const sinMarca = quitarMarcaDeHecha(contenido);
  if (sinMarca !== null) {
    const despuesDeLaFecha = tomarFechaDelPrincipio(sinMarca)?.[1] ?? sinMarca;
    prefijo = tarea.linea.slice(0, tarea.linea.length - despuesDeLaFecha.length);
    contenido = despuesDeLaFecha;
  }
  const cuerpo = tomarPrioridadDelPrincipio(contenido)?.[1] ?? contenido;
  const separador = prefijo && !/\s$/.test(prefijo) ? " " : "";
  return conLinea(tarea, prioridad ? `${prefijo}${separador}(${prioridad}) ${cuerpo}` : `${prefijo}${cuerpo}`);
}

/** La prioridad que sigue al tocar `p`: A → B → C → ninguna → A. */
export function prioridadSiguiente(prioridad: string | null): string | null {
  if (prioridad === null) return "A";
  if (prioridad === "A") return "B";
  if (prioridad === "B") return "C";
  return null;
}

/** Qué clase de etiqueta: proyecto `+`, contexto `@` o persona `::`. */
export type ClaseDeEtiqueta = "proyecto" | "contexto" | "persona";
export const SIGNO_DE_LA_ETIQUETA: Record<ClaseDeEtiqueta, string> = { proyecto: "+", contexto: "@", persona: "::" };

/** Las etiquetas de esa clase que tiene la tarea. */
export function etiquetasDeLaTarea(tarea: Tarea, clase: ClaseDeEtiqueta): string[] {
  return clase === "proyecto" ? tarea.proyectos : clase === "contexto" ? tarea.contextos : tarea.personas;
}

/** Si el nombre sirve para esa clase de etiqueta. */
export function esNombreValidoPara(clase: ClaseDeEtiqueta, nombre: string): boolean {
  return clase === "persona" ? esNombreDePersonaValido(nombre) : esNombreDeEtiquetaValido(nombre);
}

/** La tarea con la etiqueta agregada al final (si ya la tenía, igual). */
export function agregarEtiqueta(tarea: Tarea, clase: ClaseDeEtiqueta, nombre: string): Tarea {
  if (etiquetasDeLaTarea(tarea, clase).includes(nombre)) return tarea;
  return conLinea(tarea, `${tarea.linea.trimEnd()} ${SIGNO_DE_LA_ETIQUETA[clase]}${nombre}`);
}

/** La tarea sin esa etiqueta (todas las veces que aparezca fuera de comillas). */
export function quitarEtiqueta(tarea: Tarea, clase: ClaseDeEtiqueta, nombre: string): Tarea {
  const buscada = `${SIGNO_DE_LA_ETIQUETA[clase]}${nombre}`;
  let linea = tarea.linea;
  for (const { palabra, inicio } of palabrasSinComillas(tarea.linea).reverse()) {
    if (palabra !== buscada) continue;
    const fin = inicio + palabra.length;
    const conEspacio = /\s/.test(linea[fin] ?? "") ? fin + 1 : fin;
    linea = linea.slice(0, inicio) + linea.slice(conEspacio);
  }
  return conLinea(tarea, linea.trimEnd());
}

/** Agrega la etiqueta si no la tiene o la quita si la tiene (las teclas `c` y `m`). */
export function alternarEtiqueta(tarea: Tarea, clase: ClaseDeEtiqueta, nombre: string): Tarea {
  return etiquetasDeLaTarea(tarea, clase).includes(nombre) ? quitarEtiqueta(tarea, clase, nombre) : agregarEtiqueta(tarea, clase, nombre);
}

/**
 * La línea con `clave:valor` cambiado (el primero; los repetidos se quitan), agregado al final si
 * no estaba, o quitado si `valor` es `null`. No toca el texto entre comillas.
 */
export function cambiarValorEnLaLinea(linea: string, clave: string, valor: string | null): string {
  const prefijo = `${clave}:`;
  const encontradas = palabrasSinComillas(linea).filter(({ palabra }) => palabra.startsWith(prefijo));
  let resultado = linea;
  encontradas.reverse().forEach(({ palabra, inicio }, posicionDesdeElFinal) => {
    const esLaPrimera = posicionDesdeElFinal === encontradas.length - 1;
    const fin = inicio + palabra.length;
    if (esLaPrimera && valor !== null) {
      resultado = resultado.slice(0, inicio) + prefijo + valor + resultado.slice(fin);
    } else {
      const desde = inicio > 0 && /[ \t]/.test(resultado[inicio - 1]) ? inicio - 1 : inicio;
      resultado = resultado.slice(0, desde) + resultado.slice(fin);
    }
  });
  if (encontradas.length === 0 && valor !== null) resultado = `${resultado.trimEnd()} ${prefijo}${valor}`;
  return resultado;
}

/** La tarea con `due:`, `rec:`, `t:` o `note:` cambiado o quitado. */
export function cambiarValor(tarea: Tarea, clave: string, valor: string | null): Tarea {
  return conLinea(tarea, cambiarValorEnLaLinea(tarea.linea, clave, valor));
}

// ── Familias: una tarea y sus subtareas ──

/** El índice del padre de una tarea (la más cercana de arriba con menos sangría), o `null`. */
export function indiceDelPadre(tareas: Tarea[], indice: number): number | null {
  const nivel = tareas[indice]?.nivel ?? 0;
  for (let i = indice - 1; i >= 0; i--) if (tareas[i].nivel < nivel) return i;
  return null;
}

/** Los índices de la familia de una tarea: ella y las que siguen con más sangría. */
export function indicesDeLaFamilia(tareas: Tarea[], indice: number): number[] {
  const indices = [indice];
  for (let i = indice + 1; i < tareas.length && tareas[i].nivel > tareas[indice].nivel; i++) indices.push(i);
  return indices;
}

/** La tarea de más arriba de la familia (la que decide los filtros de todas). */
export function raizDeLaFamilia(tareas: Tarea[], indice: number): number {
  let raiz = indice;
  for (let padre = indiceDelPadre(tareas, raiz); padre !== null; padre = indiceDelPadre(tareas, raiz)) raiz = padre;
  return raiz;
}

// ── Recurrencia (`rec:`) y umbral (`t:`) ──

export type UnidadDeTiempo = "d" | "b" | "w" | "m" | "y";

/** `rec:[+]N unidad`: cada N días (d), días hábiles (b), semanas, meses o años; `+` es estricta (cuenta desde el vencimiento anterior). */
export interface Recurrencia {
  estricta: boolean;
  cantidad: number;
  unidad: UnidadDeTiempo;
}

/** Interpreta el valor de `rec:` (`+1m`, `3b`…), o `null` si no se entiende. */
export function interpretarRecurrencia(valor: string): Recurrencia | null {
  const coincidencia = /^(\+?)(\d+)([dbwmy])$/.exec(valor);
  if (!coincidencia || Number(coincidencia[2]) === 0) return null;
  return { estricta: coincidencia[1] === "+", cantidad: Number(coincidencia[2]), unidad: coincidencia[3] as UnidadDeTiempo };
}

/** El día `cantidad` unidades después (o antes, si es negativa). */
export function avanzarFecha(fecha: Date, cantidad: number, unidad: UnidadDeTiempo): Date {
  if (unidad === "d") return sumarDias(fecha, cantidad);
  if (unidad === "w") return sumarDias(fecha, cantidad * 7);
  if (unidad === "m") return sumarMeses(fecha, cantidad);
  if (unidad === "y") return sumarMeses(fecha, cantidad * 12);
  return sumarDiasHabiles(fecha, cantidad);
}

/**
 * La línea de la vez siguiente de una tarea recurrente, al completarla: con `due:` corrido (desde
 * su vencimiento si es estricta, o desde hoy) y creada hoy, con su prioridad. `null` si no aplica.
 */
export function lineaDeLaVezSiguiente(tarea: Tarea, hoy: string): string | null {
  const recurrencia = tarea.recurrencia ? interpretarRecurrencia(tarea.recurrencia) : null;
  const diaDeHoy = interpretarFecha(hoy);
  if (!recurrencia || !diaDeHoy) return null;
  const desde = recurrencia.estricta ? (tarea.vence && interpretarFecha(tarea.vence)) || diaDeHoy : diaDeHoy;
  const venceLaProxima = escribirFecha(avanzarFecha(desde, recurrencia.cantidad, recurrencia.unidad));
  let yaTieneVencimiento = false;
  const palabras = cuerpoSinPrefijos(tarea.linea).split(/\s+/).filter(Boolean).flatMap((palabra) => {
    if (!palabra.startsWith("due:") || palabra.length === 4) return [palabra];
    if (yaTieneVencimiento) return [];
    yaTieneVencimiento = true;
    return [`due:${venceLaProxima}`];
  });
  if (!yaTieneVencimiento) palabras.push(`due:${venceLaProxima}`);
  return `${tarea.prioridad ? `(${tarea.prioridad}) ` : ""}${hoy} ${palabras.join(" ")}`;
}

/** Lo que identifica a una tarea recurrente sin su vencimiento (para no crear dos veces la próxima). */
function identidadDeLaRecurrencia(linea: string): string {
  return cuerpoSinPrefijos(linea).split(/\s+/).filter((palabra) => palabra && !palabra.startsWith("due:")).join(" ");
}

/** El día desde el que se muestra una tarea con `t:` (fecha, o relativo a su vencimiento o creación), o `null`. */
export function diaDelUmbral(tarea: Tarea): string | null {
  if (!tarea.umbral) return null;
  if (interpretarFecha(tarea.umbral)) return tarea.umbral;
  const coincidencia = /^([+-]?)(\d+)([dbwm])$/.exec(tarea.umbral);
  const ancla = interpretarFecha(tarea.vence ?? "") ?? interpretarFecha(tarea.fechaDeCreacion ?? "");
  if (!coincidencia || !ancla) return null;
  const cantidad = Number(coincidencia[2]) * (coincidencia[1] === "-" ? -1 : 1);
  return escribirFecha(avanzarFecha(ancla, cantidad, coincidencia[3] as UnidadDeTiempo));
}

/** Si la tarea todavía no se muestra (su umbral es después de hoy). Un umbral que no se entiende no la esconde. */
export function esDelFuturo(tarea: Tarea, hoy: string): boolean {
  const dia = diaDelUmbral(tarea);
  return dia !== null && dia > hoy;
}

// ── Cambios en la lista: devuelven una lista nueva (la de antes queda para deshacer) ──

/** Resultado de completar o reabrir: la lista nueva y, si se creó, dónde quedó la vez siguiente. */
export interface ResultadoDeCompletar {
  tareas: Tarea[];
  indiceDeLaSiguiente: number | null;
}

/**
 * Completa la tarea y toda su familia (o la reabre, si estaba hecha). Si es recurrente, agrega la
 * vez siguiente después de la familia, salvo que ya haya una abierta igual.
 */
export function alternarHecha(tareas: Tarea[], indice: number, hoy: string): ResultadoDeCompletar {
  const tarea = tareas[indice];
  const familia = indicesDeLaFamilia(tareas, indice);
  const nuevas = tareas.slice();
  for (const i of familia) nuevas[i] = tarea.hecha ? desmarcarHecha(nuevas[i]) : marcarHecha(nuevas[i], hoy);
  if (tarea.hecha) return { tareas: nuevas, indiceDeLaSiguiente: null };
  const lineaSiguiente = lineaDeLaVezSiguiente(tarea, hoy);
  if (!lineaSiguiente) return { tareas: nuevas, indiceDeLaSiguiente: null };
  const identidad = identidadDeLaRecurrencia(lineaSiguiente);
  const yaHayUna = nuevas.some((otra, i) => i !== indice && !otra.hecha && identidadDeLaRecurrencia(otra.linea) === identidad);
  if (yaHayUna) return { tareas: nuevas, indiceDeLaSiguiente: null };
  const indiceDeLaSiguiente = indice + familia.length;
  nuevas.splice(indiceDeLaSiguiente, 0, { ...interpretarLinea(lineaSiguiente)!, nivel: tarea.nivel });
  return { tareas: nuevas, indiceDeLaSiguiente };
}

/** Completa varias (cada una con su familia); solo las elegidas crean su vez siguiente. */
export function completarVarias(tareas: Tarea[], indices: number[], hoy: string): Tarea[] {
  let resultado = tareas;
  // De abajo hacia arriba: así insertar la vez siguiente no corre los índices que faltan.
  for (const indice of [...new Set(indices)].sort((a, b) => b - a)) {
    if (!resultado[indice] || resultado[indice].hecha) continue;
    resultado = alternarHecha(resultado, indice, hoy).tareas;
  }
  return resultado;
}

/** Borra varias tareas, cada una con su familia. */
export function borrarVarias(tareas: Tarea[], indices: number[]): Tarea[] {
  const quitadas = new Set(indices.flatMap((indice) => (tareas[indice] ? indicesDeLaFamilia(tareas, indice) : [])));
  return tareas.filter((_tarea, i) => !quitadas.has(i));
}

/** Corre la familia un nivel a la derecha (la vuelve subtarea de la de arriba) o a la izquierda. */
export function moverSangria(tareas: Tarea[], indice: number, paso: 1 | -1): Tarea[] {
  const tarea = tareas[indice];
  if (!tarea) return tareas;
  if (paso < 0 && tarea.nivel === 0) return tareas;
  // Solo puede ser subtarea de la de arriba si queda a lo sumo un nivel más adentro que ella.
  if (paso > 0 && (indice === 0 || tareas[indice - 1].nivel < tarea.nivel)) return tareas;
  const familia = new Set(indicesDeLaFamilia(tareas, indice));
  return tareas.map((otra, i) => (familia.has(i) ? { ...otra, nivel: otra.nivel + paso } : otra));
}

/** Si se puede correr a la derecha (hay una tarea arriba que pueda ser su padre). */
export const sePuedeMeterDentro = (tareas: Tarea[], indice: number) =>
  indice > 0 && tareas[indice - 1].nivel >= (tareas[indice]?.nivel ?? 0);

/** Una línea de un borrador (agregar o editar una familia): su nivel relativo a la primera y su texto. */
export interface LineaDelBorrador {
  nivel: number;
  texto: string;
}

/** Una tarea nueva: con la fecha de creación de hoy si no trae una (después de la prioridad). */
export function lineaNueva(texto: string, hoy: string): string {
  const limpio = texto.trim();
  if (/^x[ \t]/.test(limpio)) return limpio;
  const conPrioridad = tomarPrioridadDelPrincipio(limpio);
  const cuerpo = conPrioridad ? conPrioridad[1] : limpio;
  if (tomarFechaDelPrincipio(cuerpo)) return limpio;
  return conPrioridad ? `(${conPrioridad[0]}) ${hoy} ${cuerpo}` : `${hoy} ${cuerpo}`;
}

/** Las líneas del borrador como tareas a partir de `nivelBase` (las vacías se saltan). */
function tareasDelBorrador(lineas: LineaDelBorrador[], nivelBase: number, prepararLinea: (texto: string) => string): Tarea[] {
  return lineas
    .filter((linea) => linea.texto.trim())
    .map((linea) => ({ ...interpretarLinea(prepararLinea(linea.texto))!, nivel: nivelBase + linea.nivel }));
}

/** Agrega una familia nueva al final de la lista; devuelve la lista y dónde quedó. */
export function agregarFamilia(tareas: Tarea[], lineas: LineaDelBorrador[], hoy: string): { tareas: Tarea[]; indice: number } {
  const nuevas = tareasDelBorrador(lineas, 0, (texto) => lineaNueva(texto, hoy));
  return { tareas: [...tareas, ...nuevas], indice: tareas.length };
}

/**
 * Reemplaza la familia de `indice` por las líneas del borrador (la primera es la tarea misma). Las
 * subtareas nuevas llevan la fecha de creación de hoy; las que ya existían quedan como se escribieron.
 */
export function reemplazarFamilia(tareas: Tarea[], indice: number, lineas: LineaDelBorrador[], hoy: string): Tarea[] {
  const familia = indicesDeLaFamilia(tareas, indice);
  const lineasDeAntes = new Set(familia.map((i) => tareas[i].linea));
  const nuevas = tareasDelBorrador(lineas, tareas[indice].nivel, (texto) => (lineasDeAntes.has(texto.trim()) ? texto.trim() : lineaNueva(texto, hoy)));
  const resultado = tareas.slice();
  resultado.splice(indice, familia.length, ...nuevas);
  return resultado;
}

/** Las líneas de una familia para editarla en el borrador (niveles relativos a la primera). */
export function lineasDeLaFamilia(tareas: Tarea[], indice: number): LineaDelBorrador[] {
  return indicesDeLaFamilia(tareas, indice).map((i) => ({ nivel: tareas[i].nivel - tareas[indice].nivel, texto: tareas[i].linea }));
}

/**
 * Archivar: las tareas hechas pasan a `done.txt`. Una subtarea abierta de un padre hecho queda
 * (y sube al nivel que le corresponda), así nada pendiente se archiva.
 */
export function separarLasHechas(tareas: Tarea[]): { quedan: Tarea[]; archivadas: Tarea[] } {
  const quedan = tareas.filter((tarea) => !tarea.hecha);
  const archivadas = tareas.filter((tarea) => tarea.hecha).map((tarea) => ({ ...tarea, nivel: 0 }));
  return { quedan: normalizarSangrias(quedan), archivadas };
}

/** Corrige las sangrías que quedaron saltando más de un nivel (al sacar un padre del medio). */
export function normalizarSangrias(tareas: Tarea[]): Tarea[] {
  const resultado: Tarea[] = [];
  for (const tarea of tareas) {
    const maximo = resultado.length ? resultado[resultado.length - 1].nivel + 1 : 0;
    resultado.push(tarea.nivel > maximo ? { ...tarea, nivel: maximo } : tarea);
  }
  return resultado;
}

// ── Notas enlazadas ──

/**
 * La carpeta de las tareas: `Tasks`, con el `todo.txt`, el `done.txt` y las notas de las tareas
 * (`note:Tasks/…`). Va dentro de la cámara (con una lista por cámara) o dentro de la «cámara de la
 * reina» (con una para todo el hormiguero); la crea Rust (`preparar_carpeta_de_tareas`) al
 * activar la lista, y nunca se borra al desactivarla.
 */
export const CARPETA_DE_LAS_NOTAS_DE_TAREAS = "Tasks";

/** La cámara del hormiguero donde va la lista de tareas de todo el hormiguero, como en una colonia. */
export const CAMARA_DE_LA_REINA = "Queen's chamber";

/** El nombre de la cámara de la reina: la que ya exista (sin importar mayúsculas) o `Queen's chamber`. */
export function nombreDeLaCamaraDeLaReina(camarasDelHormiguero: string[]): string {
  return camarasDelHormiguero.find((nombre) => nombre.toLowerCase() === CAMARA_DE_LA_REINA.toLowerCase()) ?? CAMARA_DE_LA_REINA;
}

/** Un nombre de archivo a partir del texto de la tarea: minúsculas, sin tildes, con guiones. */
export function nombreDeArchivoParaLaTarea(tarea: Tarea): string {
  const texto = soloElTexto(tarea.linea) || "task";
  const nombre = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${(nombre || "task").slice(0, 60)}.md`;
}

/** El texto inicial de la nota de una tarea (como la plantilla de Tuxedo): su título y sus datos. */
export function textoInicialDeLaNota(tarea: Tarea, nombresDeLosDatos: Record<"prioridad" | "creada" | "vence" | "proyectos" | "contextos" | "personas" | "datos" | "notas", string>): string {
  const filas: string[] = [];
  if (tarea.prioridad) filas.push(`- ${nombresDeLosDatos.prioridad}: ${tarea.prioridad}`);
  if (tarea.fechaDeCreacion) filas.push(`- ${nombresDeLosDatos.creada}: ${tarea.fechaDeCreacion}`);
  if (tarea.vence) filas.push(`- ${nombresDeLosDatos.vence}: ${tarea.vence}`);
  if (tarea.proyectos.length) filas.push(`- ${nombresDeLosDatos.proyectos}: ${tarea.proyectos.map((nombre) => `+${nombre}`).join(" ")}`);
  if (tarea.contextos.length) filas.push(`- ${nombresDeLosDatos.contextos}: ${tarea.contextos.map((nombre) => `@${nombre}`).join(" ")}`);
  if (tarea.personas.length) filas.push(`- ${nombresDeLosDatos.personas}: ${tarea.personas.map((nombre) => `::${nombre}`).join(" ")}`);
  return `# ${soloElTexto(tarea.linea) || "Task"}\n\n## ${nombresDeLosDatos.datos}\n\n${filas.join("\n")}${filas.length ? "\n" : ""}\n## ${nombresDeLosDatos.notas}\n\n`;
}

// ── Búsqueda ──

/**
 * Si las letras de `busqueda` aparecen en `texto` en orden (con lo que sea en medio), sin que
 * importen mayúsculas: devuelve sus posiciones (para resaltarlas), o `null`.
 */
export function coincideEnOrden(texto: string, busqueda: string): number[] | null {
  if (!busqueda) return null;
  const letras = [...busqueda.toLowerCase()];
  const posiciones: number[] = [];
  let siguiente = 0;
  [...texto].forEach((letra, posicion) => {
    if (siguiente < letras.length && letra.toLowerCase() === letras[siguiente]) {
      posiciones.push(posicion);
      siguiente++;
    }
  });
  return siguiente === letras.length ? posiciones : null;
}

// ── Partes de la línea para mostrarla con colores (en Detalles) ──

export type ClaseDeParte = "texto" | "prioridad" | "fecha" | "proyecto" | "contexto" | "persona" | "valor" | "enlace" | "hecha";

/** La línea en partes: cada una con su clase, para dibujarla resaltada. */
export function partesDeLaLinea(linea: string): { texto: string; clase: ClaseDeParte }[] {
  const partes: { texto: string; clase: ClaseDeParte }[] = [];
  const hecha = /^x[ \t]/.test(linea);
  for (const coincidencia of linea.matchAll(/(\s+)|(\S+)/g)) {
    const palabra = coincidencia[0];
    let clase: ClaseDeParte = hecha ? "hecha" : "texto";
    if (/^\s+$/.test(palabra)) clase = "texto";
    else if (/^\([A-Z]\)$/.test(palabra)) clase = "prioridad";
    else if (interpretarFecha(palabra)) clase = "fecha";
    else if (/^https?:\/\/\S+$/.test(palabra)) clase = "enlace";
    else if (nombreDePersona(palabra)) clase = "persona";
    else if (/^\+\S/.test(palabra)) clase = "proyecto";
    else if (/^@\S/.test(palabra)) clase = "contexto";
    else if (esPalabraDeMetadatos(palabra)) clase = "valor";
    partes.push({ texto: palabra, clase });
  }
  return partes;
}
