/**
 * prAttribution.js
 *
 * Handles attribution of the triggering Choji user when generating GitHub PRs.
 *
 * # Token strategy
 *
 * GitHub Apps can open PRs in two modes:
 *
 *   1. **Installation token** (server-to-server)
 *      The GitHub App acts as itself (chojiai[bot]).  This is the default when
 *      only the app's private key / installation-access token is available.
 *
 *   2. **User-to-server token** (OAuth on behalf of user)
 *      When the end-user has authorised the GitHub App via OAuth and a
 *      user-to-server token was stored at login, we can use that token to open
 *      the PR *as* the user — GitHub shows their avatar as the PR author.
 *
 * Choji currently stores user-to-server tokens when available (set via the
 * `userGithubToken` field on the session/user record).  `selectPrToken` picks
 * the right token to use:
 *
 *   - If a user-to-server token is present  → use it (direct authorship).
 *   - Otherwise                              → fall back to the installation
 *     token and embed an attribution line in the PR body.
 *
 * This resolves the attribution gap described in the ticket while remaining
 * backward-compatible with sessions that pre-date user-token storage.
 */

/**
 * @typedef {Object} PrAuthorContext
 * @property {string}        username          - GitHub / Choji username of the triggering user
 * @property {string|null}   [userGithubToken] - User-to-server OAuth token (may be absent)
 * @property {string}        installationToken - GitHub App installation-access token (always present)
 */

/**
 * Returns the GitHub API token to use when opening the PR.
 *
 * Preference order:
 *   1. User-to-server token  → PR is directly authored by the human user
 *   2. Installation token    → PR is authored by chojiai[bot]
 *
 * In case (2) the caller MUST also embed the attribution footer returned by
 * `buildAttributionFooter` so that authorship is visible in the PR body.
 *
 * @param {PrAuthorContext} ctx
 * @returns {{ token: string; isUserToken: boolean }}
 */
export function selectPrToken(ctx) {
  if (!ctx) {
    throw new TypeError('selectPrToken: ctx is required');
  }
  if (!ctx.installationToken) {
    throw new TypeError('selectPrToken: installationToken is required');
  }

  const userToken = ctx.userGithubToken ?? null;

  if (userToken && userToken.trim() !== '') {
    return { token: userToken, isUserToken: true };
  }

  return { token: ctx.installationToken, isUserToken: false };
}

/**
 * Builds an attribution footer to append to the PR body.
 *
 * When the bot opens the PR (no user-to-server token), this line makes the
 * originating human identity visible directly in the GitHub PR description.
 *
 * Format: "\n\n---\nTriggered by: @{username}"
 *
 * @param {string} username - The Choji / GitHub username of the triggering user
 * @returns {string}
 */
export function buildAttributionFooter(username) {
  if (!username || typeof username !== 'string' || username.trim() === '') {
    throw new TypeError('buildAttributionFooter: a non-empty username is required');
  }
  return `\n\n---\nTriggered by: @${username.trim()}`;
}

/**
 * Merges a user-supplied PR body with the attribution footer when required.
 *
 * Rules:
 *   - If `isUserToken` is true (PR will be directly authored by the user) the
 *     body is returned unchanged — no footer needed.
 *   - If `isUserToken` is false (bot will author the PR) the attribution footer
 *     is appended unless the body already contains a "Triggered by:" line
 *     (idempotency guard).
 *
 * @param {string}  body        - Original PR body text
 * @param {string}  username    - Triggering user's handle
 * @param {boolean} isUserToken - Whether a user-to-server token is being used
 * @returns {string}  Final PR body ready to send to the GitHub API
 */
export function buildPrBody(body, username, isUserToken) {
  if (isUserToken) {
    return body;
  }

  const footer = buildAttributionFooter(username);

  // Idempotency: don't double-append if the caller already added the footer
  if (body.includes('Triggered by:')) {
    return body;
  }

  return body + footer;
}

/**
 * High-level helper that returns everything needed to make the GitHub
 * `POST /repos/{owner}/{repo}/pulls` API call with correct attribution.
 *
 * Example usage inside a Convex action / backend function:
 *
 * ```js
 * import { preparePrPayload } from './prAttribution.js';
 *
 * const { token, body } = preparePrPayload({
 *   username:          session.user.githubLogin,
 *   userGithubToken:   session.user.githubToken ?? null,
 *   installationToken: await getInstallationToken(installationId),
 *   prBody:            generatedBody,
 * });
 *
 * await octokit.request('POST /repos/{owner}/{repo}/pulls', {
 *   headers: { authorization: `token ${token}` },
 *   owner, repo, title, head, base,
 *   body,
 * });
 * ```
 *
 * @param {PrAuthorContext & { prBody: string }} opts
 * @returns {{ token: string; body: string; isUserToken: boolean }}
 */
export function preparePrPayload(opts) {
  const { prBody, ...ctx } = opts;
  const { token, isUserToken } = selectPrToken(ctx);
  const body = buildPrBody(prBody ?? '', ctx.username, isUserToken);
  return { token, body, isUserToken };
}
