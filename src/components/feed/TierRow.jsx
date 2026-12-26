// หน้าที่: แถว tier หนึ่งแถวบนการ์ด
import { useState } from 'react';
import TierLabel from '../tier/TierLabel';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import { normalizeImageUrl } from '../../lib/utils/images';
import { resolveTierColor } from '../../lib/editor/tiers';

function TierItem({ item, idx, onClick, compact = false }) {
  const { t } = useTranslation();
  const [imgError, setImgError] = useState(false);

  const itemName = typeof item === 'object' ? (item.name || item.title || item.item_id || t('common.unknownItem')) : (item || t('common.unknownItem'));
  const itemId = typeof item === 'object' ? (item.id ?? idx) : idx;
  const itemImg = typeof item === 'object' ? normalizeImageUrl(item.image_url || item.image) : null;

  return (
    <button
      type="button"
      aria-label={itemName}
      key={itemId}
      onClick={(e) => { e.stopPropagation(); onClick(itemName); }}
      className={`tier-tile ${(itemImg && !imgError) ? `tier-tile--image ${compact ? 'h-14 w-14' : 'h-18 w-18 sm:h-20 sm:w-20'}` : `tier-tile--text ${compact ? 'text-[13px]' : 'text-sm'}`}`}
      title={itemName}
    >
      {(itemImg && !imgError) ? (
        <img
          src={itemImg}
          alt={itemName || 'item'}
          className="w-full h-full object-cover pointer-events-none"
          loading="lazy"
          onError={() => setImgError(true)}
        />
      ) : (
        <span className="line-clamp-2 break-words">
          {itemName}
        </span>
      )}
    </button>
  );
}

export default function TierRow({ tier, color, index, items = [], compact = false, itemLimit = null }) {
  const { t } = useTranslation();
  const [selectedItem, setSelectedItem] = useState(null);
  const isLong = (tier || '').length > 2;
  const isEmpty = items.length === 0;
  const visibleItems = Number.isInteger(itemLimit) ? items.slice(0, itemLimit) : items;
  const remainingItems = items.length - visibleItems.length;

  return (
    <>
      <div style={{ '--tier-color': resolveTierColor(color, tier, index) || undefined }} className={`flex items-stretch rounded-xl overflow-hidden ${isEmpty ? 'min-h-[44px]' : 'min-h-[54px]'} bg-tag border border-line-soft transition-colors`}>
        <TierLabel
          label={tier}
          color={color}
          index={index}
          className={`${compact ? 'w-12' : 'w-16 sm:w-18'} font-black shrink-0 ${isLong ? 'text-xs' : 'text-lg'} flex items-center justify-center`}
        />

        <div className={`${compact ? 'p-1.5 gap-1.5' : 'p-2 sm:p-2.5 gap-2'} flex flex-wrap items-center flex-grow min-w-0`}>
          {isEmpty ? (
            <span className="px-2 text-xs italic text-muted font-medium select-none">
              {t('feed.emptyTier')}
            </span>
          ) : (
            <>
              {visibleItems.map((item, idx) => (
                <TierItem key={typeof item === 'object' ? (item.id ?? idx) : idx} item={item} idx={idx} onClick={setSelectedItem} compact={compact} />
              ))}
              {remainingItems > 0 && (
                <span className="grid h-10 min-w-10 place-items-center rounded-lg bg-surface-glass px-2 text-xs font-black text-ink-soft" aria-label={t('feed.moreItems', { count: remainingItems })}>
                  +{remainingItems}
                </span>
              )}
            </>
          )}
        </div>
      </div>
      <Modal open={!!selectedItem} onClose={() => setSelectedItem(null)} title={t('common.itemDetails', 'Item Details')}>
        <div className="text-center p-4">
          <p className="text-lg font-bold text-ink leading-relaxed break-words">{selectedItem}</p>
        </div>
      </Modal>
    </>
  );
}
