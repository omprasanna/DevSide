import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Default config used for `npm run dev` (local preview of sidepanel.html)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: '/sidepanel.html',
  },
});
