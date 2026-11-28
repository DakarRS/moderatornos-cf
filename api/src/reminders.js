// Birthday reminders for a private Discord channel: day and month only, no year or age.
// "The day" is the IST calendar day. Each reminder is claimed in birthday_posts before posting, so repeated cron runs do not double post.
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export function istDate(now) {
  const d = new Date(now.getTime() + 330 * 60000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}
const addDay = (p) => {
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
const iso = (p) => `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
// 29 February is celebrated on 28 February in years that have no 29 February.
const eff = (b, y) => (b.month === 2 && b.day === 29 && !leap(y) ? { m: 2, d: 28 } : { m: b.month, d: b.day });
const same = (e, p) => e.m === p.m && e.d === p.d;
const clean = (s) =>
  String(s)
    .replace(/[*_`~|>\\@#]/g, '')
    .trim();
export function dueReminders(rows, now) {
  const today = istDate(now),
    tom = addDay(today),
    out = {
      today: [],
      tomorrow: [],
      todayDate: iso(today),
      tomorrowDate: iso(tom),
      tomorrowLabel: `${tom.d} ${MONTHS[tom.m - 1]}`,
    };
  for (const b of rows) {
    if (!b.day || !b.month) continue; // incomplete entries are skipped
    if (same(eff(b, today.y), today)) out.today.push(b);
    if (same(eff(b, tom.y), tom)) out.tomorrow.push(b);
  }
  return out;
}
export const messages = (due) => ({
  today: due.today.length ? `Birthday today: ${due.today.map((b) => clean(b.name)).join(', ')}` : null,
  tomorrow: due.tomorrow.length
    ? `Birthday tomorrow (${due.tomorrowLabel}): ${due.tomorrow.map((b) => clean(b.name)).join(', ')}`
    : null,
});
const API = (env) => env.DISCORD_API_BASE || 'https://discord.com/api/v10';
async function send(env, content) {
  const r = await fetch(`${API(env)}/channels/${env.BIRTHDAY_CHANNEL_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  });
  if (!r.ok) throw new Error(`Discord answered ${r.status}`);
}
export async function channelStatus(env) {
  if (!env.BIRTHDAY_CHANNEL_ID) return 'channel not set';
  if (!env.DISCORD_BOT_TOKEN) return 'bot token not set';
  try {
    const r = await fetch(`${API(env)}/channels/${env.BIRTHDAY_CHANNEL_ID}`, {
      headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    });
    return r.ok
      ? 'bot can see the channel'
      : r.status === 403
        ? 'bot has no access to the channel (403)'
        : r.status === 404
          ? 'channel not found (404)'
          : `Discord answered ${r.status}`;
  } catch {
    return 'Discord not reachable';
  }
}
export async function postReminders(env, { now = new Date(), dry = false } = {}) {
  await env.DB.prepare(
    'create table if not exists birthday_posts(birthday_id integer not null, kind text not null, for_date text not null, posted_at text, primary key(birthday_id, kind, for_date))',
  ).run();
  const rows =
    (
      await env.DB.prepare(
        'select id, name, day, month from birthdays where day is not null and month is not null',
      ).all()
    ).results || [];
  const due = dueReminders(rows, now),
    res = {
      date: due.todayDate,
      today: due.today.map((b) => b.name),
      tomorrow: due.tomorrow.map((b) => b.name),
      posted: [],
      skipped: null,
    };
  if (dry) {
    res.would_post = messages(due);
    res.skipped = 'dry run, nothing posted or recorded';
    return res;
  }
  if (!env.BIRTHDAY_CHANNEL_ID || !env.DISCORD_BOT_TOKEN) {
    res.skipped = 'BIRTHDAY_CHANNEL_ID or DISCORD_BOT_TOKEN is not set, nothing posted';
    return res;
  }
  for (const [kind, list, date] of [
    ['tomorrow', due.tomorrow, due.tomorrowDate],
    ['today', due.today, due.todayDate],
  ]) {
    const claimed = [];
    for (const b of list) {
      const r = await env.DB.prepare(
        "insert or ignore into birthday_posts(birthday_id, kind, for_date, posted_at) values (?1,?2,?3,datetime('now'))",
      )
        .bind(b.id, kind, date)
        .run();
      if (r.meta.changes === 1) claimed.push(b);
    }
    if (!claimed.length) continue;
    const msg = messages({ ...due, [kind]: claimed })[kind];
    try {
      await send(env, msg);
      res.posted.push(kind);
    } catch (e) {
      for (const b of claimed)
        await env.DB.prepare('delete from birthday_posts where birthday_id=?1 and kind=?2 and for_date=?3')
          .bind(b.id, kind, date)
          .run();
      res.skipped = `${kind} failed: ${e.message}; will retry on the next cron run`;
    }
  }
  return res;
}
