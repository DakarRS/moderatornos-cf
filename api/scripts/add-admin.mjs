// Adds an admin user to the D1 database.
//
//   ADMIN_PASSWORD='a long passphrase' node scripts/add-admin.mjs <username> [--local]
//
// Run it from the api folder after `npm install`. Without --local it writes to the remote database.
import bcrypt from 'bcryptjs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const username = process.argv[2]
const password = process.env.ADMIN_PASSWORD
if (!username || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,49}$/.test(username) || !password || password.length < 8) {
  console.error('Usage: ADMIN_PASSWORD=... node scripts/add-admin.mjs <username> [--local]')
  process.exit(1)
}

// Same scheme as the login: SHA-256 first (bcrypt reads only 72 bytes), marked with p1$.
const digest = createHash('sha256').update(password).digest('base64')
const hash = 'p1$' + (await bcrypt.hash(digest, 10))
// The database name comes from wrangler.toml, so a renamed database still works.
const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
const dbName = toml.match(/database_name\s*=\s*"([^"]+)"/)?.[1] ?? 'moderatornos'
const place = process.argv.includes('--local') ? '--local' : '--remote'
const sql = `insert into users (username, password, role, created_at) values ('${username}', '${hash}', 'admin', datetime('now'))`

execFileSync('npx', ['wrangler', 'd1', 'execute', dbName, place, '--command', sql], { stdio: 'inherit' })
