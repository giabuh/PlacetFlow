import { writeFileSync } from 'node:fs'
import { relative } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  plugins: [
    vue(),
    tailwind(),
    {
      name: 'record-reuse',
      generateBundle(_, bundle) {
        const files = new Set<string>()
        for (const out of Object.values(bundle)) {
          if (out.type !== 'chunk') continue
          for (const [file, info] of Object.entries(out.modules)) {
            if (info.renderedLength && !file.startsWith('\0') && file.startsWith('/')) {
              files.add(relative(process.cwd(), file.split('?')[0]))
            }
          }
        }
        writeFileSync('modules.json', JSON.stringify([...files].sort(), null, 2))
      },
    },
  ],
  esbuild: { jsx: 'automatic' },
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 2000000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  server: { fs: { allow: ['..'] } },
})
