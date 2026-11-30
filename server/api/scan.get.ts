import { isGitHubAppAccount } from '@unveil/identity/providers/github'
import { analyze } from '@unveil/vk'
import { parseRepoSlug } from '~~/shared/utils/parse-repo-slug'
import { readString } from '~~/shared/utils/read-string'
import { MAX_PR_COUNT } from '~~/shared/scan'
import type { PullRequestState } from '~~/shared/types/scan'
import { getPullRequestState } from '~~/shared/utils/scan-pull-requests'
import type { Endpoints } from '@octokit/types'

export type AuthorAssociation =
  Endpoints['GET /repos/{owner}/{repo}/pulls/{pull_number}']['response']['data']['author_association']

const PER_PAGE = 50
const MAX_PAGES = 5

const TRUSTED_ASSOCIATIONS: AuthorAssociation[] = [
  'OWNER',
  'MEMBER',
  'COLLABORATOR',
] as const

type PullRequestEntry = {
  login: string
  pullRequest: {
    number: number
    title: string
    url: string
    createdAt: string
    state: PullRequestState
  }
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const query = getQuery(event)
  const repoInput = readString(query.repo) ?? ''

  if (!repoInput) {
    throw createError({ statusCode: 400, message: 'Missing repo parameter' })
  }

  const parsed = parseRepoSlug(repoInput)
  if (!parsed) {
    throw createError({
      statusCode: 400,
      message:
        'Invalid repository. Expected format: owner/repo or https://github.com/owner/repo',
    })
  }

  const { owner, repo } = parsed
  const octokit = createOctokit(config.githubToken)

  const pullRequests: PullRequestEntry[] = []

  try {
    for (
      let page = 1;
      page <= MAX_PAGES && pullRequests.length < MAX_PR_COUNT;
      page++
    ) {
      const { data: prs } = await octokit.rest.pulls.list({
        owner,
        repo,
        state: 'all',
        sort: 'created',
        direction: 'desc',
        per_page: PER_PAGE,
        page,
      })

      for (const pr of prs) {
        if (pullRequests.length >= MAX_PR_COUNT) {
          break
        }

        if (!pr.user?.login) {
          continue
        }

        if (isGitHubAppAccount(pr.user)) {
          continue
        }

        if (TRUSTED_ASSOCIATIONS.includes(pr.author_association)) {
          continue
        }

        const username = pr.user.login.toLowerCase()

        pullRequests.push({
          login: username,
          pullRequest: {
            number: pr.number,
            title: pr.title,
            url: pr.html_url,
            createdAt: pr.created_at,
            state: getPullRequestState(pr),
          },
        })
      }

      if (prs.length < PER_PAGE) {
        break
      }
    }

    // One analysis per author, shared across their PRs.
    const analyses = new Map<string, ReturnType<typeof analyze>>()

    const results = await Promise.all(
      pullRequests.map(async (entry) => {
        let analysis = analyses.get(entry.login)

        if (!analysis) {
          analysis = analyze(entry.login, { token: config.githubToken })
          analyses.set(entry.login, analysis)
        }

        const { user, report, eventsCount } = await analysis

        return {
          ...entry.pullRequest,
          user,
          analysis: withoutEvidence(report),
          eventsCount,
        }
      }),
    )

    // Kept newest first, as GitHub lists them: sorting by score would rank
    // the accounts.
    return { pullRequests: results, repo: `${owner}/${repo}` }
  } catch (err: unknown) {
    const error = err as { status?: number; statusCode?: number }
    const status = error.status ?? error.statusCode

    if (status === 403) {
      throw createError({
        statusCode: 429,
        message: 'GitHub API rate limit reached. Please try again later.',
      })
    }

    if (status === 404) {
      throw createError({ statusCode: 404, message: 'Repository not found' })
    }

    throw createError({
      statusCode: 500,
      message: 'Failed to fetch repository data from GitHub',
    })
  }
})
