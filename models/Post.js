const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class Post {
  static async create({ userId, content, image, type = 'post', visibility = 'public', parentId = null }) {
    const id = uuidv4();
    await db.prepare(`
      INSERT INTO posts (id, user_id, content, image, type, visibility, parent_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, userId, content, image, type, visibility, parentId);

    if (parentId) {
      await db.prepare('UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?').run(parentId);
    }
    return await this.findById(id);
  }

  static async findById(id) {
    return await db.prepare(`
      SELECT p.*, u.username, u.display_name, u.avatar, u.is_verified, u.is_private
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `).get(id);
  }

  static async getFeed(userId, limit = 20, offset = 0) {
    return await db.prepare(`
      SELECT p.*, u.username, u.display_name, u.avatar, u.is_verified,
             CASE WHEN l.id IS NOT NULL THEN 1 ELSE 0 END as is_liked,
             CASE WHEN s.id IS NOT NULL THEN 1 ELSE 0 END as is_saved
      FROM posts p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN follows f ON f.following_id = p.user_id AND f.follower_id = ? AND f.status = 'accepted'
      LEFT JOIN likes l ON l.target_id = p.id AND l.target_type = 'post' AND l.user_id = ?
      LEFT JOIN saved_posts s ON s.post_id = p.id AND s.user_id = ?
      WHERE (p.user_id = ? OR f.id IS NOT NULL OR p.visibility = 'public')
        AND p.type = 'post'
        AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
        AND p.user_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `).all(userId, userId, userId, userId, userId, userId, limit, offset);
  }

  static async getUserPosts(userId, currentUserId, limit = 20, offset = 0) {
    return await db.prepare(`
      SELECT p.*, u.username, u.display_name, u.avatar, u.is_verified,
             CASE WHEN l.id IS NOT NULL THEN 1 ELSE 0 END as is_liked,
             CASE WHEN s.id IS NOT NULL THEN 1 ELSE 0 END as is_saved
      FROM posts p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN likes l ON l.target_id = p.id AND l.target_type = 'post' AND l.user_id = ?
      LEFT JOIN saved_posts s ON s.post_id = p.id AND s.user_id = ?
      WHERE p.user_id = ? AND p.type = 'post' AND (p.visibility = 'public' OR p.user_id = ?)
      ORDER BY p.is_pinned DESC, p.created_at DESC
      LIMIT ? OFFSET ?
    `).all(currentUserId, currentUserId, userId, currentUserId, limit, offset);
  }

  static async delete(postId, userId) {
    const post = await this.findById(postId);
    if (!post || post.user_id !== userId) return false;
    await db.prepare('DELETE FROM posts WHERE id = ? OR parent_id = ?').run(postId, postId);
    return true;
  }

  static async togglePin(postId, userId) {
    const post = await db.prepare('SELECT * FROM posts WHERE id = ? AND user_id = ?').get(postId, userId);
    if (!post) return false;
    const newPin = post.is_pinned ? 0 : 1;
    await db.prepare('UPDATE posts SET is_pinned = 0 WHERE user_id = ? AND is_pinned = 1').run(userId);
    await db.prepare('UPDATE posts SET is_pinned = ? WHERE id = ?').run(newPin, postId);
    return newPin;
  }

  static async incrementViews(postId) {
    await db.prepare('UPDATE posts SET views_count = views_count + 1 WHERE id = ?').run(postId);
  }

  static async getTrending(limit = 10) {
    return await db.prepare(`
      SELECT p.*, u.username, u.display_name, u.avatar, u.is_verified,
             (p.likes_count * 3 + p.comments_count * 2 + p.views_count) as score
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.created_at > datetime('now', '-7 days') AND p.type = 'post'
      ORDER BY score DESC
      LIMIT ?
    `).all(limit);
  }
}

module.exports = Post;