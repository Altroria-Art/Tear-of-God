// หน้าที่: ตัวอย่างรูปส่งออกของค่าเฉลี่ยชุมชน (เรียก ExportCard)
import { useTranslation } from 'react-i18next';
import ExportCard from '../share/ExportCard';

/**
 * Backwards-compatibility wrapper for Community Average export preview.
 * Delegates directly to ExportCard so layout, geometry, tier rows, and item boxes
 * are 100% identical to Home Feed ranking exports.
 */
export default function CommunityAvgExportPreview({
  title,
  authorName,
  authorAvatar,
  postedAt,
  updatedText,
  hashtags,
  tiers = [],
  theme = 'light',
  shareLink = null,
  shareFormat = 'landscape',
  shareCta = null,
  shareQrHint = null,
  typeBadge = null,
}) {
  const { t } = useTranslation();
  const normalizedTiers = (tiers || []).map((t, idx) => ({
    tier: t.tier ?? t.label,
    color: t.color,
    index: t.index ?? idx,
    items: (t.items || []).map((it) => (
      typeof it === 'object'
        ? { name: it.name || it.title || '', image_url: it.image_url || it.image || null }
        : { name: String(it), image_url: null }
    )),
  }));

  return (
    <ExportCard
      title={title}
      authorName={authorName}
      authorAvatar={authorAvatar}
      postedAt={postedAt || updatedText}
      hashtags={hashtags}
      tiers={normalizedTiers}
      theme={theme}
      shareLink={shareLink}
      shareFormat={shareFormat}
      shareCta={shareCta}
      shareQrHint={shareQrHint}
      typeBadge={typeBadge || t('template.communityAverage')}
    />
  );
}
