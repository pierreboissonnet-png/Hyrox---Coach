// Regroupe la fonction strava (main.ts) et la logique d'export (src/lib/strava.js) en UN fichier,
// supabase/functions/strava/index.ts, à coller tel quel dans l'éditeur Supabase.
// Usage : node outils/build-strava.mjs
import { build } from 'esbuild'
await build({
  entryPoints: ['supabase/functions/strava/main.ts'],
  outfile: 'supabase/functions/strava/index.ts',
  bundle: true, format: 'esm', platform: 'neutral', target: 'es2022',
  external: ['npm:*'], legalComments: 'none',
  banner: { js: "// @ts-nocheck\n// FICHIER GÉNÉRÉ par outils/build-strava.mjs à partir de main.ts et de src/lib : ne pas modifier à la main.\n// À coller dans Supabase › Edge Functions › strava (Verify JWT DÉSACTIVÉ : l’utilisateur est vérifié dans la fonction)." },
})
console.log('strava/index.ts généré')
