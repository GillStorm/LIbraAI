import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import AuthModal from './components/AuthModal';
import DashboardView from './components/DashboardView';
import BookCatalogView from './components/BookCatalogView';
import MyLibraryView from './components/MyLibraryView';
import ResearchRepositoryView from './components/ResearchRepositoryView';
import ExploreDomainsView from './components/ExploreDomainsView';
import DomainDetailView from './components/DomainDetailView';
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

function parseLocationState() {
  const path = window.location.pathname || '/';
  const domMatch = path.match(/^\/domains\/(\d+)\/?$/);
  if (domMatch) return { tab: 'domainDetail', domainId: Number(domMatch[1]) };
  if (path === '/domains' || path === '/domains/') return { tab: 'domains', domainId: null };
  return { tab: 'dashboard', domainId: null };
}

export default function App() {
  const initialRoute = parseLocationState();
  const [activeTab, setActiveTab] = useState(initialRoute.tab);
  const [selectedDomainId, setSelectedDomainId] = useState(initialRoute.domainId);
  const [semanticInitialTab, setSemanticInitialTab] = useState('unified');
  const [pathwayDomainId, setPathwayDomainId] = useState(null);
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
  const userId = user?.id ?? null;
  useEffect(() => {
    let cancelled = false;
    if (!userId) {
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

    getSavedPapers()
      .then((saved) => {
        if (!cancelled) setSavedPaperIds(new Set(saved.map((p) => p.id)));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId]);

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

  useEffect(() => {
    const onPopState = () => {
      const next = parseLocationState();
      setActiveTab(next.tab);
      setSelectedDomainId(next.domainId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleOpenDomain = useCallback((domainId) => {
    setNavNotice('');
    setSelectedDomainId(Number(domainId));
    setActiveTab('domainDetail');
    const targetPath = `/domains/${domainId}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab: 'domainDetail', domainId: Number(domainId) }, '', targetPath);
    }
  }, []);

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
    if (tabId === 'domains') {
      setSelectedDomainId(null);
      if (window.location.pathname !== '/domains') {
        window.history.pushState({ tab: 'domains' }, '', '/domains');
      }
    } else if (window.location.pathname.startsWith('/domains')) {
      setSelectedDomainId(null);
      window.history.pushState({ tab: tabId }, '', '/');
    }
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

      {activeTab === 'domains' && (
        <ExploreDomainsView
          onOpenDomain={handleOpenDomain}
          onOpenUnifiedSearch={() => {
            setSemanticInitialTab('unified');
            handleTabChange('semantic');
          }}
        />
      )}

      {activeTab === 'domainDetail' && selectedDomainId && (
        <DomainDetailView
          domainId={selectedDomainId}
          user={user}
          onBack={() => handleTabChange('domains')}
          onOpenDomain={handleOpenDomain}
          onOpenBookDetail={handleOpenBookDetail}
          onOpenPaperDetail={handleOpenPaperDetail}
          onOpenPathway={(domId) => {
            setPathwayDomainId(domId);
            setSemanticInitialTab('pathways');
            handleTabChange('semantic');
          }}
          onOpenAuth={() => setIsAuthOpen(true)}
        />
      )}

      {activeTab === 'semantic' && (
        <SemanticSearchView
          user={user}
          initialSubTab={semanticInitialTab}
          initialPathwayDomainId={pathwayDomainId}
          savedPaperIds={savedPaperIds}
          onToggleSave={handleToggleSavePaper}
          onOpenPaperDetail={handleOpenPaperDetail}
          onOpenBookDetail={handleOpenBookDetail}
          onOpenDomain={handleOpenDomain}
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
