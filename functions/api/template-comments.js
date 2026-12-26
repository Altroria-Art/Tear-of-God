// หน้าที่: คอมเมนต์ของค่าเฉลี่ยชุมชน (/api/template-comments)
// คอมเมนต์ของ Community Average — ผูกกับ template_id (ดู template-votes.js ทำไมถึงเป็น template)
// - GET  /api/template-comments?template_id=..  → รายการคอมเมนต์ (LIMIT 200)
// - POST /api/template-comments  body: { template_id, user_id, content } → สร้างคอมเมนต์
import { INPUT_LIMITS, assertId, assertString, consumeMemoryRateLimit, isPlainObject, rateLimitResponse, readJsonBody, requestErrorResponse } from '../lib/request-guard.js';
import { deleteComment } from '../lib/comment-delete.js';
import { fetchTemplateReactionCounts } from '../lib/template-reactions.js';
import { fetchCommentSnapshot } from '../lib/comment-snapshot.js';

export async function onRequest(context) {
  const { request, env, data: auth } = context;
  const db = env.tear_of_god_db;
  const jsonResponse = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } });

  const url = new URL(request.url);
  const templateId = url.searchParams.get('template_id');

  try {
    if (request.method === 'DELETE') return await deleteComment(request, db, auth.user, true);
    // 🟢 [GET] ดึงคอมเมนต์ทั้งหมดของ Community Average ของเทมเพลตนี้
    if (request.method === 'GET') {
      if (!templateId) return jsonResponse({ success: false, error: 'Missing template_id' }, 400);
      assertId(templateId, 'template_id');

      const includeReactions = url.searchParams.get('include_reactions') === '1';
      const sharedSnapshot = url.searchParams.get('shared_snapshot') === '1';
      const snapshot = await fetchCommentSnapshot(context, templateId, { template: true, includeReactions: includeReactions && sharedSnapshot });
      let reactionResult;
      if (includeReactions) {
        if (sharedSnapshot) {
          const userVote = auth.user?.id ? await db.prepare(
            'SELECT vote_type FROM template_reactions WHERE template_id = ? AND user_id = ?'
          ).bind(templateId, auth.user.id).first() : null;
          reactionResult = { success: true, ...snapshot.reactions, userVote: userVote?.vote_type ?? null };
        } else {
          reactionResult = { success: true, ...await fetchTemplateReactionCounts(db, templateId, auth.user?.id) };
        }
      }
      return jsonResponse({ success: true, data: snapshot.data, comments_count: snapshot.comments_count, reactionResult });
    }

    // 🟢 [POST] สร้างคอมเมนต์ใหม่
    if (request.method === 'POST') {
      const user_id = auth.user.id;
      const gate = consumeMemoryRateLimit('template-comment-create', user_id, { limit: 10, windowSeconds: 3600 });
      if (!gate.allowed) return rateLimitResponse(gate);
      const body = await readJsonBody(request);
      if (!isPlainObject(body)) return jsonResponse({ success: false, error: 'Invalid request' }, 400);
      const template_id = assertId(body.template_id, 'template_id');
      const parent_id = assertId(body.parent_id, 'parent_id', { optional: true }) || null;
      const content = assertString(body.content, 'content', { min: 1, max: INPUT_LIMITS.comment, trim: true });

      // Middleware already verified the session and loaded this profile from D1.
      const template = await db.prepare('SELECT id FROM templates WHERE id = ?').bind(template_id).first();
      if (!template) return jsonResponse({ success: false, error: 'เทมเพลตไม่มีอยู่ในระบบ' }, 404);

      if (parent_id) {
        const parent = await db.prepare('SELECT id FROM template_comments WHERE id = ? AND template_id = ?').bind(parent_id, template_id).first();
        if (!parent) return jsonResponse({ success: false, error: 'คอมเมนต์ที่ต้องการตอบกลับไม่มีอยู่จริง' }, 404);
      }

      const commentId = crypto.randomUUID();
      await db.prepare(
        'INSERT INTO template_comments (id, template_id, user_id, content, parent_id) VALUES (?1, ?2, ?3, ?4, ?5)'
      ).bind(commentId, template_id, user_id, content, parent_id).run();

      const { results } = await db.prepare(`
        SELECT c.*, p.username, p.avatar_url
        FROM template_comments c
        LEFT JOIN profiles p ON c.user_id = p.id
        WHERE c.id = ?
      `).bind(commentId).all();

      const count = await db.prepare('SELECT COUNT(*) AS count FROM template_comments WHERE template_id = ?').bind(template_id).first();
      return jsonResponse({ success: true, data: results[0], comments_count: count?.count || 0 }, 201);
    }

    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  } catch (err) {
    const invalid = requestErrorResponse(err);
    if (invalid) return invalid;
    console.error('Template comment request failed:', err.message);
    return jsonResponse({ success: false, error: 'Service temporarily unavailable' }, 500);
  }
}
