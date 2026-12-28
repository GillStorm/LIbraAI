import React, { useState, useRef, useEffect } from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Library,
  FileSearch,
  Sparkles,
  Compass,
  Upload,
  ShieldCheck,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Sun,
  Moon,
  User as UserIcon,
  Bookmark,
  LogIn
} from 'lucide-react';
import StatusBadge from './ui/StatusBadge';
import { getInitials } from '../utils/formatters';

function LibraLogoMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v15.5" />
        <path d="M4 17h16" />
        <path d="M8.5 7h6" />
        <path d="M8.5 11h4" />
        <circle cx="17.5" cy="11.5" r="2.2" fill="#287C78" stroke="#FFFFFF" strokeWidth="1.4" />
      </svg>
    </span>
  );
}

const VIEW_LABELS = {
  dashboard: 'Academic Workspace',
  catalog: 'Book Catalogue',
  mylibrary: 'My Library',
  research: 'Research Repository',
  domains: 'Explore Domains',
  domainDetail: 'Domain Details',
  semantic: 'AI Discovery',
  upload: 'Deposit Research Paper',
  admin: 'Librarian Operations'
};

export default function Navbar({
  activeTab,
  setActiveTab,
  user,
  theme,
  onToggleTheme,
  onOpenAuth,
  onLogout,
  children
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setProfileOpen(false);
        setSidebarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const isStaff = user && (user.role === 'librarian' || user.role === 'admin');

  const primaryNav = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'catalog', label: 'Book Catalogue', icon: BookOpen },
    { id: 'mylibrary', label: 'My Library', icon: Library, authRequired: true },
    { id: 'research', label: 'Research Repository', icon: FileSearch },
    { id: 'domains', label: 'Explore Domains', icon: Compass },
    { id: 'semantic', label: 'AI Discovery', icon: Sparkles, isAI: true }
  ];

  const toolNav = [
    { id: 'upload', label: 'Deposit Paper', icon: Upload, authRequired: true }
  ];

  if (isStaff) {
    toolNav.push({ id: 'admin', label: 'Librarian Desk', icon: ShieldCheck });
  }

  const handleNavClick = (tabId) => {
    setSidebarOpen(false);
    setActiveTab(tabId);
  };

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <button
          type="button"
          className="sidebar-brand"
          onClick={() => handleNavClick('dashboard')}
          aria-label="LibraAI Dashboard"
        >
          <LibraLogoMark />
          <div className="brand-wordmark">
            <span className="brand-name">
              Libra<span className="brand-name-ai">AI</span>
            </span>
            <span className="brand-tagline">Academic Library &amp; Research</span>
          </div>
        </button>

        <nav className="sidebar-nav">
          <div>
            <div className="nav-section-label">Library &amp; Research</div>
            <div className="nav-list">
              {primaryNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const locked = item.authRequired && !user;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''} ${item.isAI ? 'nav-item-ai' : ''}`}
                    onClick={() => handleNavClick(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className="nav-item-main">
                      <Icon size={17} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {locked && <span className="nav-item-pill">Sign in</span>}
                    {item.isAI && !locked && (
                      <span
                        className="nav-item-pill"
                        style={{
                          background: 'var(--color-ai-subtle)',
                          color: 'var(--color-ai)'
                        }}
                      >
                        Vector
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="nav-section-label">
              {isStaff ? 'Repository & Operations' : 'Scholarly Tools'}
            </div>
            <div className="nav-list">
              {toolNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const locked = item.authRequired && !user;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    onClick={() => handleNavClick(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className="nav-item-main">
                      <Icon size={17} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {locked && <span className="nav-item-pill">Sign in</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 500 }}>
              Appearance
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={13} /> : <Sun size={13} />}
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
            </button>

            <div className="topbar-context">
              <span>LibraAI</span>
              <span aria-hidden="true">/</span>
              <span className="topbar-context-current">{VIEW_LABELS[activeTab] || 'Platform'}</span>
            </div>
          </div>

          <div className="topbar-right">
            {user ? (
              <div className="profile-menu-wrapper" ref={profileRef}>
                <button
                  type="button"
                  className="profile-trigger"
                  onClick={() => setProfileOpen((v) => !v)}
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                >
                  <span className="avatar-circle" aria-hidden="true">
                    {getInitials(user.name)}
                  </span>
                  <div className="profile-meta">
                    <span className="profile-name">{user.name}</span>
                    <span className="profile-role">{user.role}</span>
                  </div>
                  <ChevronDown size={15} color="var(--text-muted)" />
                </button>

                {profileOpen && (
                  <div className="profile-dropdown" role="menu">
                    <div className="profile-dropdown-header">
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                        {user.name}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '8px', wordBreak: 'break-all' }}>
                        {user.email}
                      </div>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <StatusBadge status={user.role} />
                        {user.department && (
                          <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                            {user.department}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="profile-dropdown-list">
                      <button
                        type="button"
                        role="menuitem"
                        className="dropdown-item"
                        onClick={() => {
                          setProfileOpen(false);
                          handleNavClick('mylibrary');
                        }}
                      >
                        <Bookmark size={15} />
                        My Library &amp; Saved Papers
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        className="dropdown-item"
                        onClick={() => {
                          setProfileOpen(false);
                          handleNavClick('semantic');
                        }}
                      >
                        <UserIcon size={15} />
                        AI Discovery &amp; Interests
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        className="dropdown-item"
                        onClick={onToggleTheme}
                      >
                        {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
                        Switch to {theme === 'light' ? 'Dark' : 'Light'} Mode
                      </button>

                      <div style={{ height: '1px', background: 'var(--border-subtle)', margin: '4px 0' }} />

                      <button
                        type="button"
                        role="menuitem"
                        className="dropdown-item dropdown-item-danger"
                        onClick={() => {
                          setProfileOpen(false);
                          onLogout();
                        }}
                      >
                        <LogOut size={15} />
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAuth}>
                <LogIn size={15} />
                Sign In
              </button>
            )}
          </div>
        </header>

        <main className="workspace-content">{children}</main>
      </div>
    </div>
  );
}
