// The nodes a graph can have: what each is called, its pins, its settings and the GLSL it
// becomes. Adapted from Kóoch's shader graph (see ATTRIBUTION.md).
//
// Every wire carries a vec4 and a pin reads as much of it as it needs, so any output fits any
// input. A number fills the four components, which is why a colour times a number scales it whole.

import type { FieldValue } from "./model.ts";

export type Category = "input" | "math" | "vector" | "coordinates" | "noise" | "shape" | "color" | "output";

export const CATEGORIES: [Category, string][] = [
  ["input", "Entrada"],
  ["math", "Matemática"],
  ["vector", "Vectores"],
  ["coordinates", "Coordenadas"],
  ["noise", "Ruido"],
  ["shape", "Formas"],
  ["color", "Color"],
];

/** How many components a pin reads or gives; 0 takes whatever comes, component by component. */
export type Width = 0 | 1 | 2 | 3;

export interface InputPin {
  key: string;
  name: string;
  width: Width;
  /** What it reads unwired, typed on the node. Without one it reads `here`. */
  value?: number[];
  /** Unwired it reads this pixel's coordinate: "square" keeps shapes round, "screen" is 0 to 1. */
  here?: "square" | "screen";
  about: string;
}

export interface OutputPin {
  key: string;
  name: string;
  width: Width;
  /** The pin's vec4, from the variable that holds the node's value. */
  read: (value: string) => string;
}

export interface Field {
  key: string;
  name: string;
  kind: "number" | "color" | "choice" | "pattern" | "image";
  value: FieldValue;
  options?: [value: string, name: string][];
}

/** What a node asks for while it is written. */
export interface Writer {
  /** An input's value, a vec4: the wire's, what is typed on the pin, or this pixel's coordinate. */
  in: (pin: string) => string;
  /** Whether a wire feeds an input, or a value other than its own was typed there. */
  given: (pin: string) => boolean;
  /** Whether some wire leaves from an output. */
  used: (pin: string) => boolean;
  field: <T extends FieldValue>(key: string) => T;
  /** A variable for an expression read more than once. */
  local: (expression: string, type?: string) => string;
  helper: (name: string) => void;
  /** The iChannel (0 to 3) where a picture is, or null when they are all taken. */
  channel: (picture: string, wrap: string) => number | null;
  /** Something the person has to know. The shader still draws. */
  notice: (text: string) => void;
}

export interface NodeKind {
  title: string;
  category: Category;
  about: string;
  /** More words the search finds it by. */
  also?: string;
  inputs: InputPin[];
  outputs: OutputPin[];
  fields?: Field[];
  /** GLSL type of the node's value; vec4 unless said. */
  type?: string;
  write: (w: Writer) => string;
}

/** A node that cannot be written, with what to do about it. */
export class NodeError extends Error {}

const pin = (key: string, name: string, width: Width, value: number[] | undefined, about: string): InputPin => ({ key, name, width, value, about });
const number = (key: string, name: string, value: number, about: string) => pin(key, name, 1, [value], about);
const pair = (key: string, name: string, value: [number, number], about: string) => pin(key, name, 2, value, about);
const any = (key: string, name: string, value: number, about: string) => pin(key, name, 0, [value], about);
const vector = (key: string, name: string, about: string) => pin(key, name, 3, [0, 0, 0], about);
const uv: InputPin = {
  key: "uv",
  name: "coordenada",
  width: 2,
  here: "square",
  about: "Dónde se lee. Sin cable: el lugar de este píxel, con el centro en 0.5.",
};

const whole = (key: string, name: string, width: Width): OutputPin => ({ key, name, width, read: (v) => v });
const channel = (key: string, name: string, component: string): OutputPin => ({ key, name, width: 1, read: (v) => `vec4(${v}.${component})` });
const OUT: OutputPin[] = [whole("out", "resultado", 0)];
const VALUE: OutputPin[] = [whole("out", "valor", 1)];
const UV: OutputPin[] = [whole("uv", "coordenada", 2), channel("u", "u", "x"), channel("v", "v", "y")];
const RGB: OutputPin[] = [whole("rgb", "color", 3), channel("r", "rojo", "r"), channel("g", "verde", "g"), channel("b", "azul", "b")];

const softness = number("softness", "suavidad", 0.005, "Qué tan difuso es el borde.");
const TAU = "6.2831855";

/** A node of one value, component by component. */
const unary = (title: string, about: string, write: (v: string) => string, also?: string): NodeKind => ({
  title,
  category: "math",
  about,
  also,
  inputs: [any("value", "valor", 0, "El valor.")],
  outputs: OUT,
  write: (w) => write(w.in("value")),
});

/** A node of two values, component by component. */
const binary = (title: string, about: string, start: number, write: (a: string, b: string) => string, also?: string): NodeKind => ({
  title,
  category: "math",
  about,
  also,
  inputs: [any("a", "a", 0, "El primer valor."), any("b", "b", start, "El segundo valor.")],
  outputs: OUT,
  write: (w) => write(w.in("a"), w.in("b")),
});

/** Quílez's polynomial smooth minimum; the maximum is the same upside down. */
const smooth = (title: string, about: string, pick: "min" | "max"): NodeKind => ({
  title,
  category: "math",
  about,
  inputs: [
    any("a", "a", 0, "El primer valor."),
    any("b", "b", 0, "El segundo valor."),
    number("k", "redondeo", 0.1, "Qué tan ancha es la unión, en las unidades de los valores. En 0 no redondea."),
  ],
  outputs: OUT,
  write: (w) => {
    const [a, b] = [w.in("a"), w.in("b")];
    const k = w.local(`max(${w.in("k")}.x, 0.0)`, "float");
    const h = w.local(`max(${k} - abs(${a} - ${b}), 0.0)`);
    return `${pick}(${a}, ${b}) ${pick === "min" ? "-" : "+"} ${h} * ${h} * 0.25 / max(${k}, 0.00001)`;
  },
});

const centre = pair("centre", "centro", [0.5, 0.5], "El punto alrededor del que trabaja.");
const offset = pair("offset", "mover", [0, 0], "Se suma al resultado, para correrlo.");

/** A coordinate bent around a centre. `write` gets the coordinate, the way from the centre and the strength. */
const bend = (title: string, about: string, write: (uv: string, d: string, strength: string, w: Writer) => string, also?: string): NodeKind => ({
  title,
  category: "coordinates",
  about,
  also,
  inputs: [uv, centre, number("strength", "fuerza", 10, "Cuánto deforma. Negativa, para el otro lado."), offset],
  outputs: UV,
  write: (w) => {
    const at = w.in("uv");
    const d = w.local(`${at}.xy - ${w.in("centre")}.xy`, "vec2");
    return `vec4(${write(at, d, `${w.in("strength")}.x`, w)} + ${w.in("offset")}.xy, 0.0, 0.0)`;
  },
});

const tiling = pair("tiling", "repetición", [0, 0], "Cuántas celdas entran de 0 a 1 antes de repetirse, sin que se note el corte. En 0 no se repite.");

/** The lattice's coordinate and period. A tiling sets the cells itself, so the noise repeats exactly. */
function lattice(w: Writer): [at: string, period: string] {
  const at = w.in("uv");
  const scale = `${w.in("scale")}.x`;
  if (!w.given("tiling")) return [w.local(`${at}.xy * ${scale}`, "vec2"), "vec2(0.0)"];
  const period = w.local(`floor(max(${w.in("tiling")}.xy, 0.0) + 0.5)`, "vec2");
  return [w.local(`${at}.xy * mix(vec2(${scale}), ${period}, step(0.5, ${period}))`, "vec2"), period];
}

const shape = (title: string, about: string, inputs: InputPin[], write: (w: Writer) => string, also?: string): NodeKind => ({
  title,
  category: "shape",
  about,
  also,
  inputs: [uv, ...inputs],
  outputs: VALUE,
  write,
});

const BLENDS: Record<string, (a: string, b: string) => string> = {
  multiply: (a, b) => `${a} * ${b}`,
  screen: (a, b) => `1.0 - (1.0 - ${a}) * (1.0 - ${b})`,
  overlay: (a, b) => `graph_overlay(${a}, ${b})`,
  add: (a, b) => `${a} + ${b}`,
  lighten: (a, b) => `max(${a}, ${b})`,
  darken: (a, b) => `min(${a}, ${b})`,
};

const LUMINANCE = "vec3(0.2126, 0.7152, 0.0722)";

export const KINDS: Record<string, NodeKind> = {
  // ---- Entrada ----
  uv: {
    title: "UV",
    category: "input",
    about: "El lugar de este píxel en la pantalla.",
    also: "coordenada posición píxel",
    inputs: [],
    outputs: UV,
    fields: [
      {
        key: "mode",
        name: "medida",
        kind: "choice",
        value: "square",
        options: [
          ["square", "Sin deformar"],
          ["screen", "De 0 a 1"],
        ],
      },
    ],
    write: (w) => `vec4(${w.field<string>("mode") === "screen" ? "uv_screen" : "uv_square"}, 0.0, 0.0)`,
  },
  time: {
    title: "Tiempo",
    category: "input",
    about: "Los segundos desde que empezó, y ondas hechas con ellos.",
    also: "reloj animar segundos",
    inputs: [],
    outputs: [channel("time", "segundos", "x"), channel("sine", "seno", "y"), channel("cosine", "coseno", "z"), channel("slow", "lento (÷10)", "w")],
    write: () => "vec4(iTime, sin(iTime), cos(iTime), iTime * 0.1)",
  },
  resolution: {
    title: "Resolución",
    category: "input",
    about: "El tamaño de la pantalla, en píxeles.",
    also: "tamaño ancho alto proporción",
    inputs: [],
    outputs: [whole("size", "tamaño", 2), channel("width", "ancho", "x"), channel("height", "alto", "y"), channel("aspect", "ancho ÷ alto", "z")],
    write: () => "vec4(iResolution.xy, iResolution.x / iResolution.y, 0.0)",
  },
  mouse: {
    title: "Mouse",
    category: "input",
    about: "Dónde está el mouse. En la vista previa se mueve mientras lo apretás; de fondo todavía no le llega, y queda en el centro.",
    also: "puntero cursor clic",
    inputs: [],
    outputs: [whole("position", "posición", 2), channel("x", "x", "x"), channel("y", "y", "y"), channel("pressed", "apretado", "z")],
    write: (w) => {
      const at = w.local("iMouse.x + iMouse.y > 0.0 ? (iMouse.xy - 0.5 * iResolution.xy) / iResolution.y + 0.5 : vec2(0.5)", "vec2");
      return `vec4(${at}, iMouse.z > 0.0 ? 1.0 : 0.0, 0.0)`;
    },
  },
  number: {
    title: "Número",
    category: "input",
    about: "Un número fijo.",
    also: "constante valor float",
    inputs: [],
    outputs: VALUE,
    fields: [{ key: "number", name: "valor", kind: "number", value: 1 }],
    write: (w) => `vec4(${float(w.field<number>("number"))})`,
  },
  color: {
    title: "Color",
    category: "input",
    about: "Un color fijo.",
    also: "constante rgb",
    inputs: [],
    outputs: RGB,
    fields: [{ key: "color", name: "color", kind: "color", value: [1, 0.824, 0.478] }],
    write: (w) => `vec4(${w.field<number[]>("color").map(float).join(", ")}, 1.0)`,
  },
  texture: {
    title: "Textura",
    category: "input",
    about: "Una imagen tuya. Sin coordenada, cubre la pantalla sin estirarse.",
    also: "imagen foto picture",
    inputs: [{ key: "uv", name: "coordenada", width: 2, here: "screen", about: "Qué parte de la imagen se lee, de 0 a 1. Sin cable: cubre la pantalla entera." }],
    outputs: [whole("rgba", "color", 3), channel("r", "rojo", "r"), channel("g", "verde", "g"), channel("b", "azul", "b"), channel("a", "transparencia", "a")],
    fields: [
      { key: "image", name: "imagen", kind: "image", value: "" },
      {
        key: "wrap",
        name: "afuera",
        kind: "choice",
        value: "repeat",
        options: [
          ["repeat", "Se repite"],
          ["clamp", "Sigue el borde"],
        ],
      },
    ],
    write: (w) => {
      const image = w.field<string>("image");
      if (!image) {
        w.notice("Elegí una imagen: mientras tanto se ve negra.");
        return "vec4(0.0, 0.0, 0.0, 1.0)";
      }
      const at = w.channel(image, w.field<string>("wrap"));
      if (at === null) throw new NodeError("Un shader lee hasta cuatro imágenes distintas: sacá una.");
      if (w.given("uv")) return `texture(iChannel${at}, ${w.in("uv")}.xy)`;
      w.helper("cover");
      return `texture(iChannel${at}, graph_cover(uv_screen, iResolution.xy, iChannelResolution[${at}].xy))`;
    },
  },

  // ---- Matemática ----
  add: binary("Sumar", "a + b.", 0, (a, b) => `${a} + ${b}`, "más add"),
  subtract: binary("Restar", "a − b.", 0, (a, b) => `${a} - ${b}`, "menos subtract"),
  multiply: binary("Multiplicar", "a × b: agranda, tiñe o enmascara.", 1, (a, b) => `${a} * ${b}`, "por escala multiply"),
  // sign() is what makes it safe: at zero it is zero, not an infinity that spreads downstream.
  divide: binary("Dividir", "a ÷ b. Entre cero da cero.", 1, (a, b) => `${a} / max(abs(${b}), 0.00001) * sign(${b})`, "divide"),
  mulAdd: {
    title: "Escalar y sumar",
    category: "math",
    about: "valor × escala + suma.",
    also: "mul add",
    inputs: [any("value", "valor", 0, "El valor."), any("scale", "escala", 1, "Por cuánto se multiplica."), any("offset", "suma", 0, "Cuánto se suma después.")],
    outputs: OUT,
    write: (w) => `${w.in("value")} * ${w.in("scale")} + ${w.in("offset")}`,
  },
  oneMinus: unary("Invertir", "1 − valor: da vuelta una máscara.", (v) => `1.0 - ${v}`, "uno menos negativo one minus"),
  abs: unary("Absoluto", "El valor sin su signo.", (v) => `abs(${v})`),
  floor: unary("Redondear hacia abajo", "El entero de abajo: hace escalones.", (v) => `floor(${v})`, "piso escalones"),
  fract: unary("Parte decimal", "Lo que va después de la coma: repite una coordenada.", (v) => `fract(${v})`, "repetir fract mosaico"),
  sine: unary("Seno", "Una onda de −1 a 1.", (v) => `sin(${v})`, "onda sin"),
  cosine: unary("Coseno", "Una onda de −1 a 1, un cuarto de vuelta después que el seno.", (v) => `cos(${v})`, "onda cos"),
  exp: unary("Exponencial", "e elevado al valor.", (v) => `exp(${v})`),
  power: {
    title: "Potencia",
    category: "math",
    about: "base elevada al exponente: afila o suaviza una máscara.",
    also: "elevar exponente contraste pow",
    inputs: [any("a", "base", 0, "La base, desde 0."), number("b", "exponente", 2, "El exponente.")],
    outputs: OUT,
    write: (w) => `pow(max(${w.in("a")}, 0.00001), vec4(${w.in("b")}.x))`,
  },
  min: binary("Mínimo", "El menor de los dos.", 0, (a, b) => `min(${a}, ${b})`, "menor min"),
  max: binary("Máximo", "El mayor de los dos.", 0, (a, b) => `max(${a}, ${b})`, "mayor max"),
  smoothMin: smooth("Mínimo suave", "El menor de los dos, redondeado donde se juntan.", "min"),
  smoothMax: smooth("Máximo suave", "El mayor de los dos, redondeado donde se juntan.", "max"),
  saturate: unary("Limitar de 0 a 1", "Lo que se pasa de 0 o de 1 queda ahí.", (v) => `clamp(${v}, 0.0, 1.0)`, "saturar clamp"),
  clamp: {
    title: "Limitar",
    category: "math",
    about: "Deja el valor entre un mínimo y un máximo.",
    also: "clamp",
    inputs: [any("value", "valor", 0, "El valor."), number("low", "mínimo", 0, "Lo menos que puede ser."), number("high", "máximo", 1, "Lo más que puede ser.")],
    outputs: OUT,
    write: (w) => {
      const low = w.in("low");
      return `clamp(${w.in("value")}, ${low}.x, max(${w.in("high")}.x, ${low}.x))`;
    },
  },
  step: {
    title: "Escalón",
    category: "math",
    about: "0 antes del borde, 1 desde ahí.",
    also: "corte umbral step",
    inputs: [number("edge", "borde", 0.5, "Dónde pasa de 0 a 1."), any("value", "valor", 0, "El valor que se compara.")],
    outputs: OUT,
    write: (w) => `step(${w.in("edge")}.x, ${w.in("value")})`,
  },
  smoothstep: {
    title: "Rampa suave",
    category: "math",
    about: "Sube suave de 0 a 1 entre dos valores.",
    also: "smoothstep transición",
    inputs: [number("low", "desde", 0, "Dónde empieza, en 0."), number("high", "hasta", 1, "Dónde termina, en 1."), any("value", "valor", 0, "El valor sobre la rampa.")],
    outputs: OUT,
    // Two equal edges divide by zero, so they are held apart. Falling ramps (from above to below)
    // work too, which GLSL's own smoothstep leaves undefined.
    write: (w) => {
      const low = `${w.in("low")}.x`;
      const wide = w.local(`${w.in("high")}.x - ${low}`, "float");
      const t = w.local(`clamp((${w.in("value")} - ${low}) / (abs(${wide}) < 0.00001 ? 0.00001 : ${wide}), 0.0, 1.0)`);
      return `${t} * ${t} * (3.0 - 2.0 * ${t})`;
    },
  },
  remap: {
    title: "Cambiar de rango",
    category: "math",
    about: "Pasa el valor de un rango a otro.",
    also: "remap escalar mapear",
    inputs: [
      any("value", "valor", 0, "El valor."),
      pair("from", "de", [0, 1], "El rango en el que está: mínimo y máximo."),
      pair("to", "a", [0, 1], "El rango al que va: mínimo y máximo."),
    ],
    outputs: OUT,
    write: (w) => {
      const [from, to] = [w.in("from"), w.in("to")];
      const wide = w.local(`${from}.y - ${from}.x`, "float");
      return `${to}.x + (${w.in("value")} - ${from}.x) * (${to}.y - ${to}.x) / (abs(${wide}) < 0.00001 ? 0.00001 : ${wide})`;
    },
  },
  mix: {
    title: "Mezclar",
    category: "math",
    about: "Va de a hasta b mientras la mezcla va de 0 a 1.",
    also: "interpolar degradado colores mix lerp",
    inputs: [
      pin("a", "a", 3, [0, 0, 0], "Lo que da la mezcla en 0."),
      pin("b", "b", 3, [1, 1, 1], "Lo que da la mezcla en 1."),
      number("t", "mezcla", 0.5, "Cuánto de b, de 0 a 1."),
    ],
    outputs: OUT,
    write: (w) => `mix(${w.in("a")}, ${w.in("b")}, ${w.in("t")}.x)`,
  },

  // ---- Vectores ----
  combine: {
    title: "Armar vector",
    category: "vector",
    about: "Cuatro números en un vector o un color.",
    also: "combinar combine vec2 vec3 rgb xy",
    inputs: [number("x", "x", 0, "Queda en x (rojo)."), number("y", "y", 0, "Queda en y (verde)."), number("z", "z", 0, "Queda en z (azul)."), number("w", "w", 0, "Queda en w.")],
    outputs: [whole("out", "vector", 3)],
    write: (w) => `vec4(${w.in("x")}.x, ${w.in("y")}.x, ${w.in("z")}.x, ${w.in("w")}.x)`,
  },
  split: {
    title: "Separar vector",
    category: "vector",
    about: "Cada componente por su lado.",
    also: "split canales rgb",
    inputs: [vector("value", "vector", "El vector o color.")],
    outputs: [channel("x", "x", "x"), channel("y", "y", "y"), channel("z", "z", "z"), channel("w", "w", "w")],
    write: (w) => w.in("value"),
  },
  swizzle: {
    title: "Reordenar",
    category: "vector",
    about: "Elige y reordena componentes: yx los da vuelta, xxx repite el primero.",
    also: "swizzle intercambiar",
    inputs: [vector("value", "vector", "El vector o color.")],
    outputs: OUT,
    fields: [{ key: "pattern", name: "orden", kind: "pattern", value: "yx" }],
    write: (w) => {
      const pattern = w.field<string>("pattern").trim().toLowerCase();
      if (!/^[xyzw]{1,4}$/.test(pattern)) throw new NodeError("El orden se escribe con x, y, z y w, hasta cuatro letras.");
      const value = w.in("value");
      return pattern.length === 1 ? `vec4(${value}.${pattern})` : pattern.length === 4 ? `${value}.${pattern}` : `vec4(${value}.${pattern}${", 0.0".repeat(4 - pattern.length)})`;
    },
  },
  length: {
    title: "Largo",
    category: "vector",
    about: "Qué tan largo es un vector.",
    also: "length módulo",
    inputs: [vector("value", "vector", "El vector.")],
    outputs: VALUE,
    write: (w) => `vec4(length(${w.in("value")}.xyz))`,
  },
  distance: {
    title: "Distancia",
    category: "vector",
    about: "Qué tan lejos están dos puntos.",
    also: "distance",
    inputs: [{ ...uv, key: "a", name: "a", about: "El primer punto. Sin cable: el lugar de este píxel." }, pair("b", "b", [0.5, 0.5], "El segundo punto.")],
    outputs: VALUE,
    write: (w) => `vec4(distance(${w.in("a")}.xyz, ${w.in("b")}.xyz))`,
  },
  dot: {
    title: "Producto escalar",
    category: "vector",
    about: "Cuánto apuntan para el mismo lado.",
    also: "dot punto",
    inputs: [vector("a", "a", "El primer vector."), vector("b", "b", "El segundo vector.")],
    outputs: VALUE,
    write: (w) => `vec4(dot(${w.in("a")}.xyz, ${w.in("b")}.xyz))`,
  },
  cross: {
    title: "Producto vectorial",
    category: "vector",
    about: "La dirección perpendicular a las dos.",
    also: "cross",
    inputs: [vector("a", "a", "El primer vector."), vector("b", "b", "El segundo vector.")],
    outputs: [whole("out", "vector", 3)],
    write: (w) => `vec4(cross(${w.in("a")}.xyz, ${w.in("b")}.xyz), 0.0)`,
  },
  normalize: {
    title: "Normalizar",
    category: "vector",
    about: "La misma dirección, con largo 1.",
    also: "normalize",
    inputs: [vector("value", "vector", "El vector.")],
    outputs: [whole("out", "vector", 3)],
    write: (w) => {
      w.helper("normalize");
      return `vec4(graph_normalize(${w.in("value")}.xyz), 0.0)`;
    },
  },

  // ---- Coordenadas ----
  tiling: {
    title: "Mosaico",
    category: "coordinates",
    about: "Repite y mueve una coordenada.",
    also: "tiling escala repetir agrandar achicar",
    inputs: [
      uv,
      pair("tiling", "veces", [1, 1], "Cuántas veces entra, a lo ancho y a lo alto."),
      offset,
    ],
    outputs: UV,
    write: (w) => `vec4(${w.in("uv")}.xy * ${w.in("tiling")}.xy + ${w.in("offset")}.xy, 0.0, 0.0)`,
  },
  panner: {
    title: "Desplazar",
    category: "coordinates",
    about: "Mueve una coordenada con el tiempo.",
    also: "panner scroll animar mover",
    inputs: [uv, pair("speed", "velocidad", [0.1, 0], "Cuánto avanza por segundo, a lo ancho y a lo alto. El tiempo ya está adentro.")],
    outputs: UV,
    write: (w) => `vec4(${w.in("uv")}.xy + ${w.in("speed")}.xy * iTime, 0.0, 0.0)`,
  },
  rotator: {
    title: "Rotar",
    category: "coordinates",
    about: "Gira una coordenada alrededor de un centro.",
    also: "girar rotate vuelta",
    inputs: [uv, centre, number("turns", "vueltas", 0, "Cuánto gira: 1 es una vuelta entera. Conectale el tiempo para que gire sola.")],
    outputs: UV,
    write: (w) => {
      w.helper("rotate");
      return `vec4(graph_rotate(${w.in("uv")}.xy, ${w.in("centre")}.xy, ${w.in("turns")}.x * ${TAU}), 0.0, 0.0)`;
    },
  },
  polar: {
    title: "Polares",
    category: "coordinates",
    about: "Una coordenada como distancia y ángulo desde un centro.",
    also: "polar radio ángulo círculo",
    inputs: [uv, centre, number("radial", "escala del radio", 1, "Multiplica la distancia."), number("angular", "escala del ángulo", 1, "Multiplica el ángulo: cuántas veces da la vuelta.")],
    outputs: [whole("uv", "radio y ángulo", 2), channel("radius", "radio", "x"), channel("angle", "ángulo", "y")],
    write: (w) => {
      const d = w.local(`${w.in("uv")}.xy - ${w.in("centre")}.xy`, "vec2");
      // atan(0, 0) is undefined: nudged off the origin, the centre reads half a turn.
      return `vec4(length(${d}) * 2.0 * ${w.in("radial")}.x, (atan(${d}.x, ${d}.y + 0.000000001) / ${TAU} + 0.5) * ${w.in("angular")}.x, 0.0, 0.0)`;
    },
  },
  twirl: bend(
    "Remolino",
    "Enrosca una coordenada alrededor de un centro.",
    (_uv, d, strength, w) => {
      w.helper("rotate");
      return `graph_rotate(${d}, vec2(0.0), ${strength} * length(${d})) + ${w.in("centre")}.xy`;
    },
    "twirl espiral",
  ),
  radialShear: bend("Corte radial", "Tuerce una coordenada en espiral, más fuerte lejos del centro.", (at, d, strength) => `${at}.xy + vec2(${d}.y, -${d}.x) * dot(${d}, ${d}) * ${strength}`, "radial shear espiral"),
  spherize: bend("Esfera", "Infla una coordenada como una lente.", (at, d, strength) => `${at}.xy + ${d} * dot(${d}, ${d}) * dot(${d}, ${d}) * ${strength}`, "spherize lente bulto"),

  // ---- Ruido ----
  fractalNoise: {
    title: "Ruido fractal",
    category: "noise",
    about: "Azar suave, en capas para darle detalle: nubes, humo, agua.",
    also: "noise nubes humo perlin simplex fbm",
    inputs: [
      uv,
      number("scale", "escala", 4, "Cuántas manchas entran de 0 a 1: más alta, más finas."),
      number("octaves", "capas", 4, "Capas de detalle, de 1 a 8. Cada una cuesta más."),
      number("roughness", "aspereza", 0.5, "Cuánto pesa cada capa frente a la anterior, de 0 a 1."),
      number("lacunarity", "afinado", 2, "Cuánto más fina es cada capa."),
      number("distortion", "distorsión", 0, "Se deforma con su propio ruido: mármol, humo."),
      number("phase", "fase", 0, "Cambia el ruido en su lugar. Conectale el tiempo para animarlo."),
      tiling,
    ],
    outputs: [channel("value", "valor", "x"), { key: "color", name: "color", width: 3, read: (v) => `vec4(${v}.yzw, 1.0)` }],
    fields: [
      {
        key: "basis",
        name: "base",
        kind: "choice",
        value: "gradient",
        options: [
          ["gradient", "Perlin"],
          ["simplex", "Simplex"],
          ["value", "Valor"],
        ],
      },
      {
        key: "fractal",
        name: "tipo",
        kind: "choice",
        value: "fbm",
        options: [
          ["fbm", "Suaves"],
          ["turbulence", "Turbulentas"],
          ["ridged", "Con crestas"],
        ],
      },
    ],
    write: (w) => {
      const basis = w.field<string>("basis");
      const mode = ["fbm", "turbulence", "ridged"].indexOf(w.field<string>("fractal"));
      if (basis === "simplex" && w.given("tiling")) throw new NodeError("El ruido Simplex no se puede repetir sin cortes: usá Perlin o Valor, o dejá la repetición en 0.");
      let [at, period] = lattice(w);
      if (w.given("distortion")) {
        w.helper(`${basis}_warp`);
        at = w.local(`graph_${basis}_warp(${at}, ${w.in("distortion")}.x, ${period})`, "vec2");
      }
      // The noise costs a third dimension only when something moves it.
      const deep = w.given("phase");
      w.helper(`${basis}_fractal${deep ? "3" : ""}`);
      const controls = `${w.in("octaves")}.x, ${w.in("roughness")}.x, ${w.in("lacunarity")}.x, ${mode}, ${period}`;
      const sample = (point: string) => (deep ? `graph_${basis}_fractal3(vec3(${point}, ${w.in("phase")}.x), ${controls})` : `graph_${basis}_fractal(${point}, ${controls})`);
      const value = w.local(sample(at), "float");
      if (!w.used("color")) return `vec4(${value})`;
      // Green and blue are read far enough away to look unrelated.
      return `vec4(${value}, ${value}, ${sample(`${at} + vec2(19.1, 7.3)`)}, ${sample(`${at} + vec2(-5.7, 31.4)`)})`;
    },
  },
  whiteNoise: {
    title: "Ruido blanco",
    category: "noise",
    about: "Un valor al azar por celda.",
    also: "white noise grano estática azar",
    inputs: [uv, number("scale", "escala", 40, "Cuántas celdas entran de 0 a 1."), tiling],
    outputs: VALUE,
    write: (w) => {
      const [at, period] = lattice(w);
      w.helper("wrap");
      w.helper("hash");
      return `vec4(graph_hash(graph_wrap(floor(${at}), ${period})))`;
    },
  },
  voronoi: {
    title: "Voronoi",
    category: "noise",
    about: "Celdas alrededor de puntos al azar: piedras, burbujas, vitrales.",
    also: "celdas cellular worley piedras",
    type: "GraphVoronoi",
    inputs: [
      uv,
      number("scale", "escala", 5, "Cuántas celdas entran de 0 a 1."),
      number("randomness", "azar", 1, "0 es una grilla pareja; 1, puntos en cualquier lado."),
      number("phase", "fase", 0, "Mueve los puntos en círculos. Conectale el tiempo para animarlo."),
      number("smoothness", "suavidad", 0, "Redondea las distancias y el borde, de 0 a 1."),
      tiling,
    ],
    outputs: [
      { key: "f1", name: "distancia", width: 1, read: (v) => `vec4(${v}.f1)` },
      { key: "f2", name: "segunda distancia", width: 1, read: (v) => `vec4(${v}.f2)` },
      { key: "edge", name: "borde", width: 1, read: (v) => `vec4(${v}.edge)` },
      { key: "cell", name: "celda", width: 1, read: (v) => `vec4(${v}.cell)` },
      { key: "position", name: "punto", width: 2, read: (v) => `vec4(${v}.position, 0.0, 0.0)` },
    ],
    fields: [
      {
        key: "metric",
        name: "celdas",
        kind: "choice",
        value: "euclidean",
        options: [
          ["euclidean", "Redondas"],
          ["manhattan", "Rombos"],
          ["chebyshev", "Cuadradas"],
        ],
      },
    ],
    write: (w) => {
      const metric = ["euclidean", "manhattan", "chebyshev"].indexOf(w.field<string>("metric"));
      const [at, period] = lattice(w);
      w.helper("voronoi");
      return `graph_voronoi(${at}, clamp(${w.in("randomness")}.x, 0.0, 1.0), ${w.in("phase")}.x, ${w.in("smoothness")}.x, ${metric}, ${w.used("edge")}, ${period})`;
    },
  },

  // ---- Formas ----
  circle: shape(
    "Círculo",
    "Un disco en el centro: 1 adentro, 0 afuera.",
    [number("radius", "radio", 0.3, "El radio."), softness],
    (w) => {
      const soft = w.local(`max(${w.in("softness")}.x, 0.00001)`, "float");
      const radius = `${w.in("radius")}.x`;
      return `vec4(1.0 - smoothstep(${radius} - ${soft}, ${radius} + ${soft}, length(${w.in("uv")}.xy - 0.5)))`;
    },
    "disco circle sol luna",
  ),
  rectangle: shape(
    "Rectángulo",
    "Un rectángulo en el centro: 1 adentro, 0 afuera.",
    [pair("size", "tamaño", [0.6, 0.35], "El ancho y el alto."), softness],
    (w) => {
      w.helper("box");
      return `vec4(graph_box(${w.in("uv")}.xy, ${w.in("size")}.xy, ${w.in("softness")}.x))`;
    },
    "caja cuadrado rectangle",
  ),
  ring: shape(
    "Anillo",
    "Un círculo sin el centro.",
    [number("radius", "radio", 0.3, "El radio."), number("thickness", "grosor", 0.05, "Qué tan grueso es."), softness],
    (w) => {
      w.helper("ring");
      return `vec4(graph_ring(${w.in("uv")}.xy, ${w.in("radius")}.x, ${w.in("thickness")}.x, ${w.in("softness")}.x))`;
    },
    "aro ring",
  ),
  polygon: shape(
    "Polígono",
    "Un polígono de lados iguales.",
    [number("sides", "lados", 6, "Cuántos lados, desde 3."), number("radius", "radio", 0.3, "Del centro a un lado."), softness],
    (w) => {
      w.helper("polygon");
      return `vec4(graph_polygon(${w.in("uv")}.xy, ${w.in("sides")}.x, ${w.in("radius")}.x, ${w.in("softness")}.x))`;
    },
    "triángulo hexágono polygon",
  ),
  checker: shape(
    "Damero",
    "Un tablero de cuadros.",
    [pair("tiles", "cuadros", [8, 8], "Cuántos cuadros, a lo ancho y a lo alto.")],
    (w) => {
      w.helper("checker");
      return `vec4(graph_checker(${w.in("uv")}.xy, ${w.in("tiles")}.xy))`;
    },
    "tablero ajedrez checker",
  ),

  // ---- Color ----
  blend: {
    title: "Fundir colores",
    category: "color",
    about: "Combina dos colores como las capas de un editor de imágenes.",
    also: "blend capa pantalla superponer multiplicar",
    inputs: [
      pin("a", "abajo", 3, [0, 0, 0], "El color de abajo."),
      pin("b", "arriba", 3, [1, 1, 1], "El color de arriba."),
      number("opacity", "opacidad", 1, "Cuánto se ve la mezcla, de 0 a 1."),
    ],
    outputs: RGB,
    fields: [
      {
        key: "mode",
        name: "modo",
        kind: "choice",
        value: "multiply",
        options: [
          ["multiply", "Multiplicar"],
          ["screen", "Pantalla"],
          ["overlay", "Superponer"],
          ["add", "Sumar"],
          ["lighten", "Aclarar"],
          ["darken", "Oscurecer"],
        ],
      },
    ],
    write: (w) => {
      const mode = w.field<string>("mode");
      if (mode === "overlay") w.helper("overlay");
      const [a, b] = [w.in("a"), w.in("b")];
      return `mix(${a}, ${BLENDS[mode](a, b)}, clamp(${w.in("opacity")}.x, 0.0, 1.0))`;
    },
  },
  desaturate: {
    title: "Desaturar",
    category: "color",
    about: "Lleva un color hacia el gris.",
    also: "gris saturación blanco y negro",
    inputs: [pin("color", "color", 3, [1, 1, 1], "El color."), number("amount", "cuánto", 1, "0 lo deja igual; 1, gris.")],
    outputs: RGB,
    write: (w) => {
      const color = w.in("color");
      return `mix(${color}, vec4(vec3(dot(${color}.rgb, ${LUMINANCE})), ${color}.a), clamp(${w.in("amount")}.x, 0.0, 1.0))`;
    },
  },
  luminance: {
    title: "Luminosidad",
    category: "color",
    about: "Qué tan claro se ve un color, en un número.",
    also: "brillo luminance",
    inputs: [pin("color", "color", 3, [1, 1, 1], "El color.")],
    outputs: VALUE,
    write: (w) => `vec4(dot(${w.in("color")}.rgb, ${LUMINANCE}))`,
  },
  rainbow: {
    title: "Arcoíris",
    category: "color",
    about: "Todos los colores en una vuelta: cada unidad de la fase da una.",
    also: "rainbow paleta matiz hue",
    inputs: [number("phase", "fase", 0, "En qué parte de la vuelta. Conectale el tiempo, un ruido o una distancia.")],
    outputs: RGB,
    write: (w) => `vec4(0.5 + 0.5 * cos(${TAU} * (${w.in("phase")}.x + vec3(0.0, 0.33, 0.67))), 1.0)`,
  },

  // ---- Salida ----
  output: {
    title: "Salida",
    category: "output",
    about: "El color final de cada píxel. Hay una sola.",
    inputs: [pin("color", "color", 3, [0, 0, 0], "Lo que se ve en la pantalla.")],
    outputs: [],
    write: (w) => w.in("color"),
  },
};

export const inputsOf = (type: string): InputPin[] => KINDS[type]?.inputs ?? [];

/** A number as GLSL always reads as a float. */
export function float(value: number): string {
  const text = String(Number.isFinite(value) ? value : 0);
  return /[.e]/.test(text) ? text : `${text}.0`;
}
