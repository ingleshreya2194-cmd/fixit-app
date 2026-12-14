// FIXIT Notifications Client
const Notifications = {
  _interval: null,

  async initNavbar() {
    const user = await Auth.load();
    if (!user) return;

    const wrapper = document.getElementById('notifWrapper');
    if (!wrapper) return;

    wrapper.innerHTML = `
      <button class="notif-btn" id="notifBtn" onclick="Notifications.toggle()">
        🔔
        <span class="notif-badge" id="notifCount" style="display:none">0</span>
      </button>
      <div class="notif-dropdown" id="notifDropdown" style="display:none">
        <div class="notif-header">
          <span>Notifications</span>
          <button onclick="Notifications.markAllRead()" style="background:none;border:none;cursor:pointer;font-size:0.8125rem;color:var(--color-primary)">Mark all read</button>
        </div>
        <div class="notif-list" id="notifList">
          <div class="flex-center" style="padding:2rem"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    await this.refresh();
    this._interval = setInterval(() => this.refresh(), 30000);

    // Close on outside click
    document.addEventListener('click', e => {
      if (!wrapper.contains(e.target)) {
        const dd = document.getElementById('notifDropdown');
        if (dd) dd.style.display = 'none';
      }
    });
  },

  async refresh() {
    const res = await API.get('/api/notifications');
    if (!res.success) return;

    const countEl = document.getElementById('notifCount');
    const listEl = document.getElementById('notifList');

    if (countEl) {
      if (res.unread_count > 0) {
        countEl.style.display = 'flex';
        countEl.textContent = res.unread_count > 99 ? '99+' : res.unread_count;
      } else {
        countEl.style.display = 'none';
      }
    }

    if (listEl) {
      if (!res.notifications.length) {
        listEl.innerHTML = '<div class="empty-state" style="padding:1.5rem"><div class="empty-state-icon" style="font-size:2rem">🔔</div><p>No notifications yet</p></div>';
        return;
      }
      listEl.innerHTML = res.notifications.map(n => `
        <div class="notif-item ${n.is_read ? '' : 'unread'}" onclick="Notifications.handleClick(${n.id}, ${n.related_request_id || 'null'})">
          <div class="notif-item-title">${n.title}</div>
          <div class="notif-item-msg">${n.message}</div>
          <div class="notif-item-time">${Format.timeAgo(n.created_at)}</div>
        </div>
      `).join('');
    }
  },

  toggle() {
    const dd = document.getElementById('notifDropdown');
    if (!dd) return;
    const isOpen = dd.style.display !== 'none';
    dd.style.display = isOpen ? 'none' : 'block';
    if (!isOpen) this.refresh();
  },

  async handleClick(id, requestId) {
    await API.put(`/api/notifications/${id}/read`);
    if (requestId) {
      window.location = `/dashboard#ticket-${requestId}`;
    }
    const dd = document.getElementById('notifDropdown');
    if (dd) dd.style.display = 'none';
    this.refresh();
  },

  async markAllRead() {
    await API.put('/api/notifications/read-all');
    this.refresh();
  },

  destroy() {
    if (this._interval) clearInterval(this._interval);
  }
};
