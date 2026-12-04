import { defineConfig } from 'vite';

export default defineConfig({
  base: '/project-thailand/',
  build: {
    minify: 'terser',
  },
});
