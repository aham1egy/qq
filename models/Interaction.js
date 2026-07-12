const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class Like {
  static async toggle(userId, targetId, targetType) {
    const existing = await db.prepare(
      'SELECT id FROM likes WHERE user_id = ? AND target_id = ? AND target_type = ?'
    ).get(userId, targetId, targetType);

    if (existing) {
      await db.prepare('DELETE FROM likes WHERE id = ?').run(existing.id);
      if (targetType === 'post') {
        await db.prepare('UPDATE posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(targetId);
      }
      return { liked: false };
    } else {
      const id = uuidv4();
      await db.prepare(
        'INSERT INTO likes (id, user_id, target_id, target_type) VALUES (?, ?, ?, ?)'
      ).run(id, userId, targetId, targetType);
      if (targetType === 'post') {
        await db.prepare('UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?').run(targetId);
      }
      return { liked: true };
    }
  }

  static async getPostLikers(postId, limit = 20, offset = 0) {
    return await db.prepare(`
      SELECT u.id, u.username, u.display_name, u.avatar
      FROM likes l
      JOIN users u ON u.id = l.user_id
      WHERE l.target_id = ? AND l.target_type = 'post'
      ORDER BY l.created_at DESC
      LIMIT ? OFFSET ?
    `).all(postId, limit, offset);
  }

  static async isLiked(userId, targetId, targetType) {
    const row = await db.prepare(
      'SELECT id FROM likes WHERE user_id = ? AND target_id = ? AND target_type = ?'
    ).get(userId, targetId, targetType);
    return !!row;
  }
}

class Comment {
  static async create({ postId, userId, content, parentCommentId = null }) {
    const id = uuidv4();
    await db.prepare(`
      INSERT INTO posts (id, user_id, content, type, parent_id)
      VALUES (?, ?, ?, 'post', ?)
    `).run(id, userId, content, parentCommentId || postId);
    await db.prepare('UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?').run(postId);
    return await db.prepare(`
      SELECT c.*, u.username, u.display_name, u.avatar, u.is_verified
      FROM posts c JOIN users u ON u.id = c.user_id WHERE c.id = ?
    `).get(id);
  }

  static async delete(commentId, userId) {
    const comment = await db.prepare("SELECT * FROM posts WHERE id = ? AND type = 'post' AND parent_id IS NOT NULL").get(commentId);
    if (!comment || comment.user_id !== userId) return false;
    await db.prepare('DELETE FROM posts WHERE id = ?', commentId).run();
    await db.prepare('UPDATE posts SET comments_count = MAX(0, comments_count - 1) WHERE id = ?', comment.parent_id).run();
    return true;
  }

  static async getByPost(postId, currentUserId, limit = 50, offset = 0) {
    return await db.prepare(`
      SELECT c.*, u.username, u.display_name, u.avatar, u.is_verified,
             CASE WHEN l.id IS NOT NULL THEN 1 ELSE 0 END as is_liked
      FROM posts c
      JOIN users u ON u.id = c.user_id
      LEFT JOIN likes l ON l.target_id = c.id AND l.target_type = 'comment' AND l.user_id = ?
      WHERE c.parent_id = ? AND c.type = 'post'
      ORDER BY c.created_at ASC
      LIMIT ? OFFSET ?
    `).all(currentUserId, postId, limit, offset);
  }
}

class Follow {
  static async sendRequest(followerId, followingId) {
    const existing = await db.prepare('SELECT id, status FROM follows WHERE follower_id = ? AND following_id = ?')
      .get(followerId, followingId);
    
    if (existing) {
      if (existing.status === 'blocked') return { error: 'لا يمكنك المتابعة' };
      if (existing.status === 'accepted') {
        await db.prepare('DELETE FROM follows WHERE id = ?').run(existing.id);
        return { following: false };
      }
      if (existing.status === 'pending') {
        await db.prepare('DELETE FROM follows WHERE id = ?').run(existing.id);
        return { following: false, wasPending: true };
      }
    }

    const targetUser = await db.prepare('SELECT is_private FROM users WHERE id = ?').get(followingId);
    const id = uuidv4();
    const status = (targetUser && targetUser.is_private) ? 'pending' : 'accepted';

    await db.prepare('INSERT INTO follows (id, follower_id, following_id, status) VALUES (?, ?, ?, ?)')
      .run(id, followerId, followingId, status);
    return { following: true, status };
  }

  static async acceptRequest(followerId, followingId) {
    await db.prepare("UPDATE follows SET status = 'accepted' WHERE follower_id = ? AND following_id = ? AND status = 'pending'")
      .run(followerId, followingId);
  }

  static async rejectRequest(followerId, followingId) {
    await db.prepare("DELETE FROM follows WHERE follower_id = ? AND following_id = ? AND status = 'pending'")
      .run(followerId, followingId);
  }

  static async getPendingRequests(userId) {
    return await db.prepare(`
      SELECT f.id, u.id as user_id, u.username, u.display_name, u.avatar, u.bio, f.created_at
      FROM follows f
      JOIN users u ON u.id = f.follower_id
      WHERE f.following_id = ? AND f.status = 'pending'
      ORDER BY f.created_at DESC
    `).all(userId);
  }

  static async isFollowing(followerId, followingId) {
    const row = await db.prepare("SELECT status FROM follows WHERE follower_id = ? AND following_id = ? AND status = 'accepted'")
      .get(followerId, followingId);
    return !!row;
  }

  static async getFollowersCount(userId) {
    const result = await db.prepare("SELECT COUNT(*) as count FROM follows WHERE following_id = ? AND status = 'accepted'").get(userId);
    return result ? result.count : 0;
  }

  static async getFollowingCount(userId) {
    const result = await db.prepare("SELECT COUNT(*) as count FROM follows WHERE follower_id = ? AND status = 'accepted'").get(userId);
    return result ? result.count : 0;
  }

  static async blockUser(blockerId, blockedId) {
    const id = uuidv4();
    await db.prepare('INSERT OR IGNORE INTO blocks (id, blocker_id, blocked_id) VALUES (?, ?, ?)').run(id, blockerId, blockedId);
    await db.prepare('DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)')
      .run(blockerId, blockedId, blockedId, blockerId);
  }

  static async unblockUser(blockerId, blockedId) {
    await db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(blockerId, blockedId);
  }
}

module.exports = { Like, Comment, Follow };