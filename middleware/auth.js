const jwt = require('jsonwebtoken');
const db = require('../config/database');

const JWT_SECRET = process.env.JWT_SECRET || 'nexus_social_secret_key_2024';

const authMiddleware = async (req, res, next) => {
  const token = req.cookies?.token || req.headers.authorization?.replace('Bearer ', '');
  
  if (!token) {
    return res.redirect('/auth/login');
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await db.prepare('SELECT id, username, email, display_name, avatar, is_verified, is_private, online_status, theme FROM users WHERE id = ?').get(decoded.id);
    
    if (!user) {
      res.clearCookie('token');
      return res.redirect('/auth/login');
    }

    req.user = user;
    res.locals.user = user;
    next();
  } catch (err) {
    res.clearCookie('token');
    return res.redirect('/auth/login');
  }
};

const optionalAuth = async (req, res, next) => {
  const token = req.cookies?.token || req.headers.authorization?.replace('Bearer ', '');
  
  if (!token) {
    req.user = null;
    res.locals.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await db.prepare('SELECT id, username, email, display_name, avatar, is_verified, is_private, online_status, theme FROM users WHERE id = ?').get(decoded.id);
    req.user = user || null;
    res.locals.user = user || null;
  } catch {
    req.user = null;
    res.locals.user = null;
  }
  next();
};

const generateToken = (userId) => {
  return jwt.sign({ id: userId }, JWT_SECRET, { expiresIn: '30d' });
};

module.exports = { authMiddleware, optionalAuth, generateToken, JWT_SECRET };