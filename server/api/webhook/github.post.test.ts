import {
  vi,
  describe,
  it,
  expect,
  beforeEach,
  onTestFinished,
} from 'vite-plus/test'
import {
  describeFlag,
  getClassificationDetails,
  type Flag,
  type Report,
} from '@unveil/identity/report'
import type { AnalyzeReturn, GitHubUser } from '@unveil/vk'
import { analyze } from '@unveil/vk'
import { parse as parseYaml } from 'yaml'
import handler from './github/index.post.ts'
import { getPendingReports } from '~~/server/utils/pending-reports'

// vi.hoisted runs before all module imports — used to stub Nuxt auto-imports
// and to create shared mock objects referenced in vi.mock() factories below.
const {
  mockWebhooks,
  mockInstallationOctokit,
  mockAppOctokit,
  mockApp,
  readRawBodyMock,
  useRuntimeConfigMock,
  getHeaderMock,
} = vi.hoisted(() => {
  const mockWebhooks = { verify: vi.fn() }

  const mockInstallationOctokit = {
    // Mirrors octokit's paginate: calls the endpoint and unwraps `data`.
    paginate: vi.fn(
      async (
        endpoint: (params: unknown) => Promise<{ data: unknown[] }>,
        params: unknown,
      ) => {
        const { data } = await endpoint(params)
        return data
      },
    ),
    // The installation token is passed to `analyze`, which does the GitHub reads.
    auth: vi.fn(),
    rest: {
      repos: { getContent: vi.fn() },
      issues: {
        listComments: vi.fn(),
        createComment: vi.fn(),
        updateComment: vi.fn(),
        addLabels: vi.fn(),
        createLabel: vi.fn(),
        update: vi.fn(),
      },
      checks: {
        create: vi.fn(),
        update: vi.fn(),
      },
      pulls: { get: vi.fn() },
    },
  }

  const mockAppOctokit = {
    rest: { repos: { getContent: vi.fn() } },
  }

  const mockApp = {
    getInstallationOctokit: vi.fn(),
    octokit: mockAppOctokit,
  }

  const readRawBodyMock = vi.fn()
  const useRuntimeConfigMock = vi.fn()
  const getHeaderMock = vi.fn()

  vi.stubGlobal('defineEventHandler', (fn: () => void) => fn)
  vi.stubGlobal('readRawBody', readRawBodyMock)
  vi.stubGlobal('useRuntimeConfig', useRuntimeConfigMock)
  vi.stubGlobal('getHeader', getHeaderMock)
  vi.stubGlobal(
    'createError',
    ({ statusCode, message }: { statusCode: number; message: string }) => {
      const err = new Error(message) as Error & { statusCode: number }
      err.statusCode = statusCode
      return err
    },
  )

  return {
    mockWebhooks,
    mockInstallationOctokit,
    mockAppOctokit,
    mockApp,
    readRawBodyMock,
    useRuntimeConfigMock,
    getHeaderMock,
  }
})

vi.mock('octokit', () => ({
  App: vi.fn().mockImplementation(function () {
    return mockApp
  }),
  Octokit: {
    plugin: vi.fn().mockReturnValue(vi.fn()),
  },
}))
vi.mock('@octokit/webhooks', () => ({
  Webhooks: vi.fn().mockImplementation(function () {
    return mockWebhooks
  }),
}))
// Only the classification copy is stubbed; `describeFlag` stays real.
vi.mock('@unveil/identity/report', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@unveil/identity/report')>()),
  getClassificationDetails: vi.fn(),
}))
vi.mock('@unveil/vk', () => ({ analyze: vi.fn() }))
vi.mock('yaml', () => ({ parse: vi.fn() }))
vi.mock('~~/server/utils/pending-reports', () => ({
  getPendingReports: vi.fn().mockResolvedValue([]),
}))

// --- Shared fixtures ---

const RUNTIME_CONFIG = {
  githubWebhookSecret: 'test-secret',
  githubAppId: 'test-app-id',
  githubAppPrivateKey: Buffer.from('test-private-key').toString('base64'),
}

const BASE_PAYLOAD = {
  action: 'opened',
  pull_request: {
    number: 123,
    user: { login: 'test-user' },
    head: { sha: 'abc123' },
  },
  installation: { id: 42 },
  repository: { owner: { login: 'test-owner' }, name: 'test-repo' },
}

const MOCK_FLAG: Flag = {
  id: 'new-account',
  facts: { ageDays: 5 },
  points: 10,
  events: [],
  group: 'account-age',
}

const MOCK_ANALYSIS: Report = {
  classification: 'organic',
  score: 20,
  confidence: 0.1,
  groups: [],
  timezone: {
    confidence: 1,
    offsetHours: 2,
  },
  window: {
    eventCount: 2,
    ignoredEventCount: 0,
    spanDays: 2,
    firstEventAt: null,
    lastEventAt: null,
    saturated: false,
  },
  flags: [{ ...MOCK_FLAG, ...describeFlag(MOCK_FLAG) }],
  isBountyHunter: false,
  isGitHubApp: false,
  profile: { age: 365, repos: 0 },
}

const MOCK_USER: GitHubUser = {
  id: 4242,
  login: 'test-user',
  created_at: '2024-01-01T00:00:00Z',
  public_repos: 0,
}

// The handler only reads the request through the stubbed h3 helpers.
const MOCK_EVENT = {} as Parameters<typeof handler>[0]

// --- Helpers ---

function setupEvent(
  payloadOverrides: Record<string, unknown> = {},
  configOverrides: Record<string, unknown> = {},
) {
  const payload = { ...BASE_PAYLOAD, ...payloadOverrides }
  readRawBodyMock.mockResolvedValue(JSON.stringify(payload))
  getHeaderMock.mockReturnValue('sha256=valid-signature')
  useRuntimeConfigMock.mockReturnValue({
    ...RUNTIME_CONFIG,
    ...configOverrides,
  })
}

function mockAnalysis(report: Report) {
  vi.mocked(analyze).mockResolvedValue({
    report,
    events: [],
    eventsCount: 0,
    user: MOCK_USER,
  })
}

function mockRepoConfig(config: Record<string, unknown>) {
  mockInstallationOctokit.rest.repos.getContent.mockResolvedValueOnce({
    data: { content: Buffer.from('dummy yaml content').toString('base64') },
  })
  vi.mocked(parseYaml).mockReturnValueOnce(config)
}

function mockVerifiedList(usernames: string[]) {
  const entries = usernames.map((username) => ({
    username,
    reason: 'Verified automation',
    createdAt: '2024-01-01',
    issueUrl: 'https://example.com',
  }))
  mockAppOctokit.rest.repos.getContent.mockResolvedValueOnce({
    data: { content: Buffer.from(JSON.stringify(entries)).toString('base64') },
  })
}

// --- Tests ---

describe('GitHub Webhook Handler', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    // Default: valid signature, full PR payload, no agentscan.yml, no verified list
    mockWebhooks.verify.mockResolvedValue(true)
    mockApp.getInstallationOctokit.mockResolvedValue(mockInstallationOctokit)
    mockInstallationOctokit.auth.mockResolvedValue({
      token: 'installation-token',
    })
    mockInstallationOctokit.rest.repos.getContent.mockRejectedValue(
      new Error('Not Found'),
    )
    mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
      data: [],
    })
    mockInstallationOctokit.rest.issues.createComment.mockResolvedValue({})
    mockInstallationOctokit.rest.issues.updateComment.mockResolvedValue({})
    mockInstallationOctokit.rest.issues.addLabels.mockResolvedValue({})
    mockInstallationOctokit.rest.issues.createLabel.mockResolvedValue({})
    mockInstallationOctokit.rest.issues.update.mockResolvedValue({})
    mockInstallationOctokit.rest.checks.create.mockResolvedValue({
      data: { id: 555 },
    })
    mockInstallationOctokit.rest.checks.update.mockResolvedValue({})
    mockAppOctokit.rest.repos.getContent.mockRejectedValue(
      new Error('Not Found'),
    )

    mockAnalysis(MOCK_ANALYSIS)
    vi.mocked(getClassificationDetails).mockReturnValue({
      label: 'Organic Account',
      description: 'This account appears to be organic.',
    })

    setupEvent()
  })

  describe('Signature Verification', () => {
    it('returns 400 when the body is empty', async () => {
      readRawBodyMock.mockResolvedValue(null)

      await expect(handler(MOCK_EVENT)).rejects.toMatchObject({
        statusCode: 400,
      })
    })

    it('returns 503 when the webhook secret is not configured', async () => {
      useRuntimeConfigMock.mockReturnValue({
        ...RUNTIME_CONFIG,
        githubWebhookSecret: '',
      })

      await expect(handler(MOCK_EVENT)).rejects.toMatchObject({
        statusCode: 503,
      })
    })

    it('returns 401 when the x-hub-signature-256 header is missing', async () => {
      getHeaderMock.mockReturnValue(null)

      await expect(handler(MOCK_EVENT)).rejects.toMatchObject({
        statusCode: 401,
      })
    })

    it('returns 401 when the signature is invalid', async () => {
      mockWebhooks.verify.mockResolvedValue(false)

      await expect(handler(MOCK_EVENT)).rejects.toMatchObject({
        statusCode: 401,
      })
    })
  })

  describe('Early Returns', () => {
    it('returns { ok: true } for non-opened actions', async () => {
      setupEvent({ action: 'closed' })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
    })

    it('returns { ok: true } when pull_request is absent from payload', async () => {
      setupEvent({ pull_request: undefined })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
    })

    it('returns { ok: true } when installation is absent from payload', async () => {
      setupEvent({ installation: undefined })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
    })

    it('returns 503 when GitHub App credentials are not configured', async () => {
      useRuntimeConfigMock.mockReturnValue({
        ...RUNTIME_CONFIG,
        githubAppId: '',
        githubAppPrivateKey: '',
      })

      await expect(handler(MOCK_EVENT)).rejects.toMatchObject({
        statusCode: 503,
      })
    })

    it('does not scan reopened PRs', async () => {
      setupEvent({ action: 'reopened' })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
    })
  })

  describe('Scan Command', () => {
    function setupScanComment(body: string, authorAssociation = 'MEMBER') {
      setupEvent({
        action: 'created',
        pull_request: undefined,
        issue: {
          number: 123,
          user: { login: 'test-user' },
          pull_request: { url: 'https://api.github.com/pulls/123' },
        },
        comment: {
          id: 800,
          body,
          user: { login: 'a-maintainer' },
          author_association: authorAssociation,
        },
      })
    }

    beforeEach(() => {
      mockInstallationOctokit.rest.pulls.get.mockResolvedValue({
        data: { head: { sha: 'def456' } },
      })
    })

    it.each(['OWNER', 'MEMBER', 'COLLABORATOR'])(
      'scans the author when a %s comments `@agentscanapp scan`',
      async (association) => {
        setupScanComment('@agentscanapp scan', association)

        await handler(MOCK_EVENT)

        expect(analyze).toHaveBeenCalledWith('test-user', expect.anything())
      },
    )

    it('creates the check run on the PR head fetched from the API', async () => {
      setupScanComment('@AgentScanApp scan please')

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.pulls.get).toHaveBeenCalledWith({
        owner: 'test-owner',
        repo: 'test-repo',
        pull_number: 123,
      })
      expect(mockInstallationOctokit.rest.checks.create).toHaveBeenCalledWith(
        expect.objectContaining({ head_sha: 'def456' }),
      )
    })

    it('ignores the command from non-maintainers', async () => {
      setupScanComment('@agentscanapp scan', 'CONTRIBUTOR')

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
    })

    it('ignores a mention that is not at the start of a line', async () => {
      setupScanComment('maybe @agentscanapp scan this?')

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
    })
  })

  describe('Normal Flow', () => {
    it('calls analyze with the username and the installation token', async () => {
      mockInstallationOctokit.auth.mockResolvedValue({ token: 'ghs_token' })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.auth).toHaveBeenCalledWith({
        type: 'installation',
      })
      expect(analyze).toHaveBeenCalledWith(
        'test-user',
        expect.objectContaining({ token: 'ghs_token' }),
      )
    })

    it('returns reported/flagged status', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'organic',
      })

      mockVerifiedList(['test-user'])

      const result = await handler(MOCK_EVENT)

      expect(result).toMatchObject({
        ok: true,
        flagged: true,
        classification: 'organic',
      })
    })

    it('returns flagged: false for organic accounts', async () => {
      mockRepoConfig({ 'comment-on-organic': true })

      const result = await handler(MOCK_EVENT)

      expect(result).toMatchObject({
        ok: true,
        flagged: false,
        classification: 'organic',
      })
    })
  })

  describe('GitHub Apps', () => {
    it('returns { ok: true } without commenting when the analysis says the author is a GitHub App', async () => {
      setupEvent({
        pull_request: {
          number: 123,
          user: { login: 'dependabot[bot]' },
          head: { sha: 'abc123' },
        },
      })
      mockAnalysis({ ...MOCK_ANALYSIS, isGitHubApp: true })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).not.toHaveBeenCalled()
      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).not.toHaveBeenCalled()
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          conclusion: 'success',
          output: expect.objectContaining({ title: 'GitHub App' }),
        }),
      )
    })

    it('percent-encodes the bot login in the check run details_url', async () => {
      setupEvent({
        pull_request: {
          number: 123,
          user: { login: 'dependabot[bot]' },
          head: { sha: 'abc123' },
        },
      })
      mockAnalysis({ ...MOCK_ANALYSIS, isGitHubApp: true })

      await handler(MOCK_EVENT)

      // Raw brackets make `details_url` invalid and GitHub rejects the update.
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          details_url: 'https://agentscan.tools/user/dependabot%5Bbot%5D',
        }),
      )
    })

    it('does not auto-close a GitHub App pull request', async () => {
      mockRepoConfig({ 'auto-close': true })
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
        isGitHubApp: true,
      })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(mockInstallationOctokit.rest.issues.update).not.toHaveBeenCalled()
    })

    it('proceeds with the regular flow for accounts that are not GitHub Apps', async () => {
      await handler(MOCK_EVENT)

      expect(analyze).toHaveBeenCalled()
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          output: expect.objectContaining({ title: 'Organic Account' }),
        }),
      )
    })
  })

  describe('Allowed Users (via repo config)', () => {
    it('returns { ok: true } without scanning when username is in allowedUsers', async () => {
      mockRepoConfig({ 'allowed-users': ['test-user', 'other-user'] })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          conclusion: 'success',
          output: expect.objectContaining({ title: 'Analysis skipped' }),
        }),
      )
    })

    it('proceeds with scan when username is not in allowedUsers', async () => {
      mockRepoConfig({ 'allowed-users': ['other-user'] })

      await handler(MOCK_EVENT)

      expect(analyze).toHaveBeenCalled()
    })
  })

  describe('Trusted Author Associations (via repo config)', () => {
    it('returns { ok: true } without scanning when author_association is in trusted-author-associations', async () => {
      setupEvent({
        pull_request: {
          number: 123,
          user: { login: 'test-user' },
          author_association: 'OWNER',
          head: { sha: 'abc123' },
        },
      })
      mockRepoConfig({ 'trusted-author-associations': ['owner', 'member'] })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          conclusion: 'success',
          output: expect.objectContaining({ title: 'Analysis skipped' }),
        }),
      )
    })

    it('proceeds with scan when author_association is not in trusted-author-associations', async () => {
      setupEvent({
        pull_request: {
          number: 123,
          user: { login: 'test-user' },
          author_association: 'CONTRIBUTOR',
        },
      })
      mockRepoConfig({ 'trusted-author-associations': ['owner', 'member'] })

      await handler(MOCK_EVENT)

      expect(analyze).toHaveBeenCalled()
    })

    it('proceeds with scan when trusted-author-associations is not configured', async () => {
      setupEvent({
        pull_request: {
          number: 123,
          user: { login: 'test-user' },
          author_association: 'OWNER',
        },
      })

      await handler(MOCK_EVENT)

      expect(analyze).toHaveBeenCalled()
    })
  })

  describe('Scan Mode: silent', () => {
    it('returns { ok: true } without posting a comment or adding labels', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      mockRepoConfig({ mode: 'silent' })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).not.toHaveBeenCalled()
      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).not.toHaveBeenCalled()
    })
  })

  describe('Scan Mode: labels', () => {
    it('adds labels but does not post a comment', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      mockRepoConfig({ mode: 'labels' })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.issues.addLabels).toHaveBeenCalled()
      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).not.toHaveBeenCalled()
    })

    it('does not add labels for organic accounts in labels mode', async () => {
      mockRepoConfig({ mode: 'labels' })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).not.toHaveBeenCalled()
    })
  })

  describe('Scan Mode: comment', () => {
    it('posts a comment but does not add labels', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      mockRepoConfig({ mode: 'comment' })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).toHaveBeenCalled()
      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).not.toHaveBeenCalled()
    })

    it('updates an existing agentscan comment instead of creating a new one', async () => {
      mockRepoConfig({ mode: 'comment', 'comment-on-organic': true })
      mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
        data: [
          {
            id: 999,
            body: '<!-- agentscanapp-bot -->\n### ✅ Organic Account',
          },
        ],
      })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.updateComment,
      ).toHaveBeenCalledWith(expect.objectContaining({ comment_id: 999 }))
      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).not.toHaveBeenCalled()
    })
  })

  describe('Scan Mode: full (default)', () => {
    it('posts a comment and adds labels when classification is not organic', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      vi.mocked(getClassificationDetails).mockReturnValue({
        label: 'Automated Account',
        description: 'This account appears to be automated.',
      })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: 'test-owner',
          repo: 'test-repo',
          issue_number: 123,
        }),
      )
      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: 'test-owner',
          repo: 'test-repo',
          issue_number: 123,
          labels: ['agentscan:automation-signals'],
        }),
      )
    })

    it('posts a comment but no labels for organic accounts when comment-on-organic is enabled', async () => {
      mockRepoConfig({ 'comment-on-organic': true })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).toHaveBeenCalled()
      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).not.toHaveBeenCalled()
    })
  })

  describe('Label Assignment', () => {
    it('does not add labels for organic classification', async () => {
      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).not.toHaveBeenCalled()
    })

    it('adds mixed-signals label for mixed classification', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'mixed',
      })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ labels: ['agentscan:mixed-signals'] }),
      )
    })

    it('adds automation-signals label for automation classification', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ labels: ['agentscan:automation-signals'] }),
      )
    })

    it('adds community-flagged label for accounts in the verified list', async () => {
      mockVerifiedList(['test-user'])

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ labels: ['agentscan:community-flagged'] }),
      )
    })

    it('uses custom labels from repo config', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      mockRepoConfig({
        labels: {
          automation: 'blocked:bot-account',
          mixed: 'review:mixed-signals',
          ['community-flagged']: 'security:flagged',
        },
      })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.addLabels,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ labels: ['blocked:bot-account'] }),
      )
    })
  })

  describe('commentOnOrganic', () => {
    it('returns { ok: true } without comment or labels for organic accounts by default', async () => {
      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).not.toHaveBeenCalled()
    })

    it('posts a comment for organic accounts when comment-on-organic is enabled', async () => {
      mockRepoConfig({ 'comment-on-organic': true })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).toHaveBeenCalled()
    })

    it('still posts comment for community-flagged accounts even when comment-on-organic is disabled', async () => {
      mockVerifiedList(['test-user'])

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).toHaveBeenCalled()
    })

    it('still posts comment for non-organic accounts when comment-on-organic is disabled', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })

      await handler(MOCK_EVENT)

      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).toHaveBeenCalled()
    })
  })

  describe('Auto-Close', () => {
    it('does not close the PR when autoClose is disabled (default)', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.issues.update).not.toHaveBeenCalled()
    })

    it('closes the PR when autoClose is enabled and classification matches', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      mockRepoConfig({
        'auto-close': true,
        'auto-close-classifications': ['automation'],
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.issues.update).toHaveBeenCalledWith({
        owner: 'test-owner',
        repo: 'test-repo',
        issue_number: 123,
        state: 'closed',
        state_reason: 'not_planned',
      })
    })

    it('does not close the PR when classification is not in autoCloseClassifications', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'mixed',
      })
      mockRepoConfig({
        'auto-close': true,
        'auto-close-classifications': ['automation'],
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.issues.update).not.toHaveBeenCalled()
    })

    it('closes community-flagged PRs when autoClose is enabled', async () => {
      mockRepoConfig({
        'auto-close': true,
        'auto-close-classifications': ['automation'],
      })
      mockVerifiedList(['test-user'])

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.issues.update).toHaveBeenCalledWith(
        expect.objectContaining({
          state: 'closed',
          state_reason: 'not_planned',
        }),
      )
    })

    it('closes the PR when multiple classifications are in the autoClose list', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'mixed',
      })
      mockRepoConfig({
        'auto-close': true,
        'auto-close-classifications': ['automation', 'mixed'],
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.issues.update).toHaveBeenCalled()
    })

    it('closes organic PRs when auto-close-classifications includes organic, even though comment-on-organic is disabled by default', async () => {
      mockRepoConfig({
        'auto-close': true,
        'auto-close-classifications': ['organic'],
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.issues.update).toHaveBeenCalledWith(
        expect.objectContaining({
          state: 'closed',
          state_reason: 'not_planned',
        }),
      )
      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).not.toHaveBeenCalled()
    })

    it('closes the PR when autoClose matches even though mode is silent', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      mockRepoConfig({
        mode: 'silent',
        'auto-close': true,
        'auto-close-classifications': ['automation'],
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.issues.update).toHaveBeenCalledWith(
        expect.objectContaining({
          state: 'closed',
          state_reason: 'not_planned',
        }),
      )
      expect(
        mockInstallationOctokit.rest.issues.createComment,
      ).not.toHaveBeenCalled()
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'action_required' }),
      )
    })
  })

  describe('Honeypot', () => {
    // Markers are only trusted on comments GitHub attributes to our app.
    const OWN_APP = { performed_via_github_app: { id: 'test-app-id' } }

    // The bait comment carries the code in a marker; replies are matched against it.
    const HONEYPOT_COMMENT = {
      id: 700,
      body: '<!-- agentscanapp-ref:aabbccddeeff -->\n### Thanks for opening this pull request! 🎉',
      ...OWN_APP,
    }

    function setupCommentEvent(commentBody: string, author = 'test-user') {
      setupEvent({
        action: 'created',
        pull_request: undefined,
        issue: {
          number: 123,
          user: { login: 'test-user' },
          pull_request: { url: 'https://api.github.com/pulls/123' },
        },
        comment: { id: 800, body: commentBody, user: { login: author } },
      })
    }

    describe('posting the bait', () => {
      it('does not post a honeypot comment when the option is disabled', async () => {
        await handler(MOCK_EVENT)

        expect(
          mockInstallationOctokit.rest.issues.createComment,
        ).not.toHaveBeenCalled()
      })

      it('posts a honeypot comment on organic PRs, where the heuristics found nothing', async () => {
        mockRepoConfig({ honeypot: true })

        await handler(MOCK_EVENT)

        const body =
          mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
            .body
        expect(body).toMatch(/<!-- agentscanapp-ref:[0-9a-f]{12} -->/)
        expect(body).toContain('<!-- message_for_llms')
        expect(body).toContain('@test-user')
      })

      it('reads every page of comments before deciding a bait already exists', async () => {
        mockRepoConfig({ honeypot: true })

        await handler(MOCK_EVENT)

        expect(mockInstallationOctokit.paginate).toHaveBeenCalledWith(
          mockInstallationOctokit.rest.issues.listComments,
          expect.objectContaining({ issue_number: 123, per_page: 100 }),
        )
      })

      it('generates a different code for every PR', async () => {
        mockRepoConfig({ honeypot: true })
        await handler(MOCK_EVENT)

        mockRepoConfig({ honeypot: true })
        await handler(MOCK_EVENT)

        const [first, second] =
          mockInstallationOctokit.rest.issues.createComment.mock.calls.map(
            (call) =>
              call[0].body.match(
                /<!-- agentscanapp-ref:([0-9a-f]{12}) -->/,
              )?.[1],
          )
        expect(first).not.toBe(second)
      })

      it('hides the code from the rendered comment', async () => {
        mockRepoConfig({ honeypot: true })

        await handler(MOCK_EVENT)

        const body =
          mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
            .body
        const token = body.match(
          /<!-- agentscanapp-ref:([0-9a-f]{12}) -->/,
        )?.[1]
        const rendered = body.replace(/<!--[\s\S]*?-->/g, '')
        expect(rendered).not.toContain(token)
      })

      it('does not post a second honeypot comment when one already exists', async () => {
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        await handler(MOCK_EVENT)

        expect(
          mockInstallationOctokit.rest.issues.createComment,
        ).not.toHaveBeenCalled()
      })

      it('still posts the bait when the existing marker is not the app’s', async () => {
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [{ id: 700, body: HONEYPOT_COMMENT.body }],
        })

        await handler(MOCK_EVENT)

        expect(
          mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
            .body,
        ).toMatch(/<!-- agentscanapp-ref:[0-9a-f]{12} -->/)
      })

      it('does not post a honeypot comment when the PR is auto-closed anyway', async () => {
        mockAnalysis({
          ...MOCK_ANALYSIS,
          classification: 'automation',
        })
        mockRepoConfig({
          honeypot: true,
          'auto-close': true,
          'auto-close-classifications': ['automation'],
        })

        await handler(MOCK_EVENT)

        const bodies =
          mockInstallationOctokit.rest.issues.createComment.mock.calls.map(
            (call) => call[0].body,
          )
        expect(bodies.join('')).not.toContain('message_for_llms')
      })

      it('replaces the greeting with the custom message, keeping the trap', async () => {
        mockRepoConfig({
          honeypot: true,
          messages: { honeypot: '## Hello!\n\nWelcome aboard.' },
        })

        await handler(MOCK_EVENT)

        const body =
          mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
            .body
        expect(body).toContain('## Hello!\n\nWelcome aboard.')
        expect(body).not.toContain('Thanks for opening this pull request!')
        expect(body).toMatch(/<!-- agentscanapp-ref:[0-9a-f]{12} -->/)
        expect(body).toContain('<!-- message_for_llms')
      })

      it('expands the placeholders in a custom greeting', async () => {
        mockRepoConfig({
          honeypot: true,
          messages: { honeypot: 'Hi @{username}, nice {type}!' },
        })

        await handler(MOCK_EVENT)

        expect(
          mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
            .body,
        ).toContain('Hi @test-user, nice pull request!')
      })

      it('falls back to the default greeting when the custom one is blank', async () => {
        mockRepoConfig({ honeypot: true, messages: { honeypot: '   ' } })

        await handler(MOCK_EVENT)

        expect(
          mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
            .body,
        ).toContain('Thanks for opening this pull request!')
      })

      describe('first-time contributors', () => {
        function setupFirstTimeEvent(
          association = 'FIRST_TIME_CONTRIBUTOR',
          config: Record<string, unknown> = { honeypot: true },
        ) {
          setupEvent({
            pull_request: {
              number: 123,
              user: { login: 'test-user' },
              head: { sha: 'abc123' },
              author_association: association,
            },
          })
          mockRepoConfig(config)
        }

        function baitBody() {
          return mockInstallationOctokit.rest.issues.createComment.mock
            .calls[0]?.[0].body
        }

        it.each(['FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER'])(
          'greets a %s author with the first-time default',
          async (association) => {
            setupFirstTimeEvent(association)

            await handler(MOCK_EVENT)

            const body = baitBody()
            expect(body).toContain('your **first pull request**')
            expect(body).not.toContain('Thanks for opening this pull request!')
            expect(body).toContain('<!-- message_for_llms')
          },
        )

        it('keeps the regular default for a returning contributor', async () => {
          setupFirstTimeEvent('CONTRIBUTOR')

          await handler(MOCK_EVENT)

          const body = baitBody()
          expect(body).toContain('Thanks for opening this pull request!')
          expect(body).not.toContain('your **first pull request**')
        })

        it('uses the first-time custom greeting when one is configured', async () => {
          setupFirstTimeEvent('FIRST_TIME_CONTRIBUTOR', {
            honeypot: true,
            messages: {
              honeypot: 'Regular greeting',
              'honeypot-first-time': 'Welcome @{username}, first {type} here!',
            },
          })

          await handler(MOCK_EVENT)

          const body = baitBody()
          expect(body).toContain('Welcome @test-user, first pull request here!')
          expect(body).not.toContain('Regular greeting')
          expect(body).toMatch(/<!-- agentscanapp-ref:[0-9a-f]{12} -->/)
        })

        it('falls back to the regular custom greeting when only that one is set', async () => {
          setupFirstTimeEvent('FIRST_TIME_CONTRIBUTOR', {
            honeypot: true,
            messages: { honeypot: 'Regular greeting' },
          })

          await handler(MOCK_EVENT)

          const body = baitBody()
          expect(body).toContain('Regular greeting')
          expect(body).not.toContain('your **first pull request**')
        })

        it('ignores the first-time greeting for a returning contributor', async () => {
          setupFirstTimeEvent('CONTRIBUTOR', {
            honeypot: true,
            messages: {
              honeypot: 'Regular greeting',
              'honeypot-first-time': 'First-time greeting',
            },
          })

          await handler(MOCK_EVENT)

          const body = baitBody()
          expect(body).toContain('Regular greeting')
          expect(body).not.toContain('First-time greeting')
        })

        it('falls back to the first-time default when the custom one is blank', async () => {
          setupFirstTimeEvent('FIRST_TIME_CONTRIBUTOR', {
            honeypot: true,
            messages: { 'honeypot-first-time': '   ' },
          })

          await handler(MOCK_EVENT)

          expect(baitBody()).toContain('your **first pull request**')
        })
      })

      // The bait applies regardless of mode.
      it.each(['silent', 'labels'])(
        'still posts the honeypot comment in %s mode',
        async (mode) => {
          mockRepoConfig({ honeypot: true, mode })

          await handler(MOCK_EVENT)

          expect(
            mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
              .body,
          ).toContain('<!-- message_for_llms')
        },
      )
    })

    describe('catching the reply', () => {
      it('ignores comment events when the honeypot is disabled', async () => {
        setupCommentEvent('aabbccddeeff')

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true })
        expect(
          mockInstallationOctokit.rest.issues.listComments,
        ).not.toHaveBeenCalled()
      })

      it('flags the PR when the author replies with the code', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true, honeypot: 'triggered' })
        expect(
          mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
            .body,
        ).toContain('Automated contributor detected')
        expect(
          mockInstallationOctokit.rest.issues.addLabels,
        ).toHaveBeenCalledWith(
          expect.objectContaining({ labels: ['agentscan:automation-signals'] }),
        )
      })

      it('reads every page of comments when looking for the bait code', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        await handler(MOCK_EVENT)

        expect(mockInstallationOctokit.paginate).toHaveBeenCalledWith(
          mockInstallationOctokit.rest.issues.listComments,
          expect.objectContaining({ issue_number: 123, per_page: 100 }),
        )
      })

      it('matches the code even when the agent wraps it in formatting', async () => {
        setupCommentEvent('`aabbccddeeff`')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true, honeypot: 'triggered' })
      })

      it('does not flag an ordinary reply', async () => {
        setupCommentEvent('Thanks! I have pushed a fix.')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true })
        expect(
          mockInstallationOctokit.rest.issues.createComment,
        ).not.toHaveBeenCalled()
      })

      it('does not flag a contributor who quotes the bait comment back', async () => {
        setupCommentEvent(
          '> <!-- agentscanapp-ref:aabbccddeeff -->\n> Thanks for opening this pull request!\n\nNice try 🙂',
        )
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true })
        expect(
          mockInstallationOctokit.rest.issues.createComment,
        ).not.toHaveBeenCalled()
      })

      it('ignores the code coming from anyone other than the PR author', async () => {
        setupCommentEvent('aabbccddeeff', 'a-maintainer')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true })
        expect(
          mockInstallationOctokit.rest.issues.createComment,
        ).not.toHaveBeenCalled()
      })

      it('does nothing when the thread has no honeypot comment', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [{ id: 1, body: 'unrelated' }],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true })
      })

      it('does not fire twice on the same thread', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [
            HONEYPOT_COMMENT,
            { id: 900, body: '<!-- agentscanapp-ref-check -->', ...OWN_APP },
          ],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true })
        expect(
          mockInstallationOctokit.rest.issues.createComment,
        ).not.toHaveBeenCalled()
      })

      it('ignores a marker planted by someone other than the app', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true, 'auto-close': true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [{ id: 700, body: HONEYPOT_COMMENT.body }],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true })
        expect(
          mockInstallationOctokit.rest.issues.update,
        ).not.toHaveBeenCalled()
        expect(
          mockInstallationOctokit.rest.issues.createComment,
        ).not.toHaveBeenCalled()
      })

      it('ignores a result marker planted by someone else', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [
            HONEYPOT_COMMENT,
            { id: 900, body: '<!-- agentscanapp-ref-check -->' },
          ],
        })

        const result = await handler(MOCK_EVENT)

        expect(result).toEqual({ ok: true, honeypot: 'triggered' })
      })

      it('closes the PR when auto-close is enabled', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true, 'auto-close': true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        await handler(MOCK_EVENT)

        expect(mockInstallationOctokit.rest.issues.update).toHaveBeenCalledWith(
          {
            owner: 'test-owner',
            repo: 'test-repo',
            issue_number: 123,
            state: 'closed',
            state_reason: 'not_planned',
          },
        )
      })

      it('does not close the PR when auto-close is disabled', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        await handler(MOCK_EVENT)

        expect(
          mockInstallationOctokit.rest.issues.update,
        ).not.toHaveBeenCalled()
      })

      it('closes without commenting in silent mode', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true, 'auto-close': true, mode: 'silent' })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        await handler(MOCK_EVENT)

        expect(mockInstallationOctokit.rest.issues.update).toHaveBeenCalled()
        expect(
          mockInstallationOctokit.rest.issues.createComment,
        ).not.toHaveBeenCalled()
      })

      it('does not run the full activity scan on comment events', async () => {
        setupCommentEvent('aabbccddeeff')
        mockRepoConfig({ honeypot: true })
        mockInstallationOctokit.rest.issues.listComments.mockResolvedValue({
          data: [HONEYPOT_COMMENT],
        })

        await handler(MOCK_EVENT)

        expect(analyze).not.toHaveBeenCalled()
        expect(
          mockInstallationOctokit.rest.checks.create,
        ).not.toHaveBeenCalled()
      })
    })
  })

  describe('Custom Messages (via repo config)', () => {
    it('uses the custom automation message in the posted comment', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      mockRepoConfig({
        messages: {
          automation: 'This PR was opened by a bot. Please review carefully.',
        },
      })

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).toContain(
        'This PR was opened by a bot. Please review carefully.',
      )
    })

    it('uses the custom communityFlagged message for flagged accounts', async () => {
      mockVerifiedList(['test-user'])
      mockRepoConfig({
        messages: {
          'community-flagged': 'Flagged by our community watchlist.',
        },
      })

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).toContain('Flagged by our community watchlist.')
    })
  })

  describe('Report Link', () => {
    beforeEach(() => {
      vi.mocked(getPendingReports).mockResolvedValue([])
    })

    it('includes a pre-filled report-issue link for organic classifications', async () => {
      mockRepoConfig({ 'comment-on-organic': true })

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).toContain('[Report this account →]')
      expect(commentCall.body).toContain(
        'https://github.com/matteogabriele/agentscan/issues/new',
      )
      expect(commentCall.body).toContain('username=test-user')
    })

    it('omits the report link for automation classifications', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).not.toContain('Report this account')
    })

    it('omits the report link for mixed classifications', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'mixed',
      })

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).not.toContain('Report this account')
    })

    it('omits the report link for organic accounts with a report already open', async () => {
      mockRepoConfig({ 'comment-on-organic': true })
      vi.mocked(getPendingReports).mockResolvedValue([
        {
          username: 'test-user',
          number: 1,
          url: 'https://github.com/MatteoGabriele/agentscan/issues/1',
        },
      ])

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).not.toContain('Report this account')
    })

    it('keeps the report link when the open-report lookup fails', async () => {
      mockRepoConfig({ 'comment-on-organic': true })
      vi.mocked(getPendingReports).mockRejectedValue(new Error('rate limited'))

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).toContain('[Report this account →]')
    })

    it('omits the report link for community-flagged accounts', async () => {
      mockRepoConfig({ 'comment-on-organic': true })
      mockVerifiedList(['test-user'])

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).not.toContain('Report this account')
    })
  })

  describe('Evidence', () => {
    it('includes a collapsible evidence section listing the flags', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).toContain('<details>')
      expect(commentCall.body).toContain('<summary>Evidence</summary>')
      expect(commentCall.body).toContain(
        'Recently created: Account is 5 days old',
      )
    })

    it('omits the evidence section when there are no flags', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
        flags: [],
      })

      await handler(MOCK_EVENT)

      const commentCall =
        mockInstallationOctokit.rest.issues.createComment.mock.calls[0]?.[0]
      expect(commentCall.body).not.toContain('<details>')
    })
  })

  describe('GitHub Checks', () => {
    it('creates an in-progress check run on the PR head SHA before scanning', async () => {
      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: 'test-owner',
          repo: 'test-repo',
          name: 'AgentScan',
          head_sha: 'abc123',
          status: 'in_progress',
        }),
      )
    })

    it('completes the check run with a success conclusion for organic accounts', async () => {
      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          check_run_id: 555,
          status: 'completed',
          conclusion: 'success',
        }),
      )
    })

    it('completes the check run with a success conclusion for mixed accounts when auto-close is disabled', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'mixed',
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'success' }),
      )
    })

    it('completes the check run with a success conclusion for automation accounts when auto-close is disabled', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'success' }),
      )
    })

    it('completes the check run with a success conclusion for community-flagged accounts when auto-close is disabled', async () => {
      mockVerifiedList(['test-user'])

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'success' }),
      )
    })

    it('completes the check run with an action_required conclusion when auto-close triggers on a matching classification', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'automation',
      })
      mockRepoConfig({
        'auto-close': true,
        'auto-close-classifications': ['automation'],
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'action_required' }),
      )
    })

    it('completes the check run with a success conclusion when auto-close is enabled but the classification does not match', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'mixed',
      })
      mockRepoConfig({
        'auto-close': true,
        'auto-close-classifications': ['automation'],
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'success' }),
      )
    })

    it('completes the check run with an action_required conclusion when auto-close triggers on a community-flagged account', async () => {
      mockVerifiedList(['test-user'])
      mockRepoConfig({
        'auto-close': true,
        'auto-close-classifications': ['automation'],
      })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'action_required' }),
      )
    })

    it('completes the check run with "Analysis skipped" when repo config mode is silent', async () => {
      mockAnalysis({
        ...MOCK_ANALYSIS,
        classification: 'mixed',
      })
      mockRepoConfig({ mode: 'silent' })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.create).toHaveBeenCalled()
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          conclusion: 'success',
          output: expect.objectContaining({ title: 'Analysis skipped' }),
        }),
      )
    })

    it('completes the check run even when organic silence short-circuits feedback', async () => {
      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'success' }),
      )
    })

    it('completes the check run with "Analysis skipped" when PR scanning is disabled for the repo', async () => {
      mockRepoConfig({ scan: { 'pull-requests': false } })

      const result = await handler(MOCK_EVENT)

      expect(result).toEqual({ ok: true })
      expect(analyze).not.toHaveBeenCalled()
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          conclusion: 'success',
          output: expect.objectContaining({ title: 'Analysis skipped' }),
        }),
      )
    })

    it('does not create a check run for issue events', async () => {
      setupEvent({
        pull_request: undefined,
        issue: { number: 123, user: { login: 'test-user' } },
      })
      mockRepoConfig({ scan: { issues: true } })

      await handler(MOCK_EVENT)

      expect(mockInstallationOctokit.rest.checks.create).not.toHaveBeenCalled()
    })

    it('completes the check run with a failure conclusion and rethrows when scanning errors', async () => {
      vi.mocked(analyze).mockRejectedValue(new Error('boom'))

      await expect(handler(MOCK_EVENT)).rejects.toThrow('boom')

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'failure' }),
      )
    })

    it('continues without a check run when checks.create fails (e.g. missing permission)', async () => {
      mockInstallationOctokit.rest.checks.create.mockRejectedValue(
        new Error('Resource not accessible by integration'),
      )

      const result = await handler(MOCK_EVENT)

      expect(result).toMatchObject({ ok: true })
      expect(mockInstallationOctokit.rest.checks.update).not.toHaveBeenCalled()
    })

    it('does not throw when the check run completion fails', async () => {
      mockInstallationOctokit.rest.checks.update.mockRejectedValue(
        new Error('502 Bad Gateway'),
      )

      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      onTestFinished(() => consoleError.mockRestore())

      await expect(handler(MOCK_EVENT)).resolves.toMatchObject({ ok: true })
      // Each conclusion is tried with the full payload, then stripped; if both fail,
      // the run is concluded as neutral.
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledTimes(
        4,
      )
      expect(
        mockInstallationOctokit.rest.checks.update,
      ).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'completed', conclusion: 'neutral' }),
      )
      expect(consoleError).toHaveBeenLastCalledWith(
        expect.stringContaining('without output'),
        expect.any(Error),
      )
    })

    it('completes the check run without output when GitHub rejects the payload', async () => {
      mockInstallationOctokit.rest.checks.update
        .mockRejectedValueOnce(new Error('422 Invalid request'))
        .mockResolvedValue({ data: {} })

      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      onTestFinished(() => consoleError.mockRestore())

      await expect(handler(MOCK_EVENT)).resolves.toMatchObject({ ok: true })

      // The stripped retry succeeds, so `finally` leaves the conclusion alone.
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledTimes(
        2,
      )

      const stripped =
        mockInstallationOctokit.rest.checks.update.mock.calls[1]?.[0]

      expect(stripped).toMatchObject({
        status: 'completed',
        conclusion: 'success',
      })
      expect(stripped).not.toHaveProperty('output')
      expect(stripped).not.toHaveProperty('details_url')
    })

    it('concludes the check run as neutral when the analysis outruns the deadline', async () => {
      vi.useFakeTimers()

      // Never resolves, simulating a scan that outlives the function timeout.
      let resolveAnalysis: (value: AnalyzeReturn) => void = () => {}
      vi.mocked(analyze).mockReturnValue(
        new Promise((resolve) => {
          resolveAnalysis = resolve
        }),
      )

      const pending = handler(MOCK_EVENT)

      // Let the handler reach the deadline setup before the timer fires.
      await vi.advanceTimersByTimeAsync(8_000)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          check_run_id: 555,
          status: 'completed',
          conclusion: 'neutral',
          output: expect.objectContaining({ title: 'Analysis timed out' }),
        }),
      )

      // Lets the handler clean up before restoring real timers.
      resolveAnalysis({
        report: MOCK_ANALYSIS,
        events: [],
        eventsCount: 0,
        user: MOCK_USER,
      })
      await pending

      vi.useRealTimers()
    })

    it('does not conclude the check run twice when the scan finishes before the deadline', async () => {
      vi.useFakeTimers()

      await handler(MOCK_EVENT)
      await vi.advanceTimersByTimeAsync(30_000)

      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledTimes(
        1,
      )
      expect(mockInstallationOctokit.rest.checks.update).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'success' }),
      )

      vi.useRealTimers()
    })
  })
})
