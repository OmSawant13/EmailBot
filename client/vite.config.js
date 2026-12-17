import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    headers: {
      // Allow the Firebase auth popup to communicate back to the opener.
      // Without this, Chrome's COOP blocks window.closed checks and the
      // sign-in popup promise can hang ("Pending promise was never set").
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  }
})
