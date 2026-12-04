// Pruebas automáticas de las imágenes en el texto de una nota: encontrarlas, resolver sus rutas y
// escribir el enlace de una imagen nueva. Se corren con `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  imageLink,
  isImageFile,
  lineImages,
  fullImagePath,
  relativePathFrom,
} from "../../src/editor/imagesInText.ts";

test("encuentra las imágenes de Markdown y de Obsidian en una línea", () => {
  assert.deepEqual(lineImages("Texto sin imágenes"), []);
  const [simple] = lineImages("Mira ![el mapa](Images/mapa.png) aquí");
  assert.equal(simple.target, "Images/mapa.png");
  assert.equal(simple.from, 5);
  assert.equal(lineImages("![](<Mi carpeta/foto 1.png>)")[0].target, "Mi carpeta/foto 1.png");
  assert.equal(lineImages("![](foto%201.png \"título\")")[0].target, "foto 1.png");
  assert.equal(lineImages("![](https://ejemplo.cl/a%20b.png)")[0].target, "https://ejemplo.cl/a%20b.png", "las direcciones web quedan como están");
  const [deObsidian] = lineImages("![[Pasted image 2026.png|300]]");
  assert.deepEqual([deObsidian.target, deObsidian.esDeObsidian], ["Pasted image 2026.png", true]);
  assert.deepEqual(lineImages("![[Otra nota]]"), [], "un enlace de Obsidian a una nota no es una imagen");
  assert.equal(lineImages("![a](1.png) y ![b](2.png)").length, 2);
  assert.deepEqual(lineImages("[un enlace](a.png)"), [], "sin ! es un enlace, no una imagen");
});

test("resuelve la ruta de una imagen desde la carpeta de la nota", () => {
  assert.equal(fullImagePath("Images/a.png", "/h/Novela"), "/h/Novela/Images/a.png");
  assert.equal(fullImagePath("./a.png", "/h/Novela/"), "/h/Novela/a.png");
  assert.equal(fullImagePath("../Fotos/a.png", "/h/Novela"), "/h/Fotos/a.png");
  assert.equal(fullImagePath("/otra/a.png", "/h/Novela"), "/otra/a.png");
  assert.equal(fullImagePath("Images/a.png", "C:\\h\\Novela"), "C:\\h\\Novela\\Images\\a.png");
});

test("enlaza una imagen que ya está en el hormiguero con su ruta relativa", () => {
  assert.equal(relativePathFrom("/h/Novela", "/h/Novela/Images/a.png"), "Images/a.png");
  assert.equal(relativePathFrom("/h/Novela/Libro", "/h/Fotos/a.png"), "../../Fotos/a.png");
  assert.equal(relativePathFrom("/h/Novela", "/h/Novela/a.png"), "a.png");
});

test("escribe el enlace de Markdown de una imagen nueva", () => {
  assert.equal(imageLink("Images/mapa-del-nido.png"), "![mapa-del-nido](Images/mapa-del-nido.png)");
  assert.equal(imageLink("../Mis fotos/playa.jpg"), "![playa](<../Mis fotos/playa.jpg>)", "con espacios, entre < >");
  assert.ok(isImageFile("/a/FOTO.JPG") && isImageFile("https://x.cl/a.webp?v=2") && !isImageFile("nota.md"));
});
