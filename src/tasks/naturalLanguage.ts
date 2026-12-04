/*! Ant: lenguaje natural portado del `nl.rs` de Tuxedo (https://github.com/webstonehq/tuxedo), licencia MIT,
 * © 2026 Webstone Technologies Inc. Texto completo en THIRD_PARTY_LICENSES.md. */
// Agregar una tarea escribiendo como se habla, en inglés o en español (como el «natural-language
// add» de Tuxedo Task, al que se le sumó el español): «Pagar el arriendo cada mes el 5, mostrar 3
// días antes, proyecto casa» se vuelve `Pagar el arriendo +casa due:2026-01-05 rec:+1m t:-3d`.
// Se reconocen fechas (hoy, mañana, el viernes, en 3 días, 15 de abril, tomorrow, next friday…),
// recurrencias (cada semana, mensual, cada otro viernes, every business day…), el umbral (mostrar 3
// días antes / show 3 days before), `proyecto X` / `contexto X`, la prioridad (prioridad alta,
// high priority) y las etiquetas escritas con su signo (`+casa`, `@banco`, `::ana`).
// Es todo local y por reglas: sin red. Si la línea ya trae `due:`, `rec:` o `t:`, se deja tal cual.
// El borrador muestra la línea interpretada antes de guardarla, así nada cambia sin que se vea.

import { escribirFecha, interpretarFecha, nombreDePersona, esNombreDeEtiquetaValido, sumarDias, sumarMeses } from "./todoTxt.ts";

/** Lo que se sacó de lo escrito: cada campo vacío si no se dijo nada de él. */
export interface LineaInterpretada {
  texto: string;
  vence: string | null;
  recurrencia: string | null;
  umbral: string | null;
  proyectos: string[];
  contextos: string[];
  personas: string[];
  prioridad: string | null;
}

/** Una palabra de lo escrito: dónde está y cómo se compara (minúsculas, sin tildes ni puntuación al final). */
interface Palabra {
  original: string;
  normal: string;
  usada: boolean;
}

/** Quita tildes y pasa a minúsculas, para comparar «Miércoles» con «miercoles». */
const normalizar = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Quita la puntuación pegada a una palabra («viernes,» → «viernes»). */
const sinPuntuacion = (texto: string) => texto.replace(/^[¿¡(]+/, "").replace(/[,.;:!?)]+$/, "");

const DIAS_DE_LA_SEMANA: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
  domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6,
};
const MESES: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6,
  july: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
  enero: 1, ene: 1, febrero: 2, marzo: 3, abril: 4, abr: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, ago: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12, dic: 12,
};
const NUMEROS_EN_PALABRAS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
};
const ORDINALES: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, primero: 1,
};
/** Unidades de tiempo en los dos idiomas, con su letra de todo.txt. */
const UNIDADES: Record<string, "d" | "w" | "m" | "y"> = {
  day: "d", days: "d", week: "w", weeks: "w", month: "m", months: "m", year: "y", years: "y",
  dia: "d", dias: "d", semana: "w", semanas: "w", mes: "m", meses: "m", ano: "y", anos: "y",
};
const RECURRENCIAS_DE_UNA_PALABRA: Record<string, string> = {
  daily: "+1d", weekly: "+1w", biweekly: "+2w", monthly: "+1m", yearly: "+1y", annually: "+1y",
  diario: "+1d", diaria: "+1d", diariamente: "+1d", semanal: "+1w", semanalmente: "+1w", quincenal: "+2w",
  mensual: "+1m", mensualmente: "+1m", anual: "+1y", anualmente: "+1y",
};
/** Palabras que hacen pensar que lo escrito tiene algo que interpretar. */
const PALABRAS_QUE_DISPARAN = new Set([
  "today", "tonight", "tomorrow", "yesterday", "every", "each", "project", "proj", "context", "ctx", "priority", "before", "starting", "due", "by",
  "hoy", "manana", "ayer", "cada", "todos", "todas", "proyecto", "contexto", "prioridad", "antes", "desde", "para", "el", "proximo", "proxima",
  ...Object.keys(DIAS_DE_LA_SEMANA), ...Object.keys(RECURRENCIAS_DE_UNA_PALABRA),
]);

/** Un número escrito con cifras o con palabras («3», «tres», «three»). */
function leerNumero(palabra: string | undefined): number | null {
  if (palabra === undefined) return null;
  if (/^\d+$/.test(palabra)) return Number(palabra);
  return NUMEROS_EN_PALABRAS[palabra] ?? null;
}

/** Un día del mes: «15», «15th», «1st», «first», «primero». */
function leerDiaDelMes(palabra: string | undefined): number | null {
  if (palabra === undefined) return null;
  const numero = /^(\d{1,2})(st|nd|rd|th|ro|o)?$/.exec(palabra);
  const dia = numero ? Number(numero[1]) : ORDINALES[palabra] ?? null;
  return dia !== null && dia >= 1 && dia <= 31 ? dia : null;
}

/** Si lo escrito ya trae `due:`, `rec:` o `t:` (está en el formato de todo.txt). */
function yaTieneValores(texto: string): boolean {
  return /(^|\s)(due|rec|t):\S/.test(texto);
}

/**
 * Si vale la pena interpretar lo escrito: no trae `due:`, `rec:` ni `t:` y tiene alguna palabra de
 * fechas, recurrencia, proyecto, prioridad… (es una primera mirada barata; puede no sacar nada).
 */
export function pareceLenguajeNatural(texto: string): boolean {
  if (yaTieneValores(texto)) return false;
  const palabras = texto.split(/\s+/).map((palabra) => normalizar(sinPuntuacion(palabra)));
  return palabras.some((palabra, i) =>
    PALABRAS_QUE_DISPARAN.has(palabra) || MESES[palabra] !== undefined
    || ((palabra === "in" || palabra === "en") && leerNumero(palabras[i + 1]) !== null && UNIDADES[palabras[i + 2]] !== undefined),
  );
}

/** El próximo día de la semana pedido; con `estricto`, si es hoy se pasa a la semana siguiente. */
function proximoDiaDeLaSemana(hoy: Date, diaBuscado: number, estricto: boolean): Date {
  let diferencia = (diaBuscado - hoy.getUTCDay() + 7) % 7;
  if (diferencia === 0 && estricto) diferencia = 7;
  return sumarDias(hoy, diferencia);
}

/** `hoy` más `cantidad` unidades (d, w, m, y). */
function sumarUnidades(hoy: Date, cantidad: number, unidad: "d" | "w" | "m" | "y"): Date {
  if (unidad === "d") return sumarDias(hoy, cantidad);
  if (unidad === "w") return sumarDias(hoy, cantidad * 7);
  if (unidad === "m") return sumarMeses(hoy, cantidad);
  return sumarMeses(hoy, cantidad * 12);
}

/** Un día de un mes de este año, o del próximo si ya pasó (cuando no se dijo el año). */
function diaDelMesQueViene(hoy: Date, mes: number, dia: number, anio: number | null): Date | null {
  const fecha = interpretarFecha(`${anio ?? hoy.getUTCFullYear()}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`);
  if (!fecha) return null;
  if (anio === null && fecha < hoy) return diaDelMesQueViene(hoy, mes, dia, hoy.getUTCFullYear() + 1);
  return fecha;
}

/** Interpreta lo escrito. Paso a paso, cada parte reconocida se marca como usada y no vuelve a contar. */
class Interprete {
  private readonly palabras: Palabra[];
  private readonly hoy: Date;
  readonly resultado: LineaInterpretada = { texto: "", vence: null, recurrencia: null, umbral: null, proyectos: [], contextos: [], personas: [], prioridad: null };

  // Sin «propiedades en el constructor» de TypeScript: Node corre estas pruebas quitando solo los tipos.
  constructor(texto: string, hoy: Date) {
    this.hoy = hoy;
    this.palabras = texto.split(/\s+/).filter(Boolean).map((original) => ({ original, normal: normalizar(sinPuntuacion(original)), usada: false }));
  }

  /** La palabra normalizada en esa posición, si existe y no se usó. */
  private libre(posicion: number): string | undefined {
    const palabra = this.palabras[posicion];
    return palabra && !palabra.usada ? palabra.normal : undefined;
  }

  /** Marca como usadas `cantidad` palabras desde `desde`. */
  private usar(desde: number, cantidad: number) {
    for (let i = desde; i < desde + cantidad; i++) this.palabras[i].usada = true;
  }

  /** Corre todos los pasos, en el mismo orden que Tuxedo. */
  interpretar(): LineaInterpretada | null {
    this.prioridadAlPrincipio();
    this.etiquetasConSigno();
    this.umbral();
    const diaDeLaRecurrencia = this.recurrencia();
    this.fecha(diaDeLaRecurrencia);
    this.proyectosYContextos();
    this.prioridadEnPalabras();
    this.resultado.texto = this.textoQueQueda();
    const resultado = this.resultado;
    const seSacoAlgo = resultado.vence || resultado.recurrencia || resultado.umbral || resultado.proyectos.length
      || resultado.contextos.length || resultado.personas.length || resultado.prioridad;
    return seSacoAlgo ? resultado : null;
  }

  /** `(A) ` escrito al principio. */
  private prioridadAlPrincipio() {
    const primera = this.palabras[0]?.original;
    if (primera && /^\([A-Z]\)$/.test(primera)) {
      this.resultado.prioridad = primera[1];
      this.usar(0, 1);
    }
  }

  /** `+proyecto`, `@contexto` y `::persona` (fuera de comillas). */
  private etiquetasConSigno() {
    let comillasAbiertas = 0;
    this.palabras.forEach((palabra, i) => {
      const estaEntreComillas = comillasAbiertas % 2 === 1;
      comillasAbiertas += palabra.original.match(/"/g)?.length ?? 0;
      if (estaEntreComillas) return;
      const original = sinPuntuacion(palabra.original);
      const agregar = (lista: string[], nombre: string) => {
        if (!esNombreDeEtiquetaValido(nombre)) return;
        if (!lista.includes(nombre)) lista.push(nombre);
        this.usar(i, 1);
      };
      const persona = nombreDePersona(original);
      if (persona) agregar(this.resultado.personas, persona);
      else if (/^\+\S/.test(original)) agregar(this.resultado.proyectos, original.slice(1));
      else if (/^@\S/.test(original)) agregar(this.resultado.contextos, original.slice(1));
    });
  }

  /** «show 3 days before [the due date]» o «mostrar 3 días antes [del vencimiento]». */
  private umbral() {
    for (let i = 0; i + 2 < this.palabras.length; i++) {
      const cantidad = leerNumero(this.libre(i));
      const unidad = UNIDADES[this.libre(i + 1) ?? ""];
      if (cantidad === null || !unidad || unidad === "y" || (this.libre(i + 2) !== "before" && this.libre(i + 2) !== "antes")) continue;
      let inicio = i;
      const PREAMBULO = ["show", "the", "todo", "task", "item", "me", "it", "mostrar", "mostrarla", "mostrarlo", "muestrala", "muestralo", "mostrandola", "la", "tarea"];
      while (inicio > 0 && PREAMBULO.includes(this.libre(inicio - 1) ?? "")) inicio--;
      if (!this.palabras.slice(inicio, i).some((palabra) => palabra.normal.startsWith("show") || palabra.normal.startsWith("most") || palabra.normal.startsWith("muest"))) inicio = i;
      let fin = i + 3;
      const FINALES = ["the", "due", "date", "del", "de", "la", "fecha", "vencimiento", "limite"];
      while (fin < this.palabras.length && FINALES.includes(this.libre(fin) ?? "")) fin++;
      this.usar(inicio, fin - inicio);
      this.resultado.umbral = `-${cantidad}${unidad}`;
      return;
    }
  }

  /** «daily», «every 2 weeks», «every other friday», «cada lunes», «todos los días», «mensual»… Devuelve el día de la semana si se dijo uno. */
  private recurrencia(): number | null {
    for (let i = 0; i < this.palabras.length; i++) {
      const palabra = this.libre(i);
      if (palabra === undefined) continue;
      if (RECURRENCIAS_DE_UNA_PALABRA[palabra]) {
        this.resultado.recurrencia = RECURRENCIAS_DE_UNA_PALABRA[palabra];
        this.usar(i, 1);
        return null;
      }
      let desde = i + 1;
      if (palabra === "todos" || palabra === "todas") {
        if (this.libre(i + 1) !== "los" && this.libre(i + 1) !== "las") continue;
        desde = i + 2;
      } else if (palabra !== "every" && palabra !== "each" && palabra !== "cada") continue;
      const encontrada = this.restoDeLaRecurrencia(desde);
      if (!encontrada) continue;
      this.resultado.recurrencia = encontrada.valor;
      this.usar(i, desde - i + encontrada.palabras);
      return encontrada.diaDeLaSemana;
    }
    return null;
  }

  /** Lo que sigue a «every» / «cada» / «todos los»: cuántas palabras usa, el valor de `rec:` y el día de la semana, si hay. */
  private restoDeLaRecurrencia(desde: number): { valor: string; palabras: number; diaDeLaSemana: number | null } | null {
    const primera = this.libre(desde) ?? "";
    const segunda = this.libre(desde + 1) ?? "";
    if (primera === "weekday") return { valor: "+1b", palabras: 1, diaDeLaSemana: null };
    if (primera === "business" && (segunda === "day" || segunda === "days")) return { valor: "+1b", palabras: 2, diaDeLaSemana: null };
    if ((primera === "dia" || primera === "dias") && (segunda === "habil" || segunda === "habiles" || segunda === "laboral" || segunda === "laborales")) {
      return { valor: "+1b", palabras: 2, diaDeLaSemana: null };
    }
    if (primera === "other" || primera === "otro" || primera === "otra") {
      if (DIAS_DE_LA_SEMANA[segunda] !== undefined) return { valor: "+2w", palabras: 2, diaDeLaSemana: DIAS_DE_LA_SEMANA[segunda] };
      if (UNIDADES[segunda]) return { valor: `+2${UNIDADES[segunda]}`, palabras: 2, diaDeLaSemana: null };
      return null;
    }
    if (DIAS_DE_LA_SEMANA[primera] !== undefined) return { valor: "+1w", palabras: 1, diaDeLaSemana: DIAS_DE_LA_SEMANA[primera] };
    const cantidad = leerNumero(primera);
    if (cantidad !== null && UNIDADES[segunda]) return { valor: `+${cantidad}${UNIDADES[segunda]}`, palabras: 2, diaDeLaSemana: null };
    if (UNIDADES[primera]) return { valor: `+1${UNIDADES[primera]}`, palabras: 1, diaDeLaSemana: null };
    return null;
  }

  /** La primera fecha que se reconozca; si no hay pero la recurrencia dijo un día de la semana, el próximo de ese día. */
  private fecha(diaDeLaRecurrencia: number | null) {
    for (let i = 0; i < this.palabras.length; i++) {
      if (this.libre(i) === undefined) continue;
      const encontrada = this.fechaEn(i, 0);
      if (encontrada) {
        this.usar(i, encontrada.palabras);
        this.resultado.vence = escribirFecha(encontrada.fecha);
        return;
      }
    }
    if (diaDeLaRecurrencia !== null) this.resultado.vence = escribirFecha(proximoDiaDeLaSemana(this.hoy, diaDeLaRecurrencia, true));
  }

  /** Una fecha que empieza en `i`: el día y cuántas palabras usa. `profundidad` limita los «para el …» encadenados. */
  private fechaEn(i: number, profundidad: number): { fecha: Date; palabras: number } | null {
    const hoy = this.hoy;
    const palabra = this.libre(i);
    if (palabra === undefined) return null;
    const siguiente = this.libre(i + 1);
    const iso = interpretarFecha(palabra);
    if (iso) return { fecha: iso, palabras: 1 };
    if (palabra === "today" || palabra === "tonight" || palabra === "hoy") return { fecha: hoy, palabras: 1 };
    if (palabra === "esta" && siguiente === "noche") return { fecha: hoy, palabras: 2 };
    if (palabra === "pasado" && siguiente === "manana") return { fecha: sumarDias(hoy, 2), palabras: 2 };
    if (palabra === "tomorrow" || palabra === "manana") return { fecha: sumarDias(hoy, 1), palabras: 1 };
    if (palabra === "yesterday" || palabra === "ayer") return { fecha: sumarDias(hoy, -1), palabras: 1 };

    // Palabras que anuncian una fecha y se van con ella: «due April 15», «by Friday», «para el viernes».
    const ANUNCIAN_FECHA = ["starting", "on", "due", "by", "before", "el", "para", "desde", "antes", "hasta", "del", "de"];
    if (ANUNCIAN_FECHA.includes(palabra) && profundidad < 3) {
      const despues = this.fechaEn(i + 1, profundidad + 1);
      if (despues) return { fecha: despues.fecha, palabras: despues.palabras + 1 };
    }
    // «el 20»: el día 20 de este mes, o del próximo si ya pasó (sin «el», un número suelto no es fecha).
    if (palabra === "el" && leerDiaDelMes(siguiente) !== null && UNIDADES[this.libre(i + 2) ?? ""] === undefined) {
      return { fecha: this.diaDelMes(leerDiaDelMes(siguiente)!, false), palabras: 2 };
    }

    // «this friday», «next friday», «este viernes», «próximo viernes», «viernes próximo».
    if ((palabra === "this" || palabra === "next" || palabra === "este" || palabra === "esta" || palabra === "proximo" || palabra === "proxima")
      && siguiente !== undefined && DIAS_DE_LA_SEMANA[siguiente] !== undefined) {
      const estricto = palabra === "next" || palabra.startsWith("proxim");
      return { fecha: proximoDiaDeLaSemana(hoy, DIAS_DE_LA_SEMANA[siguiente], estricto), palabras: 2 };
    }
    if (DIAS_DE_LA_SEMANA[palabra] !== undefined) {
      const conProximo = siguiente === "proximo" || siguiente === "que" && this.libre(i + 2) === "viene";
      return { fecha: proximoDiaDeLaSemana(hoy, DIAS_DE_LA_SEMANA[palabra], conProximo), palabras: siguiente === "proximo" ? 2 : conProximo ? 3 : 1 };
    }

    // «in 3 days», «en 3 días», «dentro de 2 semanas».
    const desde = palabra === "dentro" && siguiente === "de" ? i + 2 : palabra === "in" || palabra === "en" ? i + 1 : -1;
    if (desde >= 0) {
      const cantidad = leerNumero(this.libre(desde));
      const unidad = UNIDADES[this.libre(desde + 1) ?? ""];
      if (cantidad !== null && unidad) return { fecha: sumarUnidades(hoy, cantidad, unidad), palabras: desde - i + 2 };
    }
    // «3 days from now».
    const cantidad = leerNumero(palabra);
    const unidad = UNIDADES[siguiente ?? ""];
    if (cantidad !== null && unidad && this.libre(i + 2) === "from" && (this.libre(i + 3) === "now" || this.libre(i + 3) === "today")) {
      return { fecha: sumarUnidades(hoy, cantidad, unidad), palabras: 4 };
    }

    // «April 15», «April 15, 2027».
    if (MESES[palabra] !== undefined) {
      const dia = leerDiaDelMes(siguiente);
      if (dia !== null) {
        const anio = this.leerAnio(i + 2);
        const fecha = diaDelMesQueViene(hoy, MESES[palabra], dia, anio);
        if (fecha) return { fecha, palabras: anio === null ? 2 : 3 };
      }
    }
    // «15 April», «15th of April», «15 de abril», «15 de abril de 2027».
    const diaDelMes = leerDiaDelMes(palabra);
    if (diaDelMes !== null) {
      let j = i + 1;
      if (this.libre(j) === "of" || this.libre(j) === "de") j++;
      const mes = MESES[this.libre(j) ?? ""];
      if (mes !== undefined) {
        let fin = j + 1;
        if (this.libre(fin) === "de" && this.leerAnio(fin + 1) !== null) fin++;
        const anio = this.leerAnio(fin);
        const fecha = diaDelMesQueViene(hoy, mes, diaDelMes, anio);
        if (fecha) return { fecha, palabras: fin - i + (anio === null ? 0 : 1) };
      }
    }
    // «the 15th», «the first of the month», «the 1st of next month».
    if (palabra === "the" && leerDiaDelMes(siguiente) !== null) {
      const dia = leerDiaDelMes(siguiente)!;
      let extra = 0;
      let delMesQueViene = false;
      if (this.libre(i + 2) === "of") {
        const queMes = this.libre(i + 3);
        if ((queMes === "the" || queMes === "next") && this.libre(i + 4) === "month") {
          extra = 3;
          delMesQueViene = queMes === "next";
        } else if (queMes === "month") extra = 2;
      }
      return { fecha: this.diaDelMes(dia, delMesQueViene), palabras: 2 + extra };
    }
    if ((palabra === "first" || palabra === "1st") && this.libre(i + 1) === "of" && this.libre(i + 3) === "month"
      && (this.libre(i + 2) === "the" || this.libre(i + 2) === "next")) {
      return { fecha: this.diaDelMes(1, this.libre(i + 2) === "next"), palabras: 4 };
    }
    return null;
  }

  /** Ese día de este mes (del próximo si ya pasó) o del mes que viene. */
  private diaDelMes(dia: number, delMesQueViene: boolean): Date {
    const base = delMesQueViene ? sumarMeses(this.hoy, 1) : this.hoy;
    const fecha = diaDelMesQueViene(base, base.getUTCMonth() + 1, dia, base.getUTCFullYear());
    if (fecha && (delMesQueViene || fecha >= this.hoy)) return fecha;
    const mesQueViene = sumarMeses(this.hoy, 1);
    return diaDelMesQueViene(mesQueViene, mesQueViene.getUTCMonth() + 1, dia, mesQueViene.getUTCFullYear()) ?? this.hoy;
  }

  /** Un año de cuatro cifras en esa posición, o `null`. */
  private leerAnio(posicion: number): number | null {
    const palabra = this.libre(posicion);
    return palabra && /^\d{4}$/.test(palabra) && Number(palabra) >= 1900 ? Number(palabra) : null;
  }

  /** «project casa», «proyecto casa», «context banco», «contexto banco» (con «y», «del», «part of»… antes). */
  private proyectosYContextos() {
    const UNIONES = ["and", "or", "part", "of", "for", "in", "the", "it's", "its", "a", "an", "y", "o", "del", "de", "la", "el", "parte", "en", "es"];
    for (let i = 0; i < this.palabras.length; i++) {
      const palabra = this.libre(i);
      const esProyecto = palabra === "project" || palabra === "proj" || palabra === "proyecto";
      const esContexto = palabra === "context" || palabra === "ctx" || palabra === "contexto";
      if (!esProyecto && !esContexto) continue;
      let posicionDelNombre = i + 1;
      while (posicionDelNombre < this.palabras.length && this.palabras[posicionDelNombre].usada) posicionDelNombre++;
      const nombre = this.palabras[posicionDelNombre] ? sinPuntuacion(this.palabras[posicionDelNombre].original) : "";
      if (!esNombreDeEtiquetaValido(nombre)) continue;
      let inicio = i;
      while (inicio > 0 && !this.palabras[inicio - 1].usada && UNIONES.includes(this.palabras[inicio - 1].normal)) inicio--;
      this.usar(inicio, posicionDelNombre - inicio + 1);
      const lista = esProyecto ? this.resultado.proyectos : this.resultado.contextos;
      if (!lista.includes(nombre)) lista.push(nombre);
      i = posicionDelNombre;
    }
  }

  /** «high priority», «priority A», «prioridad alta», «alta prioridad». */
  private prioridadEnPalabras() {
    if (this.resultado.prioridad) return;
    const NIVELES: Record<string, string> = { high: "A", highest: "A", medium: "B", med: "B", low: "C", alta: "A", maxima: "A", media: "B", baja: "C", a: "A", b: "B", c: "C" };
    for (let i = 0; i + 1 < this.palabras.length; i++) {
      const palabra = this.libre(i), siguiente = this.libre(i + 1);
      if (palabra === undefined || siguiente === undefined) continue;
      const esPrioridad = (texto: string) => texto === "priority" || texto === "prioridad";
      const nivel = esPrioridad(palabra) ? NIVELES[siguiente] : esPrioridad(siguiente) && palabra.length > 1 ? NIVELES[palabra] : undefined;
      if (!nivel) continue;
      this.resultado.prioridad = nivel;
      this.usar(i, 2);
      return;
    }
  }

  /** Lo que quedó sin usar: el texto de la tarea, sin uniones sueltas al principio o al final. */
  private textoQueQueda(): string {
    const UNIONES_SUELTAS = new Set(["and", "or", "but", "it's", "its", "that", "which", "y", "o", "pero", "que", "el", "la", "para", "de", ""]);
    const quedan = this.palabras.filter((palabra) => !palabra.usada).map((palabra) => palabra.original);
    const esUnion = (palabra: string) => UNIONES_SUELTAS.has(normalizar(palabra.replace(/^[,.;:!?]+|[,.;:!?]+$/g, "")));
    while (quedan.length && esUnion(quedan[0])) quedan.shift();
    while (quedan.length && esUnion(quedan[quedan.length - 1])) quedan.pop();
    return quedan.join(" ").replace(/^[,.;:\s]+|[,.;:\s]+$/g, "");
  }
}

/** Interpreta lo escrito el día `hoy` (`AAAA-MM-DD`); `null` si no se reconoce nada. */
export function interpretarLenguajeNatural(texto: string, hoy: string): LineaInterpretada | null {
  const dia = interpretarFecha(hoy);
  if (!dia || yaTieneValores(texto)) return null;
  return new Interprete(texto, dia).interpretar();
}

/** La línea de todo.txt: `(P) texto +proyecto @contexto ::persona due: rec: t:` (con «tarea» si el texto quedó vacío). */
export function escribirLineaInterpretada(interpretada: LineaInterpretada): string {
  const partes: string[] = [];
  if (interpretada.prioridad) partes.push(`(${interpretada.prioridad})`);
  partes.push(interpretada.texto || "todo");
  partes.push(...interpretada.proyectos.map((nombre) => `+${nombre}`));
  partes.push(...interpretada.contextos.map((nombre) => `@${nombre}`));
  partes.push(...interpretada.personas.map((nombre) => `::${nombre}`));
  if (interpretada.vence) partes.push(`due:${interpretada.vence}`);
  if (interpretada.recurrencia) partes.push(`rec:${interpretada.recurrencia}`);
  if (interpretada.umbral) partes.push(`t:${interpretada.umbral}`);
  return partes.join(" ");
}

/** Lo escrito pasado a todo.txt si había algo que interpretar, o `null` si queda igual. */
export function reescribirComoTodoTxt(texto: string, hoy: string): string | null {
  if (!pareceLenguajeNatural(texto)) return null;
  const interpretada = interpretarLenguajeNatural(texto, hoy);
  if (!interpretada) return null;
  const linea = escribirLineaInterpretada(interpretada);
  return linea === texto.trim() ? null : linea;
}
