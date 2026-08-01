import express from 'express'
import compression from 'compression'
import swaggerUI from 'swagger-ui-express'
import routes from '@/routes/index.js'
import swaggerSpec from '@/docs/swagger.js'
import { errorMiddleware, realtimeInvalidationMiddleware } from '@/middleware/index.js'
import env from '@/config/env.js'

const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)')
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  next()
})
if (env.REQUEST_LOGGING) {
  app.use((req, res, next) => {
    console.info('REQUEST', req.method, req.path)
    next()
  })
}

const allowedOrigins = new Set(env.CORS_ORIGINS)

const isDevelopment = process.env.NODE_ENV !== 'production'

function isAllowedOrigin(origin) {
  if (!origin) return false
  const normalizedOrigin = origin.replace(/\/$/, '')
  if (allowedOrigins.has(normalizedOrigin)) return true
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
    'Content-Type,Authorization,X-Requested-With,Idempotency-Key',
  )
  res.setHeader('Access-Control-Max-Age', '86400')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  return next()
})
// Compress JSON and text responses globally. The threshold avoids spending CPU
// on tiny responses while substantially reducing larger catalog/workbench payloads.
app.use(compression({ threshold: 1024 }))
app.use(express.json({ limit: '1mb' }))
app.use(realtimeInvalidationMiddleware)
app.get('/api-docs.json', (req, res) => {
  res.json(swaggerSpec)
})
app.use('/api-docs', swaggerUI.serve, swaggerUI.setup(swaggerSpec))
app.use('/api', routes)
app.use(errorMiddleware)

export default app
