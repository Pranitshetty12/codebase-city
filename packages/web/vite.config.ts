import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwind()],
  server: { port: 4510, strictPort: true, proxy: { '/api': 'http://127.0.0.1:4500' } },
  build: { chunkSizeWarningLimit: 900, rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/].*three/ }] } } } },
});
