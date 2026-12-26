// หน้าที่: อ่าน ทำเครื่องหมาย และลบแจ้งเตือน (/api/notifications)
import { assertId, assertString, isPlainObject, readJsonBody, requestErrorResponse } from '../lib/request-guard.js';

const jsonResponse = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
});

export async function onRequest({ request, env, data: auth }) {
  const db = env.tear_of_god_db;
  const userId = auth.user?.id;
  if (!userId) return jsonResponse({ success: false, error: 'Unauthorized' }, 401);

  try {
    if (request.method === 'GET') {
      const url = new URL(request.url);
      const unreadQuery = () => db.prepare(env.NOTIFICATION_UNREAD_COUNTS === 'true' ? `
        SELECT unread_count AS count FROM notification_unread_counts WHERE user_id = ?
      ` : `
        SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0
      `).bind(userId).first();
      // The closed bell needs only its badge. Avoid list joins and cleanup on
      // every tick; the scheduled worker and full list GET retain the 24h purge.
      if (url.searchParams.get('count_only') === '1') {
        const unreadRow = await unreadQuery();
        return jsonResponse({ success: true, unreadCount: unreadRow?.count || 0 });
      }
      const limit = Math.min(Math.max(1, parseInt(url.searchParams.get('limit') || '20', 10) || 20), 50);
      // Lazy per-user purge: read notifications are kept 24h from read_at, then
      // physically deleted from D1. Deletes only is_read=1 rows, so the exact
      // unread counter (trigger fires on OLD.is_read = 0 only) never changes.
      await db.prepare(`
        DELETE FROM notifications
        WHERE user_id = ?1
          AND is_read = 1
          AND read_at IS NOT NULL
          AND read_at <= datetime('now', '-24 hours')
      `).bind(userId).run();
      const [{ results }, unreadRow] = await Promise.all([
        db.prepare(`
          WITH recent AS (
            SELECT * FROM (
              SELECT * FROM notifications WHERE user_id = ?1 AND is_read = 0
              ORDER BY created_at DESC, id DESC LIMIT ?2
            )
            UNION ALL
            SELECT * FROM (
              SELECT * FROM notifications
              WHERE user_id = ?1 AND is_read = 1
                AND (read_at IS NULL OR read_at > datetime('now', '-24 hours'))
              ORDER BY created_at DESC, id DESC LIMIT ?2
            )
          )
          SELECT n.*, actor.username AS actor_username, actor.avatar_url AS actor_avatar_url,
                 target.title AS ranking_title, topic_template.title AS template_title
          FROM recent n
          LEFT JOIN profiles actor ON actor.id = n.actor_id
          LEFT JOIN rankings target ON target.id = n.ranking_id
          LEFT JOIN templates topic_template ON topic_template.id = n.template_id
          ORDER BY n.created_at DESC, n.id DESC
          LIMIT ?2
        `).bind(userId, limit).all(),
        // Opt in only after the transactional counter migration. The default
        // remains compatible with existing databases; counters are never cached.
        unreadQuery(),
      ]);

      return jsonResponse({ success: true, data: results || [], unreadCount: unreadRow?.count || 0 });
    }

    if (request.method === 'POST') {
      const body = await readJsonBody(request);
      if (!isPlainObject(body)) return jsonResponse({ success: false, error: 'Invalid request' }, 400);
      const action = assertString(body.action, 'action', { min: 1, max: 20, trim: true });

      if (action === 'read') {
        const notificationId = assertId(body.id, 'id');
        // read_at is stamped on the first read only (unread -> read). Re-opening
        // an already-read row is a no-op here, so the 24h window never extends.
        await db.prepare(`
          UPDATE notifications
          SET
            is_read = 1,
            read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
          WHERE id = ? AND user_id = ? AND is_read = 0
        `).bind(notificationId, userId).run();
        return jsonResponse({ success: true });
      }

      if (action === 'read_all') {
        await db.prepare(`
          UPDATE notifications
          SET
            is_read = 1,
            read_at = CURRENT_TIMESTAMP
          WHERE user_id = ? AND is_read = 0
        `).bind(userId).run();
        return jsonResponse({ success: true });
      }

      if (action === 'delete') {
        const notificationId = assertId(body.id, 'id');
        // User-scoped hard delete. No counter math here: the exact unread
        // counter belongs to the notification_unread_counts triggers
        // (WHEN OLD.is_read = 0), so deleting an unread row decrements and
        // deleting a read row does not. idempotent: a row already removed by
        // the lazy 24h purge or the cron worker makes this a no-op success.
        await db.prepare(`
          DELETE FROM notifications
          WHERE id = ? AND user_id = ?
        `).bind(notificationId, userId).run();
        return jsonResponse({ success: true });
      }

      return jsonResponse({ success: false, error: 'Invalid action' }, 400);
    }

    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  } catch (error) {
    const invalid = requestErrorResponse(error);
    if (invalid) return invalid;
    console.error('Notification request failed:', error.message);
    return jsonResponse({ success: false, error: 'Service temporarily unavailable' }, 500);
  }
}
