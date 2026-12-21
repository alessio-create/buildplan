import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { claudeBridge } from './server/bridge.ts';
import { SUPABASE_URL } from './src/supabase.ts';

// 4327: Buildplan's own port, next to Funnelplan's 4317, so both can run at once.
export const PORT = 4327;

/**
 * What the viewer may load: its own files and nothing else (no other site, no inline script), the share's file by fetch,
 * a proposal's covers as data URLs; since phase 19 the Supabase project that carries client comments, and no other
 * (src/supabase.ts). Only in the build: the dev server's own inline script would be refused.
 */
const CSP = `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self' ${SUPABASE_URL}; base-uri 'none'; form-action 'none'`;

// `vite build --mode viewer` (npm run shares:viewer): the page that opens shared links (viewer.html, src/viewer.tsx), with
// relative paths, into dist-viewer, for the buildplan-shares repo on GitHub Pages (server/shares.ts publishViewer).
export default defineConfig(({ mode }) => (mode === 'viewer' ? {
  base: './',
  plugins: [react(), { name: 'viewer-csp', apply: 'build', transformIndexHtml: (html: string) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`) }],
  // No asset inlined as a data: URL, so the policy can keep font-src to the site's own files.
  build: { outDir: 'dist-viewer', emptyOutDir: true, assetsInlineLimit: 0, rollupOptions: { input: 'viewer.html' } },
} : {
  plugins: [react(), claudeBridge()],
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
}));
