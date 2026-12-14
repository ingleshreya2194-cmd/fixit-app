// FIXIT Auth Client
const Auth = {
  _user: null,
  _loaded: false,

  async load() {
    if (this._loaded) return this._user;
    try {
      const res = await API.get('/api/auth/me');
      this._user = res.success ? res.user : null;
    } catch {
      this._user = null;
    }
    this._loaded = true;
    return this._user;
  },

  getUser() { return this._user; },

  isLoggedIn() { return !!this._user; },

  async logout() {
    await API.post('/api/auth/logout');
    this._user = null;
    this._loaded = false;
    window.location = '/';
  },

  updateNavbar() {
    Auth.load().then(user => {
      const signInBtn = document.getElementById('signInBtn');
      const registerBtn = document.getElementById('registerBtn');
      const dashboardBtn = document.getElementById('dashboardBtn');
      const reportLink = document.getElementById('reportProblemLink');

      if (user) {
        if (signInBtn) signInBtn.style.display = 'none';
        if (registerBtn) registerBtn.style.display = 'none';
        if (dashboardBtn) {
          dashboardBtn.style.display = 'inline-flex';
          const dest = user.role === 'admin' ? '/admin' : '/dashboard';
          dashboardBtn.href = dest;
          dashboardBtn.textContent = user.role === 'admin' ? 'Admin Panel' : 'Dashboard';
        }
        if (reportLink) reportLink.href = '/dashboard#report';
      } else {
        if (signInBtn) signInBtn.style.display = 'inline-flex';
        if (registerBtn) registerBtn.style.display = 'inline-flex';
        if (dashboardBtn) dashboardBtn.style.display = 'none';
        if (reportLink) reportLink.href = '/login?redirect=/dashboard%23report';
      }
    });
  },

  requireAuth(redirectTo) {
    Auth.load().then(user => {
      if (!user) {
        const dest = redirectTo || window.location.pathname;
        window.location = `/login?redirect=${encodeURIComponent(dest)}`;
      }
    });
  },

  requireAdmin() {
    Auth.load().then(user => {
      if (!user || user.role !== 'admin') {
        window.location = '/login?redirect=/admin';
      }
    });
  }
};
