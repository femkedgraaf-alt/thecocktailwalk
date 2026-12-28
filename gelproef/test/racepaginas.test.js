import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RACES } from "../app/gels.js";
import { bestand, pagina } from "../scripts/racepaginas.mjs";

test("racepagina's zijn gelijk aan de rekenkern (anders: npm run racepaginas)", () => {
  for (const r of RACES) assert.equal(readFileSync(new URL("../app/" + bestand(r), import.meta.url), "utf8"), pagina(r));
});
