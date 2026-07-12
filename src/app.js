import express from 'express'
import swaggerUI from 'swagger-ui-express'
import routes from '@/routes/index.js'
import swaggerSpec from '@/docs/swagger.js'
import { errorMiddleware } from '@/middleware/index.js'
import env from '@/config/env.js'

const app = express()
if (env.REQUEST_LOGGING) {
  app.use((req, res, next) => {
    console.info('REQUEST', req.method, req.originalUrl)
    next()
  })
}

const allowedOrigins = new Set(env.CORS_ORIGINS)

const isDevelopment = process.env.NODE_ENV !== 'production'

function isAllowedOrigin(origin) {
  if (!origin) return false
  if (allowedOrigins.has(origin)) return true
  if (!isDevelopment) return false
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)
}

app.use((req, res, next) => {
  const origin = req.get('origin')

  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Vary', 'Origin')
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type,Authorization,X-Requested-With',
  )
  res.setHeader('Access-Control-Max-Age', '86400')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  return next()
})
app.use(express.json())
app.get('/api-docs.json', (req, res) => {
  res.json(swaggerSpec)
})
app.use('/api-docs', swaggerUI.serve, swaggerUI.setup(swaggerSpec))
app.use('/api', routes)
app.use(errorMiddleware)

export default app
