const express = require('express');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const compression = require('compression');
const jwt = require('jsonwebtoken');

const { authMiddleware, optionalAuth, JWT_SECRET } = require('./middleware/auth');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws' });

global.wss = wss;

// Track online users
const onlineUsers = new Map();

wss.on('connection', (ws, req) => {
  let userId = null;
  try {
    const token = new URL(req.url, 'http://localhost').searchParams.get('token') ||
                  (req.headers.cookie || '').split('token=')[1]?.split(';')[0];
    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      userId = decoded.id;
      onlineUsers.set(userId, ws);
    }
  } catch {}

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      // Broadcast to other clients
      wss.clients.forEach(client => {
        if (client !== ws && client.readyState === 1) {
          client.send(JSON.stringify({ ...msg, senderId: userId }));
        }
      });
    } catch {}
  });

  ws.on('close', async () => {
    if (userId) {
      onlineUsers.delete(userId);
      try {
        const db = require('./config/database');
        await db.prepare('UPDATE users SET online_status = 0, last_seen = datetime(\'now\') WHERE id = ?').run(userId);
      } catch (err) {
        console.error('WS Close error:', err);
      }
    }
  });
});

// Middleware
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(compression());
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// EJS setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const postRoutes = require('./routes/posts');
const messageRoutes = require('./routes/messages');
const notificationRoutes = require('./routes/notifications');
const searchRoutes = require('./routes/search');

app.use('/auth', optionalAuth, authRoutes);

// Protected routes
app.use(authMiddleware);

// Page routes
app.get('/', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const db = require('./config/database');
    const [posts, suggestions, friendRequests, followRequests, savedResult] = await Promise.all([
      require('./models/Post').getFeed(req.user.id, 30),
      require('./models/User').getSuggestions(req.user.id, 5),
      require('./models/Social').FriendRequest.getPending(req.user.id),
      require('./models/Interaction').Follow.getPendingRequests(req.user.id),
      db.prepare('SELECT COUNT(*) as c FROM saved_posts WHERE user_id = ?').get(req.user.id)
    ]);

    res.render('home', {
      posts, suggestions, friendRequests, followRequests, savedCount: savedResult?.c || 0, user: req.user
    });
  } catch (err) {
    console.error(err);
    res.status(500).render('error', { message: 'حدث خطأ في تحميل الصفحة', user: req.user });
  }
});

app.get('/explore', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const [trending, suggestions] = await Promise.all([
      require('./models/Post').getTrending(20),
      require('./models/User').getSuggestions(req.user.id, 10)
    ]);
    res.render('explore', { trending, suggestions, user: req.user });
  } catch (err) {
    res.status(500).render('error', { message: 'حدث خطأ', user: req.user });
  }
});

app.get('/friends', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const [friends, pending, sent, suggestions] = await Promise.all([
      require('./models/Social').FriendRequest.getFriends(req.user.id),
      require('./models/Social').FriendRequest.getPending(req.user.id),
      require('./models/Social').FriendRequest.getSent(req.user.id),
      require('./models/User').getSuggestions(req.user.id, 10)
    ]);
    res.render('friends', { friends, pending, sent, suggestions, user: req.user });
  } catch (err) {
    res.status(500).render('error', { message: 'حدث خطأ', user: req.user });
  }
});

app.get('/settings', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const profile = await require('./models/User').findById(req.user.id);
    res.render('settings', { profile, user: req.user, activeTab: 'general' });
  } catch (err) {
    res.status(500).render('error', { message: 'حدث خطأ', user: req.user });
  }
});

// Router-mounted routes
app.use('/posts', postRoutes);
app.use('/messages', messageRoutes);
app.use('/notifications', notificationRoutes);
app.use('/search', searchRoutes);
app.use('/', userRoutes);

// API endpoints for real-time data
app.get('/api/notifications/count', async (req, res) => {
  if (!req.user) return res.json({ count: 0 });
  try {
    const [count, msgCount] = await Promise.all([
      require('./models/Social').Notification.getUnreadCount(req.user.id),
      require('./models/Social').Message.getUnreadCount(req.user.id)
    ]);
    res.json({ count, messageCount: msgCount });
  } catch (err) {
    res.json({ count: 0, messageCount: 0 });
  }
});

app.get('/api/user/:username', async (req, res) => {
  try {
    const user = await require('./models/User').findByUsername(req.params.username);
    if (!user) return res.status(404).json({ error: 'غير موجود' });
    const stats = await require('./models/User').getStats(user.id);
    res.json({ ...user, ...stats });
  } catch (err) {
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).render('error', { message: 'حدث خطأ في الخادم', user: req.user });
});

app.use((req, res) => {
  res.status(404).render('error', { message: 'الصفحة غير موجودة', user: req.user });
});

 // For local development
if (process.env.NODE_ENV !== 'production') {
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => {
    console.log(`🚀 NEXT Social running on http://localhost:${PORT}`);
  });
}

module.exports = app;