import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import { checkDatabaseConnectivity, createApiRouter, dataMode } from './routes.js'

dotenv.config()

const app = express()
const port = Number(process.env.PORT || 3001)

const configuredOrigins = String(process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .map((origin) => /^https?:\/\//i.test(origin) ? origin : `https://${origin}`)
  .filter(Boolean)

app.use(cors({
  origin(origin, callback) {
    if (!origin || configuredOrigins.includes(origin)) {
      callback(null, true)
      return
    }
    callback(null, false)
  },
}))
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', async (_request, response) => {
  const database = await checkDatabaseConnectivity()
  response.status(database.ok ? 200 : 503).json({
    status: database.ok ? 'ok' : 'database-unavailable',
    dataMode,
    database,
  })
})

app.use('/api', createApiRouter())

app.use((error, _request, response, _next) => {
  const status = error.name === 'MulterError'
    ? error.code === 'LIMIT_FILE_SIZE' ? 413 : 400
    : error.status || 500
  if (status >= 500) console.error(error)
  response.status(status).json({
    error: error.message || 'Unexpected server error',
  })
})

if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`DrinkFlow server listening on http://localhost:${port}`)
  })
}

export default app
