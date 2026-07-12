const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Post = require('../models/Post');
const { Follow } = require('../models/Interaction');
const { Notification, FriendRequest } = require('../models/Social');
const { upload, processImage } = require('../middleware/upload');
const path = require('path');
const db = require('../config/database');

// Saved posts - MUST be before /:username
router.get('/saved/posts', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const posts = await Post.getSavedPosts(req.user.id);
    res.render('saved', { posts, user: req.user });
  } catch (err) {
    res.status(500).render('error', { message: 'خطأ في التحميل', user: req.user });
  }
});

// View profile
router.get('/:username', async (req, res) => {
  try {
    const profile = await User.findByUsername(req.params.username);
    if (!profile) return res.status(404).render('error', { message: 'المستخدم غير موجود', user: req.user });

    const isSelf = req.user && req.user.id === profile.id;
    const isFollowing = req.user ? await Follow.isFollowing(req.user.id, profile.id) : false;
    const isBlocked = req.user ? !!(await db.prepare('SELECT id FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(req.user.id, profile.id)) : false;
    const stats = await User.getStats(profile.id);
    const isFriend = req.user ? await FriendRequest.areFriends(req.user.id, profile.id) : false;

    const pendingRequest = req.user ? !!(await db.prepare("SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'").get(req.user.id, profile.id)) : false;
    const sentRequest = req.user ? !!(await db.prepare("SELECT id FROM friend_requests WHERE receiver_id = ? AND sender_id = ? AND status = 'pending'").get(req.user.id, profile.id)) : false;

    let posts = [];
    if (!profile.is_private || isSelf || isFollowing) {
      posts = await Post.getUserPosts(profile.id, req.user ? req.user.id : null);
    }

    res.render('profile', {
      profile, stats, posts, isSelf, isFollowing, isBlocked,
      mutuals: [], // Mutuals can be added later if needed
      isFriend, pendingRequest, sentRequest, user: req.user
    });
  } catch (err) {
    console.error(err);
    res.status(500).render('error', { message: 'خطأ في الخادم', user: req.user });
  }
});

// Update profile
router.post('/:username/edit', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const { display_name, bio, website, location, birth_date, gender, is_private } = req.body;
    await User.update(req.user.id, {
      display_name, bio, website, location, birth_date, gender,
      is_private: is_private ? 1 : 0
    });
    res.redirect('/' + req.user.username);
  } catch (err) {
    res.redirect('/' + req.user.username + '/edit');
  }
});

// Upload avatar
router.post('/avatar', upload.single('avatar'), async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  if (!req.file) return res.status(400).json({ error: 'لا يوجد ملف' });

  try {
    const filePath = await processImage(req.file.path, 400);
    const relativePath = '/uploads/avatars/' + path.basename(filePath);
    await User.update(req.user.id, { avatar: relativePath });
    res.json({ avatar: relativePath });
  } catch (err) {
    res.status(500).json({ error: 'خطأ في المعالجة' });
  }
});

// Follow / Unfollow
router.post('/:id/follow', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    const result = await Follow.sendRequest(req.user.id, req.params.id);
    if (result.following && result.status === 'accepted') {
      await Notification.create(req.params.id, req.user.id, 'follow', req.user.id, 'user', 'تابعك');
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

// Friend request
router.post('/:id/friend-request', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    const result = await FriendRequest.send(req.user.id, req.params.id, req.body.message || '');
    if (result.sent) {
      await Notification.create(req.params.id, req.user.id, 'friend_request', req.user.id, 'user', 'أرسل لك طلب صداقة');
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

// Delete account
router.post('/delete-account', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  await User.deleteAccount(req.user.id);
  res.clearCookie('token');
  res.redirect('/auth/login');
});

module.exports = router;