import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // remoteBindings: false — a binding de Workers AI do wrangler.jsonc não tem
  // simulador local e o proxy remoto não funciona sob Bun; sem ele, o dev
  // local sobe normalmente com D1 e R2 locais.
  plugins: [react(), tailwindcss(), cloudflare({ remoteBindings: false })],
  server: { port: 5173, strictPort: false },
})
