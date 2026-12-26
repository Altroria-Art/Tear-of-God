// หน้าที่: หน้าจัดอันดับจากหัวข้อที่มีอยู่
import BackButton from '../components/ui/BackButton';
import { ArrowLeft as BackArrow } from 'lucide-react';
import TierLoader from '../components/ui/TierLoader';
import DropZone from '../components/tier/DropZone';
import { getInsertIndexFromZone, groupEditorItems } from '../lib/editor/editorBoard';
import { resolveTierColor } from '../lib/editor/tiers';
import EditorItem from '../components/tier/EditorItem';
import AssignTierModal from '../components/tier/AssignTierModal';
import EditorToolbar from '../components/tier/EditorToolbar';
import { loginPath } from '../lib/utils/navigation';
import { CAMPUS_HASHTAG_SUGGESTIONS as STANDARD_HASHTAGS } from '../lib/utils/hashtags';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Shuffle, ArrowDownAZ, Hash, Swords, Clock } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { useToast } from '../components/ui/Toast';
import { fetchTemplate, fetchRanking, createRanking, submitDuel } from '../lib/api';
import useStartDuel, { duelRankPath } from '../lib/community/useStartDuel';
import { markLastPublished } from '../lib/refresh/lastPublished';
import useDragAutoScroll from '../lib/editor/useDragAutoScroll';
import TierLabel from '../components/tier/TierLabel';
import { useTranslation } from 'react-i18next';
import { formatRemainingCooldown } from '../lib/utils/format';
import useCooldown from '../lib/editor/useCooldown';

const DEFAULT_TIERS = [
  { id: 't1', label: 'S', color: '#f87171' },
  { id: 't2', label: 'A', color: '#fdba74' },
  { id: 't3', label: 'B', color: '#fcd34d' },
  { id: 't4', label: 'C', color: '#4ade80' },
  { id: 't5', label: 'D', color: '#60a5fa' },
];


const RankTierList = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { currentUser } = useUser();
  const currentUserId = currentUser?.id;
  const { t } = useTranslation();
  const { beginDrag, endDrag } = useDragAutoScroll();
  const [searchParams] = useSearchParams();
  const templateId = searchParams.get('template');
  const isDuel = searchParams.get('mode') === 'duel' || searchParams.get('duel') === '1';
  const opponentRankingId = isDuel ? searchParams.get('with') : null; // โพสต์ของคนที่จะเทียบด้วย
  const [opponent, setOpponent] = useState(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tiers, setTiers] = useState(DEFAULT_TIERS);
  const [items, setItems] = useState([]);
  const [loadedKey, setLoadedKey] = useState(null);
  const [templateError, setTemplateError] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const draftKey = 'tog-rank-draft:' + (currentUser?.id || 'guest') + ':' + templateId;
  const guestDraftKey = 'tog-rank-draft:guest:' + templateId;
  const resumeDraftKey = 'tog-rank-resume:' + templateId;
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(!!templateId);
  const [isSaving, setIsSaving] = useState(false);
  const savePendingRef = useRef(false);
  const publishedRef = useRef(false); // โพสต์แล้ว ห้ามเขียนร่างกลับตอนออกจากหน้า
  const [cooldown, setTemplateCooldown] = useState(null);
  const templateCooldown = useCooldown(cooldown);
  const compareWithExisting = useStartDuel({
    templateId,
    opponentRankingId,
    onRankingRequired: () => toast.warning(t('duel.noExistingRanking')),
  });



  // 📍 Hashtags
  const [selectedHashtags, setSelectedHashtags] = useState([]);
  const [suggestedTags, setSuggestedTags] = useState(STANDARD_HASHTAGS);
  const [tagInput, setTagInput] = useState('');

  useEffect(() => {
    if (!templateId) { navigate('/discover', { replace: true }); return; }
    let cancelled = false;
    setLoadedKey(null);
    setIsLoadingTemplate(true);
    setTemplateError('');
    async function load() {
      const { data, error } = await fetchTemplate(templateId, { light: true });
      if (cancelled) return;
      if (!data) { setTemplateError(error || t('errors.templateFetchFailed')); setIsLoadingTemplate(false); return; }
      setTemplateCooldown(data.cooldown || null);
      const creator = data.profile || data.creator || (data.creator_id ? { id: data.creator_id, username: t('common.unknownUser') } : null);
      if (!opponentRankingId) setOpponent(creator);
      if (isDuel && !opponentRankingId && currentUserId && (data.creator_id === currentUserId || data.profile?.id === currentUserId)) {
        toast.warning(t('duel.warnSelfDuel'));
        navigate(`/template/${encodeURIComponent(templateId)}`, { replace: true });
        return;
      }
      const definitions = data.tiers?.length ? data.tiers.map((tier, index) => ({ ...tier, id: 'tier-' + index })) : DEFAULT_TIERS;
      const pool = (data.template_items || []).map((ti, index) => ({ id: 'item-' + index, item_id: ti.item_id || ti.item?.name, content: ti.item?.name || ti.item_id, image_url: ti.item?.image_url || null, tierId: null }));
      const signature = JSON.stringify([definitions, pool.map(item => item.item_id)]);
      const inherited = [...new Set((data.hashtags || '').split(',').map(tag => tag.trim()).filter(Boolean).map(tag => tag.startsWith('#') ? tag : '#' + tag))];
      let saved = null;
      try {
        const resumeGuest = currentUserId && sessionStorage.getItem(resumeDraftKey) === 'guest';
        saved = JSON.parse((resumeGuest && localStorage.getItem(guestDraftKey)) || localStorage.getItem(draftKey) || localStorage.getItem(guestDraftKey) || 'null');
        const ids = new Set(pool.map(item => item.id));
        if (saved?.signature !== signature || !Array.isArray(saved.items) || saved.items.length !== pool.length || new Set(saved.items.map(item => item.id)).size !== pool.length || saved.items.some(item => !ids.has(item.id))) saved = null;
      } catch { saved = null; }
      setTiers(definitions);
      const byId = new Map(pool.map(item => [item.id, item]));
      setItems(saved ? saved.items.map(item => ({ ...byId.get(item.id), tierId: definitions.some(tier => tier.id === item.tierId) ? item.tierId : null })) : pool);
      setTitle(typeof saved?.title === 'string' ? saved.title : data.title);
      setDescription(typeof saved?.description === 'string' ? saved.description : data.description || '');
      setSelectedHashtags(Array.isArray(saved?.hashtags) && saved.hashtags.every(tag => typeof tag === 'string') ? saved.hashtags : inherited);
      setSuggestedTags([...new Set([...inherited, ...STANDARD_HASHTAGS])]);
      setLoadedKey({ key: draftKey, signature });
      setDraftStatus(saved ? 'editor.draftRestored' : '');
      setIsLoadingTemplate(false);
    }
    load();
    return () => { cancelled = true; };
  }, [templateId, draftKey, guestDraftKey, resumeDraftKey, navigate, t, currentUserId, isDuel, opponentRankingId, toast]);

  useEffect(() => {
    if (!opponentRankingId) return;
    let cancelled = false;
    fetchRanking(opponentRankingId).then(({ data }) => { if (!cancelled) setOpponent(data?.profile || null); });
    return () => { cancelled = true; };
  }, [opponentRankingId]);

  useEffect(() => {
    if (loadedKey?.key !== draftKey) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ signature: loadedKey.signature, title, description, items, hashtags: selectedHashtags }));
      if (currentUserId) sessionStorage.removeItem(resumeDraftKey);
    }
    catch { setDraftStatus('editor.draftUnavailable'); }
  }, [loadedKey, draftKey, title, description, items, selectedHashtags, currentUserId, resumeDraftKey]);

  useEffect(() => {
    const flushDraft = () => {
      if (publishedRef.current) return;
      try {
        const sig = loadedKey?.signature || '';
        localStorage.setItem(guestDraftKey, JSON.stringify({ signature: sig, title, description, items, hashtags: selectedHashtags }));
        if (currentUserId) {
          localStorage.setItem(draftKey, JSON.stringify({ signature: sig, title, description, items, hashtags: selectedHashtags }));
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('beforeunload', flushDraft);
    return () => {
      window.removeEventListener('beforeunload', flushDraft);
      flushDraft();
    };
  }, [loadedKey, guestDraftKey, draftKey, currentUserId, title, description, items, selectedHashtags]);

  const [selectedItemForModal, setSelectedItemForModal] = useState(null);

  const handleItemClick = (item) => {
    setSelectedItemForModal(item);
  };

  const handleAssignTier = (tierId) => {
    if (selectedItemForModal) {
      setItems(items.map(item =>
        item.id === selectedItemForModal.id ? { ...item, tierId } : item
      ));
      setSelectedItemForModal(null);
    }
  };

  const handleDragStart = (e, itemId) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('itemId', itemId);
    beginDrag(); // 📍 auto-scroll ขอบจอระหว่างลาก (src/lib/editor/useDragAutoScroll.js)
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  // 📍 [ใหม่]: ย้าย item ไป tier ปลายทางโดย "แทรก" ที่ลำดับ insertIndex ภายใน tier นั้น
  // (order ใน tier = ลำดับการเรียงใน array — เดินเก็บทีละตัวแล้วแทรก dragged ตรงจุดที่ต้องการ)
  // พอร์ตจากหน้า Create (src/pages/Create.jsx) เพื่อให้หน้าใช้ template สลับหน้า/หลังได้
  const repositionItem = (list, draggedId, targetTierId, insertIndex) => {
    const fromIndex = list.findIndex(i => i.id === draggedId);
    if (fromIndex === -1) return list;
    const dragged = { ...list[fromIndex], tierId: targetTierId };
    const remaining = list.filter((_, idx) => idx !== fromIndex);

    const sameTier = (i) => (i.tierId ?? null) === (targetTierId ?? null);
    const clamped = Math.max(0, Math.min(insertIndex, remaining.filter(sameTier).length));

    const result = [];
    let seen = 0;
    let placed = false;
    for (const it of remaining) {
      if (!placed && sameTier(it) && seen === clamped) {
        result.push(dragged);
        placed = true;
      }
      if (sameTier(it)) seen++;
      result.push(it);
    }
    if (!placed) result.push(dragged); // กรณีแทรกท้ายสุดของ tier
    return result;
  };

  // 📍 [ใหม่]: แปลงตำแหน่งเมาส์เป็นลำดับการแทรก — เทียบกับกึ่งกลางการ์ดแต่ละใบ (ไม่รวมใบที่กำลังลาก)
  const handleDrop = (e, targetTierId) => {
    e.preventDefault();
    const draggedItemId = e.dataTransfer.getData('itemId');
    if (!draggedItemId) return;
    const insertIndex = getInsertIndexFromZone(e.currentTarget, e.clientX, e.clientY, draggedItemId);
    endDrag();
    setItems(prev => repositionItem(prev, draggedItemId, targetTierId, insertIndex));
  };

  // 📍 [ใหม่]: ปุ่ม ◀ ▶ — สลับตำแหน่งกับเพื่อนบ้านใน tier เดียวกัน
  const shiftItem = (itemId, direction) => {
    setItems(prev => {
      const item = prev.find(i => i.id === itemId);
      if (!item) return prev;
      const mates = prev.filter(i => (i.tierId ?? null) === (item.tierId ?? null));
      const pos = mates.findIndex(i => i.id === itemId);
      const targetPos = pos + direction;
      if (targetPos < 0 || targetPos >= mates.length) return prev;
      return repositionItem(prev, itemId, item.tierId, targetPos);
    });
  };

  const handleShuffle = () => {
    const shuffled = [...items].sort(() => Math.random() - 0.5);
    setItems(shuffled);
  };

  const handleSortAZ = () => {
    const sorted = [...items].sort((a, b) => a.content.localeCompare(b.content));
    setItems(sorted);
  };

  // 📍 Hashtags
  const toggleHashtag = (tag) => {
    setSelectedHashtags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  const handleTagInputKeyDown = (e) => {
    if (e.key === 'Enter' && tagInput.trim()) {
      e.preventDefault();
      const formatted = tagInput.startsWith('#') ? tagInput.trim() : `#${tagInput.trim()}`;
      if (!suggestedTags.includes(formatted)) setSuggestedTags([formatted, ...suggestedTags]);
      if (!selectedHashtags.includes(formatted)) setSelectedHashtags([...selectedHashtags, formatted]);
      setTagInput('');
    }
  };

  const handleSaveRanking = async () => {
    if (isSaving || savePendingRef.current || isLoadingTemplate || templateError) return;
    if (!items.length) return toast.warning(t('create.errAddItem'));
    if (!title.trim()) return toast.warning(t('rank.warnTitle'));
    if (selectedHashtags.length === 0) return toast.warning(t('rank.warnHashtag'));

    // 📍 [ใหม่]: ห้าม publish ถ้ายังมีไอเทมค้างใน Unranked Pool — เดิมไอเทมที่ยังไม่จัด
    // tier จะโดน drop เงียบๆ ไม่ถูกบันทึกลง ranking_items (ดู docs/plans/tier-list-empty-tier-and-publish-validation-plan.md)
    const unrankedItems = items.filter(item => item.tierId === null);
    if (unrankedItems.length > 0) {
      const names = unrankedItems.slice(0, 3).map(i => i.content).join(', ');
      const more = unrankedItems.length > 3 ? t('rank.errUnrankedItemsMore', { n: unrankedItems.length - 3 }) : '';
      return toast.warning(t('rank.errUnrankedItems', { count: unrankedItems.length, names, more }));
    }

    if (!currentUser) {
      // Flush before leaving and prefer this guest draft over an older account draft on return.
      try {
        const sig = loadedKey?.signature || '';
        localStorage.setItem(guestDraftKey, JSON.stringify({ signature: sig, title, description, items, hashtags: selectedHashtags }));
        sessionStorage.setItem(resumeDraftKey, 'guest');
      } catch {
        toast.warning(t('editor.draftUnavailable'));
        return;
      }
      toast.warning(t('rank.warnLoginSave'));
      navigate(loginPath(isDuel ? duelRankPath(templateId, opponentRankingId) : `/rank?template=${encodeURIComponent(templateId)}`));
      return;
    }
    if (templateCooldown?.active) {
      toast.warning(t('cooldown.activeWarning', { time: formatRemainingCooldown(templateCooldown.remainingSeconds, t) }));
      return;
    }

    savePendingRef.current = true;
    setIsSaving(true);
    const rankingData = {
      payload: {
        title,
        description,
        hashtags: selectedHashtags.join(','),
        user_id: currentUser.id,
        username: currentUser.username,
        avatar_url: currentUser.avatar_url,
        template_id: templateId || null
      },
      items: items.filter(item => item.tierId !== null).map((item, index) => {
        const tierObj = tiers.find(t => t.id === item.tierId);
        return { item_id: item.item_id || item.content, tier: tierObj ? tierObj.label : (tiers[0]?.label || 'S'), position: index };
      })
    };

    if (isDuel) {
      const res = await submitDuel({
        template_id: templateId,
        opponent_ranking_id: opponentRankingId || undefined,
        items: rankingData.items,
        title,
        description,
      });
      savePendingRef.current = false;
      setIsSaving(false);

      if (!res.success) {
        if (res.code === 'TEMPLATE_COOLDOWN_ACTIVE') {
          const timeStr = formatRemainingCooldown(res.remaining_seconds, t);
          toast.error(t('errors.templateCooldownActive', { time: timeStr }));
          setTemplateCooldown({
            active: true,
            cooldownUntil: res.next_available_at,
            remainingSeconds: res.remaining_seconds,
          });
        } else {
          toast.error(res.error || t('common.error'));
        }
      } else {
        publishedRef.current = true;
        try { localStorage.removeItem(draftKey); localStorage.removeItem(guestDraftKey); } catch { /* Storage may be disabled. */ }
        toast.success(t('duel.duelResult'));
        navigate(`/duel/${encodeURIComponent(res.data.id)}`);
      }
      return;
    }

    const res = await createRanking(rankingData);
    savePendingRef.current = false;
    setIsSaving(false);

    if (res.error) {
      if (res.code === 'TEMPLATE_COOLDOWN_ACTIVE') {
        const timeStr = formatRemainingCooldown(res.remaining_seconds, t);
        toast.error(t('errors.templateCooldownActive', { time: timeStr }));
        setTemplateCooldown({
          active: true,
          cooldownUntil: res.next_available_at,
          remainingSeconds: res.remaining_seconds,
        });
      } else {
        toast.error(t('rank.error', { msg: res.error }));
      }
    } else {
      const data = res.data;
      // 📍 จำโพสต์ที่เพิ่ง publish ไว้ ให้ Home Feed ดันขึ้นการ์ดแรก (transient — รีหน้าแล้วหาย)
      publishedRef.current = true;
      try { localStorage.removeItem(draftKey); localStorage.removeItem(guestDraftKey); } catch { /* Storage may be disabled. */ }
      markLastPublished(data?.id, currentUser.id);
      navigate(data?.id ? `/post/${encodeURIComponent(data.id)}` : '/', { state: { justPublished: true } });
    }
  };

  const itemGroups = useMemo(() => groupEditorItems(items, tiers), [items, tiers]);
  const renderCard = item => {
    const { position, count } = itemGroups.positionById.get(item.id);
    return <EditorItem key={item.id} item={item} position={position} count={count} onMove={() => handleItemClick(item)} onShift={direction => shiftItem(item.id, direction)} onDragStart={e => handleDragStart(e, item.id)} onDragEnd={endDrag} />;
  };

  return (
    <main className="rank-page min-h-screen font-sans text-ink flex flex-col">
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-5 pb-28 sm:pt-5 sm:pb-32 flex-1 flex flex-col gap-3">
<BackButton fallback={templateId ? `/template/${encodeURIComponent(templateId)}` : "/discover/templates"} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-soft bg-surface px-3 text-sm text-ink-soft hover:text-ink mb-3"><BackArrow size={16} /><span>{t('common.back')}</span></BackButton>
        <header className="rank-intro">
          <h1 className="text-xl sm:text-2xl font-black">{t(isDuel ? 'play.duelTitle' : 'play.rankTitle')}</h1>
          <p className="mt-1 text-sm text-ink-soft">{t('play.rankDescription')}</p>
          <p className="mt-1 text-xs text-muted md:hidden">{t('editor.touchDragHint')}</p>
          {!currentUser && <p className="mt-1 text-xs text-muted">{t('rank.guestHint')}</p>}
        </header>
        {templateCooldown?.active && (
          <div className="flex items-center gap-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 sm:p-5 shadow-sm">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-status-warning">
              <Clock size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-ink">
                {t('cooldown.activeNotice', { time: formatRemainingCooldown(templateCooldown.remainingSeconds, t) })}
              </h2>
              <p className="text-xs sm:text-sm text-ink-soft">
                {t(isDuel ? 'duel.useExistingHint' : 'cooldown.activeBanner', { time: formatRemainingCooldown(templateCooldown.remainingSeconds, t) })}
              </p>
              {isDuel && (
                <button type="button" onClick={compareWithExisting} className="play-button mt-3">{t('duel.useExisting')}</button>
              )}
            </div>
          </div>
        )}

        {isDuel && (
          <div className="flex items-center gap-3.5 rounded-2xl bg-highlight/10 border border-highlight/30 p-4 sm:p-5 shadow-sm">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-highlight/20 text-highlight">
              <Swords size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-ink">
                {opponent?.username ? t('duel.duelWith', { name: opponent.username }) : t('duel.duelMode')}
              </h2>
              <p className="text-xs sm:text-sm text-muted truncate">
                {opponent?.username && t('duel.duelModeSubtitle', { name: opponent.username })}
              </p>
            </div>
          </div>
        )}

        {/* Top Info Card: Title, Description & Hashtags */}
        <div className="bg-surface rounded-2xl p-3 sm:p-4 flex flex-col gap-1 border border-line-soft">
          {/* Title & Share */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <textarea
              rows={1}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('rank.titlePh')}
              aria-label={t('rank.titlePh')}
              className="rank-title-input flex-1 text-2xl sm:text-[28px] font-black text-ink bg-transparent border-none outline-none w-full focus:ring-1 focus:ring-brand rounded px-1 -mx-1 resize-none"
            />
          </div>

          {/* Draft status & error */}
          {draftStatus && (
            <div className="pt-1 flex items-center gap-1.5 text-[11px] font-medium text-muted">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span>{t(draftStatus)}</span>
            </div>
          )}
          {templateError && <p role="alert" className="text-xs font-bold text-status-error">{templateError}</p>}
        </div>

        <div className="rank-workspace flex flex-col gap-4">

        <div className="rank-side">
        {/* Unranked Pool */}
        <div className="rank-pool bg-surface-glass rounded-xl p-3 sm:p-4 border border-line order-1 md:order-3">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-[15px] sm:text-[17px] font-bold text-ink truncate">{t('rank.unrankedPool')} {itemGroups.unranked.length > 0 && <span className="text-muted font-medium ml-1 text-[13px] sm:text-[15px]">{itemGroups.unranked.length}</span>}</h2>
            </div>

            {/* Mobile Action Bar */}
            <div className="flex md:hidden gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleShuffle}
                aria-label={t('rank.shuffleItems')}
                title={t('rank.shuffleItems')}
                className="flex min-w-[44px] min-h-[44px] items-center justify-center gap-1 bg-surface hover:bg-surface-glass text-ink-soft text-[11px] font-bold py-1.5 px-2 rounded-md border border-line-soft transition-colors shadow-sm"
              >
                <Shuffle size={14} />
              </button>
              <button
                type="button"
                onClick={handleSortAZ}
                aria-label={t('rank.sortAZ')}
                title={t('rank.sortAZ')}
                className="flex min-w-[44px] min-h-[44px] items-center justify-center gap-1 bg-surface hover:bg-surface-glass text-ink-soft text-[11px] font-bold py-1.5 px-2 rounded-md border border-line-soft transition-colors shadow-sm"
              >
                <ArrowDownAZ size={14} />
              </button>
            </div>
          </div>

          <div className="relative">
            <DropZone className="rank-pool-grid min-h-[96px] grid grid-rows-1 grid-flow-col auto-cols-max gap-3 overflow-x-auto snap-x hide-scrollbar pb-3 md:flex md:flex-wrap md:auto-cols-auto md:grid-rows-none"
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, null)}
            >
              {itemGroups.unranked.length === 0 ? (
                <span className="text-muted text-sm italic py-4 pointer-events-none col-span-full">
                  {t('rank.allRanked')}
                </span>
              ) : (
                itemGroups.unranked.map(renderCard)
              )}
            </DropZone>
          </div>
        </div>

        {/* Desktop Action Bar */}
        <div className="rank-controls hidden md:flex bg-surface-glass rounded-xl p-4 flex-row justify-end items-center gap-4 order-2">
          <div className="flex gap-3 w-auto">
            <button
              onClick={handleShuffle}
              className="flex-none flex items-center justify-center whitespace-nowrap gap-2 bg-surface hover:bg-surface-glass text-ink-soft text-sm font-semibold py-2.5 px-4 rounded-md transition-colors"
            >
              <Shuffle size={16} /> {t('rank.shuffleItems')}
            </button>
            <button
              onClick={handleSortAZ}
              className="flex-none flex items-center justify-center gap-2 bg-surface hover:bg-surface-glass text-ink-soft text-sm font-semibold py-2.5 px-4 rounded-md transition-colors"
            >
              <ArrowDownAZ size={16} /> {t('rank.sortAZ')}
            </button>
          </div>
        </div>

        </div>
        {/* Tier List Canvas */}
        <div className="rank-board bg-surface-glass rounded-xl overflow-hidden flex flex-col order-3 md:order-1">
{/* Tier List Canvas */}

          {isLoadingTemplate ? (
            <TierLoader />
          ) : (
            tiers.map((tier, index) => (
              <div
                key={tier.id}
                className={`flex min-h-[90px] bg-tag ${index !== tiers.length - 1 ? 'border-b border-line-soft' : ''}`}
              >
                <TierLabel
                  label={tier.label}
                  color={tier.color}
                  className={`w-14 sm:w-20 font-bold border-r border-line-soft px-2 ${tier.label.length > 2 ? 'text-sm' : 'text-xl'}`}
                />

                <DropZone topTier={index === 0} tierColor={resolveTierColor(tier.color, tier.label)} className="min-w-0 flex-1 p-2 sm:p-3 flex flex-wrap gap-2 items-center"
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDrop(e, tier.id)}
                >
                  {(itemGroups.byTier.get(tier.id) || []).map(renderCard)}</DropZone>
              </div>
            ))
          )}
        </div>


        </div>

        {/* รายละเอียดและแท็กอยู่ใต้กระดาน ให้จอแรกบนมือถือเห็นรายการที่ต้องจัดก่อน */}
        <div className="bg-surface rounded-2xl p-3 sm:p-4 border border-line-soft">
          <section className="editor-metadata">
          <h2 className="min-h-11 py-2 font-bold text-sm text-ink-soft">{t('editor.details')} · {selectedHashtags.length} {t('common.tags')}</h2>
          <div>
            <textarea
              aria-label={t('rank.description')}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('rank.descriptionPh')}
              rows={2}
              className="w-full bg-surface-glass/80 border border-line-soft rounded-xl p-3 text-sm text-ink outline-none focus:ring-1 focus:ring-brand resize-none placeholder-muted transition-all"
            />
          </div>

          {/* Hashtags Section (always open and clean, no accordion) */}
          <div className="pt-2 border-t border-line-soft/60 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-xs font-bold text-ink-soft uppercase tracking-wider">
                <Hash size={13} className="text-highlight" />
                <span>{t('rank.searchAddHashtags')}</span>
              </label>
              {selectedHashtags.length > 0 && (
                <span className="text-[11px] font-medium text-muted">
                  {selectedHashtags.length} {t('common.tags')}
                </span>
              )}
            </div>

            {/* Selected Hashtags + Tag Input in unified capsule */}
            <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-surface-glass/80 border border-line-soft focus-within:ring-1 focus-within:ring-brand transition-all">
              {selectedHashtags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-highlight/15 text-highlight border border-highlight/30 text-xs font-bold rounded-lg shadow-xs"
                >
                  {tag.startsWith('#') ? tag : `#${tag}`}
                  <button
                    type="button"
                    onClick={() => toggleHashtag(tag)}
                    className="hover:text-status-error ml-0.5 font-bold transition-colors cursor-pointer text-sm leading-none"
                    aria-label={t('rank.removeTag', { tag })}
                  >
                    ×
                  </button>
                </span>
              ))}

              <input
                aria-label={t('rank.searchAddHashtags')}
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleTagInputKeyDown}
                placeholder={selectedHashtags.length === 0 ? t('rank.addTagsPh') : t('rank.addMoreTagsPh')}
                className="flex-1 min-w-[140px] bg-transparent border-none px-2 py-1 text-xs text-ink outline-none placeholder-muted"
              />
            </div>

            {/* Suggested Tags */}
            {suggestedTags.filter((t) => !selectedHashtags.includes(t)).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-semibold text-muted mr-1">
                  {t('rank.suggestedTags')}
                </span>
                {suggestedTags
                  .filter((t) => !selectedHashtags.includes(t))
                  .slice(0, 8)
                  .map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleHashtag(tag)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border border-line-soft/80 bg-surface-glass text-ink-soft hover:bg-surface hover:text-brand hover:border-brand/30 active:scale-95 cursor-pointer"
                    >
                      + {tag.startsWith('#') ? tag : `#${tag}`}
                    </button>
                  ))}
              </div>
            )}
          </div>

          </section>
        </div>

        {/* Footer */}
        <footer className="mt-6 pt-6 border-t border-line-soft flex flex-col md:flex-row justify-between items-center gap-3 text-xs text-muted">
          <p>{t('rank.footerTagline')}</p>
        </footer>

      </div>

      <AssignTierModal item={selectedItemForModal} tiers={tiers} onClose={() => setSelectedItemForModal(null)} onAssign={handleAssignTier} />
      <EditorToolbar
        ranked={items.filter(i => i.tierId !== null).length}
        total={items.length}
        onSave={handleSaveRanking}
        saving={isSaving}
        disabled={isLoadingTemplate || !!templateError || templateCooldown?.active}
        label={isDuel ? t('duel.submitDuel') : undefined}
        icon={isDuel ? Swords : undefined}
      />
    </main>
  );
};

export default RankTierList;



















