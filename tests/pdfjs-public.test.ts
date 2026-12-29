import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Le lecteur PDF charge son moteur, ses décodeurs et ses polices depuis
 * `public/pdfjs`. Copiés de `pdfjs-dist`, ils doivent suivre sa version : un
 * moteur d'une autre version refuse d'ouvrir le moindre document.
 */
const paquet = join(process.cwd(), "node_modules/pdfjs-dist");
const servi = join(process.cwd(), "public/pdfjs");
const pareil = (a: string, b: string) => expect(readFileSync(join(servi, a)).equals(readFileSync(join(paquet, b))), a).toBe(true);

describe("fichiers servis au lecteur PDF", () => {
  it("sont ceux de la version installée", () => {
    pareil("pdf.worker.min.mjs", "legacy/build/pdf.worker.min.mjs");
    for (const f of readdirSync(join(servi, "wasm"))) pareil(`wasm/${f}`, `wasm/${f}`);
    for (const f of readdirSync(join(servi, "polices"))) pareil(`polices/${f}`, `standard_fonts/${f}`);
  });
});
