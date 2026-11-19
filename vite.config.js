import { defineConfig } from 'vite';
export default defineConfig({ build: { lib: { entry: 'auth.jsx', formats: ['iife'], fileName: () => 'auth.js', cssFileName: 'auth', name: 'BroncoFindAuth' }, outDir: '.', emptyOutDir: false, minify: true } });
