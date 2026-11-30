import { defineConfig } from 'vite-plus'

export default defineConfig({
  fmt: {
    printWidth: 80,
    semi: false,
    singleQuote: true,
    trailingComma: 'all',
    tabWidth: 2,
  },
  lint: {
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
    options: { typeAware: true, typeCheck: true },
  },
})
