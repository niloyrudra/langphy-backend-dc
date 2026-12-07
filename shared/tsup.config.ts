import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts', 'src/content.ts'],
  format: ['esm'],
  dts: true,
  bundle: true,
  external: ['express', 'cors', 'mongoose'],
  outDir: 'dist'
})