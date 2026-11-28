const isDeleted = (n) => typeof n === 'string' && /^deleted[ _]user/i.test(n);
async function discordUser(env, id) {
  const r = await fetch(`https://discord.com/api/v10/users/${id}`, {
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, accept: 'application/json' },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Discord answered ${r.status}`);
  const j = await r.json();
  if (typeof j.username !== 'string') throw new Error('Discord answered oddly');
  return { username: j.username, global_name: j.global_name || null, avatar: j.avatar || null };
}
async function keyFor(secret, msg) {
  const k = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
  return [...sig]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}
export async function syncDiscord(env, limit = 10, onlyId = null) {
  if (!env.DISCORD_BOT_TOKEN) return 'DISCORD_BOT_TOKEN is not set, nothing to do.';
  const DB = env.DB,
    st = [];
  const people = (
    await DB.prepare(
      'select id, discord_id, hide_discord_avatar, discord_avatar_hash, discord_avatar_path, discord_username, discord_global_name from people where discord_id is not null and (?2 is null or id = ?2) order by discord_synced_at asc nulls first, id limit ?1',
    )
      .bind(limit, onlyId)
      .all()
  ).results;
  let ok = 0,
    missing = 0,
    failed = 0;
  for (const p of people) {
    let prof;
    try {
      prof = await discordUser(env, p.discord_id);
    } catch {
      failed++;
      continue;
    }
    if (prof === null) {
      missing++;
      continue;
    }
    if (isDeleted(prof.username) || isDeleted(prof.global_name)) {
      missing++;
      if (isDeleted(p.discord_username) || isDeleted(p.discord_global_name))
        st.push(
          DB.prepare(
            "update people set discord_username = null, discord_global_name = null, updated_at = datetime('now') where id = ?1",
          ).bind(p.id),
        );
      continue;
    }
    let hash = p.discord_avatar_hash,
      path = p.discord_avatar_path;
    if (p.hide_discord_avatar || prof.avatar === null) {
      st.push(DB.prepare('delete from person_avatars where person_id = ?1').bind(p.id));
      path = null;
      hash = prof.avatar;
    } else {
      const have =
        prof.avatar === p.discord_avatar_hash &&
        p.discord_avatar_path &&
        (await DB.prepare('select 1 from person_avatars where key = ?1').bind(p.discord_avatar_path).first());
      if (!have) {
        const base = `https://cdn.discordapp.com/avatars/${p.discord_id}/${prof.avatar}`;
        // Ask for the gif first so animated avatars stay animated, fall back to png.
        let r = await fetch(`${base}.gif?size=256`);
        let isGif = r.ok && (r.headers.get('content-type') ?? '').startsWith('image/gif');
        if (isGif && Number(r.headers.get('content-length') ?? 0) > 1400000) r = await fetch(`${base}.gif?size=128`);
        if (!isGif) r = await fetch(`${base}.png?size=256`);
        if (r.ok && (r.headers.get('content-type') ?? '').startsWith('image/')) {
          const mime = isGif ? 'image/gif' : 'image/png';
          let stillB64 = '';
          if (isGif) {
            // Still frame, shown until hover.
            const sr = await fetch(`${base}.png?size=256`);
            if (sr.ok && (sr.headers.get('content-type') ?? '').startsWith('image/png')) {
              const sb = new Uint8Array(await sr.arrayBuffer());
              let ss = '';
              for (let i = 0; i < sb.length; i += 0x8000) ss += String.fromCharCode(...sb.subarray(i, i + 0x8000));
              stillB64 = btoa(ss);
            }
          }
          const buf = new Uint8Array(await r.arrayBuffer());
          let s = '';
          for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          const b64 = btoa(s);
          const key = `${await keyFor(env.APP_KEY, p.discord_id)}-${prof.avatar}${isGif && stillB64 ? '_a' : ''}`;
          st.push(DB.prepare('delete from person_avatars where person_id = ?1').bind(p.id));
          st.push(
            DB.prepare(
              "insert into person_avatars (person_id, key, mime, image, still) values (?1, ?2, ?3, '', '')",
            ).bind(p.id, key, mime),
          );
          // D1 rejects statements over 100 KB, so the image goes in 60 KB pieces.
          for (let i = 0; i < b64.length; i += 60000)
            st.push(
              DB.prepare('update person_avatars set image = image || ?2 where person_id = ?1').bind(
                p.id,
                b64.slice(i, i + 60000),
              ),
            );
          for (let i = 0; i < stillB64.length; i += 60000)
            st.push(
              DB.prepare('update person_avatars set still = still || ?2 where person_id = ?1').bind(
                p.id,
                stillB64.slice(i, i + 60000),
              ),
            );
          hash = prof.avatar;
          path = key;
        }
      }
    }
    st.push(
      DB.prepare(
        "update people set discord_username = ?2, discord_global_name = ?3, discord_synced_at = datetime('now'), discord_avatar_hash = ?4, discord_avatar_path = ?5, updated_at = datetime('now') where id = ?1",
      ).bind(p.id, prof.username, prof.global_name, hash, path),
    );
    ok++;
  }
  if (st.length) await DB.batch(st);
  return `${ok} synced, ${missing} not found, ${failed} failed (batch of ${people.length}).`;
}
