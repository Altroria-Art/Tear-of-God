// หน้าที่: ปุ่มติดตามผู้ใช้
import React, { useEffect, useState } from 'react';
import { Plus, Check } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useUser } from '../../context/UserContext';
import { toggleFollow } from '../../lib/api';
import { loginPath } from '../../lib/utils/navigation';
import { useToast } from '../ui/Toast';

export default function UserFollowButton({
  targetUserId,
  initialIsFollowing = false,
  onRequireAuth,
  compact = false,
  ariaLabel = '',
  className = '',
}) {
  const { t } = useTranslation();
  const { currentUser } = useUser();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [isFollowing, setIsFollowing] = useState(!!initialIsFollowing);
  const [busy, setBusy] = useState(false);

  // Sync initialIsFollowing when prop updates
  useEffect(() => {
    setIsFollowing(!!initialIsFollowing);
  }, [initialIsFollowing]);

  // Sync across different cards/posts by the same author on the screen
  useEffect(() => {
    const handleSync = (event) => {
      const detail = event.detail || {};
      if (detail.targetUserId === targetUserId) {
        setIsFollowing(!!detail.isFollowing);
      }
    };
    window.addEventListener('tog-user-follow', handleSync);
    return () => window.removeEventListener('tog-user-follow', handleSync);
  }, [targetUserId]);

  // Do not show button for the author's own posts or invalid ID
  if (!targetUserId || (currentUser && currentUser.id === targetUserId)) {
    return null;
  }

  const handleToggle = async (e) => {
    e.stopPropagation();

    if (!currentUser) {
      if (onRequireAuth) {
        onRequireAuth(location.pathname + location.search);
      } else {
        toast.warning(t('profile.errLoginFollow'));
        navigate(loginPath(location.pathname + location.search));
      }
      return;
    }

    if (busy) return;
    setBusy(true);

    const prev = isFollowing;
    const next = !prev;

    // Optimistic update
    setIsFollowing(next);
    window.dispatchEvent(
      new CustomEvent('tog-user-follow', {
        detail: { targetUserId, isFollowing: next },
      })
    );

    const result = await toggleFollow(currentUser.id, targetUserId, prev);
    setBusy(false);

    if (result?.error || result?.success === false) {
      // Rollback on error
      setIsFollowing(prev);
      window.dispatchEvent(
        new CustomEvent('tog-user-follow', {
          detail: { targetUserId, isFollowing: prev },
        })
      );
      toast.error(result?.error || t('errors.actionFailed'));
    }
  };

  if (compact) {
    // Like TikTok: once followed, the avatar badge disappears completely
    // so it NEVER covers the person's photo!
    if (isFollowing) {
      return null;
    }
    const label = ariaLabel || '';
    return (
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy}
        aria-pressed={false}
        aria-label={`${t('profile.follow')}${label ? ` ${label}` : ''}`}
        title={`${t('profile.follow')}${label ? ` ${label}` : ''}`}
        className={`z-10 flex h-7 w-7 items-center justify-center cursor-pointer transition-transform active:scale-75 disabled:opacity-60 ${className}`}
      >
        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#fe2c55] text-white ring-2 ring-surface shadow-sm hover:scale-110 transition-all">
          <Plus size={11} strokeWidth={4} />
        </span>
      </button>
    );
  }

  if (isFollowing) {
    return (
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy}
        aria-pressed={isFollowing}
        aria-label={t('profile.following')}
        title={t('profile.unfollow')}
        className={`inline-flex min-h-11 items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border border-line-soft bg-surface-glass text-ink-soft hover:bg-surface hover:text-ink transition-all active:scale-95 disabled:opacity-60 cursor-pointer ${className}`}
      >
        <Check size={13} strokeWidth={2.5} className="text-brand" />
        <span>{t('profile.following')}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={busy}
      aria-pressed={isFollowing}
      aria-label={t('profile.follow')}
      title={t('profile.follow')}
      className={`inline-flex min-h-11 items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold text-white bg-[#fe2c55] hover:bg-[#e0264b] shadow-sm transition-all active:scale-95 disabled:opacity-60 cursor-pointer ${className}`}
    >
      <Plus size={14} strokeWidth={3} />
      <span>{t('profile.follow')}</span>
    </button>
  );
}
