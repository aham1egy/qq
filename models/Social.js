const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class Message {
  static async getOrCreateConversation(userId1, userId2) {
    const [p1, p2] = [userId1, userId2].sort();
    let conv = await db.prepare('SELECT * FROM conversations WHERE participant1 = ? AND participant2 = ?').get(p1, p2);
    
    if (!conv) {
      const id = uuidv4();
      await db.prepare('INSERT INTO conversations (id, participant1, participant2) VALUES (?, ?, ?)').run(id, p1, p2);
      conv = await db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
    }
    return conv;
  }

  static async send(conversationId, senderId, content, messageType = 'text', fileUrl = '') {
    const id = uuidv4();
    await db.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, content, message_type, file_url)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, conversationId, senderId, content, messageType, fileUrl);

    await db.prepare(`
      UPDATE conversations SET last_message = ?, last_message_at = datetime('now') WHERE id = ?
    `).run(messageType === 'image' ? '📷 صورة' : messageType === 'file' ? '📎 ملف' : content, conversationId);

    return { id, sender_id: senderId, content, message_type: messageType, file_url: fileUrl };
  }

  static async getMessages(conversationId, userId, limit = 50, offset = 0) {
    return await db.prepare(`
      SELECT m.*, u.username, u.display_name, u.avatar
      FROM messages m
      JOIN users u ON u.id = m.sender_id
      WHERE m.conversation_id = ? AND m.is_deleted = 0
      ORDER BY m.created_at ASC
      LIMIT ? OFFSET ?
    `).all(conversationId, limit, offset);
  }

  static async getConversations(userId, limit = 30, offset = 0) {
    return await db.prepare(`
      SELECT c.*,
             u.id as other_user_id, u.username as other_username,
             u.display_name as other_display_name, u.avatar as other_avatar,
             u.online_status as other_online_status, u.last_seen as other_last_seen,
             (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id
              AND m.is_read = 0 AND m.sender_id != ? AND m.is_deleted = 0) as unread_count
      FROM conversations c
      JOIN users u ON u.id = CASE WHEN c.participant1 = ? THEN c.participant2 ELSE c.participant1 END
      WHERE c.participant1 = ? OR c.participant2 = ?
      ORDER BY c.last_message_at DESC
      LIMIT ? OFFSET ?
    `).all(userId, userId, userId, userId, limit, offset);
  }

  static async markAsRead(conversationId, userId) {
    await db.prepare(`
      UPDATE messages SET is_read = 1
      WHERE conversation_id = ? AND sender_id != ? AND is_read = 0
    `).run(conversationId, userId);
  }

  static async deleteMessage(messageId, userId) {
    const msg = await db.prepare('SELECT * FROM messages WHERE id = ? AND sender_id = ?').get(messageId, userId);
    if (!msg) return false;
    await db.prepare('UPDATE messages SET is_deleted = 1, content = \'تم حذف الرسالة\' WHERE id = ?').run(messageId);
    return true;
  }

  static async getUnreadCount(userId) {
    const result = await db.prepare(`
      SELECT COUNT(*) as count
      FROM messages m
      JOIN conversations c ON c.id = m.conversation_id
      WHERE (c.participant1 = ? OR c.participant2 = ?)
        AND m.sender_id != ? AND m.is_read = 0 AND m.is_deleted = 0
    `).get(userId, userId, userId);
    return result ? result.count : 0;
  }
}

class Notification {
  static async create(userId, actorId, type, targetId = '', targetType = '', message = '') {
    const id = uuidv4();
    await db.prepare(`
      INSERT INTO notifications (id, user_id, actor_id, type, target_id, target_type, message)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, userId, actorId, type, targetId, targetType, message);
    return id;
  }

  static async getUserNotifications(userId, limit = 30, offset = 0) {
    return await db.prepare(`
      SELECT n.*, u.username, u.display_name, u.avatar, u.is_verified
      FROM notifications n
      JOIN users u ON u.id = n.actor_id
      WHERE n.user_id = ?
      ORDER BY n.created_at DESC
      LIMIT ? OFFSET ?
    `).all(userId, limit, offset);
  }

  static async markAsRead(userId) {
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(userId);
  }

  static async markOneAsRead(notificationId, userId) {
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(notificationId, userId);
  }

  static async getUnreadCount(userId) {
    const result = await db.prepare('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0').get(userId);
    return result ? result.count : 0;
  }

  static async deleteAll(userId) {
    await db.prepare('DELETE FROM notifications WHERE user_id = ?').run(userId);
  }
}

class FriendRequest {
  static async send(senderId, receiverId, message = '') {
    const existing = await db.prepare('SELECT id, status FROM friend_requests WHERE sender_id = ? AND receiver_id = ?')
      .get(senderId, receiverId);
    
    if (existing) {
      if (existing.status === 'pending') {
        await db.prepare('DELETE FROM friend_requests WHERE id = ?').run(existing.id);
        return { sent: false, cancelled: true };
      }
      return { error: 'يوجد طلب بالفعل' };
    }

    const id = uuidv4();
    await db.prepare('INSERT INTO friend_requests (id, sender_id, receiver_id, message) VALUES (?, ?, ?, ?)')
      .run(id, senderId, receiverId, message);
    return { sent: true };
  }

  static async accept(requestId, receiverId) {
    await db.prepare("UPDATE friend_requests SET status = 'accepted', updated_at = datetime('now') WHERE id = ? AND receiver_id = ?")
      .run(requestId, receiverId);
  }

  static async reject(requestId, receiverId) {
    await db.prepare("UPDATE friend_requests SET status = 'rejected', updated_at = datetime('now') WHERE id = ? AND receiver_id = ?")
      .run(requestId, receiverId);
  }

  static async getPending(userId) {
    return await db.prepare(`
      SELECT fr.*, u.username, u.display_name, u.avatar, u.bio
      FROM friend_requests fr
      JOIN users u ON u.id = fr.sender_id
      WHERE fr.receiver_id = ? AND fr.status = 'pending'
      ORDER BY fr.created_at DESC
    `).all(userId);
  }

  static async getSent(userId) {
    return await db.prepare(`
      SELECT fr.*, u.username, u.display_name, u.avatar
      FROM friend_requests fr
      JOIN users u ON u.id = fr.receiver_id
      WHERE fr.sender_id = ? AND fr.status = 'pending'
      ORDER BY fr.created_at DESC
    `).all(userId);
  }

  static async getFriends(userId) {
    return await db.prepare(`
      SELECT u.id, u.username, u.display_name, u.avatar, u.bio, u.online_status, u.last_seen,
             fr.created_at as became_friends_at
      FROM friend_requests fr
      JOIN users u ON u.id = CASE WHEN fr.sender_id = ? THEN fr.receiver_id ELSE fr.sender_id END
      WHERE (fr.sender_id = ? OR fr.receiver_id = ?) AND fr.status = 'accepted'
      ORDER BY u.online_status DESC, u.display_name
    `).all(userId, userId, userId);
  }

  static async areFriends(userId1, userId2) {
    const row = await db.prepare(`
      SELECT id FROM friend_requests
      WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
      AND status = 'accepted'
    `).get(userId1, userId2, userId2, userId1);
    return !!row;
  }

  static async removeFriend(userId1, userId2) {
    await db.prepare(`
      DELETE FROM friend_requests
      WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
      AND status = 'accepted'
    `).run(userId1, userId2, userId2, userId1);
  }
}

module.exports = { Message, Notification, FriendRequest };