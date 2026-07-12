const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');

class User {
  static async create({ username, email, password, display_name }) {
    const id = uuidv4();
    const hashedPassword = bcrypt.hashSync(password, 12);
    await db.prepare(`
      INSERT INTO users (id, username, email, password, display_name)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, username, email, hashedPassword, display_name || username);
    return await this.findById(id);
  }

  static async findById(id) {
    return await db.prepare(`
      SELECT id, username, email, display_name, bio, avatar, cover_photo,
             website, location, birth_date, gender, is_verified, is_private,
             online_status, last_seen, theme, language, created_at
      FROM users WHERE id = ?
    `).get(id);
  }

  static async findByUsername(username) {
    return await db.prepare(`
      SELECT id, username, email, display_name, bio, avatar, cover_photo,
             website, location, birth_date, gender, is_verified, is_private,
             online_status, last_seen, theme, language, created_at, password
      FROM users WHERE username = ?
    `).get(username);
  }

  static async findByEmail(email) {
    return await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  }

  static verifyPassword(password, hashedPassword) {
    return bcrypt.compareSync(password, hashedPassword);
  }

  static async update(id, data) {
    const allowed = ['display_name','bio','avatar','cover_photo','website','location','birth_date','gender','is_private','theme','language'];
    const fields = [];
    const values = [];
    for (const [key, val] of Object.entries(data)) {
      if (allowed.includes(key) && val !== undefined) {
        fields.push(`${key} = ?`);
        values.push(val);
      }
    }
    if (fields.length === 0) return null;
    fields.push("updated_at = datetime('now')");
    values.push(id);
    await db.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return await this.findById(id);
  }

  static async updateOnlineStatus(id, status) {
    await db.prepare('UPDATE users SET online_status = ?, last_seen = datetime(\'now\') WHERE id = ?').run(status, id);
  }

  static async search(query, currentUserId, limit = 20, offset = 0) {
    const term = `%${query}%`;
    return await db.prepare(`
      SELECT u.id, u.username, u.display_name, u.avatar, u.bio, u.is_verified, u.is_private,
             (SELECT COUNT(*) FROM follows WHERE following_id = u.id) as followers_count,
             (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) as following_count,
             CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END as is_following,
             CASE WHEN fr.id IS NOT NULL AND fr.status = 'pending' THEN 1 ELSE 0 END as has_pending_request
      FROM users u
      LEFT JOIN follows f ON f.follower_id = ? AND f.following_id = u.id AND f.status = 'accepted'
      LEFT JOIN friend_requests fr ON fr.sender_id = ? AND fr.receiver_id = u.id AND fr.status = 'pending'
      WHERE u.id != ? AND (u.username LIKE ? OR u.display_name LIKE ?)
      ORDER BY u.is_verified DESC, followers_count DESC
      LIMIT ? OFFSET ?
    `).all(currentUserId, currentUserId, currentUserId, term, term, limit, offset);
  }

  static async getSuggestions(userId, limit = 10) {
    return await db.prepare(`
      SELECT u.id, u.username, u.display_name, u.avatar, u.bio,
             (SELECT COUNT(*) FROM follows WHERE following_id = u.id) as followers_count,
             CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END as is_following
      FROM users u
      LEFT JOIN follows f ON f.follower_id = ? AND f.following_id = u.id
      WHERE u.id != ?
        AND u.id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?)
        AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
        AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
      ORDER BY RANDOM()
      LIMIT ?
    `).all(userId, userId, userId, userId, userId, limit);
  }

  static async getStats(userId) {
    const posts = await db.prepare('SELECT COUNT(*) as count FROM posts WHERE user_id = ?').get(userId);
    const followers = await db.prepare("SELECT COUNT(*) as count FROM follows WHERE following_id = ? AND status = 'accepted'").get(userId);
    const following = await db.prepare("SELECT COUNT(*) as count FROM follows WHERE follower_id = ? AND status = 'accepted'").get(userId);
    return { posts: posts?.count || 0, followers: followers?.count || 0, following: following?.count || 0 };
  }

  static async deleteAccount(userId) {
    await db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  }
}

module.exports = User;