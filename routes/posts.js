const express = require('express');
const router = express.Router();
const Post = require('../models/Post');
const { Like, Comment } = require('../models/Interaction');
const { Notification } = require('../models/Social');
const { upload, processImage } = require('../middleware/upload');
const path = require('path');
const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

// Create post
router.post('/', upload.single('image'), async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  
  try {
    let imageUrl = '';
    if (req.file) {
      const processedPath = await processImage(req.file.path, 1200);
      imageUrl = '/uploads/posts/' + path.basename(processedPath);
    }

    const { content, visibility } = req.body;
    if (!content && !imageUrl) return res.status(400).json({ error: 'المحتوى مطلوب' });

    const post = await Post.create({
      userId: req.user.id,
      content: content || '',
      image: imageUrl,
      visibility: visibility || 'public'
    });

    // Check for mentions
    const mentions = (content || '').match(/@(\w+)/g);
    if (mentions) {
      const User = require('../models/User');
      for (const mention of mentions) {
        const username = mention.slice(1);
        const mentionedUser = await User.findByUsername(username);
        if (mentionedUser && mentionedUser.id !== req.user.id) {
          await Notification.create(mentionedUser.id, req.user.id, 'mention', post.id, 'post', 'أشار إليك في منشور');
        }
      }
    }

    const fullPost = await Post.findById(post.id);
    if (fullPost) {
      fullPost.is_liked = 0;
      fullPost.is_saved = 0;
    }
    res.json({ post: fullPost });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في إنشاء المنشور' });
  }
});

// View single post
router.get('/:id', async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).render('error', { message: 'المنشور غير موجود', user: req.user });

    await Post.incrementViews(req.params.id);
    const isLiked = req.user ? await Like.isLiked(req.user.id, req.params.id, 'post') : false;
    const comments = await Comment.getByPost(req.params.id, req.user ? req.user.id : null);
    const savedRow = req.user ? await db.prepare('SELECT id FROM saved_posts WHERE user_id = ? AND post_id = ?').get(req.user.id, req.params.id) : null;
    const isSaved = !!savedRow;

    res.render('post', {
      post: { ...post, is_liked: isLiked ? 1 : 0, is_saved: isSaved ? 1 : 0 },
      comments, user: req.user
    });
  } catch (err) {
    console.error(err);
    res.status(500).render('error', { message: 'خطأ في خادم البيانات', user: req.user });
  }
});

// Toggle like
router.post('/:id/like', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    const result = await Like.toggle(req.user.id, req.params.id, 'post');

    if (result.liked) {
      const post = await Post.findById(req.params.id);
      if (post && post.user_id !== req.user.id) {
        await Notification.create(post.user_id, req.user.id, 'like', req.params.id, 'post', 'أعجب بمنشورك');
      }
    }

    const postData = await db.prepare('SELECT likes_count FROM posts WHERE id = ?').get(req.params.id);
    res.json({ ...result, likes_count: postData ? postData.likes_count : 0 });
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

// Comment
router.post('/:id/comment', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  const content = req.body.content || '';
  if (!content.trim()) return res.status(400).json({ error: 'التعليق مطلوب' });

  try {
    const comment = await Comment.create({ postId: req.params.id, userId: req.user.id, content: content.trim() });

    const post = await Post.findById(req.params.id);
    if (post && post.user_id !== req.user.id) {
      await Notification.create(post.user_id, req.user.id, 'comment', req.params.id, 'post', 'علق على منشورك');
    }

    res.json({ comment });
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

// Delete post
router.post('/:id/delete', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  const success = await Post.delete(req.params.id, req.user.id);
  res.json({ success });
});

// Pin / Unpin
router.post('/:id/pin', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  const pinned = await Post.togglePin(req.params.id, req.user.id);
  res.json({ pinned });
});

// Save / Unsave
router.post('/:id/save', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    const existing = await db.prepare('SELECT id FROM saved_posts WHERE user_id = ? AND post_id = ?').get(req.user.id, req.params.id);

    if (existing) {
      await db.prepare('DELETE FROM saved_posts WHERE id = ?').run(existing.id);
      res.json({ saved: false });
    } else {
      await db.prepare('INSERT INTO saved_posts (id, user_id, post_id) VALUES (?, ?, ?)').run(uuidv4(), req.user.id, req.params.id);
      res.json({ saved: true });
    }
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

// Repost
router.post('/:id/repost', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    const originalPost = await Post.findById(req.params.id);
    if (!originalPost) return res.status(404).json({ error: 'المنشور غير موجود' });

    await Post.create({
      userId: req.user.id,
      content: '',
      type: 'repost',
      parentId: req.params.id
    });

    await db.prepare('UPDATE posts SET reposts_count = reposts_count + 1 WHERE id = ?').run(req.params.id);

    if (originalPost.user_id !== req.user.id) {
      await Notification.create(originalPost.user_id, req.user.id, 'repost', req.params.id, 'post', 'أعاد نشر منشورك');
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

// Like comment
router.post('/comment/:id/like', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'غير مصرح' });
  try {
    const result = await Like.toggle(req.user.id, req.params.id, 'comment');
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'خطأ' });
  }
});

module.exports = router;