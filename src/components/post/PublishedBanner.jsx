// หน้าที่: กล่องชวนแชร์หลังโพสต์อันดับเสร็จ
import { Image, Share2, Users, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function PublishedBanner({ templateId, onShare, onSaveImage, onClose }) {
  const { t } = useTranslation();
  return (
    <section role="status" className="published-banner mt-3">
      <button type="button" onClick={onClose} aria-label={t('common.close')} className="published-banner-close"><X size={18} /></button>
      <h2 className="text-xl font-black">{t('post.publishedTitle')}</h2>
      <p className="mt-1 text-sm">{t('post.publishedHint')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onShare} className="play-button gap-2"><Share2 size={16} />{t('post.publishedShare')}</button>
        <button type="button" onClick={onSaveImage} className="opinion-secondary gap-2"><Image size={16} />{t('post.publishedStory')}</button>
        {templateId && (
          <Link to={`/template/${encodeURIComponent(templateId)}/community`} className="opinion-secondary gap-2"><Users size={16} />{t('post.publishedCompare')}</Link>
        )}
      </div>
    </section>
  );
}
