// FIXIT API Client
const API = {
  async request(method, url, data, isFormData = false) {
    const opts = {
      method,
      credentials: 'include',
      headers: isFormData ? {} : { 'Content-Type': 'application/json' }
    };
    if (data) opts.body = isFormData ? data : JSON.stringify(data);
    try {
      const res = await fetch(url, opts);
      const json = await res.json();
      return json;
    } catch (e) {
      return { success: false, message: 'Network error. Please check your connection.' };
    }
  },
  get: (url) => API.request('GET', url),
  post: (url, data) => API.request('POST', url, data),
  put: (url, data) => API.request('PUT', url, data),
  postForm: (url, formData) => API.request('POST', url, formData, true),
  delete: (url) => API.request('DELETE', url)
};

// Toast notifications
const Toast = {
  container: null,
  init() {
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.style.cssText = 'position:fixed;top:1rem;right:1rem;z-index:9999;display:flex;flex-direction:column;gap:0.5rem;max-width:360px';
      document.body.appendChild(this.container);
    }
  },
  show(message, type = 'info', duration = 4000) {
    this.init();
    const colors = { success: '#d1fae5', error: '#fee2e2', warning: '#fef3c7', info: '#dbeafe' };
    const textColors = { success: '#065f46', error: '#991b1b', warning: '#92400e', info: '#1e40af' };
    const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
    const el = document.createElement('div');
    el.style.cssText = `background:${colors[type]};color:${textColors[type]};padding:0.875rem 1rem;border-radius:0.5rem;font-size:0.875rem;font-weight:500;display:flex;align-items:flex-start;gap:0.5rem;box-shadow:0 4px 12px rgba(0,0,0,0.15);animation:slideIn 0.2s ease;max-width:100%`;
    el.innerHTML = `<span>${icons[type]}</span><span style="flex:1">${message}</span><button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;font-size:1rem;opacity:0.6;padding:0;margin-left:0.5rem">×</button>`;
    this.container.appendChild(el);
    setTimeout(() => el.remove(), duration);
  },
  success: (msg) => Toast.show(msg, 'success'),
  error: (msg) => Toast.show(msg, 'error'),
  warning: (msg) => Toast.show(msg, 'warning'),
  info: (msg) => Toast.show(msg, 'info')
};

// Add slideIn animation
const style = document.createElement('style');
style.textContent = '@keyframes slideIn{from{transform:translateX(100%);opacity:0}to{transform:translateX(0);opacity:1}}';
document.head.appendChild(style);

// Loading helpers
const Loading = {
  show() {
    let el = document.getElementById('_loading');
    if (!el) {
      el = document.createElement('div');
      el.id = '_loading';
      el.className = 'loading-overlay';
      el.innerHTML = '<div class="spinner" style="width:40px;height:40px;border-width:4px"></div>';
      document.body.appendChild(el);
    }
    el.style.display = 'flex';
  },
  hide() {
    const el = document.getElementById('_loading');
    if (el) el.style.display = 'none';
  }
};

// Modal helpers
const Modal = {
  open(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
  },
  close(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('active');
  },
  closeAll() {
    document.querySelectorAll('.modal-overlay.active').forEach(el => el.classList.remove('active'));
  }
};

// Close modal on overlay click
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) Modal.closeAll();
});

// Format helpers
const Format = {
  date(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  },
  datetime(str) {
    if (!str) return '—';
    return new Date(str).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  },
  currency(n) {
    if (n == null) return '—';
    return '₹' + Number(n).toLocaleString('en-IN');
  },
  statusBadge(status) {
    const map = {
      pending: 'badge-pending', accepted: 'badge-accepted',
      in_progress: 'badge-in_progress', completed: 'badge-completed',
      cancelled: 'badge-cancelled', approved: 'badge-approved',
      rejected: 'badge-rejected'
    };
    const cls = map[status] || 'badge-info';
    return `<span class="badge ${cls}">${status.replace('_', ' ')}</span>`;
  },
  stars(rating) {
    const r = Math.round(rating || 0);
    return '★'.repeat(r) + '☆'.repeat(5 - r);
  },
  timeAgo(str) {
    const diff = Date.now() - new Date(str).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return Format.date(str);
  }
};
