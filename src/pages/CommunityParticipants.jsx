// หน้าที่: หน้ารายชื่อคนร่วมจัด ตัวกรอง และส่งออก Excel
import BackButton from '../components/ui/BackButton';
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useParams, Link, Navigate } from 'react-router-dom'
import { useUser } from '../context/UserContext'
import { Download, Users, Filter } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../components/ui/Toast'
import TierRow from '../components/feed/TierRow'
import TierLabel from '../components/tier/TierLabel'
import ShareExportModal from '../components/share/ShareExportModal'
import CommunityAvgExportPreview from '../components/feed/CommunityAvgExportPreview'
import { fetchTemplateParticipants, fetchTemplate } from '../lib/api'
import { FACULTIES, getMajorsForFaculty, getAdmissionYears, getFacultyByName, isValidAdmissionYear } from '../lib/profile/university'
import { ArrowLeftIcon, AlertTriangleIcon } from '../components/ui/Icons'
import Avatar from '../components/ui/Avatar'
import { buildCommunityExcelWorkbook } from '../lib/export/communityExcelExport'

const EMPTY_TIERS = []

// คำนวณค่าเฉลี่ย Community Average จาก rankings ที่ filter แล้ว
// คืนค่า [{ label, color, index, items: [{ name, avg, votes }] }]
function calculateCommunityAverage(filteredRankings, tiersDef) {
  const tierCount = tiersDef.length
  const tierIndexByLabel = Object.create(null)
  tiersDef.forEach((t, i) => { tierIndexByLabel[t.label] = i })

  // รวบรวมคะแนนของแต่ละ item จากทุก ranking ที่ filter ได้
  const itemData = Object.create(null) // itemName → { sum, count }

  filteredRankings.forEach(ranking => {
    ;(ranking.ranking_items || []).forEach(item => {
      if (!item.tier) return // ยังไม่ได้จัด — ข้าม
      const tierIdx = tierIndexByLabel[item.tier]
      if (tierIdx === undefined) return // tier ไม่ตรงกับ template — ข้าม

      const name = item.item_name || item.item_id
      if (!itemData[name]) itemData[name] = { sum: 0, count: 0 }
      // score = tierCount - tierIdx → แถวบนสุดได้คะแนนสูงสุด
      itemData[name].sum += (tierCount - tierIdx)
      itemData[name].count += 1
    })
  })

  // จัดกลุ่ม item ตาม tier เฉลี่ย
  const tierGroups = Object.create(null)
  tiersDef.forEach(t => { tierGroups[t.label] = [] })

  Object.entries(itemData).forEach(([name, data]) => {
    const avg = data.sum / data.count
    // แปลง avg score กลับเป็น tier index → tier label
    const tierIdx = Math.max(0, Math.min(tierCount - 1, tierCount - Math.round(avg)))
    const tierLabel = tiersDef[tierIdx]?.label || tiersDef[0]?.label

    tierGroups[tierLabel].push({
      name,
      avg: Math.round(avg * 100) / 100,
      votes: data.count,
    })
  })

  return tiersDef.map((t, i) => ({
    label: t.label,
    color: t.color,
    index: i,
    items: (tierGroups[t.label] || []).sort((a, b) => b.avg - a.avg),
  }))
}

export default function CommunityParticipants() {
  const { templateId } = useParams()
  const { currentUser, isRestoring } = useUser()
  if (isRestoring) return null
  if (currentUser?.role !== 'admin') {
    return <Navigate to={`/template/${encodeURIComponent(templateId)}/community`} replace />
  }
  return <CommunityParticipantsContent key={templateId} />
}

function CommunityParticipantsContent() {
  const { templateId } = useParams()
  const { t } = useTranslation()
  const toast = useToast()

  const [template, setTemplate] = useState(null)
  const [participants, setParticipants] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  // Filter states
  const [selectedTiers, setSelectedTiers] = useState([]) // tiers ที่ต้องการแสดง (display filter)
  const [participantFilter, setParticipantFilter] = useState('all') // ค่าเริ่มต้นคือ 'all' (แสดงทุกคน)
  const [facultyFilter, setFacultyFilter] = useState('')
  const [majorFilter, setMajorFilter] = useState('')
  const [yearFilter, setYearFilter] = useState('')

  // Export modal
  const [modal, setModal] = useState(null) // 'image' | null

  const admissionYears = useMemo(() => {
    return getAdmissionYears()
      .map(Number)
      .filter((y) => y >= 53)
      .sort((a, b) => b - a)
      .map(String)
  }, [])

  const availableMajors = useMemo(() => {
    return facultyFilter ? getMajorsForFaculty(facultyFilter) : []
  }, [facultyFilter])

  // รายชื่อคนที่เข้าร่วม (dedupe ด้วย user_id จาก participants ที่โหลดมาแล้ว)
  // participants เป็น 1 แถวต่อ 1 ranking — คนเดียวอาจมีหลาย ranking จึงต้องรวมแค่คนเดียว
  const participantOptions = useMemo(() => {
    const seen = new Map()
    participants.forEach(p => {
      if (!p.user_id || seen.has(p.user_id)) return
      seen.set(p.user_id, p)
    })
    return [...seen.values()].sort((a, b) =>
      String(a.username || '').localeCompare(String(b.username || ''))
    )
  }, [participants])

  // โหลดข้อมูล
  useEffect(() => {
    if (!templateId) return
    let cancelled = false

    async function load() {
      setIsLoading(true)
      setError(null)

      const [tplRes, participantsRes] = await Promise.all([
        fetchTemplate(templateId, { light: true }),
        fetchTemplateParticipants(templateId),
      ])

      if (cancelled) return

      if (tplRes.data) setTemplate(tplRes.data)
      else setError(tplRes.error || 'Failed to load template')
      if (participantsRes.data) {
        setParticipants(participantsRes.data)
      } else {
        setError(participantsRes.error || 'Failed to load participants')
      }

      setIsLoading(false)
    }

    load()
    return () => { cancelled = true }
  }, [templateId])

  const tiersDef = template?.tiers || EMPTY_TIERS

  // 1. Filter rankings ตาม Participant + Faculty/Major/Year (ไม่ใช่ filter คน → filter ว่าจะเอาข้อมูลใครมาคำนวณ)
  const filteredRankings = useMemo(() => {
    return participants.filter(p => {
      if (participantFilter && participantFilter !== 'all' && p.user_id !== participantFilter) return false
      if (facultyFilter && p.faculty !== facultyFilter) return false
      if (majorFilter && p.major !== majorFilter) return false
      if (yearFilter && String(p.year) !== yearFilter) return false
      return true
    })
  }, [participants, participantFilter, facultyFilter, majorFilter, yearFilter])

  // 2. คำนวณค่าเฉลี่ยจาก filtered rankings
  const calculatedAverage = useMemo(() => {
    return calculateCommunityAverage(filteredRankings, tiersDef)
  }, [filteredRankings, tiersDef])

  // 3. เลือก tier ที่ต้องการแสดง (display filter)
  const activeTiers = useMemo(() => {
    if (selectedTiers.length === 0) return tiersDef
    return tiersDef.filter(t => selectedTiers.includes(t.label))
  }, [tiersDef, selectedTiers])

  const displayTiers = useMemo(() => {
    if (selectedTiers.length === 0) return calculatedAverage // แสดงทุก tier
    return calculatedAverage.filter(t => selectedTiers.includes(t.label))
  }, [calculatedAverage, selectedTiers])

  // Template items map สำหรับดึงข้อมูลรูปภาพ (image_url) ของแต่ละ item
  const templateItemMap = useMemo(() => {
    const map = Object.create(null)
    for (const row of template?.template_items || []) {
      if (row.item_id && row.item) map[row.item_id] = row.item
    }
    return map
  }, [template])

  // รายชื่อผู้เข้าร่วมที่ผ่านการ filter แบบ 1 ranking ต่อ 1 participant
  const uniqueFilteredParticipants = useMemo(() => {
    const seen = new Set()
    const list = []
    filteredRankings.forEach(p => {
      const uid = p.user_id || p.ranking_id || p.username
      if (uid && !seen.has(uid)) {
        seen.add(uid)
        list.push(p)
      }
    })
    return list
  }, [filteredRankings])

  // ดึงไอเทมของแต่ละคนใน tier ที่ระบุ
  const getParticipantItems = useCallback((p, tierLabel) => {
    const normLabel = String(tierLabel || '')

    if (Array.isArray(p.tiers)) {
      const foundTier = p.tiers.find(
        t => String(t.label || t.name || '') === normLabel
      )
      if (foundTier && Array.isArray(foundTier.items)) {
        return foundTier.items.map(it => {
          if (typeof it === 'string') return { name: it }
          const tplItem = templateItemMap[it.id || it.item_id]
          return {
            id: it.id || it.item_id,
            name: it.name || it.item_name || tplItem?.name || 'Item',
            image_url: it.image_url || tplItem?.image_url || tplItem?.image,
          }
        })
      }
    }

    const flatItems = p.ranking_items || p.items || []
    return flatItems
      .filter(i => String(i.tier || '') === normLabel)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map(i => {
        const tplItem = templateItemMap[i.item_id]
        return {
          id: i.item_id,
          name: i.item_name || i.name || tplItem?.name || i.item_id,
          image_url: tplItem?.image_url || tplItem?.image || i.image_url,
        }
      })
  }, [templateItemMap])

  const toggleTier = useCallback((tierLabel) => {
    setSelectedTiers(prev =>
      prev.includes(tierLabel) ? prev.filter(t => t !== tierLabel) : [...prev, tierLabel]
    )
  }, [])

  // เลือกผู้เข้าร่วม → auto-populate Faculty/Major/Year จากโปรไฟล์ของคนนั้น
  // ถ้าเลือก 'all' (ทุกคน) ให้รีเซ็ต Faculty/Major/Year กลับเป็น All ทั้งหมด
  const applyParticipantSelection = useCallback((userId) => {
    setParticipantFilter(userId)
    if (userId === 'all') {
      setFacultyFilter('')
      setMajorFilter('')
      setYearFilter('')
      return
    }
    if (!userId) return

    const participant = participantOptions.find(p => p.user_id === userId)
    if (!participant) return

    const faculty = getFacultyByName(participant.faculty)
    setFacultyFilter(faculty ? participant.faculty : '')
    setMajorFilter(faculty && participant.major && faculty.majors.includes(participant.major) ? participant.major : '')
    setYearFilter(
      isValidAdmissionYear(participant.year) && admissionYears.includes(String(participant.year))
        ? String(participant.year)
        : ''
    )
  }, [participantOptions, admissionYears])

  // สลับ filter profile ด้วยมือ → รีเซ็ต participant เป็น 'all' ถ้าไม่มี filter อื่น หรือ '' (avg) ถ้ากำลัง filter
  // (auto-populate ผ่าน applyParticipantSelection จึงไม่ชนกัน)
  const handleFacultyChange = useCallback((value) => {
    setFacultyFilter(value)
    setMajorFilter('')
    setParticipantFilter(value ? '' : 'all')
  }, [])

  const handleMajorChange = useCallback((value) => {
    setMajorFilter(value)
    setParticipantFilter('')
  }, [])

  const handleYearChange = useCallback((value) => {
    setYearFilter(value)
    setParticipantFilter(value || facultyFilter || majorFilter ? '' : 'all')
  }, [facultyFilter, majorFilter])

  const clearAllFilters = useCallback(() => {
    setSelectedTiers([])
    setParticipantFilter('all')
    setFacultyFilter('')
    setMajorFilter('')
    setYearFilter('')
  }, [])

  const hasActiveFilters = selectedTiers.length > 0 || (participantFilter !== 'all') || facultyFilter || majorFilter || yearFilter
  const hasData = filteredRankings.length > 0

  // ── Export: Image ──
  const handleExportImage = () => setModal('image')

  // ── Export: Excel ──
  const handleExportExcel = useCallback(() => {
    import('xlsx').then(XLSX => {
      if (displayTiers.length === 0 || filteredRankings.length === 0) {
        toast.warning(t('participants.noDataToExport'))
        return
      }

      const { wb, filename } = buildCommunityExcelWorkbook(XLSX, {
        t,
        template,
        participantOptions,
        participantFilter,
        facultyFilter,
        majorFilter,
        yearFilter,
        displayTiers,
        filteredRankings,
        participants,
      })

      XLSX.writeFile(wb, filename)
      toast.success(t('participants.excelDownloaded'))
    }).catch(() => {
      toast.error(t('participants.exportFailed'))
    })
  }, [displayTiers, template, participantOptions, participantFilter, facultyFilter, majorFilter, yearFilter, filteredRankings, participants, toast, t])

  // ── Loading ──
  if (isLoading) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16">
        <p className="text-sm font-medium text-muted animate-pulse text-center">{t('common.loading')}</p>
      </main>
    )
  }

  // ── Error ──
  if (error) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16 text-center">
        <AlertTriangleIcon className="mx-auto h-10 w-10 text-status-error mb-3" />
        <h1 className="text-2xl font-black text-ink">{t('common.error')}</h1>
        <p className="mt-1 text-sm text-muted">{error}</p>
        <Link to={`/template/${templateId}/community`} className="mt-4 inline-block text-sm font-bold text-brand hover:underline">
          {t('template.backToTemplate')}
        </Link>
      </main>
    )
  }

  // ── No participants ──
  if (participants.length === 0) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16 text-center">
        <BackButton fallback={`/template/${templateId}/community`} className="inline-flex items-center gap-1.5 rounded-full border border-line-soft glass p-2 text-ink-soft transition-colors hover:bg-surface-glass">
          <ArrowLeftIcon className="h-5 w-5" />
        </BackButton>
        <Users className="mx-auto h-12 w-12 text-muted mt-6" />
        <h1 className="mt-4 text-2xl font-black text-ink">{t('participants.noUsers')}</h1>
        <p className="mt-1 text-sm text-muted">{t('participants.noUsersDesc')}</p>
        <Link to={`/rank?template=${templateId}`} className="mt-4 inline-block rounded-full bg-brand-accent px-5 py-2 text-sm font-bold text-canvas transition-all hover:brightness-110 active:scale-95">
          {t('template.use')}
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-6">
      {/* Back */}
      <BackButton fallback={`/template/${templateId}/community`} className="inline-flex items-center gap-1.5 rounded-full border border-line-soft glass p-2 text-ink-soft transition-colors hover:bg-surface-glass">
        <ArrowLeftIcon className="h-5 w-5" />
      </BackButton>

      <div className="mt-4">
        <h1 className="text-2xl font-bold text-ink">{template?.title}</h1>
        <p className="text-sm text-muted">{t('participants.pageTitle')}</p>
      </div>

      {/* ── Filters ── */}
      <div className="mt-5 rounded-2xl border border-line-soft glass p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Filter size={14} className="text-muted" />
          <span className="text-xs font-bold uppercase tracking-wider text-ink-soft">{t('participants.filters')}</span>
          {hasActiveFilters && (
            <button type="button" onClick={clearAllFilters} className="ml-auto text-xs font-bold text-brand hover:underline">
              {t('participants.clearAll')}
            </button>
          )}
        </div>

        {/* Tier checkboxes — เลือกว่าจะแสดง tier ไหน */}
        {tiersDef.length > 0 && (
          <div className="mb-3">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1.5">{t('participants.selectTiersToDisplay')}</label>
            <div className="flex flex-wrap gap-2">
              {tiersDef.map((tier, idx) => {
                const checked = selectedTiers.includes(tier.label)
                return (
                  <button
                    key={tier.label}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleTier(tier.label)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-all ${
                      checked
                        ? 'border-brand bg-brand/10 text-ink'
                        : 'border-line-soft bg-surface-glass text-muted hover:bg-surface'
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 rounded-sm border ${checked ? 'border-brand bg-brand' : 'border-line bg-surface'}`}
                    />
                    <TierLabel label={tier.label} color={tier.color} index={idx} className="px-1.5 py-0.5 text-[11px]" />
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Participant — กรองตามผู้ใช้คนเดียวที่สร้าง tier list */}
        <div className="mb-3">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1">{t('participants.participant')}</label>
          <select
            aria-label={t('participants.participant')}
            value={participantFilter}
            onChange={(e) => applyParticipantSelection(e.target.value)}
            className="w-full rounded-lg border border-line-soft bg-surface p-2.5 text-sm text-ink outline-none focus:ring-1 focus:ring-brand"
          >
            <option value="all">{t('participants.all', 'All')}</option>
            <option value="">{t('participants.avg', 'Avg')}</option>
            {participantOptions.map(p => (
              <option key={p.user_id} value={p.user_id}>{p.username}</option>
            ))}
          </select>
        </div>

        {/* Faculty / Major / Year — filter ว่าจะเอาข้อมูลใครมาคำนวณ */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1">{t('participants.faculty')}</label>
            <select
              aria-label={t('participants.faculty')}
              value={facultyFilter}
              onChange={(e) => handleFacultyChange(e.target.value)}
              className="w-full rounded-lg border border-line-soft bg-surface p-2.5 text-sm text-ink outline-none focus:ring-1 focus:ring-brand"
            >
              <option value="">{t('participants.all')}</option>
              {FACULTIES.map(f => (
                <option key={f.id} value={f.name}>{f.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1">{t('participants.major')}</label>
            <select
              aria-label={t('participants.major')}
              value={majorFilter}
              onChange={(e) => handleMajorChange(e.target.value)}
              disabled={!facultyFilter}
              className="w-full rounded-lg border border-line-soft bg-surface p-2.5 text-sm text-ink outline-none focus:ring-1 focus:ring-brand disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">{t('participants.all')}</option>
              {availableMajors.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1">{t('participants.year')}</label>
            <select
              aria-label={t('participants.year')}
              value={yearFilter}
              onChange={(e) => handleYearChange(e.target.value)}
              className="w-full rounded-lg border border-line-soft bg-surface p-2.5 text-sm text-ink outline-none focus:ring-1 focus:ring-brand"
            >
              <option value="">{t('participants.all')}</option>
              {admissionYears.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ── Participant count + Export ── */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {participantFilter !== 'all' && (
          <button
            type="button"
            onClick={handleExportImage}
            className="flex items-center gap-1.5 rounded-full border border-line-soft bg-surface-glass px-3.5 py-1.5 text-xs font-bold text-ink transition-all hover:-translate-y-0.5 hover:bg-surface hover:shadow-md active:scale-[0.95]"
          >
            <Download size={14} /> {t('participants.exportImage')}
          </button>
        )}
        <button
          type="button"
          onClick={handleExportExcel}
          className="flex items-center gap-1.5 rounded-full border border-line-soft bg-surface-glass px-3.5 py-1.5 text-xs font-bold text-ink transition-all hover:-translate-y-0.5 hover:bg-surface hover:shadow-md active:scale-[0.95]"
        >
          <Download size={14} /> {t('participants.exportExcel')}
        </button>
        <span className="ml-auto text-xs text-muted">
          {filteredRankings.length === participants.length
            ? t('participants.calculatedFromSame', { count: participants.length })
            : t('participants.calculatedFrom', { count: filteredRankings.length, total: participants.length })}
        </span>
      </div>

      {/* ── Tier List (ค่าเฉลี่ย / ผู้เข้าร่วม) ── */}
      {!hasData ? (
        <div className="mt-6 rounded-2xl border border-line-soft glass p-8 text-center">
          <Users className="mx-auto h-10 w-10 text-muted" />
          <p className="mt-3 text-sm font-bold text-ink">{t('participants.noResults')}</p>
          {hasActiveFilters && (
            <button type="button" onClick={clearAllFilters} className="mt-2 text-xs font-bold text-brand hover:underline">
              {t('participants.clearFilters')}
            </button>
          )}
        </div>
      ) : participantFilter === 'all' ? (
        /* เมื่อเลือก All: แสดง Tier List ของแต่ละคนแยกเป็นบล็อก */
        <div className="mt-5 space-y-5">
          {uniqueFilteredParticipants.map((p) => (
            <div
              key={p.user_id || p.ranking_id}
              className="rounded-2xl border border-line-soft glass p-4 shadow-sm"
            >
              {/* Header: Avatar, Username, Faculty, Major, Academic Year */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-3 border-b border-line-soft">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={p.username} src={p.avatar_url} size="sm" />
                  <Link
                    to={p.user_id ? `/profile/${encodeURIComponent(p.user_id)}` : '#'}
                    className="font-bold text-sm text-ink hover:text-brand hover:underline truncate"
                  >
                    {p.username || 'Unknown'}
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  {p.faculty && (
                    <span className="rounded-md bg-surface-glass border border-line-soft px-2 py-0.5 font-medium text-ink-soft">
                      {p.faculty}
                    </span>
                  )}
                  {p.major && (
                    <span className="rounded-md bg-surface-glass border border-line-soft px-2 py-0.5 font-medium text-ink-soft">
                      {p.major}
                    </span>
                  )}
                  {p.year && (
                    <span className="rounded-md bg-surface-glass border border-line-soft px-2 py-0.5 font-medium text-ink-soft">
                      {t('participants.year', 'Year')} {p.year}
                    </span>
                  )}
                </div>
              </div>

              {/* Tiers ของผู้ใช้คนนั้นจริง ๆ */}
              <div className="space-y-2">
                {activeTiers.map((tier, idx) => (
                  <TierRow
                    key={tier.label}
                    tier={tier.label}
                    color={tier.color}
                    index={idx}
                    items={getParticipantItems(p, tier.label)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* เมื่อเลือก Avg หรือเลือกคนใดคนหนึ่ง: แสดง Tier List เดี่ยวแบบเดิม */
        <div className="mt-5 rounded-2xl border border-line-soft glass p-3 shadow-sm space-y-2">
          {displayTiers.map(({ label, color, index, items }) => (
            <TierRow key={label} tier={label} color={color} index={index} items={items} />
          ))}
        </div>
      )}

      {/* ── Export modal (Image) ── */}
      <ShareExportModal
        open={modal === 'image'}
        mode="export"
        onClose={() => setModal(null)}
        preview={
          <CommunityAvgExportPreview
            title={`${template?.title} · ${t('participants.pageTitle')}`}
            authorName={template?.profile?.username || template?.creator?.username || t('common.unknownUser')}
            authorAvatar={template?.profile?.avatar_url || template?.creator?.avatar_url}
            hashtags={template?.hashtags}
            typeBadge={t('template.communityAverage')}
            updatedText={
              filteredRankings.length === participants.length
                ? t('participants.calculatedFromSame', { count: participants.length })
                : t('participants.calculatedFrom', { count: filteredRankings.length, total: participants.length })
            }
            tiers={displayTiers}
          />
        }
        filename={`template-${templateId}-community-average.png`}
      />
    </main>
  )
}
