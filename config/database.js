const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const dbPath = path.join(dbDir, 'nexus.db');
const db = new sqlite3.Database(dbPath);

const dbWrapper = {
  prepare: (sql) => {
    return {
      get: (...params) => new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
      }),
      all: (...params) => new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
      }),
      run: (...params) => new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
          if (err) reject(err);
          else resolve({ lastInsertRowid: this.lastID, changes: this.changes });
        });
      })
    };
  },
  exec: (sql) => new Promise((resolve, reject) => {
    db.exec(sql, (err) => err ? reject(err) : resolve());
  })
};

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '', bio TEXT DEFAULT '', avatar TEXT DEFAULT '/images/default-avatar.svg',
    cover_photo TEXT DEFAULT '', website TEXT DEFAULT '', location TEXT DEFAULT '', birth_date TEXT DEFAULT '',
    gender TEXT DEFAULT '', is_verified INTEGER DEFAULT 0, is_private INTEGER DEFAULT 0,
    online_status INTEGER DEFAULT 0, last_seen TEXT DEFAULT '', theme TEXT DEFAULT 'dark',
    language TEXT DEFAULT 'ar', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, content TEXT NOT NULL DEFAULT '', image TEXT DEFAULT '',
    type TEXT DEFAULT 'post', visibility TEXT DEFAULT 'public', parent_id TEXT DEFAULT NULL,
    is_pinned INTEGER DEFAULT 0, likes_count INTEGER DEFAULT 0, comments_count INTEGER DEFAULT 0,
    reposts_count INTEGER DEFAULT 0, views_count INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE)`);
  db.run(`CREATE TABLE IF NOT EXISTS likes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, target_id TEXT NOT NULL, target_type TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), UNIQUE(user_id, target_id, target_type))`);
  db.run(`CREATE TABLE IF NOT EXISTS follows (id TEXT PRIMARY KEY, follower_id TEXT NOT NULL, following_id TEXT NOT NULL, status TEXT DEFAULT 'accepted', created_at TEXT DEFAULT (datetime('now')), UNIQUE(follower_id, following_id))`);
  db.run(`CREATE TABLE IF NOT EXISTS friend_requests (id TEXT PRIMARY KEY, sender_id TEXT NOT NULL, receiver_id TEXT NOT NULL, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now')))`);
  db.run(`CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, actor_id TEXT NOT NULL, type TEXT NOT NULL, target_id TEXT DEFAULT '', target_type TEXT DEFAULT '', message TEXT DEFAULT '', is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))`);
  db.run(`CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, participant1 TEXT NOT NULL, participant2 TEXT NOT NULL, last_message TEXT DEFAULT '', last_message_at TEXT DEFAULT (datetime('now')), created_at TEXT DEFAULT (datetime('now')), UNIQUE(participant1, participant2))`);
  db.run(`CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, sender_id TEXT NOT NULL, content TEXT NOT NULL, message_type TEXT DEFAULT 'text', is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))`);
  db.run(`CREATE TABLE IF NOT EXISTS saved_posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, post_id TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), UNIQUE(user_id, post_id))`);
  db.run(`CREATE TABLE IF NOT EXISTS blocks (id TEXT PRIMARY KEY, blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), UNIQUE(blocker_id, blocked_id))`);
});

module.exports = dbWrapper;