import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import AuthModal from './components/AuthModal';
import DashboardView from './components/DashboardView';
import BookCatalogView from './components/BookCatalogView';
import MyLibraryView from './components/MyLibraryView';
import ResearchRepositoryView from './components/ResearchRepositoryView';
import SemanticSearchView from './components/SemanticSearchView';
import UploadPaperView from './components/UploadPaperView';
import AdminDeskView from './components/AdminDeskView';
import { getStoredUser, clearAuthSession } from './api';
import './index.css';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [user, setUser] = useState(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  useEffect(() => {
    const savedUser = getStoredUser();
    if (savedUser) {
      setUser(savedUser);
    }
  }, []);

  const handleAuthSuccess = (authData) => {
    setUser({
      id: authData.user_id,
      name: authData.name,
      role: authData.role,
      email: authData.email
    });
  };

  const handleLogout = () => {
    clearAuthSession();
    setUser(null);
    setActiveTab('dashboard');
  };

  const handleTabChange = (tabId) => {
    if ((tabId === 'mylibrary' || tabId === 'upload') && !user) {
      setIsAuthOpen(true);
      return;
    }
    if (tabId === 'admin' && (!user || (user.role !== 'librarian' && user.role !== 'admin'))) {
      alert('Access restricted to Librarian / Admin staff.');
      return;
    }
    setActiveTab(tabId);
  };

  return (
    <div className="app-container">
      {/* Top Glass Navigation */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onLogout={handleLogout}
      />

      {/* Main View Router */}
      <main>
        {activeTab === 'dashboard' && (
          <DashboardView
            user={user}
            setActiveTab={handleTabChange}
            onOpenAuth={() => setIsAuthOpen(true)}
          />
        )}

        {activeTab === 'catalog' && (
          <BookCatalogView
            user={user}
            onOpenAuth={() => setIsAuthOpen(true)}
          />
        )}

        {activeTab === 'mylibrary' && user && (
          <MyLibraryView
            user={user}
          />
        )}

        {activeTab === 'research' && (
          <ResearchRepositoryView
            user={user}
            onOpenAuth={() => setIsAuthOpen(true)}
          />
        )}

        {activeTab === 'semantic' && (
          <SemanticSearchView
            user={user}
            onOpenAuth={() => setIsAuthOpen(true)}
          />
        )}

        {activeTab === 'upload' && user && (
          <UploadPaperView
            user={user}
            setActiveTab={handleTabChange}
          />
        )}

        {activeTab === 'admin' && user && (user.role === 'librarian' || user.role === 'admin') && (
          <AdminDeskView
            user={user}
          />
        )}
      </main>

      {/* Sign In / Register Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
