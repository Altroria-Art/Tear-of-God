// หน้าที่: รายการคอมเมนต์และช่องพิมพ์
import { useState, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Reply, Flag, X, Trash2, MessageSquare } from 'lucide-react'
import Modal from '../ui/Modal'
import Avatar from '../ui/Avatar'
import { timeAgo, shortTimeAgo } from '../../lib/utils/format'
import { createPendingGuard } from '../../lib/utils/pendingGuard'
import { useTranslation } from 'react-i18next'
import { useUser } from '../../context/UserContext'

function Comment({ id, author, createdAt, body, onReply, onReport, onDelete, isReply = false }) {
  const { t } = useTranslation()
  const { currentUser } = useUser()

  // Admin ลบคอมเมนต์ใดก็ได้ (backend อนุญาตอยู่แล้ว) — ไม่ต้องง้อ Report อีก, แสดงแค่ Delete
  // user ทั่วไปเห็นได้แค่: Report บนคอมเมนต์คนอื่น / Delete บนคอมเมนต์ตัวเอง เสมอรายการเดียว
  // จึงอยู่ตำแหน่ง action ด้านขวาเดียวกันทุกคอมเมนต์ (ห้ามให้ user ปกติลบคอมเมนต์คนอื่น)
  const isAdmin = currentUser?.role === 'admin'
  const isAuthor = currentUser?.id === author?.id
  const canReport = !!currentUser && !isAdmin && !isAuthor && !!onReport
  const canDelete = !!currentUser && (isAdmin || isAuthor) && !!onDelete
  const authorId = author?.id || author?.user_id
  
  return (
    <div className={`flex gap-3 py-3 ${isReply ? 'ml-8 sm:ml-12 border-l-2 border-line-soft pl-3' : ''}`}>
      {authorId ? (
        <Link
          to={`/profile/${encodeURIComponent(authorId)}`}
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 hover:opacity-80 transition-opacity"
        >
          <Avatar name={author?.name} src={author?.avatarUrl} size="sm" />
        </Link>
      ) : (
        <Avatar name={author?.name} src={author?.avatarUrl} size="sm" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            {authorId ? (
              <Link
                to={`/profile/${encodeURIComponent(authorId)}`}
                onClick={(e) => e.stopPropagation()}
                className="min-w-0 truncate text-sm font-bold text-ink hover:underline hover:text-highlight transition-colors"
              >
                {author?.name}
              </Link>
            ) : (
              <p className="min-w-0 truncate text-sm font-bold text-ink">{author?.name}</p>
            )}
            <p className="whitespace-nowrap text-xs text-muted">
              <span className="sm:hidden">{shortTimeAgo(createdAt)}</span>
              <span className="hidden sm:inline">{timeAgo(createdAt)}</span>
            </p>
          </div>
          {canReport && (
            <button type="button" onClick={() => onReport(id)} className="grid min-h-11 min-w-11 place-items-center text-muted hover:text-status-error transition-colors" aria-label={t('common.report')} title={t('common.report')}>
              <Flag size={14} />
            </button>
          )}
          {canDelete && (
            <button type="button" onClick={() => onDelete(id)} className="grid min-h-11 min-w-11 place-items-center text-muted hover:text-status-error transition-colors" aria-label={t('post.deleteComment')} title={t('post.deleteComment')}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
        <p className="mt-0.5 text-sm text-ink-soft leading-relaxed break-words">{body}</p>
        <div className="mt-1">
          <button 
            onClick={() => onReply(id, author?.name)} 
            className="min-h-11 text-xs font-semibold text-muted hover:text-brand flex items-center gap-1 transition-colors"
          >
            <Reply size={12} /> {t('post.reply', 'Reply')}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function CommentSection({ comments = [], onSubmit, onReportComment, onDeleteComment, inputRef, prompt }) {
  const [draft, setDraft] = useState('')
  const [replyingTo, setReplyingTo] = useState(null) // { id, name }
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { t } = useTranslation()
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const deletingRef = useRef(false)
  async function handleDelete() {
    if (!deleteTarget || deletingRef.current) return
    deletingRef.current = true
    setIsDeleting(true)
    try {
      if (await onDeleteComment(deleteTarget)) {
        if (replyingTo?.id === deleteTarget) setReplyingTo(null)
        setDeleteTarget(null)
      }
    } finally {
      deletingRef.current = false
      setIsDeleting(false)
    }
  }
  // M4-C1: guard แบบ synchronous กัน double-click/double-Enter/click+Enter ที่ยิง onSubmit
  // ซ้อนกันใน tick ใกล้กัน — release ใน finally เสมอ failure จะได้ retry ได้, success ส่งใหม่ได้
  // (ไม่ dedup ตาม text: ส่งข้อความเดิมหลัง request แรกจบยังได้ตามปกติ)
  const submitGuardRef = useRef(null)
  if (!submitGuardRef.current) submitGuardRef.current = createPendingGuard()

  // Group comments
  const { parents, childrenByParentId } = useMemo(() => {
    const parents = []
    const childrenByParentId = Object.create(null)
    
    comments.forEach(c => {
      if (c.parentId) {
        if (!childrenByParentId[c.parentId]) childrenByParentId[c.parentId] = []
        childrenByParentId[c.parentId].push(c)
      } else {
        parents.push(c)
      }
    })
    
    // Sort children chronologically (oldest first for replies usually makes more sense)
    // The backend returns latest first, so reverse to show oldest reply at top
    Object.values(childrenByParentId).forEach(arr => arr.reverse())
    
    return { parents, childrenByParentId }
  }, [comments])

  async function handleSubmit(e) {
    e.preventDefault()
    const body = draft.trim()
    if (!body) return
    if (!submitGuardRef.current.acquire()) return
    const submittedDraft = draft
    const submittedReply = replyingTo
    setIsSubmitting(true)
    try {
      const success = await onSubmit(body, submittedReply?.id)
      if (success !== false) {
        setDraft(current => current === submittedDraft ? '' : current)
        setReplyingTo(current => current === submittedReply ? null : current)
      }
    } finally {
      setIsSubmitting(false)
      submitGuardRef.current.release()
    }
  }

  function handleReply(parentId, parentName) {
    setReplyingTo({ id: parentId, name: parentName })
    inputRef?.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    inputRef?.current?.focus()
  }

  function cancelReply() {
    setReplyingTo(null)
  }

  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-sm">
      <h2 className="text-lg font-bold text-ink">{t('post.comments')}</h2>
      {prompt && <p className="mt-1 text-sm text-ink-soft">{prompt}</p>}

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2">
        {replyingTo && (
          <div className="flex items-center justify-between bg-surface-glass px-3 py-1.5 rounded-lg border border-line-soft text-sm">
            <span className="text-muted flex items-center gap-1">
              <Reply size={14} className="inline" /> 
              {t('post.replyingTo', 'Replying to')} <strong className="text-ink">{replyingTo.name}</strong>
            </span>
            <button type="button" onClick={cancelReply} className="text-muted hover:text-ink min-w-11 min-h-11 flex items-center justify-center">
              <X size={14} />
            </button>
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-3">
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={prompt || t('post.commentPh')}
            placeholder={prompt || t('post.commentPh')}
            rows={2}
            className="min-w-0 flex-1 resize-none rounded-xl border border-line-soft bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand-accent"
          />
          <button
            type="submit"
            disabled={isSubmitting || !draft.trim()}
            className="self-end rounded-full bg-brand-accent px-4 py-2 text-sm font-semibold text-canvas transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 shrink-0 min-h-11"
          >
            {t('post.postComment')}
          </button>
        </div>
      </form>

      <div className="mt-2 divide-y divide-line-soft">
        {comments.length === 0 && (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-surface-glass text-muted">
              <MessageSquare size={20} aria-hidden="true" />
            </div>
            <p className="text-sm font-bold text-ink">{t('post.startDiscussion')}</p>
            <p className="mt-1 text-xs text-muted">{t('post.beTheFirst')}</p>
          </div>
        )}
        {parents.map((parent) => (
          <div key={parent.id} className="divide-y divide-line-soft/30">
            <Comment {...parent} onReply={handleReply} onReport={onReportComment} onDelete={onDeleteComment ? setDeleteTarget : undefined} />
            {(childrenByParentId[parent.id] || []).map(child => (
              <Comment key={child.id} {...child} onReply={() => handleReply(parent.id, child.author?.name)} onReport={onReportComment} onDelete={onDeleteComment ? setDeleteTarget : undefined} isReply={true} />
            ))}
          </div>
        ))}
      </div>
      <Modal open={deleteTarget !== null} onClose={() => { if (!deletingRef.current) setDeleteTarget(null) }} title={t('post.deleteComment')}
        footer={<>
          <button type="button" disabled={isDeleting} onClick={() => setDeleteTarget(null)} className="dialog-secondary">{t('common.cancel')}</button>
          <button type="button" disabled={isDeleting} onClick={handleDelete} className="dialog-danger">{t(isDeleting ? 'post.deletingComment' : 'common.delete')}</button>
        </>}>
        <p className="text-sm text-ink-soft">{t('post.confirmDeleteComment')}</p>
      </Modal>
    </section>
  )
}
