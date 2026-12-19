import { resolve } from 'path'
import type {
  DevTokenPanelConfig,
  DevTokenPanelToken,
} from './shared/types/dev-token-panel'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: [
    '@unocss/nuxt',
    '@nuxtjs/color-mode',
    '@nuxt/fonts',
    'nuxt-og-image',
  ],

  site: {
    url: 'https://agentscan.tools',
    name: 'AgentScan',
  },

  ogImage: {
    // Matches the static og:image size declared in the layouts.
    defaults: { height: 630 },
  },

  vite: {
    optimizeDeps: {
      include: [
        'dayjs',
        '@unveil/identity',
        '@vueuse/core',
        'datapad',
        'datapad/debug',
        'vue-data-ui/vue-ui-xy',
        'vue-data-ui/vue-ui-heatmap',
        'vue-data-ui/vue-ui-icon',
        'vue-data-ui/vue-ui-horizontal-bar',
        'vue-data-ui/vue-ui-waffle',
      ],
    },
  },

  fonts: {
    families: [
      {
        name: 'Roboto',
        weights: ['400', '500', '600'],
        preload: true,
        global: true,
      },
      {
        name: 'Open Sans',
        weights: ['400', '500'],
        preload: true,
        global: true,
      },
    ],
  },

  colorMode: {
    preference: 'system',
    fallback: 'dark',
    dataValue: 'theme',
  },

  nitro: {
    serverAssets: [{ baseName: 'data', dir: resolve('data') }],
  },

  runtimeConfig: {
    // agentscan-logs base URL (NUXT_LOGS_API_BASE), proxied by the activity and
    // automation-tally routes.
    logsApiBase: 'https://logs.agentscan.tools',
    githubToken: '',
    githubAppId: '',
    githubAppPrivateKey: '',
    githubWebhookSecret: '',
    discordPublicKey: '',
    // Where analytics events are saved (NUXT_SUPABASE_URL and
    // NUXT_SUPABASE_SECRET_KEY). Server only.
    supabaseUrl: '',
    supabaseSecretKey: '',
    // Env vars the dev token panel reports on. Server only, so the names
    // never reach the client payload.
    devTokenPanelTokens: [
      { env: 'NUXT_GITHUB_TOKEN', label: 'API dev token' },
      { env: 'NUXT_GITHUB_PROD_TOKEN', label: 'API prod token' },
      { env: 'NUXT_GITHUB_TOKEN_ANASTELLINE', label: 'Daily scan token' },
    ] satisfies DevTokenPanelToken[],
    public: {
      // Floating GitHub token usage widget. Only ever rendered in `nuxt dev`.
      devTokenPanel: {
        enabled: true,
        refreshInterval: 10_000,
      } satisfies DevTokenPanelConfig,
    },
  },

  css: ['~/assets/main.css'],

  app: {
    head: {
      htmlAttrs: { lang: 'en-US' },
    },
  },

  router: { options: { scrollBehaviorType: 'smooth' } },

  routeRules: {
    '/health': {
      redirect: {
        to: '/activity',
        statusCode: 301,
      },
    },

    // Redirects from the paths used before the agentscan-logs rename.
    '/api/health': {
      redirect: {
        to: '/api/activity',
        statusCode: 301,
      },
    },

    '/api/health/**': {
      redirect: {
        to: '/api/activity/**',
        statusCode: 301,
      },
    },

    '/privacy-policy': { prerender: true },

    '/api/account/**': {
      cache: {
        maxAge: 60 * 5,
      },
    },

    // Served from data/contributors.json, updated with `pnpm adopters`.
    '/api/contributors': {
      cache: {
        maxAge: 60 * 60,
      },
    },

    // Served from data/adopters.json, updated with `pnpm adopters`.
    '/api/adopters': {
      cache: {
        maxAge: 60 * 60,
      },
    },

    '/api/identify-replicant/**': {
      isr: {
        expiration: 60 * 60,
        passQuery: true,
      },
      cache: { maxAge: 60 * 60 },
    },
    '/api/verified-automations/**': {
      cache: {
        maxAge: 60 * 60,
      },
    },
    '/api/detected-automations/**': {
      cache: {
        maxAge: 60 * 60,
      },
    },
    '/api/integration/**': {
      cache: {
        maxAge: 60 * 5,
      },
    },
    '/api/scan/**': {
      isr: {
        expiration: 60 * 60,
        passQuery: true,
      },
      cache: { maxAge: 60 * 60 },
    },
    '/feed.xml': {
      cache: {
        maxAge: 60 * 60,
      },
    },
    '/schemas/**': {
      headers: {
        'cache-control':
          'public, max-age=86400, stale-while-revalidate=2592000',
      },
    },
  },
})
