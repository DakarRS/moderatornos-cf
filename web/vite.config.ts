import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // Inlining would put every country's flag in the CSS; as files, only those shown are fetched.
  build: { assetsInlineLimit: 0 },
  // Addresses are baked in at build time: API_URL (the admin and API Worker), SITE_URL (this site),
  // IMAGE_ORIGINS (where article images are served from) and the optional CF_BEACON_TOKEN.
  define: {
    'process.env.API_URL': JSON.stringify(process.env.API_URL ?? ''),
    'process.env.SITE_URL': JSON.stringify(process.env.SITE_URL ?? ''),
    'process.env.IMAGE_ORIGINS': JSON.stringify(process.env.IMAGE_ORIGINS ?? process.env.API_URL ?? ''),
    'process.env.CF_BEACON_TOKEN': JSON.stringify(process.env.CF_BEACON_TOKEN ?? ''),
  },
  plugins: [cloudflare({ viteEnvironment: { name: 'ssr' } }), tailwindcss(), tanstackStart(), viteReact()],
})
