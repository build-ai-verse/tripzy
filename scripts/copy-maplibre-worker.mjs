// MapLibre runs map work in a Web Worker. Bundlers can't always resolve its worker URL,
// so we serve the worker as a static file and point MapLibre at it (see lib/snapshot.ts).
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(join(root, "public"), { recursive: true });
copyFileSync(join(root, "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"), join(root, "public/maplibre-gl-worker.mjs"));
console.log("copied maplibre-gl-worker.mjs to public/");
