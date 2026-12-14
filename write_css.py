f = open('frontend/css/style.css', 'a', encoding='utf-8')
f.write("""
/* DASHBOARD LAYOUT */
.dashboard-layout{display:flex;min-height:100vh}
.sidebar{width:260px;background:var(--color-surface);border-right:1px solid var(--color-border);display:flex;flex-direction:column;position:fixed;top:0;left:0;height:100vh;z-index:50;transition:transform var(--transition-normal)}
.sidebar-header{padding:1.25rem 1.5rem;border-bottom:1px solid var(--color-border)}
.sidebar-nav{flex:1;overflow-y:auto;padding:1rem 0}
.sidebar-nav a{display:flex;align-items:center;gap:0.75rem;padding:0.75rem 1.5rem;font-size:0.875rem;font-weight:500;color:var(--color-text-muted);transition:all var(--transition-fast);border-left:3px solid transparent}
.sidebar-nav a:hover{color:var(--color-primary);background:var(--color-primary-light)}
.sidebar-nav a.active{color:var(--color-primary);background:var(--color-primary-light);border-left-color:var(--color-primary)}
.sidebar-nav .nav-icon{font-size:1.125rem;width:20px;text-align:center}
.sidebar-footer{padding:1rem 1.5rem;border-top:1px solid var(--color-border)}
.dashboard-main{margin-left:260px;flex:1;padding:2rem;min-height:100vh;background:var(--color-bg)}
.dashboard-header{margin-bottom:2rem}
.dashboard-header h1{font-size:1.5rem;font-weight:700}
.dashboard-header p{color:var(--color-text-muted);font-size:0.9375rem;margin-top:0.25rem}
.stats-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:1rem;margin-bottom:2rem}
.stat-card{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-lg);padding:1.25rem;text-align:center}
.stat-value{font-size:2rem;font-weight:800;color:var(--color-primary)}
.stat-label{font-size:0.8125rem;color:var(--color-text-muted);margin-top:0.25rem}
.sidebar-overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,0.4);z-index:49}

/* MODALS */
.modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:200;display:flex;align-items:center;justify-content:center;padding:1rem;opacity:0;pointer-events:none;transition:opacity var(--transition-normal)}
.modal-overlay.active{opacity:1;pointer-events:all}
.modal{background:var(--color-surface);border-radius:var(--radius-xl);padding:2rem;width:100%;max-width:520px;max-height:90vh;overflow-y:auto;transform:scale(0.95);transition:transform var(--transition-normal);box-shadow:var(--shadow-lg)}
.modal-overlay.active .modal{transform:scale(1)}
.modal-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:1.5rem}
.modal-title{font-size:1.25rem;font-weight:700}
.modal-close{background:none;border:none;cursor:pointer;font-size:1.25rem;color:var(--color-text-muted);padding:0.25rem;border-radius:var(--radius-sm)}
.modal-close:hover{color:var(--color-text-main)}

/* CHAT */
.chat-container{display:flex;flex-direction:column;height:500px;border:1px solid var(--color-border);border-radius:var(--radius-lg);overflow:hidden}
.chat-messages{flex:1;overflow-y:auto;padding:1rem;display:flex;flex-direction:column;gap:0.75rem;background:var(--color-bg)}
.chat-bubble{max-width:75%;padding:0.75rem 1rem;border-radius:var(--radius-lg);font-size:0.875rem;line-height:1.5}
.chat-bubble.sent{background:var(--color-primary);color:#fff;align-self:flex-end;border-bottom-right-radius:4px}
.chat-bubble.received{background:var(--color-surface);border:1px solid var(--color-border);align-self:flex-start;border-bottom-left-radius:4px}
.chat-bubble .bubble-meta{font-size:0.7rem;opacity:0.7;margin-top:0.25rem}
.chat-input-area{display:flex;gap:0.5rem;padding:0.75rem;border-top:1px solid var(--color-border);background:var(--color-surface)}
.chat-input{flex:1;border:1px solid var(--color-border);border-radius:var(--radius-full);padding:0.5rem 1rem;font-size:0.875rem;outline:none;transition:border-color var(--transition-fast)}
.chat-input:focus{border-color:var(--color-primary)}

/* NOTIFICATIONS */
.notif-btn{position:relative;background:none;border:none;cursor:pointer;padding:0.5rem;border-radius:var(--radius-md);color:var(--color-text-muted);transition:color var(--transition-fast)}
.notif-btn:hover{color:var(--color-primary)}
.notif-badge{position:absolute;top:2px;right:2px;background:var(--color-danger);color:#fff;font-size:0.65rem;font-weight:700;min-width:16px;height:16px;border-radius:var(--radius-full);display:flex;align-items:center;justify-content:center;padding:0 3px}
.notif-dropdown{position:absolute;top:calc(100% + 8px);right:0;width:340px;background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-lg);box-shadow:var(--shadow-lg);z-index:150;overflow:hidden}
.notif-header{padding:0.875rem 1rem;border-bottom:1px solid var(--color-border);display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:0.9375rem}
.notif-list{max-height:360px;overflow-y:auto}
.notif-item{padding:0.875rem 1rem;border-bottom:1px solid var(--color-border);cursor:pointer;transition:background var(--transition-fast)}
.notif-item:hover{background:var(--color-bg)}
.notif-item.unread{background:var(--color-primary-light)}
.notif-item-title{font-size:0.875rem;font-weight:600;margin-bottom:0.25rem}
.notif-item-msg{font-size:0.8125rem;color:var(--color-text-muted)}
.notif-item-time{font-size:0.75rem;color:var(--color-text-muted);margin-top:0.25rem}

/* PHOTO UPLOAD */
.photo-upload-area{border:2px dashed var(--color-border);border-radius:var(--radius-lg);padding:2rem;text-align:center;cursor:pointer;transition:all var(--transition-fast)}
.photo-upload-area:hover,.photo-upload-area.dragover{border-color:var(--color-primary);background:var(--color-primary-light)}
.photo-preview-grid{display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.75rem}
.photo-preview-item{position:relative;width:80px;height:80px}
.photo-preview-item img{width:100%;height:100%;object-fit:cover;border-radius:var(--radius-sm)}
.photo-preview-remove{position:absolute;top:-6px;right:-6px;background:var(--color-danger);color:#fff;border:none;border-radius:var(--radius-full);width:18px;height:18px;font-size:0.7rem;cursor:pointer;display:flex;align-items:center;justify-content:center}

/* STAR RATING */
.star-rating{display:flex;gap:0.25rem}
.star{font-size:1.5rem;cursor:pointer;color:#d1d5db;transition:color var(--transition-fast)}
.star.active,.star:hover{color:#f59e0b}

/* LOADING */
.spinner{width:24px;height:24px;border:3px solid var(--color-border);border-top-color:var(--color-primary);border-radius:50%;animation:spin 0.7s linear infinite;display:inline-block}
@keyframes spin{to{transform:rotate(360deg)}}
.loading-overlay{position:fixed;inset:0;background:rgba(255,255,255,0.8);z-index:300;display:flex;align-items:center;justify-content:center}

/* EMPTY STATE */
.empty-state{text-align:center;padding:3rem 1rem;color:var(--color-text-muted)}
.empty-state-icon{font-size:3rem;margin-bottom:1rem}
.empty-state h3{font-size:1.125rem;color:var(--color-text-main);margin-bottom:0.5rem}

/* ALERTS */
.alert{padding:0.875rem 1rem;border-radius:var(--radius-md);font-size:0.875rem;margin-bottom:1rem;display:flex;align-items:flex-start;gap:0.5rem}
.alert-success{background:#d1fae5;color:#065f46;border:1px solid #a7f3d0}
.alert-error{background:#fee2e2;color:#991b1b;border:1px solid #fca5a5}
.alert-warning{background:#fef3c7;color:#92400e;border:1px solid #fde68a}
.alert-info{background:#dbeafe;color:#1e40af;border:1px solid #bfdbfe}

/* FOOTER */
.footer{background:#0f172a;color:rgba(255,255,255,0.7);padding:3rem 0 1.5rem}
.footer-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:2rem;margin-bottom:2rem}
.footer-brand{font-size:1.5rem;font-weight:800;color:#fff;margin-bottom:0.75rem}
.footer-brand span{color:#5eead4}
.footer-desc{font-size:0.875rem;line-height:1.6}
.footer-heading{font-size:0.875rem;font-weight:700;color:#fff;margin-bottom:0.75rem;text-transform:uppercase;letter-spacing:0.05em}
.footer-links{list-style:none;display:flex;flex-direction:column;gap:0.5rem}
.footer-links a{font-size:0.875rem;color:rgba(255,255,255,0.6);transition:color var(--transition-fast)}
.footer-links a:hover{color:#5eead4}
.footer-bottom{border-top:1px solid rgba(255,255,255,0.1);padding-top:1.5rem;text-align:center;font-size:0.8125rem}

/* TABS */
.tabs{display:flex;gap:0;border-bottom:2px solid var(--color-border);margin-bottom:1.5rem;overflow-x:auto}
.tab-btn{padding:0.75rem 1.25rem;font-size:0.875rem;font-weight:500;color:var(--color-text-muted);background:none;border:none;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-2px;white-space:nowrap;transition:all var(--transition-fast)}
.tab-btn:hover{color:var(--color-primary)}
.tab-btn.active{color:var(--color-primary);border-bottom-color:var(--color-primary);font-weight:600}
.tab-panel{display:none}.tab-panel.active{display:block}

/* HERO */
.hero{background:linear-gradient(135deg,#0f172a 0%,#1e3a5f 50%,#0d9488 100%);color:#fff;padding:5rem 0;position:relative;overflow:hidden}
.hero-content{position:relative;z-index:1;max-width:700px}
.hero-badge{display:inline-flex;align-items:center;gap:0.5rem;background:rgba(13,148,136,0.2);border:1px solid rgba(13,148,136,0.4);color:#5eead4;padding:0.375rem 1rem;border-radius:var(--radius-full);font-size:0.8125rem;font-weight:500;margin-bottom:1.5rem}
.hero h1{font-size:clamp(2rem,5vw,3.25rem);font-weight:800;line-height:1.15;color:#fff;margin-bottom:1.25rem}
.hero h1 span{color:#5eead4}
.hero p{font-size:1.0625rem;color:rgba(255,255,255,0.8);margin-bottom:2rem;max-width:560px}
.hero-search{display:flex;gap:0;background:#fff;border-radius:var(--radius-lg);padding:0.375rem;box-shadow:var(--shadow-lg);margin-bottom:2rem;max-width:560px}
.hero-search input{flex:1;border:none;outline:none;padding:0.625rem 1rem;font-size:0.9375rem;color:var(--color-text-main);background:transparent}
.hero-trust{display:flex;gap:1.5rem;flex-wrap:wrap}
.trust-item{display:flex;align-items:center;gap:0.5rem;font-size:0.875rem;color:rgba(255,255,255,0.85)}
.trust-icon{width:32px;height:32px;background:rgba(13,148,136,0.25);border-radius:var(--radius-full);display:flex;align-items:center;justify-content:center;font-size:1rem}

/* SERVICE CARDS */
.service-card{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-xl);padding:1.5rem;cursor:pointer;transition:all var(--transition-normal);text-align:center}
.service-card:hover{border-color:var(--color-primary);box-shadow:0 8px 25px rgba(13,148,136,0.15);transform:translateY(-4px)}
.service-icon{width:64px;height:64px;background:var(--color-primary-light);border-radius:var(--radius-lg);display:flex;align-items:center;justify-content:center;font-size:1.75rem;margin:0 auto 1rem}
.service-card:hover .service-icon{background:var(--color-primary)}
.service-name{font-size:1rem;font-weight:700;margin-bottom:0.375rem}
.service-desc{font-size:0.8125rem;color:var(--color-text-muted);margin-bottom:0.75rem;line-height:1.5}
.service-price{font-size:0.875rem;color:var(--color-primary);font-weight:600}

/* PROVIDER CARDS */
.provider-card{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-xl);padding:1.5rem;transition:all var(--transition-normal)}
.provider-card:hover{box-shadow:var(--shadow-lg);transform:translateY(-2px)}
.provider-avatar{width:64px;height:64px;border-radius:var(--radius-full);object-fit:cover;background:var(--color-primary-light);display:flex;align-items:center;justify-content:center;font-size:1.5rem;font-weight:700;color:var(--color-primary);flex-shrink:0}
.provider-rating{display:flex;align-items:center;gap:0.25rem;font-size:0.875rem;font-weight:600;color:#f59e0b}
.verified-badge{display:inline-flex;align-items:center;gap:0.25rem;font-size:0.75rem;color:var(--color-success);font-weight:600}

/* TICKET CARDS */
.ticket-card{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-lg);padding:1.25rem;transition:all var(--transition-fast);cursor:pointer}
.ticket-card:hover{box-shadow:var(--shadow-md);border-color:var(--color-primary)}
.ticket-ref{font-size:0.75rem;font-weight:700;color:var(--color-primary);font-family:monospace;letter-spacing:0.05em}
.ticket-title{font-size:1rem;font-weight:600;margin:0.375rem 0}
.ticket-meta{display:flex;gap:1rem;flex-wrap:wrap;font-size:0.8125rem;color:var(--color-text-muted)}
.ticket-photos{display:flex;gap:0.5rem;margin-top:0.75rem;flex-wrap:wrap}
.ticket-photo{width:60px;height:60px;object-fit:cover;border-radius:var(--radius-sm);border:1px solid var(--color-border)}

/* RESPONSIVE */
@media(max-width:768px){
  .hamburger{display:flex}
  .nav-links{display:none;position:absolute;top:100%;left:0;right:0;background:var(--color-surface);border-bottom:1px solid var(--color-border);flex-direction:column;padding:1rem;gap:0.5rem}
  .nav-links.open{display:flex}
  .sidebar{transform:translateX(-100%)}
  .sidebar.open{transform:translateX(0)}
  .sidebar-overlay.open{display:block}
  .dashboard-main{margin-left:0;padding:1rem}
  .hero{padding:3rem 0}
  .hero h1{font-size:1.875rem}
  .hero-search{flex-direction:column;gap:0.5rem;background:transparent;padding:0;box-shadow:none}
  .hero-search input{background:#fff;border-radius:var(--radius-md);border:1px solid var(--color-border)}
  .hero-trust{gap:1rem}
  .stats-grid{grid-template-columns:repeat(2,1fr)}
  .notif-dropdown{width:300px;right:-50px}
  .modal{padding:1.25rem}
}
@media(max-width:480px){
  .stats-grid{grid-template-columns:1fr 1fr}
  .grid-3,.grid-4{grid-template-columns:1fr}
}
""")
f.close()
print('CSS written successfully')
