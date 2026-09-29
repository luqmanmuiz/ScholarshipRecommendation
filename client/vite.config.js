const { defineConfig } = require('vite');
const react = require('@vitejs/plugin-react');
const tailwindcss = require('@tailwindcss/vite');
const path = require('path');

const reactPlugin = react.default || react;
const tailwindPlugin = tailwindcss.default || tailwindcss;

module.exports = defineConfig({
  plugins: [
    tailwindPlugin(),
    reactPlugin({
      include: /\.(jsx|js|tsx|ts)$/,
    }),
  ],
  root: path.resolve(__dirname),
  publicDir: path.resolve(__dirname, 'public'),
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    hmr: false,
  },
  esbuild: {
    loader: 'jsx',
    include: /src\/.*\.jsx?$/,
    exclude: [],
  },
  optimizeDeps: {
    esbuildOptions: {
      loader: {
        '.js': 'jsx',
      },
    },
  },
});
