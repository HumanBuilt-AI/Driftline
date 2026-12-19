import { GET } from './api/keweenaw.js'

// Use the production function locally too. The county page lacks CORS headers.
function serveReport(server) {
  server.middlewares.use('/api/keweenaw', async (_, res) => {
    const report = await GET()
    res.writeHead(report.status, Object.fromEntries(report.headers))
    res.end(await report.text())
  })
}

export default {
  plugins: [
    {
      name: 'keweenaw-snowfall',
      configureServer: serveReport,
      configurePreviewServer: serveReport,
    },
  ],
}
