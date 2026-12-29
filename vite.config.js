import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
    base: './',
    plugins: [react()],
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        chunkSizeWarningLimit: 600,
        rollupOptions: {
            output: {
                manualChunks: function (id) {
                    if (id.includes('node_modules/three'))
                        return 'three';
                    if (id.includes('node_modules/react') || id.includes('node_modules/scheduler'))
                        return 'react';
                    if (id.includes('node_modules/lucide-react'))
                        return 'icons';
                },
            },
        },
    },
});
