// Birthday calendar. Admin only, nothing here is public.
import { postReminders, channelStatus } from './reminders.js';
export const BIRTHDAYS_SQL = `create table if not exists birthdays(id integer primary key, name text not null, country text, day integer, month integer, year integer, person_id integer references people(id) on delete set null, created_at text, updated_at text);`;
const DIM = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function clean(b) {
  const name = String(b.name ?? '')
    .trim()
    .slice(0, 80);
  if (!name) return { err: 'Name is required.' };
  const country = b.country ? String(b.country).trim().slice(0, 60) : null;
  const n = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  const day = n(b.day),
    month = n(b.month),
    year = n(b.year),
    person_id = n(b.person_id);
  if (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) return { err: 'Month must be 1 to 12.' };
  if (day !== null && (!Number.isInteger(day) || day < 1 || day > (month ? DIM[month - 1] : 31)))
    return { err: 'That day does not exist in that month.' };
  if (year !== null && (!Number.isInteger(year) || year < 1900 || year > new Date().getUTCFullYear()))
    return { err: 'Year must be a real past year.' };
  if (person_id !== null && !Number.isInteger(person_id)) return { err: 'Bad person.' };
  return { v: { name, country, day, month, year, person_id } };
}
export function mountBirthdays(app, { J, all, first, run, adminOnly }) {
  const Q =
    'select b.id, b.name, b.country, b.day, b.month, b.year, b.person_id, p.display_name as person_name from birthdays b left join people p on p.id = b.person_id order by b.month is null, b.month, b.day is null, b.day, b.name';
  // Dry run: what would be posted for a date (default today). check=1 also tests channel access.
  app.get('/admin-api/birthdays/reminders', adminOnly, async (c) => {
    const d = c.req.query('date');
    let now = new Date();
    if (d) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)))
        return J({ message: 'Date must be YYYY-MM-DD.' }, 422);
      now = new Date(d + 'T05:30:00+05:30');
    }
    const r = await postReminders(c.env, { now, dry: true });
    return J({
      ...r,
      channel_set: !!c.env.BIRTHDAY_CHANNEL_ID,
      bot_set: !!c.env.DISCORD_BOT_TOKEN,
      channel: c.req.query('check') ? await channelStatus(c.env) : undefined,
    });
  });
  app.get('/admin-api/birthdays', adminOnly, async (c) => J({ data: await all(c.env, Q) }));
  app.post('/admin-api/birthdays', adminOnly, async (c) => {
    const { v, err } = clean(await c.req.json().catch(() => ({})));
    if (err) return J({ message: err }, 422);
    if (v.person_id !== null && !(await first(c.env, 'select 1 from people where id = ?1', v.person_id)))
      return J({ message: 'Unknown person.' }, 422);
    const r = await first(
      c.env,
      "insert into birthdays (name, country, day, month, year, person_id, created_at, updated_at) values (?1,?2,?3,?4,?5,?6,datetime('now'),datetime('now')) returning id",
      v.name,
      v.country,
      v.day,
      v.month,
      v.year,
      v.person_id,
    );
    return J({ id: r.id }, 201);
  });
  app.put('/admin-api/birthdays/:id{[0-9]+}', adminOnly, async (c) => {
    const { v, err } = clean(await c.req.json().catch(() => ({})));
    if (err) return J({ message: err }, 422);
    if (v.person_id !== null && !(await first(c.env, 'select 1 from people where id = ?1', v.person_id)))
      return J({ message: 'Unknown person.' }, 422);
    const r = await run(
      c.env,
      "update birthdays set name=?1, country=?2, day=?3, month=?4, year=?5, person_id=?6, updated_at=datetime('now') where id=?7",
      v.name,
      v.country,
      v.day,
      v.month,
      v.year,
      v.person_id,
      Number(c.req.param('id')),
    );
    return r.meta.changes ? J({ ok: true }) : J({ message: 'Not found' }, 404);
  });
  app.delete('/admin-api/birthdays/:id{[0-9]+}', adminOnly, async (c) => {
    await run(c.env, 'delete from birthdays where id = ?1', Number(c.req.param('id')));
    return J({ ok: true });
  });
}
