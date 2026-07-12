// Nexus Social - Main Frontend Application

// ─── WebSocket ───
let ws;
function connectWS() {
  const token = document.cookie?.match(/token=([^;]+)/)?.[1];
  if (!token) return;
  try {
    ws = new WebSocket(`ws://${location.host}/ws?token=${token}`);
    ws.onopen = () => console.log('Nexus WS: connected');
    ws.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === 'new_message' && typeof currentConversationId !== 'undefined' && data.conversationId === currentConversationId) {
          appendMessage(data.message);
        }
        if (data.type === 'notification') {
          updateBadges();
        }
      } catch (err) { /* ignore parse errors */ }
    };
    ws.onclose = () => setTimeout(connectWS, 5000);
    ws.onerror = () => {};
  } catch (err) { /* ignore */ }
}
connectWS();

// ─── Notification Badges ───
function updateBadges() {
  fetch('/api/notifications/count').then(r => r.json()).then(d => {
    const nb = document.getElementById('notifBadge');
    const mb = document.getElementById('msgBadge');
    if (nb) {
      if (d.count > 0) { nb.textContent = d.count > 99 ? '99+' : d.count; nb.style.display = 'flex'; }
      else nb.style.display = 'none';
    }
    if (mb) {
      if (d.messageCount > 0) { mb.textContent = d.messageCount > 99 ? '99+' : d.messageCount; mb.style.display = 'flex'; }
      else mb.style.display = 'none';
    }
  }).catch(() => {});
}
setInterval(updateBadges, 20000);
setTimeout(updateBadges, 1000);

// ─── Notifications Panel ───
const notifBtn = document.getElementById('notifBtn');
const notifPanel = document.getElementById('notifPanel');
if (notifBtn && notifPanel) {
  notifBtn.addEventListener('click', async () => {
    if (notifPanel.style.display === 'flex') {
      notifPanel.style.display = 'none';
    } else {
      notifPanel.style.display = 'flex';
      try {
        const res = await fetch('/notifications');
        const html = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const notifList = doc.querySelector('.notif-list');
        const notifContent = document.getElementById('notifList');
        if (notifContent && notifList) {
          notifContent.innerHTML = notifList.innerHTML || '<p style="padding:24px;text-align:center;color:var(--text-muted)">لا توجد إشعارات</p>';
        }
      } catch (err) { /* ignore */ }
    }
  });
  notifPanel.addEventListener('click', (e) => {
    if (e.target === notifPanel) notifPanel.style.display = 'none';
  });
}

function closePanel(id) {
  const el = document.getElementById(id);
  if (el) el.style.display = 'none';
}

// ─── Profile Dropdown ───
const profileMenu = document.getElementById('profileMenu');
const profileDropdown = document.getElementById('profileDropdown');
if (profileMenu && profileDropdown) {
  profileMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    profileDropdown.classList.toggle('active');
  });
  document.addEventListener('click', () => {
    profileDropdown.classList.remove('active');
  });
}

// ─── Post Dropdowns ───
document.addEventListener('click', (e) => {
  document.querySelectorAll('.post-dropdown.active').forEach(dd => {
    if (!dd.parentElement.contains(e.target)) dd.classList.remove('active');
  });
});

// ─── Search ───
function setupSearch(inputId, dropdownId) {
  const input = document.getElementById(inputId);
  const dropdown = document.getElementById(dropdownId);
  if (!input || !dropdown) return;

  let timeout;
  input.addEventListener('input', () => {
    clearTimeout(timeout);
    const q = input.value.trim();
    if (q.length < 2) { dropdown.style.display = 'none'; return; }
    timeout = setTimeout(() => {
      fetch(`/search?q=${encodeURIComponent(q)}`)
        .then(r => r.text())
        .then(html => {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const userCards = doc.querySelectorAll('.user-card');
          dropdown.innerHTML = '';
          let found = false;
          userCards.forEach(card => {
            const clone = card.cloneNode(true);
            clone.classList.add('user-card-sm');
            dropdown.appendChild(clone);
            found = true;
          });
          if (found) dropdown.style.display = 'block';
          else dropdown.style.display = 'none';
        })
        .catch(() => {});
    }, 400);
  });

  input.addEventListener('blur', () => setTimeout(() => { dropdown.style.display = 'none'; }, 200));
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) input.dispatchEvent(new Event('input')); });
}
setupSearch('navSearch', 'searchDropdown');
setupSearch('mobileNavSearch', 'mobileSearchDropdown');

// ─── Anti-Copy Protection ───
// Prevent copying everything EXCEPT post content text (which can be copied via long-press or triple-click)
document.addEventListener('copy', (e) => {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return;
  
  // Check if the selection is within a post-content-text element
  let node = sel.anchorNode;
  while (node && node !== document.body) {
    if (node.classList && node.classList.contains('post-content-text')) return; // Allow copy
    node = node.parentNode;
  }
  
  // If not inside post text, block copy
  e.preventDefault();
  showToast('لا يمكن نسخ هذا المحتوى');
});

// Long press detection for post text (mobile)
let longPressTimer = null;
document.addEventListener('pointerdown', (e) => {
  const postText = e.target.closest('.post-content-text');
  if (!postText) return;
  
  longPressTimer = setTimeout(() => {
    const range = document.createRange();
    range.selectNodeContents(postText);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    postText.classList.add('text-selected');
    if (navigator.vibrate) navigator.vibrate(30);
  }, 500);
});

document.addEventListener('pointerup', cancelLongPress);
document.addEventListener('pointercancel', cancelLongPress);
document.addEventListener('pointermove', cancelLongPress);

function cancelLongPress() {
  if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
  setTimeout(() => {
    document.querySelectorAll('.text-selected').forEach(el => el.classList.remove('text-selected'));
  }, 3000);
}

// ─── Time Formatting ───
function timeAgo(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const date = new Date(dateStr + 'Z');
  const diff = Math.floor((now - date) / 1000);
  if (diff < 60) return 'الآن';
  if (diff < 3600) return Math.floor(diff / 60) + ' د';
  if (diff < 86400) return Math.floor(diff / 3600) + ' س';
  if (diff < 604800) return Math.floor(diff / 86400) + ' ي';
  if (diff < 2592000) return Math.floor(diff / 604800) + ' أسبوع';
  return date.toLocaleDateString('ar');
}

// ─── Format Content (mentions, hashtags, links) ───
function formatContent(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/@(\w+)/g, '<a href="/$1" class="mention">@$1</a>')
    .replace(/#(\S+)/g, '<a href="/search?q=%23$1" class="hashtag">#$1</a>')
    .replace(/\n/g, '<br>');
}

// ─── Like Post ───
async function toggleLike(postId, btn) {
  try {
    const res = await fetch(`/posts/${postId}/like`, { method: 'POST' });
    const data = await res.json();
    if (data.liked) {
      btn.classList.add('liked');
      const svg = btn.querySelector('svg');
      if (svg) svg.setAttribute('fill', '#ff2d55');
    } else {
      btn.classList.remove('liked');
      const svg = btn.querySelector('svg');
      if (svg) svg.setAttribute('fill', 'none');
    }
    const countEl = btn.querySelector('.like-count');
    if (countEl) countEl.textContent = data.likes_count > 0 ? data.likes_count : '';
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Save Post ───
async function toggleSave(postId, btn) {
  try {
    const res = await fetch(`/posts/${postId}/save`, { method: 'POST' });
    const data = await res.json();
    if (data.saved) {
      btn.classList.add('saved');
      showToast('تم الحفظ');
    } else {
      btn.classList.remove('saved');
      showToast('تم إلغاء الحفظ');
    }
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Delete Post ───
async function deletePost(postId) {
  if (!confirm('هل تريد حذف هذا المنشور؟')) return;
  try {
    const res = await fetch(`/posts/${postId}/delete`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      const el = document.querySelector(`[data-post-id="${postId}"]`);
      if (el) { el.style.opacity = '0'; el.style.transform = 'translateY(-10px)'; setTimeout(() => el.remove(), 300); }
      showToast('تم حذف المنشور');
    }
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Comment ───
async function addComment(postId) {
  const input = document.getElementById(`commentInput-${postId}`);
  if (!input || !input.value.trim()) return;
  
  try {
    const formData = new FormData();
    formData.append('content', input.value.trim());
    
    const res = await fetch(`/posts/${postId}/comment`, { method: 'POST', body: formData });
    const data = await res.json();
    if (data.comment) {
      const container = document.getElementById(`comments-${postId}`);
      if (container) {
        const div = document.createElement('div');
        div.className = 'comment-item';
        div.style.animation = 'slideUp 0.3s ease';
        div.innerHTML = `
          <img src="${data.comment.avatar}" class="comment-avatar" loading="lazy">
          <div class="comment-body">
            <div class="comment-header">
              <a href="/${data.comment.username}" class="comment-author">${data.comment.display_name}</a>
              <span class="comment-time">الآن</span>
            </div>
            <p class="comment-text post-content-text">${formatContent(data.comment.content)}</p>
          </div>`;
        container.appendChild(div);
      }
      input.value = '';
      showToast('تم إضافة التعليق');
    }
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Follow ───
async function toggleFollow(userId, btn) {
  try {
    const res = await fetch(`/${userId}/follow`, { method: 'POST' });
    const data = await res.json();
    if (data.error) { showToast(data.error); return; }
    
    if (data.following) {
      if (data.status === 'pending') {
        btn.textContent = 'طلب إرسال';
        btn.className = 'btn-sm btn-outline pending';
        btn.disabled = true;
      } else {
        btn.textContent = 'متابَع';
        btn.className = 'btn-sm btn-outline following';
      }
    } else {
      btn.textContent = 'متابعة';
      btn.className = 'btn-sm btn-primary';
      btn.disabled = false;
    }
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Friend Request ───
async function sendFriendRequest(userId, btn) {
  try {
    const res = await fetch(`/${userId}/friend-request`, { method: 'POST' });
    const data = await res.json();
    if (data.sent) {
      btn.textContent = 'تم الإرسال';
      btn.disabled = true;
      showToast('تم إرسال طلب الصداقة');
    } else if (data.cancelled) {
      btn.textContent = 'أضف صديق';
      btn.disabled = false;
    }
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Accept Follow Request ───
async function acceptFollow(userId) {
  try {
    await fetch(`/${userId}/accept-follow`, { method: 'POST' });
    const el = document.querySelector(`[data-request-user="${userId}"]`);
    if (el) { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }
    showToast('تم القبول');
    updateBadges();
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Friend Request Actions ───
async function acceptFriendRequest(requestId) {
  try {
    await fetch(`/friend-request/${requestId}/accept`, { method: 'POST' });
    const el = document.querySelector(`[data-friend-request="${requestId}"]`);
    if (el) { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }
    showToast('تم قبول طلب الصداقة');
    updateBadges();
  } catch (err) { showToast('حدث خطأ'); }
}

async function rejectFriendRequest(requestId) {
  try {
    await fetch(`/friend-request/${requestId}/reject`, { method: 'POST' });
    const el = document.querySelector(`[data-friend-request="${requestId}"]`);
    if (el) { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }
    showToast('تم الرفض');
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Repost ───
async function repost(postId) {
  try {
    const res = await fetch(`/posts/${postId}/repost`, { method: 'POST' });
    const data = await res.json();
    if (data.success) showToast('تم إعادة النشر');
    else showToast('حدث خطأ');
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Pin Post ───
async function togglePin(postId) {
  try {
    const res = await fetch(`/posts/${postId}/pin`, { method: 'POST' });
    const data = await res.json();
    if (typeof data.pinned !== 'undefined') {
      showToast(data.pinned ? 'تم التثبيت' : 'تم إلغاء التثبيت');
      setTimeout(() => location.reload(), 800);
    }
  } catch (err) { showToast('حدث خطأ'); }
}

// ─── Toast ───
function showToast(msg) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = msg;
  document.body.appendChild(toast);
  requestAnimationFrame(() => { toast.classList.add('show'); });
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

// ─── Image Viewer ───
function viewImage(src) {
  const overlay = document.createElement('div');
  overlay.className = 'image-viewer';
  overlay.innerHTML = `<img src="${src}" alt="صورة"><button onclick="this.parentElement.remove()">&times;</button>`;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';
  const removeHandler = () => { document.body.style.overflow = ''; };
  overlay.addEventListener('click', removeHandler, { once: true });
}

// ─── File Input ───
function triggerFileInput(inputId) {
  document.getElementById(inputId)?.click();
}

function handleImagePreview(inputId, previewId) {
  const input = document.getElementById(inputId);
  const preview = document.getElementById(previewId);
  if (!input || !preview) return;
  input.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      preview.style.display = 'block';
      preview.innerHTML = `<img src="${ev.target.result}" alt="معاينة"><button type="button" class="remove-preview" onclick="this.parentElement.style.display='none';this.parentElement.innerHTML='';document.getElementById('${inputId}').value=''">&times;</button>`;
    };
    reader.readAsDataURL(file);
  });
}

// Initialize image preview for home page
handleImagePreview('postImage', 'imagePreview');

// ─── Submit Post ───
async function submitPost(form) {
  const formData = new FormData(form);
  const content = formData.get('content');
  const fileInput = form.querySelector('input[name="image"]');
  
  if ((!content || !content.trim()) && (!fileInput || !fileInput.files[0])) {
    showToast('اكتب شيئاً أو أضف صورة');
    return;
  }

  const btn = form.querySelector('.post-submit-btn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<div class="spinner-sm"></div>'; }

  try {
    const res = await fetch('/posts', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.post) {
      showToast('تم النشر بنجاح');
      form.reset();
      const preview = document.getElementById('imagePreview');
      if (preview) { preview.style.display = 'none'; preview.innerHTML = ''; }
      
      const feed = document.querySelector('.feed-container');
      if (feed && data.post) {
        const div = document.createElement('div');
        div.setAttribute('data-post-id', data.post.id);
        div.innerHTML = createPostHTML(data.post);
        feed.prepend(div);
        div.style.animation = 'slideUp 0.3s ease';
      }
    }
    if (data.error) showToast(data.error);
  } catch (err) {
    showToast('حدث خطأ أثناء النشر');
  }
  
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9"/></svg>';
  }
}

function createPostHTML(post) {
  const user = document.body.dataset.userId;
  const isSelf = user === post.user_id;
  return `
    <article class="post-card glass-card" data-post-id="${post.id}">
      <div class="post-header">
        <img src="${post.avatar}" class="post-avatar" loading="lazy">
        <div class="post-meta">
          <a href="/${post.username}" class="post-author">${post.display_name}</a>
          <div class="post-sub-meta">
            <a href="/${post.username}" class="post-username">@${post.username}</a>
            <span class="post-dot">·</span>
            <span class="post-time">الآن</span>
          </div>
        </div>
      </div>
      ${post.content ? `<div class="post-body"><p class="post-content-text">${formatContent(post.content)}</p></div>` : ''}
      ${post.image ? `<div class="post-image"><img src="${post.image}" onclick="viewImage(this.src)" loading="lazy"></div>` : ''}
      <div class="post-actions">
        <button class="post-action-btn" onclick="toggleLike('${post.id}', this)">
          <svg viewBox="0 0 24 24" fill="none" stroke="#ff2d55" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>
          <span class="like-count"></span>
        </button>
        <a href="/posts/${post.id}" class="post-action-btn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>
        </a>
        <button class="post-action-btn" onclick="repost('${post.id}')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 014-4h14"/></svg>
        </button>
        <button class="post-action-btn" onclick="toggleSave('${post.id}', this)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/></svg>
        </button>
      </div>
    </article>`;
}

// ─── Auto-resize Textareas ───
document.querySelectorAll('textarea[data-auto-resize], .create-post-input, #msgInput').forEach(el => {
  el.addEventListener('input', () => {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 200) + 'px';
  });
});

// ─── Keyboard shortcuts ───
document.addEventListener('keydown', (e) => {
  // Ctrl+K or Cmd+K to focus search
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    const search = document.getElementById('navSearch') || document.getElementById('mobileNavSearch');
    if (search) search.focus();
  }
});

// ─── Online status ───
window.addEventListener('beforeunload', () => {
  if (navigator.sendBeacon) {
    // The server handles this via WS close
  }
});

// ─── Service Worker (for future PWA) ───
// if ('serviceWorker' in navigator) {
//   navigator.serviceWorker.register('/sw.js');
// }