// หน้าที่: หน้ารายการหัวข้อยอดนิยม
import BackButton from '../components/ui/BackButton';
import TierLoader from '../components/ui/TierLoader';
import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchTemplates } from '../lib/api';
import TemplateCard from '../components/template/TemplateCard';
import Pagination from '../components/ui/Pagination';
import SortDropdown from '../components/ui/SortDropdown';
import { ArrowLeftIcon } from '../components/ui/Icons';
import { useTranslation } from 'react-i18next';


const PAGE_SIZE = 12;
const SORT_OPTIONS = [
  { value: 'popular', labelKey: 'sort.popular' },
  { value: 'recent', labelKey: 'sort.recent' },
  { value: 'views', labelKey: 'sort.mostViewed' },
];

export default function PopularTemplates() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const sortOptions = SORT_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) }));

  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const sort = searchParams.get('sort') || 'popular';

  const [templates, setTemplates] = useState([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false
    async function load() {
      setIsLoading(true);
      setLoadError('');
      const { data, total, error } = await fetchTemplates({ page, limit: PAGE_SIZE, sort });
      if (cancelled) return;
      setLoadError(error || '');
      setTemplates(data || []);
      setTotal(total || 0);
      setIsLoading(false);
    }
    load();
    return () => { cancelled = true }
  }, [page, sort, retry]);

  const handleUseTemplate = (template) => {
    const next = `/rank?template=${encodeURIComponent(template.id)}`;
    navigate(next);
  };

  const setPage = (p) => {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(p));
    setSearchParams(next);
    document.getElementById('templates-header')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSortChange = (nextSort) => {
    const next = new URLSearchParams(searchParams);
    next.set('sort', nextSort);
    next.set('page', '1');
    setSearchParams(next);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const pageTitle =
    sort === 'recent'
      ? t('discover.recentTemplates')
      : sort === 'views'
      ? t('discover.mostViewedTemplates')
      : t('discover.popularTemplates');

  return (
    <div className="text-ink font-sans min-h-screen flex flex-col">
      <main className="flex-grow w-full max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div id="templates-header" className="mb-8 flex flex-wrap items-center justify-between gap-4 scroll-mt-20">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <BackButton fallback="/discover"
              className="rounded-full border border-line-soft p-2 text-ink-soft transition-colors hover:bg-surface-glass"
            >
              <ArrowLeftIcon className="h-5 w-5" />
            </BackButton>
            <div className="min-w-0">
              <h1 className="text-3xl font-extrabold tracking-tight text-ink">{pageTitle}</h1>
              <p className="text-sm text-muted">
                {total.toLocaleString()} {t('common.templates')}
                {totalPages > 1 && (
                  <span className="ml-1 text-ink-soft font-medium">
                    ({t('common.page')} {page}/{totalPages})
                  </span>
                )}
              </p>
            </div>
          </div>
          <SortDropdown value={sort} options={sortOptions} onChange={handleSortChange} label={t('discover.sort')} />
        </div>

        {loadError ? (
          <div role="alert" className="py-10 text-center">
            <p className="text-status-error">{loadError}</p>
            <button type="button" className="mt-4 rounded-xl bg-brand px-4 py-2 text-canvas" onClick={() => setRetry((n) => n + 1)}>{t('common.retry')}</button>
          </div>
        ) : isLoading ? (
          <TierLoader />
        ) : templates.length === 0 ? (
          <p className="text-muted text-center py-10">{t('discover.emptyTemplates')}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {templates.map((template) => (
              <TemplateCard compact key={template.id} template={template} onUse={handleUseTemplate} />
            ))}
          </div>
        )}

        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </main>
    </div>
  );
}





