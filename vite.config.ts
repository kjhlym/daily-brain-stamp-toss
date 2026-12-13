import { defineConfig } from 'vite';

export default defineConfig({
  // 앱인토스 WebView 는 하위 경로에서 번들을 로드하므로 자산 경로를 상대 경로로 둡니다.
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
  },
  server: {
    host: true,
    port: 5174,
  },
});
