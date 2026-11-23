# Sitework Wellness Store

Standalone source for the static Sitework Wellness Store portfolio release. The application runs in the browser and uses IndexedDB for its simulated operations. The build requires no environment variables.

Use Node.js 22 or later and run:

```sh
npm ci
npm run build
```

The static website is written to `out/`. To prepare the same directory structure and routing rules used by the existing Vercel release package, run `npm run build:vercel`. This writes a local prebuilt package under `.vercel/output/`.

This source snapshot is based on the Wellness release package `wellness-compatible-13a260bc667f-release`. Browser checkpoints and account information belong outside the repository.
