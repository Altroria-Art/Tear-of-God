// หน้าที่: เพดานรวมต่อวันของการค้นหาและรายการที่อ่านฐานข้อมูลหลายแถว
// The Free plan allows 5,000,000 D1 rows read per UTC day for the whole site. Searches and long
// lists stop at this share, which leaves the rest for topics, posts, profiles and the home feed.
const DAILY_HEAVY_ROWS = 3_000_000;
// Charged before the query runs. Also keeps the counter's own writes far below the write quota.
const MINIMUM_CHARGE = 250;
const DAY_MS = 86400000;

// Runs load(env) with a database that counts the rows it reads, then charges the real cost.
export async function withReadBudget(context, load) {
  const db = context.env.tear_of_god_db;
  const now = Date.now();
  const midnight = (Math.floor(now / DAY_MS) + 1) * DAY_MS;
  // auth_attempts is the existing expiring-counter table.
  const key = `heavy-rows:${new Date(now).toISOString().slice(0, 10)}`;
  let hasRoom;
  try {
    const { results } = await db.prepare(`
      INSERT INTO auth_attempts (key, attempts, expires_at) VALUES (?1, ?2, ?3)
      ON CONFLICT(key) DO UPDATE SET attempts = attempts + ?2 WHERE attempts < ?4
      RETURNING attempts
    `).bind(key, MINIMUM_CHARGE, midnight, DAILY_HEAVY_ROWS).all();
    hasRoom = results.length > 0;
  } catch (error) {
    // Reading must keep working when the daily write quota is the one that ran out.
    console.error('Read budget unavailable:', error?.message);
    hasRoom = true;
  }
  if (!hasRoom) {
    return Response.json(
      { success: false, code: 'DAILY_SEARCH_LIMIT', error: 'Search has reached its daily limit' },
      { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(Math.ceil((midnight - now) / 1000)) } }
    );
  }

  let rows = 0;
  try {
    return await load({ ...context.env, tear_of_god_db: countingDatabase(db, read => { rows += read; }) });
  } finally {
    if (rows > MINIMUM_CHARGE) {
      const charge = db.prepare('UPDATE auth_attempts SET attempts = attempts + ? WHERE key = ?')
        .bind(rows - MINIMUM_CHARGE, key).all()
        .catch(error => console.error('Read budget charge failed:', error?.message));
      if (typeof context.waitUntil === 'function') context.waitUntil(charge);
      else await charge;
    }
  }
}

// The D1 methods used by this app, reporting meta.rows_read of every result.
function countingDatabase(db, onRead) {
  const count = result => { onRead(result.meta?.rows_read || 0); return result; };
  const wrap = statement => ({
    statement,
    bind: (...args) => wrap(statement.bind(...args)),
    all: async () => count(await statement.all()),
    run: async () => count(await statement.run()),
    first: async () => count(await statement.all()).results[0] ?? null,
  });
  return {
    prepare: sql => wrap(db.prepare(sql)),
    batch: async list => (await db.batch(list.map(item => item.statement))).map(count),
  };
}
