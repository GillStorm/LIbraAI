import React from 'react';

export default function Navbar({ activeTab, setActiveTab, user, onOpenAuth, onLogout }) {
  const tabs = [
    { id: 'dashboard', label: '📊 Dashboard' },
    { id: 'catalog', label: '📚 Book Catalogue' },
    { id: 'mylibrary', label: '📖 My Library', authRequired: true },
    { id: 'research', label: '🔬 Research Papers' },
    { id: 'semantic', label: '⚡ AI Semantic Search' },
    { id: 'upload', label: '📤 Upload Paper', authRequired: true },
  ];

  if (user && (user.role === 'librarian' || user.role === 'admin')) {
    tabs.push({ id: 'admin', label: '⚙️ Admin Desk' });
  }

  return (
    <header className="navbar glass-panel">
      <div className="brand" onClick={() => setActiveTab('dashboard')}>
        <div className="brand-logo">L</div>
        <div className="brand-text">
          <h2>LibraAI</h2>
          <span>Intelligent Library & Research System</span>
        </div>
      </div>

      <nav className="nav-tabs">
        {tabs.map((tab) => {
          if (tab.authRequired && !user) return null;
          return (
            <button
              key={tab.id}
              className={`nav-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div className="user-badge">
        {user ? (
          <>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{user.name}</div>
              <span className={`role-tag role-${user.role || 'student'}`}>
                {user.role}
              </span>
            </div>
            <button className="btn-secondary" onClick={onLogout} style={{ fontSize: '0.85rem', padding: '6px 12px' }}>
              Sign Out
            </button>
          </>
        ) : (
          <button className="btn-primary" onClick={onOpenAuth}>
            Sign In / Register
          </button>
        )}
      </div>
    </header>
  );
}
