// หน้าที่: ส่งเหตุการณ์เมื่อเปิดหน้าต่าง ๆ
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackEvent } from '../../lib/analytics';

function routeEvents(pathname, search) {
  if (pathname === '/') {
    return [{ name: 'feed_view', entityType: 'feed', entityId: 'home' }];
  }

  const templateMatch = pathname.match(/^\/template\/([^/]+)$/);
  if (templateMatch) {
    return [{ name: 'template_view', entityType: 'template', entityId: templateMatch[1] }];
  }

  const postMatch = pathname.match(/^\/post\/([^/]+)$/);
  if (postMatch) {
    return [{ name: 'post_view', entityType: 'ranking', entityId: postMatch[1] }];
  }

  const communityMatch = pathname.match(/^\/template\/([^/]+)\/community$/);
  if (communityMatch) {
    return [{ name: 'community_view', entityType: 'template', entityId: communityMatch[1] }];
  }

  if (pathname === '/create') {
    return [{ name: 'ranking_start', entityType: null, entityId: null }];
  }

  if (pathname === '/rank') {
    const params = new URLSearchParams(search);
    const templateId = params.get('template');
    return templateId
      ? [{ name: 'ranking_start', entityType: 'template', entityId: templateId }]
      : [];
  }

  return [];
}

export default function AnalyticsTracker() {
  const location = useLocation();

  useEffect(() => {
    routeEvents(location.pathname, location.search).forEach((event) => {
      trackEvent(event.name, {
        entityType: event.entityType,
        entityId: event.entityId,
        onceKey: `route:${event.name}:${event.entityType}:${event.entityId}`,
      });
    });
  }, [location.pathname, location.search]);

  return null;
}
