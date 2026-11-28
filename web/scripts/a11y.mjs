// Accessibility check: opens each page in headless Chrome, light and dark, phone and desktop,
// and runs axe-core (WCAG 2.0/2.1 A and AA). Exits 1 when anything is found.
//
//   npm run dev        (and the API running), then:
//   npm run a11y       BASE_URL=http://127.0.0.1:3100 CHROME=/usr/bin/google-chrome
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import puppeteer from 'puppeteer-core'

const require = createRequire(import.meta.url)
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const base = process.env.BASE_URL ?? 'http://127.0.0.1:3100'
const paths = (
  process.env.PATHS ?? '/,/?category=former-moderator,/?view=list,/solutions,/people/1,/no-such-page'
).split(',')

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-gpu'],
  headless: true,
})

let problems = 0
for (const scheme of ['light', 'dark']) {
  for (const [name, width, height] of [
    ['phone', 390, 800],
    ['desktop', 1280, 800],
  ]) {
    for (const path of paths) {
      const page = await browser.newPage()
      await page.setViewport({ width, height })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
      await page.goto(base + path, { waitUntil: 'networkidle0' })
      await page.evaluate(axeSource)
      const result = await page.evaluate(() =>
        axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }),
      )
      for (const v of result.violations) {
        problems++
        console.log(`${scheme} ${name} ${path}: ${v.id} (${v.impact}) ${v.help}`)
        for (const node of v.nodes.slice(0, 3))
          console.log(`    ${node.target.join(' ')}  ${node.failureSummary?.split('\n')[1] ?? ''}`)
      }
      await page.close()
    }
  }
}
await browser.close()
console.log(problems ? `${problems} problem(s)` : 'No accessibility problems found.')
process.exit(problems ? 1 : 0)
