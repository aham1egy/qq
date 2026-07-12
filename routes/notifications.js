const express = require('express');
const router = express.Router();
const { Notification, FriendRequest, Message } = require('../models/Social');
const { Follow } = require('../models/Interaction');
const db = require('../config/database');

router.get('/', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const [notifications, followRequests, friendRequests, unreadCount] = await Promise.all([
      Notification.getUserNotifications(req.user.id, 50),
      Follow.getPendingRequests(req.user.id),
      FriendRequest.getPending(req.user.id),
      Notification.getUnreadCount(req.user.id)
    ]);

    // Mark as read after fetching
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user.id);

    res.render('notifications', { notifications, followRequests, friendRequests, unreadCount, user: req.user });
  } catch (err) {
    console.error(err);
    res.status(500).render('error', { message: 'خطأ في تحميل الإشعارات', user: req.user });
  }
});

router.post('/read', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

router.post('/read/:id', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

router.get('/unread-count', async (req, res) => {
  if (!req.user) return res.json({ count: 0 });
  try {
    const [count, msgCount] = await Promise.all([
      Notification.getUnreadCount(req.user.id),
      Message.getUnreadCount(req.user.id)
    ]);
    res.json({ count, messageCount: msgCount });
  } catch (err) {
    res.json({ count: 0, messageCount: 0 });
  }
});

router.delete('/', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    await db.prepare('DELETE FROM notifications WHERE user_id = ?').run(req.user.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

module.exports = router;