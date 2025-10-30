const express = require('express');
const mongoose = require('mongoose');
const session = require('express-session');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');
const client = require('prom-client');
const app = express();
const User = require('./models/User');
const Entry = require('./models/Entry');

// Create a Registry to register metrics
const register = new client.Registry();

// Default metrics (CPU, memory, etc.)
client.collectDefaultMetrics({ register });
// Custom metric: Count how many times homepage is visited
const httpRequestCounter = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status']
});
register.registerMetric(httpRequestCounter);
// Middleware to count requests
app.use((req, res, next) => {
  res.on('finish', () => {
    httpRequestCounter.inc({
      method: req.method,
      route: req.path,
      status: res.statusCode
    });
  });
  next();
});
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

dotenv.config();

// mongoose.connect('mongodb://mongodb:27017/diaryApp')
// .then(()=>{console.log('mongoDB connected')})
// .catch((err)=>{console.log('mongoDB unsucessful')});
dotenv.config();

mongoose.connect('mongodb://mongodb:27017/diaryApp', {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
.then(() => { console.log('MongoDB connected ✅'); })
.catch((err) => { console.error('MongoDB connection failed ❌:', err); });
app.use(session({
  secret: process.env.SESSION_SECRET || 'fallbackSecret',
  resave: false,
  saveUninitialized: false,
}));


app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
}));

function checkAuth(req, res, next) {
  if (req.session.userId) return next();
  res.redirect('/login');
}

app.get('/', (req, res) => res.redirect('/login'));

app.get('/register', (req, res) => res.render('register'));
app.post('/register', async (req, res) => {
  const { username, password } = req.body;
  const existing = await User.findOne({ username });
  if (existing) return res.send('Username already taken.');
  const hash = await bcrypt.hash(password, 10);
  const user = new User({ username, password: hash });
  await user.save();
  res.redirect('/login');
});

app.get('/login', (req, res) => res.render('login'));
app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.send('Invalid credentials');
  }
  req.session.userId = user._id;
  res.redirect('/diary');
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/login');
});

app.get('/diary', checkAuth, async (req, res) => {
  const entries = await Entry.find({ user: req.session.userId }).sort({ createdAt: -1 });
  res.render('diary', { entries });
});

app.post('/diary', checkAuth, async (req, res) => {
  const { content } = req.body;
  const entry = new Entry({ user: req.session.userId, content });
  await entry.save();
  res.redirect('/diary');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
