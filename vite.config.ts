import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { claudeBridge } from './server/bridge.ts';

// 4327: Buildplan's own port, next to Funnelplan's 4317, so both can run at once.
export const PORT = 4327;

export default defineConfig({
  plugins: [react(), claudeBridge()],
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
});
