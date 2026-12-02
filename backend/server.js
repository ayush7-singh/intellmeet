const express = require('express')
const cors = require('cors')
const dotenv = require('dotenv')
const http = require('http')
const { Server } = require('socket.io')

const connectDB = require('./config/db')
const { registerSocketHandlers } = require('./socketHandlers')

dotenv.config()

connectDB()

const app = express()

app.use(cors())
app.use(express.json({ limit: '15mb' }))

app.use(
  '/api/auth',
  require('./routes/authRoutes')
)

app.use(
  '/api/meetings',
  require('./routes/meetingRoutes')
)

app.use(
  '/api/messages',
  require('./routes/messageRoutes')
)

app.get('/', (req, res) => {
  res.send('API Running')
})

const server = http.createServer(app)

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
})

registerSocketHandlers(io)

const PORT = process.env.PORT || 5000

server.listen(PORT, () => {
  console.log(
    `Server running on port ${PORT}`
  )
})