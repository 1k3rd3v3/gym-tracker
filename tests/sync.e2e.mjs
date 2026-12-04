// Prueba de extremo a extremo de la sincronización contra el repositorio privado real (carpeta temporal).
// GT_TOKEN=$(gh auth token) node tests/sync.e2e.mjs
import { execFileSync } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import assert from "node:assert/strict";
const tmp = fs.mkdtempSync(path.join(process.env.GT_TMP || os.tmpdir(), "gtsync-")); const dir = "test-sync-" + Date.now();
const run = (dev, step, clock) => JSON.parse(execFileSync(process.execPath, ["--import", "./hooks.mjs", "device.mjs", step], { cwd: new URL("./sync/", import.meta.url).pathname, env: { ...process.env, GT_DEV_FILE: path.join(tmp, dev + ".json"), GT_DIR: dir, GT_CLOCK: String(clock), GT_UA: dev === "A" ? "Android" : "Mac" } }).toString().trim().split("\n").pop());
const api = async (p, o = {}) => { const r = await fetch("https://api.github.com/repos/1k3rd3v3/gym-tracker-data" + p, { ...o, headers: { Authorization: "Bearer " + process.env.GT_TOKEN, Accept: "application/vnd.github+json" } }); return r.status === 404 ? null : r.json(); };
const a1 = run("A", "A1", 1000); console.log("A sube", a1); assert.equal(a1.r.pushed, 4, "kv + cuerpo + 2 meses de sesiones");
const A1 = run("A", "noop", 2000); console.log("A re-sync", A1);
const b1 = run("B", "noop", 3000); console.log("B baja", b1); assert.equal(b1.ses, "s1,s2"); assert.equal(b1.kv, "A"); assert.equal(b1.cuerpo, 1);
const b2 = run("B", "B2", 5000); console.log("B cambia", b2); assert.equal(b2.ses, "s1✝,s2,s3");
const a3 = run("A", "A3", 4000); console.log("A cambia el mismo mes sin haber bajado (conflicto)", a3);
assert.equal(a3.ses, "s1✝,s2,s3,s4"); assert.equal(a3.kv, "B");
const b3 = run("B", "noop", 6000); console.log("B converge", b3); assert.equal(b3.ses, "s1✝,s2,s3,s4");
console.log("✓ sincronización: subida, bajada, borrados, conflicto y convergencia");
// Limpieza
const files = (await api(`/contents/${dir}`)) || []; for (const f of files) await api(`/contents/${dir}/${f.name}`, { method: "DELETE", body: JSON.stringify({ message: "Limpieza de prueba", sha: f.sha }) });
console.log("limpieza:", files.length, "archivos borrados"); fs.rmSync(tmp, { recursive: true, force: true });
