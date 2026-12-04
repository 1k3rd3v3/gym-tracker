export async function resolve(spec, ctx, next) {
  if (spec === "./db.js" && ctx.parentURL && ctx.parentURL.endsWith("/js/sync.js")) return next(new URL("./mock-db.mjs", import.meta.url).href, ctx);
  return next(spec, ctx);
}
