// หน้าที่: หน้าสร้างหัวข้อใหม่พร้อมอันดับแรก
import BackButton from '../components/ui/BackButton';
import { ArrowLeft as BackArrow } from 'lucide-react';
import TearMascot from '../components/ui/TearMascot';
import DropZone from '../components/tier/DropZone';
import PlayHeader from '../components/ui/PlayHeader';
import { getInsertIndexFromZone, groupEditorItems, normalizeCreateDraft } from '../lib/editor/editorBoard';
import { resolveTierColor } from '../lib/editor/tiers';
import { findDuplicateNames, prepareCreateItems, removeDuplicateCreateItems } from '../lib/editor/createItems';
import EditorItem from '../components/tier/EditorItem';
import AssignTierModal from '../components/tier/AssignTierModal';
import EditorToolbar from '../components/tier/EditorToolbar';
import { loginPath } from '../lib/utils/navigation';
import { CAMPUS_HASHTAG_SUGGESTIONS as DEFAULT_HASHTAGS } from '../lib/utils/hashtags';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Settings, X, ChevronLeft, Zap, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { createRanking } from '../lib/api';
import { markLastPublished } from '../lib/refresh/lastPublished';
import useDragAutoScroll from '../lib/editor/useDragAutoScroll';
import { useToast } from '../components/ui/Toast';
import TierLabel from '../components/tier/TierLabel';
import Modal from '../components/ui/Modal';
import { useTranslation, Trans } from 'react-i18next';

const DEFAULT_TIERS = [
  { id: 't1', label: 'S', color: '#f87171' },
  { id: 't2', label: 'A', color: '#fdba74' },
  { id: 't3', label: 'B', color: '#fcd34d' },
  { id: 't4', label: 'C', color: '#4ade80' },
  { id: 't5', label: 'D', color: '#60a5fa' },
];

// 📍 [ใหม่]: Autosave draft — เก็บงานที่พิมพ์/จัดค้างไว้ใน localStorage เพื่อกู้คืนหลังรีเฟรช
const DRAFT_KEY = 'tog-create-draft';
const DRAFT_VERSION = 1;

function loadDraft() {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (!draft || draft.version !== DRAFT_VERSION) return null;
    return normalizeCreateDraft(draft, DEFAULT_TIERS);
  } catch {
    return null; // JSON พัง / storage ถูกปิด — เริ่มใหม่แบบไม่มี draft
  }
}

function saveDraft(draft) {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // storage เต็มหรือโหมด private — ไม่ autosave ก็ยังใช้หน้าได้ปกติ
  }
}

function clearDraft() {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // เช่นเดียวกัน — ข้ามได้
  }
}

const CreateTierList = () => {
  const navigate = useNavigate();
  const { currentUser } = useUser();
  const toast = useToast();
  const { t } = useTranslation();
  const { beginDrag, endDrag } = useDragAutoScroll();

  // 📍 [ใหม่]: อ่าน draft ครั้งเดียวตอน mount แล้วเอามาเป็นค่า initial ของทุก state
  const [draft] = useState(loadDraft);

  const firstBatchSeen = useRef(Boolean(draft?.items?.length));
  const [firstItemsArrived, setFirstItemsArrived] = useState(false);
  const [quickAddText, setQuickAddText] = useState('');

  const [title, setTitle] = useState(draft?.title ?? '');
  const [description, setDescription] = useState(draft?.description ?? '');
  const [isPublishing, setIsPublishing] = useState(false);
  const publishPendingRef = useRef(false);
  const titleInputRef = useRef(null);
  const hashtagInputRef = useRef(null);
  const quickAddRef = useRef(null);
  const tierBoardRef = useRef(null);

  // ลำดับ item ใน array = ลำดับการแสดงผลภายใน tier → restore แล้วตำแหน่งเดิมทุกชิ้น
  const [items, setItems] = useState(
    Array.isArray(draft?.items)
      ? draft.items.filter(i => i && typeof i.content === 'string' && i.id != null)
      : []
  );
  const [tiers, setTiers] = useState(
    Array.isArray(draft?.tiers) && draft.tiers.length > 0 ? draft.tiers : DEFAULT_TIERS
  );

  const [activeSettingsTier, setActiveSettingsTier] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // 📍 สีที่ยังไม่กด Save — preview เท่านั้น, ยืนยันที่ปุ่ม Save ถึงจะ commit
  const [pendingColor, setPendingColor] = useState(null);
  const closeSettings = () => {
    setActiveSettingsTier(null);
    setPendingColor(null);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeSettings();
        setSelectedItem(null);
      }
    };
    if (activeSettingsTier || selectedItem) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [activeSettingsTier, selectedItem]);

  // 📍 ระบบ Hashtag (มาแทนที่ Category)
  const [hashtags, setHashtags] = useState(() => [
    ...DEFAULT_HASHTAGS,
    ...(Array.isArray(draft?.customHashtags) ? draft.customHashtags : []),
  ]);
  const [selectedHashtags, setSelectedHashtags] = useState(
    Array.isArray(draft?.selectedHashtags) ? draft.selectedHashtags : []
  );
  const [tagQuery, setTagQuery] = useState('');
  const [tagResults, setTagResults] = useState([]);
  const [isSearchingTags, setIsSearchingTags] = useState(false);

  const publishedRef = useRef(false); // โพสต์แล้ว ห้ามเขียนร่างกลับตอนออกจากหน้า
  // 📍 [ใหม่]: autosave ทุกครั้งที่ข้อมูลที่ต้องจำเปลี่ยน (title/description/hashtags/items/tiers)
  useEffect(() => {
    // Keep typing and large Generate batches responsive; persist shortly after
    // the last change instead of serializing the whole board on every keystroke.
    const timer = setTimeout(() => {
      saveDraft({
        version: DRAFT_VERSION,
        title,
        description,
        tiers,
        items,
        selectedHashtags,
        customHashtags: hashtags.filter((tag) => !DEFAULT_HASHTAGS.includes(tag)),
      });
    }, 180);

    const flushOnExit = () => {
      if (publishedRef.current) return;
      saveDraft({
        version: DRAFT_VERSION,
        title,
        description,
        tiers,
        items,
        selectedHashtags,
        customHashtags: hashtags.filter((tag) => !DEFAULT_HASHTAGS.includes(tag)),
      });
    };
    window.addEventListener('beforeunload', flushOnExit);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('beforeunload', flushOnExit);
      flushOnExit();
    };
  }, [title, description, tiers, items, selectedHashtags, hashtags]);

  const itemGroups = useMemo(() => groupEditorItems(items, tiers), [items, tiers]);
  const duplicateItemNames = useMemo(() => findDuplicateNames(items.map(item => item.content)), [items]);
  const describeDuplicateNames = names => names.slice(0, 3).join(', ') + (names.length > 3
    ? t('create.errUnrankedItemsMore', { n: names.length - 3 }) : '');

  const BASE_COLORS = [
    '#f87171', '#fdba74', '#fcd34d', '#fde047',
    '#a3e635', '#4ade80', '#34d399', '#2dd4bf',
    '#22d3ee', '#60a5fa', '#818cf8', '#c084fc',
    '#e879f9', '#f472b6', '#9ca3af', '#e5e7eb'
  ];

  // 📍 palette รวม BASE_COLORS + ทุกสีที่แถวใช้อยู่ (จาก draft/เทมเพลต) — ทุกสีที่แสดงต้องมี swatch ตรงตัวเสมอ
  const palette = [...BASE_COLORS, ...tiers.map((tier) => tier.color)].filter((color, i, arr) => arr.findIndex((c) => c.toLowerCase() === color.toLowerCase()) === i);

  const handleGenerateCards = () => {
    if (!quickAddText.trim()) return;
    const { items: newItems, duplicates } = prepareCreateItems(quickAddText, items);
    if (newItems.length && !firstBatchSeen.current) {
      firstBatchSeen.current = true;
      setFirstItemsArrived(true);
    }
    setItems(prev => [...prev, ...newItems]);
    setQuickAddText('');
    if (duplicates.length) toast.warning(t('create.skippedDuplicateItems', { names: describeDuplicateNames(duplicates) }));
  };

  const handleRemoveDuplicates = () => {
    setItems(previous => removeDuplicateCreateItems(previous));
    toast.success(t('create.duplicatesRemoved'));
  };

  const handleDeleteItem = (idToRemove) => setItems(items.filter(item => item.id !== idToRemove));
  const updateTierData = (id, field, value) => setTiers(tiers.map(tier => tier.id === id ? { ...tier, [field]: value } : tier));

  // 📍 Preview สีที่ยังไม่กด Save — ถ้าไม่มี pending ใช้ tiers เดิม
  const effectiveTiers = (() => {
    if (!activeSettingsTier || !pendingColor) return tiers;
    const targetId = activeSettingsTier.id;
    const target = tiers.find((tier) => tier.id === targetId);
    if (!target || pendingColor.toLowerCase() === target.color.toLowerCase()) return tiers;
    // มีแถวอื่นถือสีนี้อยู่ → preview แบบสลับสีกัน
    const owner = tiers.find((tier) => tier.id !== targetId && tier.color.toLowerCase() === pendingColor.toLowerCase());
    if (!owner) return tiers.map((tier) => tier.id === targetId ? { ...tier, color: pendingColor } : tier);
    return tiers.map((tier) => {
      if (tier.id === targetId) return { ...tier, color: pendingColor };
      if (tier.id === owner.id) return { ...tier, color: target.color };
      return tier;
    });
  })();

  // 📍 เปิด settings — เริ่มด้วย preview ว่าง (ยังไม่เปลี่ยนสีจริง)
  const openTierSettings = (tier) => {
    setActiveSettingsTier(tier);
    setPendingColor(null);
  };

  // 📍 กดเลือกสีในตัวเลือก → แค่ stage ไว้ preview ยังไม่ commit
  const handlePickColor = (color) => setPendingColor(color);

  // 📍 กด Save → commit สีที่ staged ลง tiers จริง แล้วปิด
  const saveTierSettings = () => {
    if (activeSettingsTier) setTiers(effectiveTiers);
    closeSettings();
  };

  // 📍 เปิด dialog ยืนยันก่อนล้างทั้งกระดาน (แทน window.confirm ระบบ)
  const handleResetAll = () => setShowResetConfirm(true);

  // 📍 ล้างทั้งกระดานจริง: items, ชื่อ, คำอธิบาย, แฮชแท็กที่เลือก, ข้อความ Quick Add
  const performResetAll = () => {
    setItems([]);
    setTitle('');
    setDescription('');
    setSelectedHashtags([]);
    setQuickAddText('');
    setTiers(DEFAULT_TIERS);
    setShowResetConfirm(false);
  };

  // 📍 เด้ง item ที่จัดไว้ในตารางกลับลง Unranked Pool (ทุก tierId → null)
  const handleReturnToPool = () => {
    setItems(items.map(item => ({ ...item, tierId: null })));
  };



  // ฟังก์ชัน Hashtag
  const handleToggleHashtag = (tag) => selectedHashtags.includes(tag) ? setSelectedHashtags(selectedHashtags.filter((x) => x !== tag)) : setSelectedHashtags([...selectedHashtags, tag]);
  const handleRemoveSelectedTag = (tagToRemove) => setSelectedHashtags(selectedHashtags.filter((x) => x !== tagToRemove));

  // 📍 [ใหม่]: debounced search hashtags ที่มีอยู่แล้วจาก API ทุกครั้งที่พิมพ์ query
  useEffect(() => {
    if (!tagQuery.trim()) { setTagResults([]); setIsSearchingTags(false); return; }
    let cancelled = false;
    setIsSearchingTags(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/hashtags?q=${encodeURIComponent(tagQuery.replace(/^#/, '').trim())}&limit=6`);
        const json = await res.json();
        if (!cancelled && json.success) {
          const hits = (json.data || [])
            .map(h => `#${h.tag.replace(/^#/, '')}`)
            .filter((h) => !selectedHashtags.includes(h));
          setTagResults(hits);
        }
      } catch {
        if (!cancelled) setTagResults([]);
      }
      if (!cancelled) setIsSearchingTags(false);
    }, 280);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [tagQuery, selectedHashtags]);

  // เลือก tag จากผลลัพธ์ค้นหา → เพิ่มลง selected แล้วล้าง query
  const handleSelectSearchResult = (tag) => {
    const formatted = tag.startsWith('#') ? tag : `#${tag}`;
    if (!hashtags.includes(formatted)) setHashtags(prev => [...prev, formatted]);
    if (!selectedHashtags.includes(formatted)) setSelectedHashtags(prev => [...prev, formatted]);
    setTagQuery('');
    setTagResults([]);
  };

  // Enter เพื่อสร้าง tag ใหม่ (ยังไม่มีในระบบ)
  const handleAddCustomTag = (e) => {
    if (e.key !== 'Enter' || !tagQuery.trim()) return;
    e.preventDefault();
    handleSelectSearchResult(tagQuery);
  };

  const handleDragStart = (e, itemId) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('itemId', itemId);
    beginDrag(); // 📍 auto-scroll ขอบจอระหว่างลาก (src/lib/editor/useDragAutoScroll.js)
  };
  const handleDragOver = (e) => e.preventDefault();

  // 📍 [ใหม่]: ย้าย item ไป tier ปลายทางโดย "แทรก" ที่ลำดับ insertIndex ภายใน tier นั้น
  // (order ใน tier = ลำดับการเรียงใน array — เดินเก็บทีละตัวแล้วแทรก dragged ตรงจุดที่ต้องการ)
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

  const renderItemCard = item => {
    const meta = itemGroups.positionById.get(item.id) || { position: 0, count: 1 };

    return <EditorItem key={item.id} item={item} position={meta.position} count={meta.count}
      onMove={() => setSelectedItem(item)} onShift={direction => shiftItem(item.id, direction)} onDelete={() => handleDeleteItem(item.id)}
      onDragStart={e => handleDragStart(e, item.id)} onDragEnd={endDrag} />;

  };


  const revealAndFocus = (element, scrollTarget = element) => {
    if (!element) return;
    element.focus({ preventScroll: true });
    scrollTarget?.scrollIntoView({
      behavior: 'smooth',
      block: 'center'
    });
  };

  const handlePublish = async () => {
    if (!currentUser) {
      saveDraft({
        version: DRAFT_VERSION,
        title,
        description,
        tiers,
        items,
        selectedHashtags,
        customHashtags: hashtags.filter((tag) => !DEFAULT_HASHTAGS.includes(tag)),
      });
      toast.warning(t('create.warnLoginPublish'));
      navigate(loginPath('/create'));
      return;
    }
    if (isPublishing || publishPendingRef.current) return;
    if (!title.trim()) {
      revealAndFocus(titleInputRef.current);
      return toast.warning(t('create.warnName'));
    }
    if (selectedHashtags.length === 0) {
      const hashtagInput = hashtagInputRef.current?.querySelector('input');
      revealAndFocus(hashtagInput, hashtagInputRef.current);
      return toast.warning(t('create.warnHashtag'));
    }

    if (duplicateItemNames.length) {
      quickAddRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return toast.warning(t('create.errDuplicateItems', { names: describeDuplicateNames(duplicateItemNames) }));
    }
    const duplicateTierNames = findDuplicateNames(tiers.map(tier => tier.label));
    if (duplicateTierNames.length) {
      tierBoardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return toast.warning(t('create.errDuplicateTiers', { names: describeDuplicateNames(duplicateTierNames) }));
    }

    const rankedItems = items.filter(item => tiers.some(tier => tier.id === item.tierId));
    if (items.length === 0) {
      const textarea = quickAddRef.current?.querySelector('textarea');
      revealAndFocus(textarea, quickAddRef.current);
      return toast.error(t('create.errAddItem'));
    }
    if (rankedItems.length === 0) {
      tierBoardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return toast.error(t('create.errMakeTier'));
    }

    const unrankedItems = itemGroups.unranked;
    if (unrankedItems.length > 0) {
      tierBoardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const names = unrankedItems.slice(0, 3).map(i => i.content).join(', ');
      const more = unrankedItems.length > 3 ? t('create.errUnrankedItemsMore', { n: unrankedItems.length - 3 }) : '';
      return toast.error(t('create.errUnrankedItems', { count: unrankedItems.length, names, more }));
    }

    publishPendingRef.current = true;
    setIsPublishing(true);
    const rankingData = {
      payload: {
        title: title,
        description: description,
        hashtags: selectedHashtags.join(','),
        user_id: currentUser.id,
        // ส่งข้อมูลโปรไฟล์ไปด้วย เผื่อ DB เอาไปใช้บันทึก
        username: currentUser.username,
        avatar_url: currentUser.avatar_url
      },
      // 📍 [ใหม่]: สร้าง Template ไปพร้อมกันตอน publish — ทำให้ tier list นี้มี template_id,
      // เข้าหน้า Discover และ hashtag ที่เลือก/สร้างใหม่ถูกนับบน PopularHashtags (API นับจาก templates.hashtags)
      // ส่ง tier ของแต่ละ item ไปด้วย (label ที่ user จัดไว้บนหน้า Create) — ฝั่งเซิร์ฟเวอร์เก็บลง
      // template_items.tier ให้ TemplateCard พรีวิวใน Discover เรียงเป็น tier rows เหมือน template เก่า
      template: {
        title: title.trim(),
        description: description,
        hashtags: selectedHashtags.join(','),
        tiers: tiers.map(({ id, label, color }) => ({ id, label, color })),
        items: items.map((item, index) => {
          const tierObj = tiers.find((tier) => tier.id === item.tierId);
          return { name: item.content, position: index, tier: tierObj ? tierObj.label : null };
        })
      },
      items: rankedItems.map((item, index) => {
        const tierObj = tiers.find((tier) => tier.id === item.tierId);
        return { item_id: item.content, tier: tierObj ? tierObj.label : 'S', position: index };
      })
    };

    const { error, data } = await createRanking(rankingData);
    publishPendingRef.current = false;
    setIsPublishing(false);

    if (error) {
      toast.error(t('create.errGeneric', { msg: error }));
    } else {
      publishedRef.current = true;
      clearDraft(); // 📍 [ใหม่]: publish สำเร็จ → ล้าง draft ใน localStorage
      if (!data?.id) toast.success(t('create.successPublish'));
      // 📍 จำโพสต์ที่เพิ่ง publish ไว้ ให้ Home Feed ดันขึ้นการ์ดแรก (transient — รีหน้าแล้วหาย)
      markLastPublished(data?.id, currentUser.id);
      navigate(data?.id ? `/post/${encodeURIComponent(data.id)}` : '/', { state: { justPublished: true } });
    }
  };

  return (
    <main className="create-page min-h-screen font-sans p-4 pb-28 md:p-8 md:pb-32 relative">
<BackButton fallback="/" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-soft bg-surface px-3 text-sm text-ink-soft hover:text-ink mb-3"><BackArrow size={16} /><span>{t('common.back')}</span></BackButton>

{/* POPUP SETTINGS MODAL */}
      <Modal open={!!activeSettingsTier} onClose={closeSettings} title={t('create.chooseLabelBg')} variant="editor">
        {activeSettingsTier && <>
          <div className="flex flex-wrap justify-center gap-3 mb-6">
            {palette.map(color => {
              const selected = (pendingColor ?? tiers.find(tier => tier.id === activeSettingsTier.id)?.color) === color;
              return <button key={color} type="button" aria-label={color} aria-pressed={selected} onClick={() => handlePickColor(color)} style={{ backgroundColor: color }} className="w-11 h-11 rounded-xl border-2 border-line text-acid-ink font-black">{selected ? '✓' : ''}</button>;
            })}
          </div>
          <label htmlFor="tier-label" className="block font-bold text-sm mb-2">{t('create.editLabelText')}</label>
          <input id="tier-label" value={tiers.find(tier => tier.id === activeSettingsTier.id)?.label || ''} onChange={event => updateTierData(activeSettingsTier.id, 'label', event.target.value)} className="w-full bg-canvas text-ink p-3 rounded-xl border border-line mb-6" />
          <button onClick={saveTierSettings} className="play-button w-full">{t('common.save')}</button>
        </>}
      </Modal>

      <AssignTierModal item={selectedItem} tiers={tiers} onClose={() => setSelectedItem(null)} onAssign={tierId => { setItems(prev => repositionItem(prev, selectedItem.id, tierId, 9999)); setSelectedItem(null); }} />

      {/* 📍 Reset All — dialog ยืนยันแบบ UI (แทน window.confirm) */}
      <Modal
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        title={t('create.resetConfirmTitle')}
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowResetConfirm(false)}
              className="rounded-lg bg-surface-glass border border-line-soft px-4 py-2 text-sm font-semibold text-ink-soft transition-colors hover:bg-surface hover:text-ink"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={performResetAll}
              className="rounded-lg bg-red-500 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-red-400"
            >
              {t('create.resetAll')}
            </button>
          </>
        }
      >
        <p className="text-sm text-ink-soft leading-relaxed">{t('create.resetConfirmMsg')}</p>
      </Modal>



      <div className="max-w-7xl mx-auto"><PlayHeader eyebrow={t('play.createEyebrow')} title={t('play.createTitle')}>
        <ol className="editor-steps"><li>{t('play.stepName')}</li><li>{t('play.stepItems')}</li><li>{t('play.stepRank')}</li><li>{t('editor.publish')}</li></ol>
        {!currentUser && <p className="mt-3 text-xs text-muted">{t('create.guestStart')}</p>}
      </PlayHeader></div>

      <div className="create-workspace max-w-7xl mx-auto grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-6 items-start">
          <div ref={quickAddRef} className={`quick-add-panel md:col-start-2 md:row-start-1 glass p-4 sm:p-6 rounded-2xl flex flex-col gap-4 ${items.length === 0 ? 'is-empty' : ''}`}>
            <div>
              <label htmlFor="create-list-name" className="block text-sm font-bold mb-1.5 text-ink uppercase tracking-wider">{t('create.templateName')} *</label>
              <input id="create-list-name" ref={titleInputRef} type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('create.templateNamePh')} className="w-full bg-surface border border-line-soft text-ink rounded-xl p-3 outline-none focus:ring-1 focus:ring-brand placeholder-muted transition-all text-sm" />
            </div>

            <div className="border-t border-line-soft/50 pt-3 flex flex-col gap-2">
              <h3 className="font-black text-brand text-sm flex items-center gap-2"><Zap size={16} className="text-brand shrink-0" /> {t('create.quickAdd')}</h3>
              {items.length === 0 && <p className="create-board-hint create-tear-helper" role="status"><TearMascot pose="point" />{t('create.emptyBoardHint')}</p>}
              <p className="text-xs text-muted font-medium">{t('create.quickAddHelp')}</p>
              {duplicateItemNames.length > 0 && <div data-create-duplicate-warning className="rounded-xl border border-line-soft bg-tag p-3 text-sm text-ink">
                <p className="font-semibold break-words">{t('create.errDuplicateItems', { names: describeDuplicateNames(duplicateItemNames) })}</p>
                <p className="mt-2 text-xs text-ink-soft">{t('create.duplicateRepairHelp')}</p>
                <button type="button" onClick={handleRemoveDuplicates} className="mt-3 min-h-11 rounded-lg border border-line-soft bg-surface px-3 font-semibold hover:bg-surface-glass transition-colors">{t('create.removeDuplicateItems')}</button>
              </div>}
              <textarea aria-label={t('create.quickAdd')} value={quickAddText} onChange={(e) => setQuickAddText(e.target.value)} placeholder={t('create.quickAddPh')} rows="2" className="w-full bg-surface border border-line-soft text-ink rounded-xl p-3 text-sm outline-none focus:ring-1 focus:ring-brand placeholder-muted transition-all resize-none mb-1"></textarea>
              <div className="flex justify-end">
                <button onClick={handleGenerateCards} className="play-button">
                  <Plus size={16} /> {t('create.generate')}
                </button>
              </div>
            </div>
          </div>
        <div className="min-w-0 md:col-start-1 md:row-start-1 md:row-span-2 flex flex-col gap-6">
          <div ref={tierBoardRef} className={`create-board glass p-4 sm:p-6 rounded-2xl flex flex-col ${items.length === 0 ? 'is-empty' : ''}`}>
            <div className="flex flex-col gap-3 order-2 lg:order-1">
              {effectiveTiers.map((tier, tierIndex) => (
                <div key={tier.id} className="create-tier-row flex min-h-[90px] bg-tag border border-line-soft rounded-2xl overflow-hidden">
                  <TierLabel
                    label={tier.label}
                    color={tier.color}
                    className={`w-14 sm:w-24 p-2 font-black ${tier.label.length > 2 ? 'text-sm' : 'text-2xl'}`}
                  />
                  <DropZone topTier={tierIndex === 0} tierColor={resolveTierColor(tier.color, tier.label)} className="min-w-0 flex-1 p-2 sm:p-3 flex flex-wrap gap-2 items-center" onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, tier.id)}>
                    {(itemGroups.byTier.get(tier.id) ?? []).map(renderItemCard)}
                  </DropZone>

                  <div className="w-11 sm:w-14 shrink-0 bg-black/10 flex items-center justify-center border-l border-line-soft/50 ">
                    <button onClick={() => openTierSettings(tier)} className="min-h-11 min-w-11 text-muted hover:text-highlight hover:bg-surface transition-all p-2.5 rounded-full" title={t('create.settings')}><Settings size={18} /></button>
                  </div>
                </div>
              ))}
            </div>

            <hr className="my-4 border-line-soft/50 hidden lg:block order-2" />

            {/* UNRANKED ITEMS POOL */}
            <div className={`create-unranked order-1 lg:order-3 mb-6 lg:mb-0 ${firstItemsArrived ? 'first-items-arrived' : ''}`}>
              <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
                <h3 className="text-sm font-bold text-ink-soft uppercase tracking-widest">{t('create.unrankedPool')}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReturnToPool}
                    title={t('create.backToPoolTip')}
                    className="flex items-center whitespace-nowrap gap-1.5 rounded-lg border border-line-soft bg-surface-glass px-3 py-1.5 min-w-11 min-h-11 justify-center text-xs font-bold text-ink-soft transition-all hover:bg-surface hover:text-ink hover:shadow-md active:scale-95"
                  >
                    <ChevronLeft size={14} /> {t('create.backToPool')}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    title={t('create.resetAllTip')}
                    className="flex items-center whitespace-nowrap gap-1.5 rounded-lg border border-line-soft bg-surface-glass px-3 py-1.5 min-w-11 min-h-11 justify-center text-xs font-bold text-red-400 transition-all hover:bg-red-500/10 hover:text-red-300 hover:shadow-md active:scale-95"
                  >
                    <X size={14} /> {t('create.resetAll')}
                  </button>
                </div>
              </div>
              {items.length > 0 && <p className="text-xs text-muted mb-3 md:hidden">{t('editor.touchDragHint')}</p>}
              <div data-drop-zone-container className="create-unranked-scroll overflow-x-auto overflow-y-hidden pb-4 mb-2 -mx-4 px-4 sm:mx-0 sm:px-0 lg:pb-0 lg:mb-0">
                <DropZone className="bg-surface-glass border border-line-soft min-h-24 rounded-xl p-3 flex flex-nowrap lg:flex-wrap w-max lg:w-full items-center gap-3" onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, null)}>
                {itemGroups.unranked.length === 0 ? (
                  <span className="text-muted text-sm italic font-medium w-full text-center my-5 pointer-events-none">{t('create.noItems')}</span>
                ) : (
                  itemGroups.unranked.map(renderItemCard)
                )}</DropZone>
              </div>
            </div>


          </div>
        </div>

          <section className="create-publish-panel md:col-start-2 md:row-start-2 glass p-4 sm:p-6 rounded-2xl">
            <h2 className="font-bold">{t('create.makeItOfficial')}</h2>
            <div className="flex flex-col gap-5 mt-4">
            {/* 📍 Hashtags Section */}
            <div>
              <label className="block text-sm font-bold mb-1 text-ink-soft uppercase tracking-wider">{t('create.hashtags')}</label>
              <p className="text-xs text-muted mb-3 font-medium">{t('create.hashtagHelp')}</p>

              {selectedHashtags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {selectedHashtags.map((tag, idx) => (
                    <span key={idx} className="inline-flex items-center gap-1 px-2.5 py-1 bg-brand text-canvas text-xs font-bold rounded-lg shadow-sm drop-shadow-sm">
                      {tag} <button type="button" onClick={() => handleRemoveSelectedTag(tag)} className="hover:text-ink/70 ml-1">×</button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 mb-3">
                {hashtags.filter((tag) => !selectedHashtags.includes(tag)).map((tag) => (
                  <button key={tag} type="button" onClick={() => handleToggleHashtag(tag)} className="px-2.5 py-1 rounded-lg text-xs font-bold transition-all bg-surface text-ink-soft hover:bg-surface-glass hover:text-brand">
                    + {tag}
                  </button>
                ))}
              </div>

              {/* 📍 [ใหม่]: unified search/create input */}
              <div ref={hashtagInputRef} className="flex flex-col gap-2 border-t border-line-soft/50 pt-4 relative">
                <input
                  aria-label={t('create.hashtags')}
                  type="text"
                  value={tagQuery}
                  onChange={(e) => setTagQuery(e.target.value)}
                  onKeyDown={handleAddCustomTag}
                  placeholder={t('create.tagSearchPh')}
                  className="w-full bg-surface border border-line-soft text-ink rounded-xl px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-brand placeholder-muted transition-all"
                  autoComplete="off"
                />

                {/* dropdown ผลลัพธ์ค้นหา */}
                {tagQuery.trim() && (
                  <div className="absolute top-full left-0 right-0 z-40 mt-1 glass rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                    {isSearchingTags && (
                      <div className="px-3 py-2 text-xs text-muted italic">{t('create.searching')}</div>
                    )}
                    {!isSearchingTags && tagResults.length === 0 && tagQuery.trim().length >= 2 && (
                      <div className="px-3 py-2 text-xs text-muted">
                        <Trans
                          i18nKey="create.noExistingTags"
                          values={{ tag: tagQuery.replace(/^#/, '') }}
                          components={{
                            kbd: <kbd className="px-1 py-0.5 bg-surface rounded text-ink-soft font-mono text-[10px]" />,
                            b: <span className="font-bold text-brand" />,
                          }}
                        />
                      </div>
                    )}
                    {tagResults.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleSelectSearchResult(tag)}
                        className="w-full text-left px-3 py-2.5 text-xs hover:bg-surface-glass flex items-center gap-2 transition-colors border-b border-line-soft/30 last:border-0"
                      >
                        <span className="text-muted font-mono">#</span>
                        <span className="font-bold text-brand">{tag.replace(/^#/, '')}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold mb-2 text-ink-soft uppercase tracking-wider">{t('create.description')} <span className="text-muted font-medium text-xs normal-case">{t('create.optional')}</span></label>
              <textarea aria-label={t('create.description')} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('create.descriptionPh')} rows="3" className="w-full bg-surface border border-line-soft text-ink rounded-xl p-3 outline-none focus:ring-1 focus:ring-brand placeholder-muted transition-all resize-none"></textarea>
            </div>
          </div>
          </section>
      </div>
      <EditorToolbar ranked={items.length - itemGroups.unranked.length} total={items.length} onSave={handlePublish} saving={isPublishing} />
    </main>
  );
};

export default CreateTierList;















