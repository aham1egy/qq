const express = require('express');
const router = express.Router();
const { Message, Notification, FriendRequest } = require('../models/Social');
const { Follow } = require('../models/Interaction');
const { upload, processImage } = require('../middleware/upload');
const path = require('path');
const User = require('../models/User');
const db = require('../config/database');

// Conversations list
router.get('/', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  try {
    const [conversations, suggestions, friendRequests, followRequests] = await Promise.all([
      Message.getConversations(req.user.id),
      User.getSuggestions(req.user.id, 5),
      FriendRequest.getPending(req.user.id),
      Follow.getPendingRequests(req.user.id)
    ]);
    res.render('messages', {
      conversations, suggestions, friendRequests, followRequests,
      activeConversation: null, messages: [], user: req.user
    });
  } catch (err) {
    console.error(err);
    res.status(500).render('error', { message: 'خطأ في تحميل الرسائل', user: req.user });
  }
});

// Single conversation
router.get('/:conversationId', async (req, res) => {
  if (!req.user) return res.redirect('/auth/login');
  
  try {
    const conv = await db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.conversationId);
    if (!conv || (conv.participant1 !== req.user.id && conv.participant2 !== req.user.id)) {
      return res.redirect('/messages');
    }

    await Message.markAsRead(req.params.conversationId, req.user.id);
    const [messages, conversations] = await Promise.all([
      Message.getMessages(req.params.conversationId, req.user.id),
      Message.getConversations(req.user.id)
    ]);

    const otherUserId = conv.participant1 === req.user.id ? conv.participant2 : conv.participant1;
    const otherUser = await User.findById(otherUserId);

    res.render('messages', {
      conversations, messages, activeConversation: conv, otherUser, user: req.user
    });
  } catch (err) {
    console.error(err);
    res.redirect('/messages');
  }
});

// Start conversation with user
router.post('/start/:userId', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    const conv = await Message.getOrCreateConversation(req.user.id, req.params.userId);
    res.json({ conversationId: conv.id });
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

// Send message
router.post('/:conversationId/send', upload.array('files'), async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });

  try {
    let fileUrl = '';
    let messageType = 'text';
    let content = req.body.content || '';

    if (req.files && req.files.length > 0) {
      const file = req.files[0];
      fileUrl = '/uploads/posts/' + path.basename(file.path);
      if (file.mimetype && file.mimetype.startsWith('image/')) {
        const processed = await processImage(file.path, 800);
        fileUrl = '/uploads/posts/' + path.basename(processed);
        messageType = 'image';
        content = fileUrl;
      } else {
        messageType = 'file';
      }
    }

    if (!content && !fileUrl) return res.status(400).json({ error: 'الرسالة مطلوبة' });

    const msg = await Message.send(req.params.conversationId, req.user.id, content, messageType, fileUrl);

    // Notify recipient
    const conv = await db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.conversationId);
    if (conv) {
      const recipientId = conv.participant1 === req.user.id ? conv.participant2 : conv.participant1;
      await Notification.create(recipientId, req.user.id, 'message', req.params.conversationId, 'conversation',
        messageType === 'image' ? '📷 أرسل لك صورة' : messageType === 'file' ? '📎 أرسل لك ملف' : content.substring(0, 50));
    }

    // Emit via WebSocket
    if (global.wss) {
      const data = JSON.stringify({
        type: 'new_message',
        conversationId: req.params.conversationId,
        message: { ...msg, username: req.user.username, display_name: req.user.display_name, avatar: req.user.avatar }
      });
      global.wss.clients.forEach(client => {
        if (client.readyState === 1) client.send(data);
      });
    }

    res.json(msg);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'فشل إرسال الرسالة' });
  }
});

module.exports = router;