// Regroupe la fonction watch-live (main.ts) et la logique du chrono de l'app (src/lib) en UN fichier,
// supabase/functions/watch-live/index.ts, à coller tel quel dans l'éditeur Supabase.
// Usage : node outils/build-watch-live.mjs
import { build } from 'esbuild'
await build({
  entryPoints: ['supabase/functions/watch-live/main.ts'],
  outfile: 'supabase/functions/watch-live/index.ts',
  bundle: true, format: 'esm', platform: 'neutral', target: 'es2022',
  external: ['npm:*'], legalComments: 'none',
  banner: { js: "// @ts-nocheck\n// FICHIER GÉNÉRÉ par outils/build-watch-live.mjs à partir de main.ts et de src/lib : ne pas modifier à la main.\n// À coller dans Supabase › Edge Functions › watch-live (Verify JWT désactivé)." },
})
console.log('watch-live/index.ts généré')
