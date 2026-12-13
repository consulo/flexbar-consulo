import commonjs from '@rollup/plugin-commonjs'
import json from '@rollup/plugin-json'
import nodeResolve from '@rollup/plugin-node-resolve'

export default {
  input: 'src/plugin.js',
  output: {
    file: 'flexbar.consulo.plugin/backend/plugin.cjs',
    format: 'cjs',
    sourcemap: true,
    inlineDynamicImports: true
  },
  // optional native speedups of ws
  external: ['bufferutil', 'utf-8-validate'],
  plugins: [json(), nodeResolve({ preferBuiltins: true }), commonjs()]
}
