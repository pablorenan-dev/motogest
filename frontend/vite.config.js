import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: '../frontend-provisorio',
  server: {
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
  plugins: [{
    name: 'entrada-motogest',
    configureServer(server) {
      server.middlewares.use('/config.js', (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end("const API_URL = '/api';")
      })
    },
    // O Vite serve e copia as páginas da oficina na mesma pasta do index.
    transformIndexHtml(html) {
      return html.replaceAll('../frontend-provisorio/home.html', './home.html')
    },
  }],
})
