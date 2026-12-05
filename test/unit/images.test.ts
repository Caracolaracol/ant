// Automated tests of images in a note's text: finding them, resolving their paths and writing a
// new image's link. Run with `pnpm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  imageLink,
  isImageFile,
  lineImages,
  fullImagePath,
  relativePathFrom,
} from "../../src/editor/imagesInText.ts";

test("finds Markdown and Obsidian images in a line", () => {
  assert.deepEqual(lineImages("Texto sin imágenes"), []);
  const [simple] = lineImages("Mira ![el mapa](Images/mapa.png) aquí");
  assert.equal(simple.target, "Images/mapa.png");
  assert.equal(simple.from, 5);
  assert.equal(lineImages("![](<Mi carpeta/foto 1.png>)")[0].target, "Mi carpeta/foto 1.png");
  assert.equal(lineImages("![](foto%201.png \"título\")")[0].target, "foto 1.png");
  assert.equal(lineImages("![](https://ejemplo.cl/a%20b.png)")[0].target, "https://ejemplo.cl/a%20b.png", "web addresses stay as they are");
  const [fromObsidian] = lineImages("![[Pasted image 2026.png|300]]");
  assert.deepEqual([fromObsidian.target, fromObsidian.isFromObsidian], ["Pasted image 2026.png", true]);
  assert.deepEqual(lineImages("![[Otra nota]]"), [], "an Obsidian link to a note isn't an image");
  assert.equal(lineImages("![a](1.png) y ![b](2.png)").length, 2);
  assert.deepEqual(lineImages("[un enlace](a.png)"), [], "without ! it's a link, not an image");
});

test("resolves an image's path from the note's folder", () => {
  assert.equal(fullImagePath("Images/a.png", "/h/Novela"), "/h/Novela/Images/a.png");
  assert.equal(fullImagePath("./a.png", "/h/Novela/"), "/h/Novela/a.png");
  assert.equal(fullImagePath("../Fotos/a.png", "/h/Novela"), "/h/Fotos/a.png");
  assert.equal(fullImagePath("/otra/a.png", "/h/Novela"), "/otra/a.png");
  assert.equal(fullImagePath("Images/a.png", "C:\\h\\Novela"), "C:\\h\\Novela\\Images\\a.png");
});

test("links an image already in the anthill with its relative path", () => {
  assert.equal(relativePathFrom("/h/Novela", "/h/Novela/Images/a.png"), "Images/a.png");
  assert.equal(relativePathFrom("/h/Novela/Libro", "/h/Fotos/a.png"), "../../Fotos/a.png");
  assert.equal(relativePathFrom("/h/Novela", "/h/Novela/a.png"), "a.png");
});

test("writes the Markdown link of a new image", () => {
  assert.equal(imageLink("Images/mapa-del-nido.png"), "![mapa-del-nido](Images/mapa-del-nido.png)");
  assert.equal(imageLink("../Mis fotos/playa.jpg"), "![playa](<../Mis fotos/playa.jpg>)", "with spaces, between < >");
  assert.ok(isImageFile("/a/FOTO.JPG") && isImageFile("https://x.cl/a.webp?v=2") && !isImageFile("nota.md"));
});
