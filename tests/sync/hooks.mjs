// Redirige ./db.js → mock-db.mjs para probar sync.js en Node (dos «dispositivos» = dos procesos).
import { register } from "node:module";
register("./resolve.mjs", import.meta.url);
