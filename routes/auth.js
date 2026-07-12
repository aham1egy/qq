const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { generateToken } = require('../middleware/auth');
const rateLimit = require('express-rate-limit');

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'محاولات كثيرة، حاول لاحقاً' });

router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('auth/login', { error: null });
});

router.get('/register', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('auth/register', { error: null });
});

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { login, password } = req.body;
    if (!login || !password) return res.render('auth/login', { error: 'جميع الحقول مطلوبة' });

    const user = (await User.findByUsername(login)) || (await User.findByEmail(login));
    if (!user) return res.render('auth/login', { error: 'بيانات الدخول غير صحيحة' });

    if (!User.verifyPassword(password, user.password)) {
      return res.render('auth/login', { error: 'بيانات الدخول غير صحيحة' });
    }

    const token = generateToken(user.id);
    res.cookie('token', token, { httpOnly: true, maxAge: 30 * 24 * 60 * 60 * 1000, sameSite: 'lax' });
    await User.updateOnlineStatus(user.id, 1);
    res.redirect('/');
  } catch (err) {
    console.error(err);
    res.render('auth/login', { error: 'حدث خطأ، حاول مرة أخرى' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const { username, email, password, confirmPassword, displayName } = req.body;
    
    if (!username || !email || !password) return res.render('auth/register', { error: 'جميع الحقول مطلوبة' });
    if (password.length < 6) return res.render('auth/register', { error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
    if (password !== confirmPassword) return res.render('auth/register', { error: 'كلمة المرور غير متطابقة' });
    if (username.length < 3) return res.render('auth/register', { error: 'اسم المستخدم يجب أن يكون 3 أحرف على الأقل' });
    if (!/^[a-zA-Z0-9_]+$/.test(username)) return res.render('auth/register', { error: 'اسم المستخدم يجب أن يحتوي على أحرف إنجليزية وأرقام فقط' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.render('auth/register', { error: 'البريد الإلكتروني غير صالح' });

    if (await User.findByUsername(username)) return res.render('auth/register', { error: 'اسم المستخدم مستخدم بالفعل' });
    if (await User.findByEmail(email)) return res.render('auth/register', { error: 'البريد الإلكتروني مستخدم بالفعل' });

    const user = await User.create({ username, email, password, display_name: displayName || username });
    const token = generateToken(user.id);
    res.cookie('token', token, { httpOnly: true, maxAge: 30 * 24 * 60 * 60 * 1000, sameSite: 'lax' });
    await User.updateOnlineStatus(user.id, 1);
    res.redirect('/');
  } catch (err) {
    console.error(err);
    res.render('auth/register', { error: 'حدث خطأ أثناء التسجيل' });
  }
});

router.get('/logout', async (req, res) => {
  if (req.user) await User.updateOnlineStatus(req.user.id, 0);
  res.clearCookie('token');
  res.redirect('/auth/login');
});

module.exports = router;