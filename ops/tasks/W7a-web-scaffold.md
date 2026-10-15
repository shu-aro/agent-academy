# W7a: Web app scaffold (Vite + React + TypeScript), offline fonts and design tokens

## Why
The academy's screens (the Lantern home, the 3D Chart, missions, the Archive) live in one local web app. This
task builds the empty, correctly configured shell. Later tasks port the approved design concepts into it.

## Writes (nothing else)
Everything under `apps/web/` except `apps/web/node_modules/`:
- `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `vite.config.ts`, `index.html`
- `src/main.tsx`, `src/App.tsx`, `src/styles/tokens.css`, `src/styles/base.css`
- `src/pages/LanternPage.tsx`, `src/pages/ChartPage.tsx`: placeholders only (a centred title)
- `src/vite-env.d.ts`

## Build
1. pnpm project, `"private": true`, `"type": "module"`. Pin these exact versions:
   - `react@18.3.1`, `react-dom@18.3.1`, `react-router-dom@6.26.2`, `three@0.160.0`
   - `@fontsource/cinzel@5.1.0`, `@fontsource/eb-garamond@5.1.0`, `@fontsource/dm-mono@5.1.0`
   - dev: `vite@5.4.10`, `@vitejs/plugin-react@4.3.3`, `typescript@5.6.3`, `@types/react@18.3.12`,
     `@types/react-dom@18.3.1`, `@types/three@0.160.0`
2. Scripts: `"dev": "vite --host 127.0.0.1"`, `"build": "tsc --noEmit && vite build"`, `"typecheck": "tsc --noEmit"`,
   `"preview": "vite preview --host 127.0.0.1"`.
3. `tsconfig.json`: `strict: true`, `noUncheckedIndexedAccess: true`, `jsx: react-jsx`, `moduleResolution: bundler`,
   `target: ES2022`, `lib: ["ES2022","DOM","DOM.Iterable"]`, `noEmit: true`, `include: ["src"]`.
4. Fonts are offline. Import the Cinzel weights 400/500/600/700, EB Garamond 400/500/600 plus italic 400/500, and
   DM Mono 400/500 from `@fontsource` in `main.tsx`. There must be no Google Fonts link anywhere.
5. `tokens.css` defines on `:root` exactly these custom properties and values:
   ```
   --vellum:#E4D8B8; --mist:#A0B3A9; --grace:#F2C76A; --grace-hi:#FFEBB3; --ember:#C0502E; --night:#020505;
   --f-title:"Cinzel",Georgia,serif; --f-text:"EB Garamond",Georgia,serif; --f-code:"DM Mono",ui-monospace,monospace;
   --ease:cubic-bezier(.4,0,.2,1); --out:cubic-bezier(.16,1,.3,1);
   ```
   `base.css`: box-sizing reset, `html,body,#root{height:100%}`, `body{margin:0;background:var(--night);color:var(--vellum);font-family:var(--f-text);-webkit-font-smoothing:antialiased}`.
6. Routing uses `react-router-dom` with `createHashRouter`: `/` shows `LanternPage`, `/chart` shows
   `ChartPage`. Each placeholder renders an `h1` in Cinzel ("Rootfall Lantern" and "The Chart") and a link to
   the other page.
7. `vite.config.ts`: the React plugin, `server.port 5173`, `strictPort: true`.

## Check (you run it, I run it again)
From `apps/web/`: `pnpm install` succeeds, then `pnpm typecheck` and `pnpm build` both exit 0 with no TypeScript
errors. `grep -r "fonts.googleapis" src index.html` finds nothing.

## Reject if
- Versions differ from the list, or extra dependencies appear.
- A Google Fonts link exists, or strict mode is off.
- Anything outside `apps/web/` changes.
