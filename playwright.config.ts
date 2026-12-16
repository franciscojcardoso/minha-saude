import { defineConfig } from '@playwright/test';
export default defineConfig({
 testDir: './tests/browser', testMatch: '**/*.e2e.ts', fullyParallel: true, retries: 0,
 use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium', launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] } },
 webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173', reuseExistingServer: false, env: { VITE_USE_SUPABASE: 'true', VITE_SUPABASE_URL: 'http://127.0.0.1:54399', VITE_SUPABASE_ANON_KEY: 'public-test-key' } },
});
