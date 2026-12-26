// หน้าที่: แถบบนและช่องค้นหา
import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, User, LogOut, Sun, Moon, Languages, Menu, X, Crown, Plus, Bookmark } from 'lucide-react';
import { useUser } from '../../context/UserContext';
import { useTheme } from '../../context/ThemeContext';
import { useTranslation } from 'react-i18next';
import { switchLanguage } from '../../i18n';
import { navigationIsActive, usesEditorNavigation } from '../../lib/utils/primaryNavigation';
import { loginPath } from '../../lib/utils/navigation';
import NotificationMenu from './NotificationMenu';
import SearchSuggestions from './SearchSuggestions';
import { fetchTemplates, fetchHashtags } from '../../lib/api';

const SUGGESTION_CACHE_TTL_MS = 30 * 1000;
const SUGGESTION_CACHE_MAX_ENTRIES = 50;
const suggestionCache = new Map();

function getCachedSuggestions(key) {
  const entry = suggestionCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    suggestionCache.delete(key);
    return null;
  }
  return entry;
}

function setCachedSuggestions(key, templates, hashtags) {
  if (
    !suggestionCache.has(key) &&
    suggestionCache.size >= SUGGESTION_CACHE_MAX_ENTRIES
  ) {
    const oldestKey = suggestionCache.keys().next().value;
    suggestionCache.delete(oldestKey);
  }
  suggestionCache.set(key, {
    templates,
    hashtags,
    expiresAt: Date.now() + SUGGESTION_CACHE_TTL_MS
  });
}

const Navbar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, logout } = useUser();
  const { isLightMode, toggleTheme } = useTheme();
  const { t, i18n } = useTranslation();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState({ templates: [], hashtags: [] });
  const [isSearching, setIsSearching] = useState(false);
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const dropdownRef = useRef(null);
  const desktopSearchRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const mobileMenuButtonRef = useRef(null);
  const mobileMenuRef = useRef(null);

  useEffect(() => {
    setSearchQuery(new URLSearchParams(location.search).get('q') || '');
    setIsMobileMenuOpen(false);
    setIsSuggestOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions({ templates: [], hashtags: [] });
      setIsSearching(false);
      return;
    }

    // M1: key เป็น lowercase — backend ค้นแบบ case-insensitive อยู่แล้ว ('Cat' ใช้ cache ของ 'cat' ได้)
    const cacheKey = trimmed.toLowerCase();
    let cancelled = false;
    let controller = null;
    setIsSearching(true);

    const timer = setTimeout(async () => {
      const cached = getCachedSuggestions(cacheKey);
      if (cached) {
        if (!cancelled) {
          setSuggestions({
            templates: cached.templates,
            hashtags: cached.hashtags
          });
          setIsSearching(false);
        }
        return;
      }

      controller = new AbortController();

      try {
        const [tplRes, tagRes] = await Promise.all([
          fetchTemplates({ q: trimmed, limit: 4, suggest: 1, signal: controller.signal }),
          fetchHashtags({ q: trimmed.replace(/^#+/, ''), limit: 4, suggest: 1, signal: controller.signal })
        ]);
        if (!cancelled) {
          const templates = tplRes?.data || [];
          const hashtags = tagRes?.data || [];

          if (!tplRes?.error && !tagRes?.error) {
            setCachedSuggestions(cacheKey, templates, hashtags);
          }

          setSuggestions({
            templates,
            hashtags
          });
          setIsSearching(false);
        }
      } catch (error) {
        if (error?.name === 'AbortError') return;
        if (!cancelled) {
          setSuggestions({ templates: [], hashtags: [] });
          setIsSearching(false);
        }
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [searchQuery]);

  const handleSearch = (e) => {
    if (e) e.preventDefault();
    if (searchQuery.trim()) {
      setIsSuggestOpen(false);
      setIsMobileMenuOpen(false);
      navigate(`/discover?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleSelectSuggestion = () => {
    setIsSuggestOpen(false);
    setIsMobileMenuOpen(false);
  };

  const toggleLanguage = () => {
    switchLanguage(i18n.language === 'th' ? 'en' : 'th');
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
      if (!mobileMenuRef.current?.contains(event.target) && !mobileMenuButtonRef.current?.contains(event.target)) {
        setIsMobileMenuOpen(false);
      }
      if (
        (!desktopSearchRef.current || !desktopSearchRef.current.contains(event.target)) &&
        (!mobileSearchRef.current || !mobileSearchRef.current.contains(event.target))
      ) {
        setIsSuggestOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (document.getElementById('secondary-navigation')) mobileMenuButtonRef.current?.focus();
        setIsMobileMenuOpen(false);
        setIsSuggestOpen(false);
        setIsDropdownOpen(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.matchMedia('(min-width: 1024px)').matches) desktopSearchRef.current?.querySelector('input')?.focus();
        else setIsMobileMenuOpen(true);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (isMobileMenuOpen) mobileSearchRef.current?.querySelector('input')?.focus();
  }, [isMobileMenuOpen]);

  const isActive = (path) => {
    const active = navigationIsActive(location.pathname, { to: path, exact: path === '/' }, currentUser);
    return active
      ? 'text-ink font-bold bg-acid/20 shadow-[inset_0_-3px_0_var(--color-acid)]'
      : 'text-ink-soft hover:text-ink hover:bg-surface/50 font-medium';
  };

  const handleLogout = async () => {
    if (!await logout()) return;
    setIsDropdownOpen(false);
    navigate('/login');
  };

  const handleHomeClick = () => {
    if (location.pathname === '/') {
      window.dispatchEvent(new CustomEvent('tog-refresh-feed'));
    }
  };

  return (
    <nav aria-label={t('nav.primaryNavigation')} className="glass-nav site-navbar w-full inset-x-0 px-3 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between sticky top-0 z-50">
      
      {/* ฝั่งซ้าย: โลโก้ และ ลิงก์เมนู */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <button 
            ref={mobileMenuButtonRef}
            aria-label={t('nav.menu')}
            aria-expanded={isMobileMenuOpen}
            aria-controls="secondary-navigation"
            className={`lg:hidden grid h-11 w-11 shrink-0 place-items-center rounded-xl border shadow-sm transition-all ${
              isMobileMenuOpen
                ? 'bg-brand text-canvas border-brand'
                : 'bg-surface text-ink border-line-soft hover:bg-surface-glass hover:text-brand'
            }`}
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          >
            {isMobileMenuOpen ? <X size={22} strokeWidth={2.75} /> : <Menu size={22} strokeWidth={2.75} />}
          </button>
          <Link to="/" onClick={handleHomeClick} className="brand-wordmark gap-2 inline-flex min-h-11 items-center whitespace-nowrap text-base min-[375px]:text-lg sm:text-[22px] font-black text-brand tracking-tight hover:text-highlight transition-colors">
            <img src="/favicon.svg?v=20261009-brand" alt="" width="36" height="36" className="brand-mark hidden min-[375px]:block" aria-hidden="true" />Tear of God
          </Link>
        </div>

        <div className="hidden lg:flex items-center gap-1.5 text-sm">
          <Link to="/" aria-current={location.pathname === '/' ? 'page' : undefined} onClick={handleHomeClick} className={`inline-flex min-h-11 items-center px-3 rounded-lg transition-all ${isActive('/')}`}>
            {t('nav.home')}
          </Link>
          <Link to="/discover" aria-current={navigationIsActive(location.pathname, { to: '/discover' }) ? 'page' : undefined} className={`inline-flex min-h-11 items-center px-3 rounded-lg transition-all ${isActive('/discover')}`}>
            {t('nav.discover')}
          </Link>
          <Link to="/create" aria-current={navigationIsActive(location.pathname, { to: '/create' }) ? 'page' : undefined} className="play-button create-action">
            <span className="create-action-icon" aria-hidden="true"><Plus size={17} strokeWidth={2.5} /></span><span>{t('nav.create')}</span>
          </Link>
        </div>
      </div>

      {/* ฝั่งขวา: ค้นหา และ โปรไฟล์ */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-3">
        
        {/* ช่อง Search */}
        <div ref={desktopSearchRef} className="relative hidden lg:block">
          <form onSubmit={handleSearch}>
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <input 
              type="text" 
              aria-label={t('discover.search')}
              placeholder={t('nav.searchPlaceholder')} 
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsSuggestOpen(true);
              }}
              onFocus={() => {
                if (searchQuery.trim()) setIsSuggestOpen(true);
              }}
              className="min-h-11 bg-search border border-line-soft rounded-full py-2.5 pl-10 pr-4 text-sm w-48 xl:w-72 outline-none focus:ring-1 focus:ring-brand-accent text-ink transition-shadow placeholder-muted"
            />
          </form>

          {isSuggestOpen && searchQuery.trim() && (
            <SearchSuggestions
              query={searchQuery}
              templates={suggestions.templates}
              hashtags={suggestions.hashtags}
              isLoading={isSearching}
              onSelect={handleSelectSuggestion}
              onSeeAll={() => handleSearch()}
              className="w-72 xl:w-84"
            />
          )}
        </div>

        {/* ปุ่มเปลี่ยนภาษา */}
        <button
          onClick={toggleLanguage}
          className="w-11 h-11 bg-surface rounded-full hidden lg:flex items-center justify-center text-ink-soft hover:bg-surface-glass hover:text-brand transition-colors shadow-sm border border-line-soft cursor-pointer"
          aria-label={t('nav.toggleLanguage')}
          title={t('nav.toggleLanguage')}
        >
          <Languages size={18} strokeWidth={2.5} />
        </button>

        {/* ปุ่มเปลี่ยนธีม Ultra-smooth */}
        <button
          onClick={toggleTheme}
          className="w-11 h-11 bg-surface rounded-full hidden lg:flex items-center justify-center text-ink-soft hover:bg-surface-glass hover:text-brand transition-all duration-200 shadow-sm border border-line-soft cursor-pointer select-none overflow-hidden"
          aria-label={t('nav.toggleTheme')}
        >
          <div className="transform transition-transform duration-300">
            {isLightMode ? (
              <Moon size={18} strokeWidth={2.5} className="rotate-0 transition-transform duration-300" />
            ) : (
              <Sun size={18} strokeWidth={2.5} className="rotate-90 transition-transform duration-300 text-amber-400" />
            )}
          </div>
        </button>

        {currentUser && <NotificationMenu key={currentUser.id} userId={currentUser.id} />}

        {/* ปุ่มโปรไฟล์ / ล็อกอิน */}
        <div className="relative" ref={dropdownRef}>
          {currentUser ? (
            <>
              {/* ปุ่มรูปโปรไฟล์ */}
              <div className="relative">
                <button 
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  aria-label={t('nav.profile')}
                  aria-expanded={isDropdownOpen}
                  className="w-11 h-11 bg-surface rounded-full flex items-center justify-center text-ink-soft hover:bg-surface-glass hover:text-brand transition-colors cursor-pointer overflow-hidden shadow-sm border border-line-soft"
                >
                  {currentUser?.avatar_url ? (
                    <img src={currentUser.avatar_url} alt={t('common.avatarAlt')} className="w-full h-full object-cover" />
                  ) : (
                    <User size={18} strokeWidth={2.5} />
                  )}
                </button>
                {currentUser.role === 'admin' && (
                  <div className="absolute -top-3 -right-2.5 text-amber-400 drop-shadow-[0_2px_2px_rgba(0,0,0,0.5)] rotate-[15deg] pointer-events-none z-10">
                    <Crown size={22} fill="currentColor" strokeWidth={1.5} />
                  </div>
                )}
              </div>

              {/* Dropdown เมนู */}
              {isDropdownOpen && (
                <div className="ui-popover absolute right-0 top-12 w-40 glass rounded-xl py-2 z-50">
                  <Link 
                    to="/profile" 
                    className="flex min-h-11 items-center px-4 py-2 text-sm text-ink hover:bg-surface-glass font-medium transition-colors"
                    onClick={() => setIsDropdownOpen(false)}
                  >
                    {t('nav.profile')}
                  </Link>
                  {currentUser.role === 'admin' && (
                    <Link 
                      to="/admin" 
                      className="flex min-h-11 items-center px-4 py-2 text-sm text-ink hover:bg-surface-glass font-medium transition-colors"
                      onClick={() => setIsDropdownOpen(false)}
                    >
                      {t('nav.admin')}
                    </Link>
                  )}
                  <button 
                    onClick={handleLogout}
                    className="min-h-11 w-full text-left px-4 py-2 text-sm text-status-error hover:bg-status-error/10 font-medium flex items-center gap-2 transition-colors"
                  >
                    <LogOut size={14} /> {t('nav.logout')}
                  </button>
                </div>
              )}
            </>
          ) : (
            <Link 
              to={loginPath(location.pathname === '/login' ? '/' : (location.pathname + location.search))} 
              aria-label={t('nav.login')}
              className="w-11 h-11 bg-surface rounded-full flex items-center justify-center text-ink-soft hover:bg-surface-glass hover:text-brand transition-colors cursor-pointer overflow-hidden shadow-sm border border-line-soft"
            >
              <User size={18} strokeWidth={2.5} />
            </Link>
          )}
        </div>
        
      </div>

      {/* Mobile Navigation Drawer */}
      {isMobileMenuOpen && (
        <div ref={mobileMenuRef} id="secondary-navigation" className="ui-popover lg:hidden absolute top-full left-0 w-full max-h-[calc(100dvh-9rem)] overflow-y-auto bg-canvas border-t border-line-soft p-4 flex flex-col gap-4 shadow-xl z-50">
          <div ref={mobileSearchRef} className="relative w-full">
            <form onSubmit={handleSearch}>
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              <input 
                type="text" 
                aria-label={t('discover.search')}
                placeholder={t('nav.searchPlaceholder')} 
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSuggestOpen(true);
                }}
                onFocus={() => {
                  if (searchQuery.trim()) setIsSuggestOpen(true);
                }}
                className="min-h-11 bg-search border border-line-soft rounded-full py-2 pl-10 pr-4 text-sm w-full outline-none focus:ring-1 focus:ring-brand-accent text-ink transition-shadow placeholder-muted"
              />
            </form>

            {isSuggestOpen && searchQuery.trim() && (
              <SearchSuggestions
                query={searchQuery}
                templates={suggestions.templates}
                hashtags={suggestions.hashtags}
                isLoading={isSearching}
                onSelect={handleSelectSuggestion}
                onSeeAll={() => handleSearch()}
                className="w-full left-0 right-0"
              />
            )}
          </div>
          <div className="flex flex-col gap-2">
            {usesEditorNavigation(location.pathname) && <Link to="/discover" className="opinion-secondary justify-start" onClick={() => setIsMobileMenuOpen(false)}>{t('nav.discover')}</Link>}
            <Link to="/discover?view=saved" className="opinion-secondary justify-start gap-2" onClick={() => setIsMobileMenuOpen(false)}><Bookmark size={18} />{t('discover.savedTemplates')}</Link>
          </div>
          <div className="flex gap-2 border-t border-line-soft pt-3">
            <button type="button" onClick={toggleLanguage} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-line-soft px-3 text-sm" aria-label={t('nav.toggleLanguage')}><Languages size={18} />{i18n.language === 'th' ? 'English' : 'ไทย'}</button>
            <button type="button" onClick={toggleTheme} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-line-soft px-3 text-sm" aria-label={t('nav.toggleTheme')}>{isLightMode ? <Moon size={18} /> : <Sun size={18} />}{t('nav.toggleTheme')}</button>
          </div>

        </div>
      )}
    </nav>
  );
};

export default Navbar;


