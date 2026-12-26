// หน้าที่: หน้าผลดวลรสนิยม
import BackButton from '../components/ui/BackButton';
import PlayHeader from '../components/ui/PlayHeader';
import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Swords, ArrowLeft, User, Share2, Check, ExternalLink, Sparkles, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { fetchDuel } from '../lib/api';
import Avatar from '../components/ui/Avatar';
import TierLabel from '../components/tier/TierLabel';
import { useToast } from '../components/ui/Toast';
import { useUser } from '../context/UserContext';
import { timeAgo } from '../lib/utils/format';
import { copyToClipboard } from '../lib/export/share';

export default function DuelResultPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const { currentUser } = useUser();

  const [duel, setDuel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      const res = await fetchDuel(id);
      if (cancelled) return;
      if (res.success && res.data) {
        setDuel(res.data);
      } else {
        setError(res.error || t('common.error'));
      }
      setLoading(false);
    }
    if (id) load();
    return () => {
      cancelled = true;
    };
  }, [id, t]);

  const handleShare = async () => {
    try {
      const shareData = {
        title: `${duel?.challenger?.username} vs ${duel?.owner?.username} | ${duel?.template?.title}`,
        text: t('duel.tasteSummaryPublic', {
          score: duel?.similarity_score,
          a: duel?.challenger?.username,
          b: duel?.owner?.username,
        }),
        url: window.location.href,
      };
      if (navigator.share) {
        await navigator.share(shareData);
      } else if (await copyToClipboard(shareData.url)) {
        toast.success(t('common.copied'));
      } else {
        toast.error(t('shareExport.copyFailed'));
      }
    } catch (error) {
      if (error.name !== 'AbortError') toast.error(t('shareExport.copyFailed'));
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-highlight/15 text-highlight animate-pulse">
            <Swords size={24} />
          </div>
          <p className="text-sm font-medium text-muted animate-pulse">{t('duel.submitting')}</p>
        </div>
      </main>
    );
  }

  if (error || !duel) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 text-center">
        <h1 className="text-2xl font-black text-ink">{error || t('common.notFound')}</h1>
        <BackButton fallback="/"
          className="inline-flex items-center gap-2 rounded-xl bg-surface px-4 py-2 text-sm font-bold text-ink hover:bg-surface-glass"
        >
          <ArrowLeft size={16} />
          <span>{t('common.back')}</span>
        </BackButton>
      </main>
    );
  }

  const { challenger, owner, template, comparison } = duel;
  // ลิงก์ผลเทียบเปิดได้ทุกคน จึงใช้คำว่า "คุณ" เฉพาะกับคนที่อยู่ในผลเทียบนี้
  const nameFor = (person) => (currentUser?.id === person.id ? t('duel.you') : `@${person.username}`);
  const rival = currentUser?.id === challenger.id ? owner : currentUser?.id === owner.id ? challenger : null;
  const summary = rival
    ? t('duel.tasteSummary', { score: duel.similarity_score, name: rival.username })
    : t('duel.tasteSummaryPublic', { score: duel.similarity_score, a: challenger.username, b: owner.username });
  const sameTierItems = (comparison?.details || []).filter((d) => d.isMatch);
  const diffTierItems = (comparison?.details || []).filter((d) => !d.isMatch);

  return (
    <main className="duel-result-v2 min-h-screen font-sans text-ink">
      <div className="mx-auto max-w-4xl px-4 py-4 sm:py-6 flex flex-col gap-4 sm:gap-5">
        {/* Navigation Bar */}
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <BackButton fallback={`/template/${encodeURIComponent(template.id)}`}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-muted hover:text-ink transition-colors"
          >
            <ArrowLeft size={16} />
            <span>{t('common.back')}</span>
          </BackButton>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-2 rounded-full glass border border-line-soft px-3.5 py-1.5 text-xs font-bold text-ink-soft hover:text-ink hover:bg-surface transition-all active:scale-95 cursor-pointer shadow-xs"
          >
            <Share2 size={14} />
            <span>{t('common.share')}</span>
          </button>
        </div>

        <PlayHeader eyebrow={t('play.resultEyebrow')} title={t('play.resultTitle')} description={template.title} reveal />
        {/* Hero Card: Taste Match Overview */}
        <section className="duel-score duel-stage-v2 relative overflow-hidden p-5 text-center flex flex-col items-center gap-3">
          {/* Ambient Glow */}

          {/* Eyebrow */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-highlight/15 text-highlight border border-highlight/30 text-xs font-black uppercase tracking-widest shadow-2xs">
            <Sparkles size={13} />
            <span>{t('duel.resultEyebrow')}</span>
          </div>

          {/* Users VS Header */}
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-8 w-full max-w-lg">
            {/* Challenger A */}
            <Link
              to={`/profile/${encodeURIComponent(challenger.id)}`}
              className="flex flex-col items-center gap-2 group cursor-pointer hover:opacity-90 transition-opacity"
            >
              <div className="relative p-1 rounded-full ring-2 ring-brand/50 group-hover:ring-brand transition-all">
                <Avatar size="lg" name={challenger.username} src={challenger.avatar_url} />
              </div>
              <span className="text-sm sm:text-base font-bold text-ink group-hover:underline max-w-[120px] truncate">
                @{challenger.username}
              </span>
            </Link>

            {/* VS Badge */}
            <div className="flex flex-col items-center">
              <span className="text-xs font-black tracking-widest text-muted uppercase">VS</span>
              <div className="h-6 w-px bg-line-soft my-1" />
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-glass text-highlight border border-line-soft shadow-inner">
                <Swords size={16} />
              </div>
            </div>

            {/* Opponent B */}
            <Link
              to={`/profile/${encodeURIComponent(owner.id)}`}
              className="flex flex-col items-center gap-2 group cursor-pointer hover:opacity-90 transition-opacity"
            >
              <div className="relative p-1 rounded-full ring-2 ring-highlight/50 group-hover:ring-highlight transition-all">
                <Avatar size="lg" name={owner.username} src={owner.avatar_url} />
              </div>
              <span className="text-sm sm:text-base font-bold text-ink group-hover:underline max-w-[120px] truncate">
                @{owner.username}
              </span>
            </Link>
          </div>

          {/* Big Score Display */}
          <div className="flex flex-col items-center gap-2 mt-2">
            <div className="text-5xl sm:text-7xl font-black text-ink tracking-tight flex items-baseline justify-center gap-1">
              <span>{duel.similarity_score}</span>
              <span className="text-2xl sm:text-3xl text-highlight font-bold">%</span>
            </div>
            <p className="text-sm sm:text-base font-semibold text-ink-soft max-w-md">
              {summary}
            </p>
            <p className="text-xs text-muted">
              {t('duel.duelTime', { time: timeAgo(duel.created_at) })}
            </p>
          </div>

          {/* Dual Stat Metrics: Owner Match vs Community Match */}
          {comparison?.total_items > 0 && <p className="border-t border-line-soft px-3 pt-3 text-xs font-bold text-ink-soft">
            {comparison.matched_items} / {comparison.total_items} {t('duel.sameTier')}
          </p>}
          <div className="w-full max-w-sm">
            <div className="duel-community-stat flex flex-col items-center text-center">
              <span className="text-xs font-bold text-muted uppercase tracking-wider mb-1 flex items-center gap-1.5">
                <Users size={14} className="text-brand-accent" />
                <span>{t('duel.communityMatch')}</span>
              </span>
              {duel.community_similarity_score !== null ? (
                <>
                  <span className="text-2xl sm:text-3xl font-black text-brand-accent">
                    {duel.community_similarity_score}%
                  </span>
                  <span className="text-xs text-muted mt-1">
                    {t('duel.communitySamples', { count: duel.community_sample_count })}
                  </span>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center my-auto py-1">
                  <span className="text-xs text-muted italic">
                    {t('duel.notEnoughCommunity')}
                  </span>
                  <span className="text-[11px] text-muted/70 mt-0.5">
                    ({duel.community_sample_count} / 3 samples)
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Action Links */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to={`/template/${encodeURIComponent(template.id)}`}
              className="inline-flex items-center gap-2 rounded-xl bg-surface-glass border border-line-soft px-4 py-2 text-xs sm:text-sm font-bold text-ink hover:bg-surface transition-all active:scale-95"
            >
              <span>{t('duel.backToTemplate')}</span>
            </Link>
            <Link
              to={`/profile/${encodeURIComponent(challenger.id)}`}
              className="inline-flex items-center gap-2 rounded-xl bg-brand text-canvas px-4 py-2 text-xs sm:text-sm font-bold hover:bg-brand-accent transition-all active:scale-95"
            >
              <User size={15} />
              <span>{t('duel.goToProfile')}</span>
            </Link>
          </div>
        </section>

        {/* Template Context Banner */}
        <section className="duel-template-strip flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 py-3">
          <div className="min-w-0 w-full sm:flex-1">
            <span className="text-xs font-bold text-muted uppercase tracking-wider">
              {t('template.title')}
            </span>
            <h2 className="text-lg font-bold text-ink [overflow-wrap:anywhere]">{template.title}</h2>
          </div>
          <Link
            to={`/template/${encodeURIComponent(template.id)}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-highlight hover:underline shrink-0"
          >
            <span>{t('template.viewDetails')}</span>
            <ExternalLink size={13} />
          </Link>
        </section>

        {/* Item-by-Item Breakdown */}
        {comparison?.details && comparison.details.length > 0 && (
          <section className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg sm:text-xl font-bold text-ink">
                {t('duel.breakdown')}
              </h3>
              <div className="flex items-center gap-3 text-xs text-muted font-medium">
                <span className="flex items-center gap-1">
                  <Check size={14} className="text-emerald-500" />
                  {sameTierItems.length} {t('duel.sameTier')}
                </span>
                <span>·</span>
                <span>{diffTierItems.length} {t('duel.diffTier')}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {comparison.details.map((item) => (
                <div
                  key={item.itemId}
                  className={`duel-breakdown-row flex flex-wrap items-center justify-between gap-3 p-3.5 transition-colors ${
                    item.isMatch
                      ? 'bg-emerald-500/5'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.itemName}
                        className="h-10 w-10 shrink-0 rounded-xl object-cover border border-line-soft"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface border border-line-soft text-xs font-bold text-muted">
                        {item.itemName.slice(0, 2)}
                      </div>
                    )}
                    <span className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">
                      {item.itemName}
                    </span>
                  </div>

                  <div className="flex max-w-full flex-wrap items-center gap-2">
                    {/* Challenger A Placement */}
                    <div className="flex flex-col items-center">
                      <span title={challenger.username} className="max-w-32 break-words text-[11px] font-bold text-muted">{nameFor(challenger)}</span>
                      {item.tierA ? (
                        <TierLabel label={item.tierA} color={item.tierColorA} className="text-xs px-2 py-0.5 rounded-md" />
                      ) : (
                        <span className="text-xs text-muted">-</span>
                      )}
                    </div>

                    <span className="text-xs text-muted">vs</span>

                    {/* Owner B Placement */}
                    <div className="flex flex-col items-center">
                      <span title={owner.username} className="max-w-32 break-words text-[11px] font-bold text-muted">{nameFor(owner)}</span>
                      {item.tierB ? (
                        <TierLabel label={item.tierB} color={item.tierColorB} className="text-xs px-2 py-0.5 rounded-md" />
                      ) : (
                        <span className="text-xs text-muted">-</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
