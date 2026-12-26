// หน้าที่: ป้ายแฮชแท็กพร้อมจำนวน
import { Link } from 'react-router-dom';
import { formatCount } from '../../lib/utils/format';

export default function HashtagPill({ tag, count }) {
  const cleanTag = tag.replace('#', '');
  return (
    <Link
      to={`/discover/hashtag/${encodeURIComponent(cleanTag)}`}
      className="min-h-11 min-w-0 break-words px-3 py-2.5 bg-surface-glass border border-line-soft rounded-xl text-brand-accent hover:bg-surface hover:text-brand hover:border-line transition-all font-bold text-sm shadow-sm hover:-translate-y-0.5 text-center"
    >
      {tag} <span className="text-muted font-normal ml-1">({formatCount(count)})</span>
    </Link>
  );
}



