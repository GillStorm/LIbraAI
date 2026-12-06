import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import AuthModal from './components/AuthModal';
import DashboardView from './components/DashboardView';
import BookCatalogView from './components/BookCatalogView';
import MyLibraryView from './components/MyLibraryView';
import ResearchRepositoryView from './components/ResearchRepositoryView';
import SemanticSearchView from './components/SemanticSearchView';
import UploadPaperView from './components/UploadPaperView';
import AdminDeskView from './components/AdminDeskView';
import BookDetailModal from './components/BookDetailModal';
import PaperDetailModal from './components/PaperDetailModal';
import { AlertBanner } from './components/ui/StateFeedback';
import {
  getStoredUser,
  clearAuthSession,
  getMe,
  getSavedPapers,
  getBookDetail,
  getPaperDetail,
  borrowBook,
  reserveBook,
  recordPaperInteraction,
  removeSavedPaper
} from './api';
import './index.css';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [user, setUser] = useState(() => getStoredUser());
  const [theme, setTheme] = useState(() => localStorage.getItem('libra_theme') || 'light');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [navNotice, setNavNotice] = useState('');

  // Shared saved paper IDs state so bookmarks stay in sync across all views
  const [savedPaperIds, setSavedPaperIds] = useState(new Set());

  // Global Book & Paper Detail Modals (clickable from Dashboard, Recommendations, Catalogue, Research, AI Discovery)
  const [modalBook, setModalBook] = useState(null);
  const [modalBookLoading, setModalBookLoading] = useState(false);
  const [modalBookBusy, setModalBookBusy] = useState(false);

  const [modalPaper, setModalPaper] = useState(null);
  const [modalPaperLoading, setModalPaperLoading] = useState(false);
  const [globalNotice, setGlobalNotice] = useState('');
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('libra_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onAuthExpired = () => {
      setUser(null);
      setSavedPaperIds(new Set());
      setIsAuthOpen(true);
    };
    window.addEventListener('libra:auth-expired', onAuthExpired);
    return () => window.removeEventListener('libra:auth-expired', onAuthExpired);
  }, []);

  const refreshSavedIds = useCallback(async (activeUser) => {
    if (!activeUser) {
      setSavedPaperIds(new Set());
      return;
    }
    try {
      const saved = await getSavedPapers();
      setSavedPaperIds(new Set(saved.map((p) => p.id)));
    } catch {
      // Ignore if session expired
    }
  }, []);

  // Hydrate full profile (/auth/me) and saved papers on mount / user change
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setSavedPaperIds(new Set());
      return;
    }

    getMe()
      .then((profile) => {
        if (!cancelled && profile) {
          setUser((prev) => ({
            ...prev,
            id: profile.id,
            name: profile.name,
            role: profile.role,
            email: profile.email,
            department: profile.department,
            status: profile.status
          }));
        }
      })
      .catch((err) => {
        if (!cancelled && err.status === 401) {
          clearAuthSession();
          setUser(null);
        }
      });

    refreshSavedIds(user);
    return () => {
      cancelled = true;
    };
  }, [user?.id, refreshSavedIds]);

  const handleAuthSuccess = (authData) => {
    setNavNotice('');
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
    setSavedPaperIds(new Set());
    setActiveTab('dashboard');
  };

  const handleTabChange = (tabId) => {
    setNavNotice('');
    if ((tabId === 'mylibrary' || tabId === 'upload') && !user) {
      setIsAuthOpen(true);
      return;
    }
    if (tabId === 'admin' && (!user || (user.role !== 'librarian' && user.role !== 'admin'))) {
      setNavNotice('Access restricted: Librarian or Administrator credentials required.');
      return;
    }
    setActiveTab(tabId);
  };

  const handleOpenBookDetail = async (bookId) => {
    setGlobalError('');
    setModalBookLoading(true);
    try {
      const detail = await getBookDetail(bookId);
      setModalBook(detail);
    } catch (err) {
      setGlobalError(err.message || 'Failed to load book details.');
    } finally {
      setModalBookLoading(false);
    }
  };

  const handleOpenPaperDetail = async (paperId) => {
    setGlobalError('');
    setModalPaperLoading(true);
    try {
      const detail = await getPaperDetail(paperId);
      setModalPaper(detail);
      if (user) {
        recordPaperInteraction(paperId, 'VIEW').catch(() => {});
      }
    } catch (err) {
      setGlobalError(err.message || 'Failed to load paper details.');
    } finally {
      setModalPaperLoading(false);
    }
  };

  const handleToggleSavePaper = async (paperId, currentlySaved) => {
    if (!user) {
      setIsAuthOpen(true);
      return;
    }
    try {
      if (currentlySaved) {
        await removeSavedPaper(paperId);
        setSavedPaperIds((prev) => {
          const next = new Set(prev);
          next.delete(paperId);
          return next;
        });
        setGlobalNotice('Removed paper from your saved bookmarks.');
      } else {
        await recordPaperInteraction(paperId, 'SAVE');
        setSavedPaperIds((prev) => {
          const next = new Set(prev);
          next.add(paperId);
          return next;
        });
        setGlobalNotice('Paper bookmarked to My Library.');
      }
    } catch (err) {
      setGlobalError(err.message || 'Unable to update bookmark.');
    }
  };

  const handleModalBorrow = async (bookId) => {
    if (!user) {
      setIsAuthOpen(true);
      return;
    }
    setModalBookBusy(true);
    setGlobalError('');
    try {
      const res = await borrowBook(bookId);
      setGlobalNotice(res.message);
      await handleOpenBookDetail(bookId);
    } catch (err) {
      setGlobalError(err.message);
    } finally {
      setModalBookBusy(false);
    }
  };

  const handleModalReserve = async (bookId) => {
    if (!user) {
      setIsAuthOpen(true);
      return;
    }
    setModalBookBusy(true);
    setGlobalError('');
    try {
      const res = await reserveBook(bookId);
      setGlobalNotice(`Reservation placed successfully (Hold #${res.id}).`);
    } catch (err) {
      setGlobalError(err.message);
    } finally {
      setModalBookBusy(false);
    }
  };

  return (
    <Navbar
      activeTab={activeTab}
      setActiveTab={handleTabChange}
      user={user}
      theme={theme}
      onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      onOpenAuth={() => setIsAuthOpen(true)}
      onLogout={handleLogout}
    >
      <AlertBanner type="warning" message={navNotice} onDismiss={() => setNavNotice('')} />
      <AlertBanner type="success" message={globalNotice} onDismiss={() => setGlobalNotice('')} />
      <AlertBanner type="error" message={globalError} onDismiss={() => setGlobalError('')} />

      {activeTab === 'dashboard' && (
        <DashboardView
          user={user}
          setActiveTab={handleTabChange}
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenBookDetail={handleOpenBookDetail}
          onOpenPaperDetail={handleOpenPaperDetail}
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
          onOpenPaperDetail={handleOpenPaperDetail}
          onSavedChanged={() => refreshSavedIds(user)}
        />
      )}

      {activeTab === 'research' && (
        <ResearchRepositoryView
          user={user}
          savedPaperIds={savedPaperIds}
          onToggleSave={handleToggleSavePaper}
          onOpenPaperDetail={handleOpenPaperDetail}
        />
      )}

      {activeTab === 'semantic' && (
        <SemanticSearchView
          user={user}
          savedPaperIds={savedPaperIds}
          onToggleSave={handleToggleSavePaper}
          onOpenPaperDetail={handleOpenPaperDetail}
          onOpenBookDetail={handleOpenBookDetail}
          onOpenAuth={() => setIsAuthOpen(true)}
        />
      )}

      {activeTab === 'upload' && user && (
        <UploadPaperView
          user={user}
          setActiveTab={handleTabChange}
          onOpenPaperDetail={handleOpenPaperDetail}
        />
      )}

      {activeTab === 'admin' && user && (user.role === 'librarian' || user.role === 'admin') && (
        <AdminDeskView user={user} />
      )}

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      <BookDetailModal
        book={modalBook}
        loading={modalBookLoading}
        busy={modalBookBusy}
        onClose={() => setModalBook(null)}
        onBorrow={handleModalBorrow}
        onReserve={handleModalReserve}
      />

      <PaperDetailModal
        paper={modalPaper}
        loading={modalPaperLoading}
        user={user}
        isSaved={modalPaper ? savedPaperIds.has(modalPaper.id) : false}
        onClose={() => setModalPaper(null)}
        onSelectPaper={handleOpenPaperDetail}
        onToggleSave={handleToggleSavePaper}
        onOpenAuth={() => setIsAuthOpen(true)}
      />
    </Navbar>
  );
}
