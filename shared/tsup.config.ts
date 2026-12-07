import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts', 'src/content.ts', 'src/errors.ts', 'src/circuit-breaker.ts', 'src/logging.ts'],
  format: ['esm'],
  dts: true,
  bundle: true,
  external: ['express', 'cors', 'mongoose'],
  outDir: 'dist'
})