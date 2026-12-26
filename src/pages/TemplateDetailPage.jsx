// หน้าที่: หน้ารายละเอียดหัวข้อและอันดับของคนอื่น
import BackButton from '../components/ui/BackButton';
import { ArrowLeft as BackArrow } from 'lucide-react';
import TopicRankActions from '../components/template/TopicRankActions';
import { useState, useEffect, useRef } from 'react'
import useCooldown from '../lib/editor/useCooldown'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { ThumbsUp, ThumbsDown, MessageSquare, Share2, Download, Star, ListOrdered, Eye, Flag, Trash2, Swords, Clock } from 'lucide-react'
import { loginPath } from '../lib/utils/navigation'
import Avatar from '../components/ui/Avatar'
import Pagination from '../components/ui/Pagination'
import SortDropdown from '../components/ui/SortDropdown'
import { useUser } from '../context/UserContext'
import { useToast } from '../components/ui/Toast'
import ShareExportModal from '../components/share/ShareExportModal'
import Modal from '../components/ui/Modal'
import ExportCard from '../components/share/ExportCard'
import { fetchTemplate, fetchRankings, recordTemplateView, fetchTemplateReaction, voteTemplate, voteRanking, reportTemplate, deleteTemplate } from '../lib/api'
import { createPendingGuard } from '../lib/utils/pendingGuard'
import { formatCount, timeAgo, formatRemainingCooldown } from '../lib/utils/format'
import { shareUrl } from '../lib/export/share'
import { normalizeImageUrl } from '../lib/utils/images'
import TierRow from '../components/feed/TierRow'
import HashtagList from '../components/template/HashtagList'
import BookmarkButton from '../components/template/BookmarkButton'
import TopicFollowButton from '../components/topic/TopicFollowButton'
import { useTranslation } from 'react-i18next'

const PAGE_SIZE = 5

function TopicPreviewItem({ entry }) {
  const { t } = useTranslation()
  const [imageFailed, setImageFailed] = useState(false)
  const name = entry.item?.name || entry.item_id || t('common.unknownItem')
  const image = normalizeImageUrl(entry.item?.image_url)
  return <div data-template-preview-item={entry.item_id || entry.id} className="shrink-0 w-20 flex flex-col gap-1.5 snap-start" title={name}>
    <div className="w-20 h-20 overflow-hidden rounded-xl bg-surface border border-line-soft/30 shadow-sm flex items-center justify-center p-2 text-center">
      {image && !imageFailed
        ? <img src={image} alt="" loading="lazy" onError={() => setImageFailed(true)} className="w-full h-full object-cover rounded-lg" />
        : <span className="text-[11px] text-muted line-clamp-3 break-words leading-tight">{name}</span>}
    </div>
    <span className="text-[11px] font-medium text-ink line-clamp-2 break-words text-center leading-tight">{name}</span>
  </div>
}
const SORT_OPTIONS = [
  { value: 'liked', labelKey: 'sort.mostLiked' },
  { value: 'recent', labelKey: 'sort.recent' },
]

// tier ที่เป็น NULL (ยังไม่ถูกจัด) ไม่นับเป็นแถวไอเทม — แต่ทุกแถว tier ของ template ยังคงแสดงเสมอ
function groupItemsByTierOrder(rankingItems, tiersDef) {
  const map = Object.create(null)
  tiersDef.forEach((t) => { map[t.label] = [] })
  ;(rankingItems || []).forEach((ri) => {
    if (!ri.tier || !(ri.tier in map)) return
    map[ri.tier].push({
      id: ri.id || ri.item_id,
      name: ri.item?.name || ri.item_id,
      image_url: ri.item?.image_url || null,
    })
  })
  return tiersDef.map((t, index) => ({
    tier: t.label,
    color: t.color,
    index,
    items: map[t.label]
  }))
}

function UserTopBar({ userId, username, avatarUrl, timeLabel }) {
  const content = (
    <>
      <Avatar size="sm" name={username} src={avatarUrl} />
      <span className="text-sm font-semibold text-ink group-hover:underline">{username}</span>
    </>
  )

  return (
    <div className="flex items-center gap-2 px-4 py-3 border-b border-line-soft/50">
      {userId ? (
        <Link
          to={`/profile/${encodeURIComponent(userId)}`}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-2 hover:opacity-80 transition-opacity group cursor-pointer"
        >
          {content}
        </Link>
      ) : (
        <div className="flex items-center gap-2">
          {content}
        </div>
      )}
      <span className="text-sm text-muted">·</span>
      <span className="text-sm text-muted">{timeLabel}</span>
    </div>
  )
}

function RankingCard({ ranking, tiersDef }) {
  const { currentUser } = useUser()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const { t } = useTranslation()
  // seed จาก ranking.user_vote เท่านั้น — ห้าม useState(null) เฉยๆ (ดู docs/features/feature-like-dislike-voting.md §8)
  const [userVote, setUserVote] = useState(ranking.user_vote ?? null)
  const [likes, setLikes] = useState(ranking.stats?.likes || 0)
  const [dislikes, setDislikes] = useState(ranking.stats?.dislikes || 0)
  // M4-C1: RankingCard มี 1 instance ต่อ 1 ranking — guard จึง per-resource โดยธรรมชาติ
  const voteGuardRef = useRef(null)
  if (!voteGuardRef.current) voteGuardRef.current = createPendingGuard()

  const tierRows = groupItemsByTierOrder(ranking.ranking_items, tiersDef)

  // state machine: ส่ง "สถานะปลายทาง" ไปหา API เสมอ ไม่ใช่ action
  // M4-C1: acquire ก่อน optimistic mutation ใดๆ — คลิกที่ถูก block ไม่มี request/toggle/rollback
  const handleVote = async (type) => {
    if (!currentUser) {
      toast.warning(t('template.warnLoginVote'))
      navigate(loginPath(location.pathname + location.search))
      return
    }
    if (!voteGuardRef.current.acquire(ranking.id)) return

    const nextVote = userVote === type ? null : type
    const prevVote = userVote
    const prevLikes = likes
    const prevDislikes = dislikes

    let optimisticLikes = prevLikes
    let optimisticDislikes = prevDislikes
    if (prevVote === 'like') optimisticLikes = Math.max(0, optimisticLikes - 1)
    if (prevVote === 'dislike') optimisticDislikes = Math.max(0, optimisticDislikes - 1)
    if (nextVote === 'like') optimisticLikes += 1
    if (nextVote === 'dislike') optimisticDislikes += 1

    setUserVote(nextVote)
    setLikes(optimisticLikes)
    setDislikes(optimisticDislikes)

    try {
      const result = await voteRanking({ rankingId: ranking.id, userId: currentUser.id, voteType: nextVote })

      if (result.success !== false) {
        setUserVote(result.userVote ?? null)
        setLikes(result.likes ?? optimisticLikes)
        setDislikes(result.dislikes ?? optimisticDislikes)
      } else {
        setUserVote(prevVote)
        setLikes(prevLikes)
        setDislikes(prevDislikes)
        console.error('vote failed:', result.error)
      }
    } finally {
      voteGuardRef.current.release(ranking.id)
    }
  }

  const [modal, setModal] = useState(null) // 'share' | 'export' | null

  const handleShare = () => setModal('share')

  const handleExport = () => setModal('export')

  return (
    <div className="mb-6">
      <div className="rounded-lg glass shadow-sm overflow-hidden">
      <UserTopBar
        userId={ranking.profile?.id || ranking.user_id}
        username={ranking.profile?.username || t('common.unknownUser')}
        avatarUrl={ranking.profile?.avatar_url}
        timeLabel={timeAgo(ranking.created_at)}
      />
      <div
        onClick={() => navigate(`/post/${ranking.id}`)}
        className="cursor-pointer transition-colors hover:bg-surface-glass/40 p-3 space-y-2"
        role="link"
        tabIndex={0}
        onKeyDown={e => { if (e.target === e.currentTarget && e.key === 'Enter') { e.preventDefault(); navigate(`/post/${ranking.id}`); } }}
        aria-label={t('template.openRankingPost')}
      >
        {tierRows.map(({ tier, color, index, items }) => (
          <TierRow key={tier} tier={tier} color={color} index={index} items={items} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-3 text-sm text-muted">
        <div className="flex items-center gap-3">
          <button type="button" aria-label={t('post.like')} aria-pressed={userVote === 'like'}
            onClick={() => handleVote('like')}
            className={`flex cursor-pointer items-center gap-1.5 transition-colors ${userVote === 'like' ? 'text-vote-up' : 'hover:text-ink'}`}
          >
            <ThumbsUp size={16} /> {formatCount(likes)}
          </button>
          <button type="button" aria-label={t('post.dislike')} aria-pressed={userVote === 'dislike'}
            onClick={() => handleVote('dislike')}
            className={`flex cursor-pointer items-center gap-1.5 transition-colors ${userVote === 'dislike' ? 'text-vote-down' : 'hover:text-ink'}`}
          >
            <ThumbsDown size={16} /> {formatCount(dislikes)}
          </button>
          <Link to={`/post/${ranking.id}#comments`} aria-label={t('post.comments')} className="flex min-h-11 min-w-11 items-center gap-1.5 hover:text-ink transition-colors">
            <MessageSquare size={16} /> {formatCount(ranking.stats?.comments || 0)}
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line-soft bg-surface-glass px-3 py-1.5 text-xs font-bold text-muted transition-all shadow-sm hover:-translate-y-0.5 hover:bg-surface hover:text-ink hover:shadow-md active:scale-[0.95]"
          >
            <Download size={14} /> {t('common.export')}
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line-soft bg-surface-glass px-3 py-1.5 text-xs font-bold text-ink transition-all shadow-sm hover:-translate-y-0.5 hover:bg-surface hover:shadow-md active:scale-[0.95]"
          >
            <Share2 size={14} /> {t('common.share')}
          </button>
        </div>
      </div>
      </div>

      <ShareExportModal
        open={modal !== null}
        mode={modal}
        onClose={() => setModal(null)}
        link={`${window.location.origin}/post/${ranking.id}`}
        preview={
          <ExportCard
            title={ranking.title}
            authorName={ranking.profile?.username}
            authorAvatar={ranking.profile?.avatar_url}
            postedAt={timeAgo(ranking.created_at)}
            hashtags={ranking.hashtags}
            tiers={tierRows.map(({ tier, color, items }) => ({
              tier: tier,
              color: color,
              items: (items || []).map((i) => (typeof i === 'object' ? { name: i.name, image_url: i.image_url } : { name: i, image_url: null })),
            }))}
          />
        }
        filename={`ranking-${ranking.id}.png`}
      />
    </div>
  )
}

export default function TemplateDetailPage() {
  const { templateId } = useParams()
  return <TemplateDetailContent key={templateId} />
}

function TemplateDetailContent() {
  const { templateId } = useParams()
  const navigate = useNavigate()
  const { currentUser } = useUser()
  const toast = useToast()
  const { t } = useTranslation()
  const sortOptions = SORT_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) }))
  const avgTableRef = useRef(null)
  const [modal, setModal] = useState(null) // 'share' | 'export' | null
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reporting, setReporting] = useState(false)

  const [template, setTemplate] = useState(null)
  const templateCooldown = useCooldown(template?.cooldown)
  // มี community average แบบ all-time หรือไม่ — มาจาก field
  // has_community_average_all_time ของ GET /api/templates รอบเดียว (เดิมยิง
  // fetchTemplate(all-time) รอบสองเพื่อหา boolean นี้ตัวเดียว)
  const [hasCommunityAverageAllTime, setHasCommunityAverageAllTime] = useState(false)
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(true)
  const [periodDays, setPeriodDays] = useState(0) // 0 = ทั้งหมด, 7/30/90 = ช่วงกี่วันล่าสุด

  const [rankings, setRankings] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState('liked')
  const [isLoadingRankings, setIsLoadingRankings] = useState(true)

  // like/dislike/comment ของ Community Average (ผูกกับ template_id — ดู schema.sql)
  // seed from template.stats เริ่มต้น ส่วน GET จะ override เลขจริง + user_vote
  const [templateReaction, setTemplateReaction] = useState({ userVote: null, likes: 0, dislikes: 0 })
  const [commentCount, setCommentCount] = useState(0)
  // M4-C1: guard ของ template vote (คนละ scope กับ guard ใน RankingCard)
  const templateVoteGuardRef = useRef(null)
  if (!templateVoteGuardRef.current) templateVoteGuardRef.current = createPendingGuard()

  useEffect(() => {
    if (!template) return
    setCommentCount(template.stats?.comments || 0)
    setTemplateReaction((r) => ({ ...r, likes: template.stats?.likes || 0, dislikes: template.stats?.dislikes || 0 }))
  }, [template])

  // ดึงสถานะโหวตของผู้ใช้ + จำนวนล่าสุดของ Community Average นี้
  const loadedTemplateId = template?.id
  useEffect(() => {
    if (!templateId || !loadedTemplateId) return
    let cancelled = false
    fetchTemplateReaction({ templateId, userId: currentUser?.id }).then((r) => {
      if (cancelled) return
      setTemplateReaction((prev) => ({
        userVote: r.userVote ?? null,
        likes: r.likes ?? prev.likes,
        dislikes: r.dislikes ?? prev.dislikes
      }))
    })
    return () => { cancelled = true }
  }, [templateId, loadedTemplateId, currentUser?.id])

  useEffect(() => {
    let cancelled = false
    async function loadTemplate() {
      setIsLoadingTemplate(true)
      const wantsPeriod = periodDays > 0
      // ยิงรอบเดียว: boolean all-time มากับ has_community_average_all_time ใน
      // response เดียวกันแล้ว (ไม่ต้อง fetch all-time รอบสองอีก)
      const tplRes = await fetchTemplate(templateId, { period: wantsPeriod ? { days: periodDays } : null })
      if (cancelled) return
      if (tplRes.data) {
        setTemplate(tplRes.data)
        // fallback derive จาก community_average เผื่อ response ที่ติด cache เก่า
        // (ก่อน field นี้จะมี) — semantics เท่ากันทุกกรณี (ดู functions/api/templates.js)
        const hasAllTime = tplRes.data.has_community_average_all_time
          ?? ((tplRes.data.community_average?.tiers || []).some((t) => (t.items || []).length > 0))
        setHasCommunityAverageAllTime(!!hasAllTime)
      } else {
        setTemplate(null)
      }
      setIsLoadingTemplate(false)
    }
    if (templateId) loadTemplate()
    // NOTE: no currentUser dep — GET /api/templates detail URL/body has no
    // user-specific field (no is_saved/user_vote/is_following; is_saved exists
    // only in list mode), so login/logout must not refetch this public data.
    // Rankings/reaction/view effects below keep their own currentUser deps.
    return () => { cancelled = true }
  }, [templateId, periodDays])

  // 📍 Record view แยก effect — ยิงเฉพาะครั้งแรกที่เข้ามาดู template (หรือ login/logout)
  // ไม่ต้อง re-fire เมื่อผู้ใช้เปลี่ยน periodDays
  useEffect(() => {
    const currentUserId = currentUser?.id
    if (!templateId || !currentUserId) return
    recordTemplateView(templateId, currentUserId)
  }, [templateId, currentUser?.id])

  useEffect(() => {
    let cancelled = false
    async function loadRankings() {
      setIsLoadingRankings(true)
      // ส่ง userId ไปด้วยเพื่อให้ API คืน user_vote กลับมา — sort ที่ระบุไว้ (liked/recent) ยัง
      // ชนะ personalized order เสมอ ไม่ถูก userId แย่งไป (แก้ไว้ที่ functions/api/rankings.js แล้ว)
      const { data, total: t } = await fetchRankings({ templateId, sort, page, limit: PAGE_SIZE, userId: currentUser?.id })
      if (cancelled) return
      setRankings(data || [])
      setTotal(t || 0)
      setIsLoadingRankings(false)
    }
    if (templateId) loadRankings()
    return () => { cancelled = true }
  }, [templateId, sort, page, currentUser?.id])

  const handleDuelTemplate = () => {
    if (!currentUser) {
      toast.warning(t('duel.warnLoginDuel'))
      navigate(loginPath(`/rank?template=${encodeURIComponent(templateId)}&mode=duel`))
      return
    }
    const creator = template.profile?.id || template.creator_id || template.user_id || template.creator?.id
    if (creator && currentUser.id === creator) {
      toast.warning(t('duel.warnSelfDuel'))
      return
    }
    if (templateCooldown?.active) {
      toast.warning(t('cooldown.activeWarning', { time: formatRemainingCooldown(templateCooldown.remainingSeconds, t) }))
      return
    }
    navigate(`/rank?template=${encodeURIComponent(templateId)}&mode=duel`)
  }

  const handleShare = () => setModal('share')

  const handleExportAverage = () => setModal('export')

  // A2: creator/admin ลบ template ตัวเอง — confirm ก่อน, สำเร็จแล้วไปหน้า templates
  const canDeleteTemplate = currentUser && (currentUser.role === 'admin' || currentUser.id === template?.profile?.id)
  const [isDeletingTemplate, setIsDeletingTemplate] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const handleDeleteTemplate = async () => {
    setIsDeletingTemplate(true)
    const res = await deleteTemplate(templateId)
    setIsDeletingTemplate(false)
    if (res.success) {
      toast.success(t('template.deleteTemplateSuccess'))
      navigate('/discover/templates')
    } else {
      toast.error(t('template.deleteTemplateFailed', { msg: res.error || t('common.error') }))
    }
  }

  // 📍 รายงานเทมเพลต — เปิด modal ให้เลือกเหตุผล แล้วยิง POST ไปหา admin
  const handleReport = async () => {
    if (!currentUser) {
      toast.warning(t('template.warnLoginReport'))
      navigate(loginPath(location.pathname + location.search))
      return
    }
    if (!reportReason.trim()) {
      toast.warning(t('template.warnReason'))
      return
    }
    setReporting(true)
    const res = await reportTemplate({ templateId, reporterId: currentUser.id, reason: reportReason.trim() })
    setReporting(false)
    if (res.success) {
      toast.success(t('template.reportSuccess'))
      setReportOpen(false)
      setReportReason('')
    } else if (res.status === 409) {
      toast.warning(t('template.reportDuplicate'))
    } else {
      toast.error(t('template.reportFailed', { msg: res.error || t('common.error') }))
    }
  }

  // state machine: ส่ง "สถานะปลายทาง" ไปหา API เสมอ ไม่ใช่ action (เหมือน RankingCard)
  // M4-C1: acquire ก่อน optimistic mutation ใดๆ — คลิกที่ถูก block ไม่มี request/toggle/rollback
  const handleTemplateVote = async (type) => {
    if (!currentUser) {
      toast.warning(t('template.warnLoginVote'))
      navigate(loginPath(location.pathname + location.search))
      return
    }
    if (!templateVoteGuardRef.current.acquire(templateId)) return

    const prev = templateReaction
    const nextVote = prev.userVote === type ? null : type

    // optimistic UI (กดทันทีแล้วค่อย overwrite ด้วยเลขจริงจาก server)
    let likes = prev.likes
    let dislikes = prev.dislikes
    if (prev.userVote === 'like') likes = Math.max(0, likes - 1)
    if (prev.userVote === 'dislike') dislikes = Math.max(0, dislikes - 1)
    if (nextVote === 'like') likes += 1
    if (nextVote === 'dislike') dislikes += 1

    setTemplateReaction({ userVote: nextVote, likes, dislikes })

    try {
      const result = await voteTemplate({ templateId, userId: currentUser.id, voteType: nextVote })

      if (result.success !== false) {
        setTemplateReaction({
          userVote: result.userVote ?? null,
          likes: result.likes ?? likes,
          dislikes: result.dislikes ?? dislikes
        })
      } else {
        setTemplateReaction(prev)
        console.error('template vote failed:', result.error)
      }
    } finally {
      templateVoteGuardRef.current.release(templateId)
    }
  }

  if (isLoadingTemplate) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-lg font-bold text-muted animate-pulse">{t('template.loading')}</p>
      </main>
    )
  }

  if (!template) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-2">
        <h1 className="text-2xl font-black text-ink">{t('template.notFound')}</h1>
        <Link to="/" className="text-brand-accent hover:underline">{t('common.backHome')}</Link>
      </main>
    )
  }

  const tiersDef = template.tiers || []
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const communityAvgRows = tiersDef.map((t, index) => {
    const found = template.community_average?.tiers?.find((x) => x.label === t.label)
    return {
      tier: t.label,
      color: t.color,
      index,
      items: (found?.items || []).map((i) => {
        const tItem = template.template_items?.find((ti) => ti.item_id === i.name || ti.item?.name === i.name)
        return {
          id: i.name,
          name: tItem?.item?.name || i.name,
          image_url: tItem?.item?.image_url || null,
          avg: i.avg,
          votes: i.votes,
        }
      }),
    }
  })
  const hasAvgData = communityAvgRows.some((r) => r.items.length > 0)

  const creatorId = template.profile?.id || template.creator_id || template.user_id || template.creator?.id
  return (
    <main className="template-page min-h-screen text-ink">
      <div className="mx-auto max-w-5xl px-4 py-4">
<BackButton fallback="/discover/templates" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-soft bg-surface px-3 text-sm text-ink-soft hover:text-ink mb-3"><BackArrow size={16} /><span>{t('common.back')}</span></BackButton>
        <section className="template-intro mb-5 rounded-xl glass p-4 sm:p-5 shadow-sm">
          <p className="mb-2 text-sm font-bold text-ink-soft">{t('play.templateHelp')}</p>
          <h1 className="play-title mb-4 text-3xl font-black md:text-4xl break-words">{template.title}</h1>

          <div className="flex flex-wrap items-center gap-3 mb-3">
              {creatorId ? (
                <Link
                  to={`/profile/${encodeURIComponent(creatorId)}`}
                  className="flex items-center gap-2 hover:opacity-80 transition-opacity group cursor-pointer"
                >
                  <Avatar size="sm" name={template.profile?.username} src={template.profile?.avatar_url} />
                  <span className="font-medium text-ink group-hover:underline">@{template.profile?.username || t('common.unknownUser')}</span>
                </Link>
              ) : (
                <div className="flex items-center gap-2">
                  <Avatar size="sm" name={template.profile?.username} src={template.profile?.avatar_url} />
                  <span className="font-medium text-ink">@{template.profile?.username || t('common.unknownUser')}</span>
                </div>
              )}
              <span className="text-muted" aria-hidden="true">|</span>
              <span className="template-social-metadata flex items-center gap-1.5 rounded-full glass px-3 py-1 text-xs font-medium text-ink">
                <ListOrdered size={14} aria-hidden="true" /> {template.stats?.uses > 0 ? <>{formatCount(template.stats.uses)} {t('template.uses', { count: template.stats.uses })}</> : t('template.firstRank')}
              </span>
              {template.stats?.views > 0 && <span className="template-view-count flex items-center gap-1.5 rounded-full glass px-3 py-1 text-xs font-medium text-ink">
                <Eye size={14} /> {formatCount(template.stats?.views)} {t('template.views', { count: template.stats.views })}
              </span>}
            </div>

            {template.description && (
              <p className="mb-3 max-w-3xl text-muted leading-relaxed">{template.description}</p>
            )}

            <HashtagList hashtags={template.hashtags} className="mb-3" />

            {/* RAW ITEM PREVIEW */}
            {template.template_items && template.template_items.length > 0 && (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold text-ink-soft uppercase tracking-wider">{t('template.itemsInTemplate', 'Items in this template')} · {template.template_items.length}</h3>
                </div>
                <div className="flex gap-3 overflow-x-auto pb-2 snap-x hide-scrollbar">
                  {template.template_items.slice(0, 10).map(ti => (
                    <TopicPreviewItem key={`${ti.id || ti.item_id}:${ti.item?.image_url || ''}`} entry={ti} />
                  ))}
                  {template.template_items.length > 10 && (
                    <div className="shrink-0 w-20 h-20 rounded-xl bg-surface-glass border border-line-soft/60 flex items-center justify-center snap-start">
                      <span className="text-xs font-bold text-muted">+{template.template_items.length - 10}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {templateCooldown?.active && (
              <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                <Clock size={18} className="shrink-0 text-amber-400" />
                <span>{t('cooldown.activeBanner', { time: formatRemainingCooldown(templateCooldown.remainingSeconds, t) })}</span>
              </div>
            )}

            {/* PRIMARY CTA & SECONDARY ACTIONS */}
            <div className="flex flex-col gap-4 border-t border-line-soft/60 pt-4">
              <TopicRankActions templateId={templateId} />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDuelTemplate}
                  disabled={templateCooldown?.active}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all min-h-[44px] ${
                    creatorId && currentUser?.id === creatorId
                      ? 'border border-line bg-surface/50 text-muted opacity-70'
                      : templateCooldown?.active
                      ? 'border border-line bg-surface/50 text-muted opacity-60 cursor-not-allowed'
                      : 'border border-line-soft text-muted hover:text-ink hover:bg-surface active:scale-[0.97]'
                  }`}
                  title={
                    templateCooldown?.active
                      ? t('cooldown.activeWarning', { time: formatRemainingCooldown(templateCooldown.remainingSeconds, t) })
                      : creatorId && currentUser?.id === creatorId
                      ? t('duel.warnSelfDuel')
                      : t('duel.duelButton')
                  }
                >
                  <Swords size={16} />
                  <span>{t('duel.duelButton')}</span>
                </button>

                <BookmarkButton
                  template={template}
                  showLabel
                  className="flex items-center gap-2 rounded-xl glass px-4 py-2.5 font-bold text-ink shadow-sm transition-all hover:-translate-y-0.5 hover:bg-surface-glass active:scale-[0.97] min-h-[44px]"
                />
                <TopicFollowButton
                  topicType="template"
                  topicKey={template.id}
                  showCount={false}
                  className="flex items-center gap-2 rounded-xl glass px-4 py-2.5 font-bold text-ink shadow-sm transition-all hover:-translate-y-0.5 hover:bg-surface-glass active:scale-[0.97] disabled:cursor-wait disabled:opacity-60 min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label={t('common.share')}
                  title={t('common.share')}
                  className="flex items-center justify-center gap-2 rounded-xl glass px-4 py-2.5 font-bold text-ink shadow-sm transition-all hover:-translate-y-0.5 hover:bg-surface-glass active:scale-[0.97] min-h-[44px] min-w-[44px] sm:min-w-0"
                >
                  <Share2 size={16} />
                  <span className="hidden sm:inline">{t('common.share')}</span>
                </button>
                <details className="relative">
                  <summary aria-label={t('common.more')} className="cursor-pointer list-none px-3 py-2.5 rounded-xl glass border border-line-soft min-h-[44px] min-w-[44px] flex justify-center items-center shadow-sm">•••</summary>
                  <div className="absolute right-0 top-full mt-2 z-30 rounded-xl bg-canvas border border-line p-2 min-w-40 shadow-panel">
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-status-error hover:bg-tag w-full min-h-[44px]"
                      aria-label={t('template.report')}
                    >
                      <Flag size={16} />
                      <span>{t('template.report')}</span>
                    </button>
                    {canDeleteTemplate && (
                      <button
                        type="button"
                        onClick={() => setDeleteOpen(true)}
                        disabled={isDeletingTemplate}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-status-error hover:bg-status-error/10 w-full disabled:opacity-50 min-h-[44px]"
                        aria-label={t('template.deleteTemplate')}
                      >
                        <Trash2 size={16} />
                        <span>{t('template.deleteTemplate')}</span>
                      </button>
                    )}
                  </div>
                </details>
              </div>
            </div>
          </section>


        <section>
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-2xl font-bold text-ink">{t('template.communityRankings')}</h2>
            <SortDropdown
              value={sort}
              options={sortOptions}
              onChange={(nextSort) => { setSort(nextSort); setPage(1) }}
              label={t('discover.sort')}
            />
          </div>

          {tiersDef.length > 0 && (
            <div className="mb-6 rounded-lg glass shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-line-soft/50">
                <span className="flex items-center gap-1 rounded bg-brand px-2 py-1 text-xs text-canvas">
                  <Star size={14} />
                  {t('template.communityAverage')}
                </span>
                <div className="flex items-center gap-3">
                  {hasAvgData ? (
                    <>
                      <span className="text-xs text-muted">
                        {periodDays
                          ? t('template.lastPeriodDays', { days: periodDays }) + ' · '
                          : ''}
                        {t('template.updated', { time: timeAgo(template.community_average?.updated_at ?? '') })}
                      </span>
                      <select
                        aria-label={t('template.rankingPeriod')}
                        value={periodDays}
                        onChange={(e) => setPeriodDays(Number(e.target.value))}
                        className="rounded-lg border border-line-soft bg-surface-glass px-2 py-1.5 text-xs font-bold text-ink-soft outline-none transition-colors hover:bg-surface focus:ring-1 focus:ring-brand"
                      >
                        <option value={0}>{t('template.periodAllTime')}</option>
                        <option value={7}>{t('template.periodDays', { days: 7 })}</option>
                        <option value={30}>{t('template.periodDays', { days: 30 })}</option>
                        <option value={90}>{t('template.periodDays', { days: 90 })}</option>
                      </select>
                    </>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted italic">
                        {t('template.noCommunityAverage')}
                      </span>
                      {(hasCommunityAverageAllTime || periodDays > 0) && (
                        <select
                          aria-label={t('template.rankingPeriod')}
                          value={periodDays}
                          onChange={(e) => setPeriodDays(Number(e.target.value))}
                          className="rounded-lg border border-line-soft bg-surface-glass px-2 py-1.5 text-xs font-bold text-ink-soft outline-none transition-colors hover:bg-surface focus:ring-1 focus:ring-brand"
                        >
                          <option value={0}>{t('template.periodAllTime')}</option>
                          <option value={7}>{t('template.periodDays', { days: 7 })}</option>
                          <option value={30}>{t('template.periodDays', { days: 30 })}</option>
                          <option value={90}>{t('template.periodDays', { days: 90 })}</option>
                        </select>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div
                ref={avgTableRef}
                onClick={() => navigate(`/template/${templateId}/community`)}
                className="cursor-pointer transition-colors hover:bg-surface-glass/40 p-3 space-y-2"
                role="link"
                tabIndex={0}
                onKeyDown={event => { if (event.target === event.currentTarget && event.key === 'Enter') { event.preventDefault(); navigate(`/template/${templateId}/community`); } }}
                aria-label={t('template.openCommunityAverage')}
              >
                {!hasAvgData && (
                  <div className="rounded-lg border border-line-soft/60 bg-surface/40 py-2.5 px-3 text-center text-xs font-medium text-muted">
                    {t('template.noCommunityAverage')}
                  </div>
                )}
                {communityAvgRows.map(({ tier, color, index, items }) => (
                  <TierRow key={tier} tier={tier} color={color} index={index} items={items} />
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-3 text-sm text-muted">
                <div className="flex items-center gap-3">
                  <button type="button" aria-label={t('post.like')} aria-pressed={templateReaction.userVote === 'like'}
                    onClick={() => handleTemplateVote('like')}
                    className={`flex cursor-pointer items-center gap-1.5 transition-colors ${templateReaction.userVote === 'like' ? 'text-vote-up' : 'hover:text-ink'}`}
                  >
                    <ThumbsUp size={16} /> {formatCount(templateReaction.likes)}
                  </button>
                  <button type="button" aria-label={t('post.dislike')} aria-pressed={templateReaction.userVote === 'dislike'}
                    onClick={() => handleTemplateVote('dislike')}
                    className={`flex cursor-pointer items-center gap-1.5 transition-colors ${templateReaction.userVote === 'dislike' ? 'text-vote-down' : 'hover:text-ink'}`}
                  >
                    <ThumbsDown size={16} /> {formatCount(templateReaction.dislikes)}
                  </button>
                  <Link to={`/template/${templateId}/community#comments`} aria-label={t('post.comments')}
                    className="flex min-h-11 min-w-11 items-center gap-1.5 transition-colors hover:text-ink"
                  >
                    <MessageSquare size={16} /> {formatCount(commentCount)}
                  </Link>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportAverage}
                    className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line-soft bg-surface-glass px-3 py-1.5 text-xs font-bold text-muted transition-all shadow-sm hover:-translate-y-0.5 hover:bg-surface hover:text-ink hover:shadow-md active:scale-[0.95]"
                  >
                    <Download size={14} /> {t('common.export')}
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line-soft bg-surface-glass px-3 py-1.5 text-xs font-bold text-ink transition-all shadow-sm hover:-translate-y-0.5 hover:bg-surface hover:shadow-md active:scale-[0.95]"
                  >
                    <Share2 size={14} /> {t('common.share')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {isLoadingRankings ? (
            <p className="text-muted text-center py-10 animate-pulse">{t('template.loadingRankings')}</p>
          ) : rankings.length === 0 ? (
            <div className="rounded-xl glass p-8 text-center text-muted">
              {t('template.noRankingsYet')}
            </div>
          ) : (
            <>
              {rankings.map((r) => (
                <RankingCard key={r.id} ranking={r} tiersDef={tiersDef} />
              ))}

              <Pagination page={page} totalPages={totalPages} onChange={setPage} />
            </>
          )}
        </section>
      </div>

      <ShareExportModal
        open={modal !== null}
        mode={modal}
        onClose={() => setModal(null)}
        link={shareUrl(`/template/${templateId}`)}
        preview={
          <ExportCard
            title={template.title}
            authorName={template.profile?.username || template.creator?.username || t('common.unknownUser')}
            authorAvatar={template.profile?.avatar_url || template.creator?.avatar_url}
            postedAt={template.community_average?.updated_at ? t('template.updated', { time: timeAgo(template.community_average.updated_at) }) : (template.created_at ? timeAgo(template.created_at) : '')}
            hashtags={template.hashtags}
            typeBadge={t('template.communityAverage')}
            tiers={tiersDef.map((t, index) => {
              const avgTier = template.community_average?.tiers?.find((x) => x.label === t.label)
              return {
                tier: t.label,
                color: t.color,
                index,
                items: (avgTier?.items || []).map((it) => {
                  const tItem = template.template_items?.find((ti) => ti.item_id === it.name || ti.item?.name === it.name)
                  return {
                    name: tItem?.item?.name || it.name,
                    image_url: tItem?.item?.image_url || null,
                  }
                }),
              }
            })}
          />
        }
        filename={`template-${templateId}-average${periodDays ? `-${periodDays}d` : ''}.png`}
      />

      <Modal open={deleteOpen} onClose={() => { if (!isDeletingTemplate) setDeleteOpen(false) }} title={t('common.delete')} footer={<>
        <button type="button" disabled={isDeletingTemplate} onClick={() => setDeleteOpen(false)} className="dialog-secondary">{t('common.cancel')}</button>
        <button type="button" disabled={isDeletingTemplate} onClick={handleDeleteTemplate} className="dialog-danger">{isDeletingTemplate ? t('common.deleting') : t('common.delete')}</button>
      </>}>
        <p className="text-sm text-ink-soft">{t('template.confirmDeleteTemplate', { title: template.title, count: template.stats?.uses || 0 })}</p>
      </Modal>
      <Modal open={reportOpen} onClose={() => { if (!reporting) setReportOpen(false) }} title={t('template.reportTemplate')} footer={<>
        <button type="button" disabled={reporting} onClick={() => setReportOpen(false)} className="dialog-secondary">{t('common.cancel')}</button>
        <button type="button" disabled={reporting || !reportReason.trim()} onClick={handleReport} className="dialog-danger">{reporting ? t('common.sending') : t('common.submit')}</button>
      </>}>
        <p className="text-sm text-ink-soft">{t('template.reportTemplateHelp')}</p>
        <label htmlFor="template-report-reason" className="club-label mt-4">{t('template.reason')}</label>
        <textarea id="template-report-reason" value={reportReason} onChange={(e) => setReportReason(e.target.value)} placeholder={t('template.reportReasonPh')} rows={3} className="club-field resize-none" />
      </Modal>
    </main>
  )
}












