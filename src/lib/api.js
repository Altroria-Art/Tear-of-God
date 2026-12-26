// หน้าที่: ฟังก์ชันเรียก API ทุกตัวของหน้าเว็บ แบ่งเป็นส่วนตามเรื่อง
import i18n from '../i18n';
import { createTemplateViewSessionGuard } from './refresh/templateViewSession';
import { beginDataChange } from './refresh/liveRefresh';
import { localizeApiResult } from './apiMessages';
import { trackEvent } from './analytics';

const readApiResponse = async response => localizeApiResult(await response.json(), response.status, i18n.t.bind(i18n));

// ตั้งค่าเป็นค่าว่าง เพื่อให้ยิงไปที่เซิร์ฟเวอร์เดียวกัน
const API_URL = '';
let sessionEpoch = 0;


async function apiFetch(url, { expireSession = !url.startsWith('/api/auth'), ...options } = {}) {
  const epoch = sessionEpoch;
  const method = (options.method || 'GET').toUpperCase();
  const finish = ['GET', 'HEAD', 'OPTIONS'].includes(method) ? () => {} : beginDataChange(url.split('?')[0], options.body);
  try {
    const response = await fetch(url, { credentials: 'same-origin', ...options });
    if (epoch === sessionEpoch && response.status === 401 && expireSession) window.dispatchEvent(new Event('tog-session-expired'));
    return response;
  } finally {
    finish();
  }
}

// 📍 In-flight GET dedup — ดู docs/plans/row-read-optimization-plan.md §4/§8: จาก trace จริงพบว่า
// URL เดียวกันถูกยิงซ้ำติดกันภายใน 2-3 วินาที 92 ครั้งจาก 855 request (เสีย 556,992 rows)
// ถ้ามี request เดียวกันค้างอยู่ (ยังไม่ resolve) ให้ใช้ promise เดิมแทนการยิง fetch ใหม่ซ้ำ —
// แก้ปัญหาได้ไม่ว่าสาเหตุต้นตอจะมาจากอะไร (context re-render, effect รีรัน, remount ฯลฯ)
const inFlightGET = new Map();

async function getJSON(url, options = {}) {
  if (!options.signal && inFlightGET.has(url)) return inFlightGET.get(url);
  const promise = apiFetch(url, options)
    .then(async (res) => {
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        throw new Error(`Expected JSON but received ${ct}`);
      }
      const json = await res.json();
      if (!res.ok) {
        json.success = false;
        json.error = json.error || res.statusText;
        json.status = res.status;
      }
      return localizeApiResult(json, res.status, i18n.t.bind(i18n));
    })
    .finally(() => {
      if (!options.signal && inFlightGET.get(url) === promise) inFlightGET.delete(url);
    });
  if (!options.signal) inFlightGET.set(url, promise);
  return promise;
}

// 📍 View counts we know first-hand from our own POST /api/templates (recordTemplateView).
// GET /api/templates is cacheable (docs/plans/discover-template-view-refresh-and-tracking-plan.md) —
// right after this tab records a view, a browser-cached list response can still report the
// pre-view number, which is exactly the "Discover shows stale Views" bug. We remember the
// authoritative count the server just handed back and merge it over any list response that is
// behind. Views only ever grow, so the larger of the two numbers is always the fresher one, and
// the entry deletes itself the moment the server response catches up — it can never pin a
// permanently wrong number, and the map cannot grow unbounded. In-memory only, per tab, never
// persisted.
const freshViewCounts = new Map(); // template_id -> view_count observed from our own POST
const recordTemplateViewForSession = createTemplateViewSessionGuard();

function rememberViewCount(templateId, viewCount) {
  if (templateId == null || viewCount == null) return;
  freshViewCounts.set(templateId, viewCount);
}

function applyFreshViewCounts(result) {
  if (!result?.data || freshViewCounts.size === 0) return result;
  // Build new objects — getJSON hands the SAME parsed object to every concurrent caller of the
  // same URL, so mutating it in place here would leak across every other consumer of that
  // response (e.g. Discover's two sections both reading the one fetchTemplates() result).
  const data = result.data.map((t) => {
    const fresh = freshViewCounts.get(t.id);
    if (fresh == null) return t;
    if (fresh <= (t.view_count ?? 0)) {
      // Server has caught up (or moved past, e.g. someone else also viewed it since) — stop overriding.
      freshViewCounts.delete(t.id);
      return t;
    }
    return { ...t, view_count: fresh };
  });
  return { ...result, data };
}

// ==========================================
// ส่วนที่ 1: ระบบสมาชิก (Auth)
// ==========================================

export async function registerUser({ email, password, username, university, faculty, major, year }) {
  try {
    const response = await apiFetch(`${API_URL}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', email, password, username, university, faculty, major, year })
    });
    return await readApiResponse(response);
  } catch {
    return { data: null, error: i18n.t('errors.serverUnreachable') };
  }
}

export async function loginUser({ email, password }) {
  try {
    const response = await apiFetch(`${API_URL}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', email, password })
    });
    return await readApiResponse(response);
  } catch {
    return { data: null, error: i18n.t('errors.serverUnreachable') };
  }
}

export async function syncGoogleUser(userData) {
  try {
    const response = await apiFetch(`${API_URL}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'google_sync', idToken: userData.idToken })
    });
    return await readApiResponse(response);
  } catch {
    return { data: null, error: i18n.t('errors.syncFailed') };
  }
}

// 📍 [เพิ่มใหม่]: ฟังก์ชันสำหรับอัปเดตโปรไฟล์
export async function updateProfile(_userId, profileData) {
  try {
    const response = await apiFetch(`${API_URL}/api/auth`, {
      expireSession: true,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_profile', ...profileData })
    });
    return await readApiResponse(response);
  } catch {
    return { data: null, error: i18n.t('errors.profileUpdateFailed') };
  }
}

// 📍 ฟังก์ชันสำหรับติดตั้ง/ถอดยศประจำตัว (Equip/Unequip Badge)
export async function equipBadge(badgeId, badgeMeta = null) {
  try {
    const response = await apiFetch(`${API_URL}/api/auth`, {
      expireSession: true,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'equip_badge',
        equipped_badge_id: badgeId ?? null,
        equipped_badge_meta: badgeMeta ?? null,
      })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.profileUpdateFailed') };
  }
}

// 📍 [เพิ่มใหม่]: ฟังก์ชันสำหรับอัปโหลดไฟล์รูปภาพไป R2
export async function uploadImage(file, userId) {
  try {
    const formData = new FormData();
    formData.append('file', file);

    if (userId) formData.append('user_id', userId);
    
    const response = await apiFetch(`${API_URL}/api/upload`, {
      method: 'POST',
      body: formData // ไม่ต้องตั้ง Content-Type เอง fetch จะจัดการ multipart form boundary ให้
    });
    return await readApiResponse(response);
  } catch {
    return { error: i18n.t('errors.uploadFailed') };
  }
}

// ==========================================
// ส่วนที่ 2: ระบบโพสต์จัดอันดับ (Rankings)
// ==========================================

export async function fetchRankings(filters) {
  try {
    let url = `${API_URL}/api/rankings`;
    
    if (typeof filters === 'object' && filters !== null) {
      // M1: ไม่เติม `_t=Date.now()` สำหรับ manual refresh แล้ว — HomeFeed สุ่ม seed ใหม่
      // + exclude ใหม่ทุกครั้งที่ refresh (refreshFeed) ทำให้ URL ต่างกันอยู่แล้ว dedup ไม่กลืน
      // และ browser cache ไม่ชน ของใหม่ยังได้ทุกรอบเหมือนเดิม
      const { hashtag, userId: _userId, authorId, templateId, sort, page, limit, feedType, seed, days, today, pin, exclude, fresh, seen, cursor } = filters;
      const params = new URLSearchParams();

      if (feedType) params.append('feed_type', feedType);
      if (cursor) params.append('cursor', cursor);
      if (fresh && feedType === 'trending' && page === 1) params.append('fresh', '1');
      if (seed != null) params.append('seed', seed);
      if (pin) params.append('pin', pin);
      if (exclude) params.append('exclude', Array.isArray(exclude) ? exclude.join(',') : String(exclude));
      if (seen) params.append('seen', Array.isArray(seen) ? seen.join(',') : String(seen));
      if (today) params.append('today', '1');
      if (days != null) params.append('days', days);
      if (hashtag) params.append('hashtag', hashtag.replace('#', ''));
      // authorId = กรองเฉพาะโพสต์ของผู้ใช้คนนี้ (ใช้ตอนดูโปรไฟล์คนอื่น)
      if (authorId) params.append('author_id', authorId);
      if (templateId) params.append('template_id', templateId);
      if (sort) params.append('sort', sort);
      if (page) params.append('page', page);
      if (limit) params.append('limit', limit);

      const queryStr = params.toString();
      if (queryStr) url += `?${queryStr}`;
    } 
    else if (typeof filters === 'string' && filters) {
      url += `?hashtag=${encodeURIComponent(filters.toLowerCase())}`;
    }
      
    return await getJSON(url);
  } catch (error) {
    console.error("fetchRankings error:", error);
    return { data: [], error: i18n.t('errors.fetchFailed') };
  }
}

export async function fetchRanking(postId, _userId) {
  try {
    const url = `${API_URL}/api/rankings?id=${postId}`;
    return await getJSON(url);
  } catch {
    return { data: null, error: i18n.t('errors.fetchFailed') };
  }
}

// 📍 ranking ล่าสุดของตัวเองบน template นี้ (CommunityAveragePage "ของฉัน vs ชุมชน") —
// lightweight กว่า fetchRankings({ templateId, authorId, limit: 1 }) ที่รัน enrich
// เต็มชุด (tiers/uses/histogram/follows) ทั้งที่หน้านี้ใช้แค่ ranking_items
// (tier + item name) — server ใช้ session user เอง (mine=1) ไม่เชื่อ author_id จาก client
export async function fetchMyRanking({ templateId } = {}) {
  try {
    if (!templateId) return { data: [], error: i18n.t('errors.fetchFailed') };
    return await getJSON(`${API_URL}/api/rankings?template_id=${encodeURIComponent(templateId)}&mine=1`);
  } catch (error) {
    console.error('fetchMyRanking error:', error);
    return { data: [], error: i18n.t('errors.fetchFailed') };
  }
}

// 📍 Taste Details lazy section (Profile modal): similar users + viewer match.
// Same endpoint, ?fields=similar mode — server derives the viewer from the
// session, the client viewerKey below is ONLY a cache key (never trusted).
// 60s TTL: taste snapshot semantics for one modal session; reopening within
// 60s reuses, otherwise refetches. Cap mirrors Navbar suggestionCache.
const SIMILAR_TTL_MS = 60 * 1000;
const SIMILAR_CACHE_MAX_ENTRIES = 50;
const similarCache = new Map(); // `${viewerKey}:${profileId}` -> { data, expiresAt }

export function invalidateSessionRequests() {
  sessionEpoch += 1;
  inFlightGET.clear();
  similarCache.clear();
}

export async function fetchSimilarUsers(profileId, viewerKey) {
  const epoch = sessionEpoch;
  try {
    if (!profileId) return { success: false, data: null, error: i18n.t('errors.fetchFailed') };
    const key = `${viewerKey ?? 'anon'}:${profileId}`;
    const hit = similarCache.get(key);
    if (hit && Date.now() < hit.expiresAt) return hit.data;
    // getJSON dedups concurrent identical URLs in-flight, so a remount while
    // the first request is pending does not fire a second request.
    const data = await getJSON(`${API_URL}/api/users?id=${encodeURIComponent(profileId)}&fields=similar`);
    if (epoch === sessionEpoch && data?.success !== false) {
      if (!similarCache.has(key) && similarCache.size >= SIMILAR_CACHE_MAX_ENTRIES) {
        similarCache.delete(similarCache.keys().next().value);
      }
      similarCache.set(key, { data, expiresAt: Date.now() + SIMILAR_TTL_MS });
    }
    return data;
  } catch (error) {
    console.error('fetchSimilarUsers error:', error);
    return { success: false, data: null, error: i18n.t('errors.fetchFailed') };
  }
}
// 📍 ดึงโปรไฟล์สาธารณะของผู้ใช้ (ใช้ตอนเปิดดูโปรไฟล์คนอื่นจากหน้าฟีด/โพสต์)
export async function fetchUserProfile(userId, _viewerId = null) {
  try {
    const url = `${API_URL}/api/users?id=${encodeURIComponent(userId)}`;
    return await getJSON(url);
  } catch (error) {
    console.error("fetchUserProfile error:", error);
    return { data: null, error: i18n.t('errors.profileFetchFailed') };
  }
}

// Pin one of the current user's published rankings to their Taste Identity.
// The server derives the user from the session cookie; userId is intentionally
// not sent so a client cannot pin on behalf of another account.
export async function setProfilePin(rankingId, pinned, position = 0) {
  try {
    const response = await apiFetch(`${API_URL}/api/profile-pins`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: pinned ? 'pin' : 'unpin',
        ranking_id: rankingId,
        position,
      }),
    });
    return await readApiResponse(response);
  } catch {
    return { error: i18n.t('errors.actionFailed') };
  }
}

export async function toggleFollow(_followerId, followingId, isFollowing) {
  try {
    const response = await apiFetch(`${API_URL}/api/follows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: isFollowing ? 'unfollow' : 'follow', following_id: followingId })
    });
    return await readApiResponse(response);
  } catch {
    return { error: i18n.t('errors.actionFailed') };
  }
}

export async function fetchFollowList(userId, type) {
  try {
    const url = `${API_URL}/api/follows?user_id=${encodeURIComponent(userId)}&type=${encodeURIComponent(type)}`;
    return await getJSON(url);
  } catch (error) {
    console.error("fetchFollowList error:", error);
    return { data: [], error: i18n.t('errors.fetchFailed') };
  }
}

// ติดตามหัวข้อ (แฮชแท็ก / หมวดหมู่ / เทมเพลต) — สถานะนี้เป็นของผู้ชมปัจจุบัน
export async function fetchTopicFollow(topicType, topicKey) {
  try {
    const params = new URLSearchParams({ topic_type: topicType, topic_key: topicKey });
    return await getJSON(`${API_URL}/api/topic-follows?${params.toString()}`);
  } catch (error) {
    console.error('fetchTopicFollow error:', error);
    return { success: false, isFollowing: false, followerCount: 0, error: i18n.t('errors.fetchFailed') };
  }
}

export async function fetchMyTopicFollows() {
  try {
    return await getJSON(`${API_URL}/api/topic-follows?mine=1`);
  } catch (error) {
    console.error('fetchMyTopicFollows error:', error);
    return { success: false, data: [], error: i18n.t('errors.fetchFailed') };
  }
}

export async function toggleTopicFollow(topicType, topicKey, isFollowing) {
  try {
    const response = await apiFetch(`${API_URL}/api/topic-follows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: isFollowing ? 'unfollow' : 'follow',
        topic_type: topicType,
        topic_key: topicKey,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) result.success = false;
    return result;
  } catch {
    return { success: false, error: i18n.t('errors.actionFailed') };
  }
}

export async function fetchNotifications(limit = 20, { countOnly = false, ...options } = {}) {
  try {
    const query = countOnly ? 'count_only=1' : `limit=${encodeURIComponent(limit)}`;
    return await getJSON(`${API_URL}/api/notifications?${query}`, { cache: 'no-store', ...options });
  } catch (error) {
    console.error('fetchNotifications error:', error);
    return { success: false, data: [], unreadCount: 0, error: i18n.t('errors.fetchFailed') };
  }
}

// กิจกรรมจากบัญชีที่ผู้ใช้กำลังติดตาม — เป็นข้อมูลเฉพาะผู้ชม จึงให้ API
// ตรวจ session เองและไม่ cache ข้ามผู้ใช้
export async function fetchFollowingActivity(limit = 20) {
  try {
    return await getJSON(`${API_URL}/api/activity?limit=${encodeURIComponent(limit)}`);
  } catch (error) {
    console.error('fetchFollowingActivity error:', error);
    return { success: false, data: [], error: i18n.t('errors.fetchFailed') };
  }
}

export async function markNotificationRead(id) {
  try {
    const response = await apiFetch(`${API_URL}/api/notifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? { action: 'read', id } : { action: 'read_all' }),
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.actionFailed') };
  }
}

export async function deleteNotification(id) {
  try {
    const response = await apiFetch(`${API_URL}/api/notifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete',
        id,
      }),
    });
    return await readApiResponse(response);
  } catch {
    return {
      success: false,
      error: i18n.t('errors.actionFailed'),
    };
  }
}

export async function createRanking(rankingData) {  try {
    const response = await apiFetch(`${API_URL}/api/rankings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rankingData)
    });
    
    const contentType = response.headers.get("content-type");
    if (!contentType || !contentType.includes("application/json")) {
       return { data: null, error: i18n.t('errors.apiNotFound') };
    }

    const result = await readApiResponse(response);
    if (result.error || !response.ok) {
       return {
         data: null,
         error: result.error,
         code: result.code,
         template_id: result.template_id,
         next_available_at: result.next_available_at,
         remaining_seconds: result.remaining_seconds,
         status: response.status,
       };
    }
    
    // Tracked here so every publish screen is counted.
    if (result.data?.id) trackEvent('ranking_publish', { entityType: 'ranking', entityId: result.data.id });
    return { data: result.data, error: null };
  } catch (error) {
    console.error("createRanking error:", error);
    return { data: null, error: i18n.t('errors.saveFailed') };
  }
}

// 📍 ลบโพสต์/Ranking ของผู้ใช้ (Self-Delete)
export async function deleteRanking(rankingId) {
  try {
    const response = await apiFetch(`${API_URL}/api/rankings`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: rankingId })
    });
    return await readApiResponse(response);
  } catch (error) {
    console.error("deleteRanking error:", error);
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}

// ==========================================
// ส่วนที่ 3: ระบบโหวต และ คอมเมนต์ (Interactive)
// ==========================================

export async function voteRanking({ rankingId, userId: _userId, voteType }) {
  try {
    const response = await apiFetch(`${API_URL}/api/votes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rankingId, voteType })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}

export async function deleteComment(id, isTemplateComment = false) {
  try {
    const response = await apiFetch(`/api/${isTemplateComment ? 'template-comments' : 'comments'}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) return { success: false, error: result.error || i18n.t('errors.commentDeleteFailed') };
    return result;
  } catch {
    return { success: false, error: i18n.t('errors.commentDeleteFailed') };
  }
}

export async function fetchSocialState(rankingIds, options = {}) {
  try {
    const ids = [...new Set(rankingIds)].slice(0, 40);
    return await getJSON(`/api/social-state?ranking_ids=${encodeURIComponent(ids.join(','))}`, { cache: 'no-store', ...options });
  } catch {
    return { success: false, error: i18n.t('errors.fetchFailed') };
  }
}

export async function fetchComments(rankingId, { sharedSnapshot = false, ...options } = {}) {
  try {
    const query = `ranking_id=${encodeURIComponent(rankingId)}${sharedSnapshot ? '&shared_snapshot=1' : ''}`;
    return await getJSON(`${API_URL}/api/comments?${query}`, { cache: sharedSnapshot ? 'default' : 'no-store', ...options });
  } catch {
    return { data: [], error: i18n.t('errors.commentFetchFailed') };
  }
}

export async function createComment({ ranking_id, user_id, content, parentId }) {
  try {
    const response = await apiFetch(`${API_URL}/api/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ranking_id, user_id, content, parent_id: parentId })
    });
    const result = await readApiResponse(response);
    return result;
  } catch {
    return { success: false, error: i18n.t('errors.commentFailed') };
  }
}

// ==========================================
// ส่วนที่ 4: ระบบเทมเพลต (Templates)
// ==========================================

// 📍 light=true = โหมด ?fields=meta (ข้าม community_average) ใช้เมื่อต้องการแค่
// title/description/tiers/template_items — ดู docs/plans/row-read-optimization-plan.md §5/§8, C6
// period: { days } หรือ { from, to } — กรอง Community Average ตามช่วงเวลา popularity
export async function fetchTemplate(templateId, { light = false, period = null } = {}) {
  try {
    let url = `${API_URL}/api/templates?id=${templateId}${light ? '&fields=meta' : ''}`;
    if (period?.days != null) url += `&days=${period.days}`;
    if (period?.from) url += `&from=${encodeURIComponent(period.from)}`;
    if (period?.to) url += `&to=${encodeURIComponent(period.to)}`;
    return await getJSON(url);
  } catch (error) {
    console.error("fetchTemplate error:", error);
    return { data: null, error: i18n.t('errors.templateFetchFailed') };
  }
}

export async function fetchTemplates({ hashtag, limit, page, sort, q, saved, suggest, fields, signal } = {}, options = {}) {
  try {
    const params = new URLSearchParams();
    if (suggest) params.set('suggest', '1');
    if (fields === 'meta') params.set('fields', 'meta');
    if (q) params.set('q', q);
    if (saved) params.set('saved', 'true');
    if (hashtag) params.append('hashtag', hashtag.replace('#', ''));
    if (limit) params.append('limit', limit);
    if (page) params.append('page', page);
    if (sort) params.append('sort', sort);

    const queryStr = params.toString();
    const fetchOptions = { ...options, ...(signal ? { signal } : {}) };
    const result = await getJSON(`${API_URL}/api/templates${queryStr ? `?${queryStr}` : ''}`, fetchOptions);
    return applyFreshViewCounts(result);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    console.error("fetchTemplates error:", error);
    return { data: [], error: i18n.t('errors.templateFetchFailed') };
  }
}

export async function fetchDiscoverBoards(ids, { signal } = {}) {
  if (!ids.length) return { success: true, data: [] };
  try {
    const params = new URLSearchParams({ ids: ids.join(',') });
    return await getJSON(`${API_URL}/api/discover-boards?${params}`, { signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return { data: [], error: i18n.t('errors.fetchFailed') };
  }
}

export async function fetchDiscoverPulse(window = 'now', { signal } = {}) {
  try {
    return await getJSON(`${API_URL}/api/discover-pulse?window=${encodeURIComponent(window)}`, { signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    console.error('fetchDiscoverPulse error:', error);
    return { data: null, error: i18n.t('errors.fetchFailed') };
  }
}

// ดึงรายการ hashtag ทั้งหมด พร้อมจำนวน template ที่ติดแท็กนั้น (แบ่งหน้า)
export async function fetchHashtags({ page, limit, sort, q, suggest, signal } = {}, options = {}) {
  try {
    const params = new URLSearchParams();
    if (suggest) params.set('suggest', '1');
    if (page) params.append('page', page);
    if (limit) params.append('limit', limit);
    if (sort) params.append('sort', sort);
    if (q) params.append('q', q);

    const queryStr = params.toString();
    const fetchOptions = { ...options, ...(signal ? { signal } : {}) };
    return await getJSON(`${API_URL}/api/hashtags${queryStr ? `?${queryStr}` : ''}`, fetchOptions);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    console.error("fetchHashtags error:", error);
    return { data: [], error: i18n.t('errors.hashtagFetchFailed') };
  }
}

// นับ view ให้ template — ฝั่ง API จะนับให้แค่ครั้งแรกที่ user คนนี้เปิดดู template นี้เท่านั้น
export async function recordTemplateView(templateId, userId) {
  try {
    const json = await recordTemplateViewForSession({
      templateId,
      userId,
      record: async () => {
        const response = await apiFetch(`${API_URL}/api/templates`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ template_id: templateId })
        });
        return readApiResponse(response);
      },
    });
    // จำเลข views ล่าสุดที่เพิ่งได้จาก server ไว้ ให้ fetchTemplates() หน้า Discover เอาไป
    // merge ทับ response ที่อาจโดน browser cache ค้าง (ดู
    // docs/plans/discover-template-view-refresh-and-tracking-plan.md)
    rememberViewCount(templateId, json?.views);
    return json;
  } catch (error) {
    console.error("recordTemplateView error:", error);
    return { success: false, error: i18n.t('errors.viewRecordFailed') };
  }
}

// ==========================================
// like/dislike/comment ของ Community Average (ผูกกับ template_id)
// ==========================================

// อ่านสถานะโหวตของผู้ใช้ + จำนวนรวมของ Community Average นี้ (ใช้ตอนเปิดหน้าเพื่อตั้งค่าเริ่มต้นการ์ด)
export async function fetchTemplateReaction({ templateId, userId: _userId, signal } = {}) {
  try {
    if (!templateId) return { success: true, userVote: null, likes: 0, dislikes: 0 };
    const params = new URLSearchParams();
    params.append('template_id', templateId);
    return await getJSON(`${API_URL}/api/template-votes?${params.toString()}`, { cache: 'no-store', signal });
  } catch (error) {
    console.error("fetchTemplateReaction error:", error);
    return { success: false, userVote: null, likes: 0, dislikes: 0 };
  }
}

// โหวต/สลับ/ยกเลิก like | dislike ให้ Community Average (voteType = 'like' | 'dislike' | null)
export async function voteTemplate({ templateId, userId: _userId, voteType }) {
  try {
    const response = await apiFetch(`${API_URL}/api/template-votes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_id: templateId, voteType })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}

// ดึงรายการคอมเมนต์ของ Community Average
export async function fetchTemplateComments(templateId, { includeReactions = false, sharedSnapshot = false, ...options } = {}) {
  try {
    const query = `template_id=${encodeURIComponent(templateId)}${includeReactions ? '&include_reactions=1' : ''}${sharedSnapshot ? '&shared_snapshot=1' : ''}`;
    return await getJSON(`${API_URL}/api/template-comments?${query}`, { cache: sharedSnapshot ? 'default' : 'no-store', ...options });
  } catch {
    return { data: [], error: i18n.t('errors.commentFetchFailed') };
  }
}

// 📍 ดึงรายชื่อผู้ใช้ทั้งหมดที่สร้าง ranking จาก template นี้ พร้อม profile data + ranking_items
// ใช้โดยหน้า Community Participants — ข้อมูลทั้งหมดถูกดึงมาครั้งเดียว แล้ว filter ในฝั่ง client
export async function fetchTemplateParticipants(templateId) {
  try {
    return await getJSON(`${API_URL}/api/template-participants?template_id=${templateId}`);
  } catch (error) {
    console.error('fetchTemplateParticipants error:', error);
    return { data: [], error: i18n.t('errors.fetchFailed') };
  }
}

// สร้างคอมเมนต์ใหม่ให้ Community Average — คืน object ใหม่พร้อม username/avatar_url
export async function createTemplateComment({ template_id, user_id, content, parentId }) {
  try {
    const response = await apiFetch(`${API_URL}/api/template-comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_id, user_id, content, parent_id: parentId })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.commentFailed') };
  }
}

// ==========================================
// ระบบแอดมิน (Admin)
// ==========================================

// 📍 ดึงสถิติภาพรวมของระบบ (ใช้กับหน้า Dashboard ของแอดมิน) — ส่ง user_id ของแอดมินไปด้วย
// ฝั่ง backend จะตรวจ role จาก DB ทุกครั้ง (functions/api/admin/_check.js) ถ้าไม่ใช่ admin คืน 403
export async function fetchAdminStats(_userId) {
  try {
    const url = `${API_URL}/api/admin?action=stats`;
    return await getJSON(url);
  } catch (error) {
    console.error("fetchAdminStats error:", error);
    return { data: null, error: i18n.t('errors.statsFetchFailed') };
  }
}

export async function fetchAdminAnalytics(days = 7) {
  try {
    return await getJSON(`${API_URL}/api/admin?action=analytics&days=${encodeURIComponent(days)}`);
  } catch (error) {
    console.error("fetchAdminAnalytics error:", error);
    return { data: null, error: i18n.t('errors.statsFetchFailed') };
  }
}

// 📍 ดึงรายชื่อผู้ใช้สำหรับหน้าแอดมิน (ค้นหา + แบ่งหน้า)
export async function fetchAdminUsers({ userId: _userId, q, role, page, limit } = {}) {
  try {
    const params = new URLSearchParams();
    if (q) params.append('q', q);
    if (role) params.append('role', role);
    if (page) params.append('page', page);
    if (limit) params.append('limit', limit);
    return await getJSON(`${API_URL}/api/admin/users?${params.toString()}`);
  } catch (error) {
    console.error("fetchAdminUsers error:", error);
    return { data: [], error: i18n.t('errors.userListFetchFailed') };
  }
}

// 📍 ตั้งบทบาท admin/user ให้ผู้ใช้
export async function setUserRole({ userId: _userId, targetId, role }) {
  try {
    const response = await apiFetch(`${API_URL}/api/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'set_role', target_id: targetId, role })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.roleSetFailed') };
  }
}

// 📍 ลบผู้ใช้
export async function deleteAdminUser({ userId: _userId, targetId }) {
  try {
    const response = await apiFetch(`${API_URL}/api/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', target_id: targetId })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.userDeleteFailed') };
  }
}

// 📍 ดึงรายการ ranking สำหรับหน้าแอดมิน (ค้นหา + แบ่งหน้า)
export async function fetchAdminRankings({ userId: _userId, q, page, limit } = {}) {
  try {
    const params = new URLSearchParams();
    if (q) params.append('q', q);
    if (page) params.append('page', page);
    if (limit) params.append('limit', limit);
    return await getJSON(`${API_URL}/api/admin/rankings?${params.toString()}`);
  } catch (error) {
    console.error("fetchAdminRankings error:", error);
    return { data: [], error: i18n.t('errors.rankingListFetchFailed') };
  }
}

// 📍 ลบ ranking/โพสต์
export async function deleteAdminRanking({ userId: _userId, targetId }) {
  try {
    const response = await apiFetch(`${API_URL}/api/admin/rankings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', target_id: targetId })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.postDeleteFailed') };
  }
}

// 📍 ดึงรายการ template สำหรับหน้าแอดมิน (ค้นหา + แบ่งหน้า)
export async function fetchAdminTemplates({ userId: _userId, q, page, limit } = {}) {
  try {
    const params = new URLSearchParams();
    if (q) params.append('q', q);
    if (page) params.append('page', page);
    if (limit) params.append('limit', limit);
    return await getJSON(`${API_URL}/api/admin/templates?${params.toString()}`);
  } catch (error) {
    console.error("fetchAdminTemplates error:", error);
    return { data: [], error: i18n.t('errors.templateListFetchFailed') };
  }
}

// 📍 ลบ template
export async function deleteAdminTemplate({ userId: _userId, targetId }) {
  try {
    const response = await apiFetch(`${API_URL}/api/admin/templates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', target_id: targetId })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.templateDeleteFailed') };
  }
}

// A2: creator ลบ template ตัวเอง (หรือ admin) — backend ตรวจสิทธิ์เอง
export async function deleteTemplate(templateId) {
  try {
    const response = await apiFetch(`${API_URL}/api/template-delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_id: templateId })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.templateDeleteFailed') };
  }
}

// ==========================================
// ระบบรายงาน template (Report)
// ==========================================

// 📍 รายงาน template (ผู้ใช้ทั่วไป) — แจ้งแอดมินว่าเทมเพลตไม่เหมาะสม
export async function reportTemplate({ templateId, reporterId: _reporterId, reason }) {
  try {
    const response = await apiFetch(`${API_URL}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_id: templateId, reason })
    });
    return { status: response.status, ...(await readApiResponse(response)) };
  } catch {
    return { success: false, error: i18n.t('errors.reportFailed') };
  }
}

// 📍 รายงานโพสต์ (ranking) — แจ้งแอดมินว่าโพสต์/ranking นั้นไม่เหมาะสม
export async function reportPost({ postId, reporterId: _reporterId, reason }) {
  try {
    const response = await apiFetch(`${API_URL}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ranking_id: postId, reason })
    });
    return { status: response.status, ...(await readApiResponse(response)) };
  } catch {
    return { success: false, error: i18n.t('errors.reportFailed') };
  }
}

// 📍 ดึงรายการรายงานสำหรับหน้าแอดมิน (กรองตามสถานะ + แบ่งหน้า)
export async function fetchAdminReports({ userId: _userId, status, page, limit } = {}) {
  try {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (page) params.append('page', page);
    if (limit) params.append('limit', limit);
    return await getJSON(`${API_URL}/api/admin/reports?${params.toString()}`);
  } catch (error) {
    console.error("fetchAdminReports error:", error);
    return { data: [], error: i18n.t('errors.reportListFetchFailed') };
  }
}

export async function fetchAdminPendingCount() {
  try {
    return await getJSON(`${API_URL}/api/admin/reports?count=pending`);
  } catch (error) {
    console.error("fetchAdminPendingCount error:", error);
    return { success: false, pending_count: 0, error: i18n.t('errors.reportListFetchFailed') };
  }
}

// 📍 ตั้งสถานะรายงาน (resolved/dismissed/pending)
export async function setReportStatus({ userId: _userId, targetId, status }) {
  try {
    const response = await apiFetch(`${API_URL}/api/admin/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'set_status', target_id: targetId, status })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.reportStatusFailed') };
  }
}

// Delete reported content while retaining its report and moderation history.
export async function deleteReportedContent(targetId) {
  try {
    const response = await apiFetch(`${API_URL}/api/admin/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_content', target_id: targetId })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('admin.deleteContentFailed') };
  }
}

export async function fetchBookmarkedTemplateIds(options = {}) {
  try {
    const res = await getJSON(`${API_URL}/api/bookmarks`, options);
    return res?.success !== false && Array.isArray(res?.data) ? res.data : null;
  } catch (err) {
    console.error('fetchBookmarkedTemplateIds error:', err);
    return null;
  }
}

export async function saveTemplate(templateId, saved) {
  try {
    const response = await apiFetch("/api/bookmarks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template_id: templateId, saved }) });
    return await readApiResponse(response);
  } catch { return { success: false, error: i18n.t("errors.serverUnreachable") }; }
}

// 📍 รายงานคอมเมนต์ — แจ้งแอดมินว่าคอมเมนต์นั้นไม่เหมาะสม
export async function reportComment(commentId, isTemplateComment, reason) {
  try {
    const body = isTemplateComment 
      ? { template_comment_id: commentId, reason }
      : { comment_id: commentId, reason };
      
    const response = await apiFetch(`${API_URL}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return { status: response.status, ...(await readApiResponse(response)) };
  } catch {
    return { success: false, error: i18n.t('errors.reportFailed') };
  }
}

// 📍 ลบคอมเมนต์ (ฝั่งแอดมิน)
export async function deleteAdminComment(commentId, isTemplateComment) {
  try {
    const response = await apiFetch(`${API_URL}/api/admin/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', target_id: commentId, is_template_comment: isTemplateComment })
    });
    const result = await readApiResponse(response);
    return result;
  } catch {
    return { success: false, error: i18n.t('errors.commentDeleteFailed') };
  }
}


// 📍 ส่งอีเมลลืมรหัสผ่าน
export async function forgotPassword(email) {
  try {
    const response = await apiFetch(`${API_URL}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'forgot_password', email })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}

// 📍 รีเซ็ตรหัสผ่านด้วย Token
export async function verifyResetCode({ email, code }) {
  try {
    const response = await apiFetch(`${API_URL}/api/auth`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify_reset_code', email, code })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}

export async function resetPassword({ token, email, code, password }) {
  try {
    const response = await apiFetch(`${API_URL}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset_password', token, email, code, password })
    });
    return await readApiResponse(response);
  } catch {
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}

// ==========================================
// ส่วนที่ 8: ระบบดวลรสนิยม (Duel System)
// ==========================================

export async function submitDuel({ template_id, opponent_ranking_id, items, title, description }) {
  try {
    const response = await apiFetch(`${API_URL}/api/duels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_id, opponent_ranking_id, items, title, description }),
    });
    const result = await readApiResponse(response);
    return result;
  } catch {
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}

export async function fetchDuel(duelId) {
  try {
    const res = await getJSON(`${API_URL}/api/duels?id=${encodeURIComponent(duelId)}`);
    return res;
  } catch {
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}

export async function fetchUserDuels({ userId, page = 1, limit = 10 } = {}) {
  try {
    const res = await getJSON(
      `${API_URL}/api/duels?user_id=${encodeURIComponent(userId)}&page=${page}&limit=${limit}`
    );
    return res;
  } catch {
    return { success: false, error: i18n.t('errors.serverUnreachable') };
  }
}
