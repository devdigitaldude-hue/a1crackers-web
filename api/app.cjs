// cPanel/LiteSpeed (lsnode.js) loads the startup file with require(), which cannot load an ESM graph
// that uses top-level await. This CommonJS shim loads the real ESM entry with import() instead.
import('./src/index.js').catch((err) => {
  console.error(err);
  process.exit(1);
});
