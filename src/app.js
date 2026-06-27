import express from 'express'
import swaggerUI from 'swagger-ui-express'
import routes from './routes/index.js'
import swaggerSpec from './docs/swagger.js'

const app = express()

app.use(express.json())
app.get('/api-docs.json', (req, res) => {
  res.json(swaggerSpec)
})
app.use('/api-docs', swaggerUI.serve, swaggerUI.setup(swaggerSpec))
app.use('/api', routes)

export default app

