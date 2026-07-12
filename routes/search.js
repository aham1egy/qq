const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Post = require('../models/Post');
const db = require('../config/database');

router.get('/', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const q = req.query.q?.trim();
    if (!q) {
      const [trending, suggestions] = await Promise.all([
        Post.getTrending(10),
        User.getSuggestions(req.user.id, 10)
      ]);
      return res.render('search', { query: '', results: [], users: [], trending, suggestions, user: req.user });
    }

    const users = await User.search(q, req.user.id, 30);
    const posts = await db.prepare(`
      SELECT p.*, u.username, u.display_name, u.avatar, u.is_verified,
             CASE WHEN l.id IS NOT NULL THEN 1 ELSE 0 END as is_liked
      FROM posts p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN likes l ON l.target_id = p.id AND l.target_type = 'post' AND l.user_id = ?
      WHERE p.content LIKE ? AND p.type = 'post'
      ORDER BY p.created_at DESC
      LIMIT 30
    `).all(req.user.id, `%${q}%`);

    res.render('search', { query: q, results: posts, users, trending: [], suggestions: [], user: req.user });
  } catch (err) {
    console.error(err);
    res.status(500).render('error', { message: 'خطأ في البحث', user: req.user });
  }
});

module.exports = router;