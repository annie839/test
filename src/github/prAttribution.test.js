/**
 * prAttribution.test.js
 *
 * Unit tests for the PR attribution helpers.
 * Runs with Node's built-in test runner:  node --test
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  selectPrToken,
  buildAttributionFooter,
  buildPrBody,
  preparePrPayload,
} from './prAttribution.js';

// ---------------------------------------------------------------------------
// selectPrToken
// ---------------------------------------------------------------------------

describe('selectPrToken', () => {
  it('returns the user token when userGithubToken is present', () => {
    const ctx = {
      username: 'alice',
      userGithubToken: 'ghu_usertoken123',
      installationToken: 'ghs_bottoken456',
    };
    const result = selectPrToken(ctx);
    assert.equal(result.token, 'ghu_usertoken123');
    assert.equal(result.isUserToken, true);
  });

  it('falls back to installation token when userGithubToken is null', () => {
    const ctx = {
      username: 'alice',
      userGithubToken: null,
      installationToken: 'ghs_bottoken456',
    };
    const result = selectPrToken(ctx);
    assert.equal(result.token, 'ghs_bottoken456');
    assert.equal(result.isUserToken, false);
  });

  it('falls back to installation token when userGithubToken is undefined', () => {
    const ctx = {
      username: 'alice',
      installationToken: 'ghs_bottoken456',
    };
    const result = selectPrToken(ctx);
    assert.equal(result.token, 'ghs_bottoken456');
    assert.equal(result.isUserToken, false);
  });

  it('falls back to installation token when userGithubToken is an empty string', () => {
    const ctx = {
      username: 'alice',
      userGithubToken: '   ',
      installationToken: 'ghs_bottoken456',
    };
    const result = selectPrToken(ctx);
    assert.equal(result.token, 'ghs_bottoken456');
    assert.equal(result.isUserToken, false);
  });

  it('throws when ctx is missing', () => {
    assert.throws(() => selectPrToken(null), TypeError);
  });

  it('throws when installationToken is missing', () => {
    assert.throws(
      () => selectPrToken({ username: 'alice', userGithubToken: null }),
      TypeError,
    );
  });
});

// ---------------------------------------------------------------------------
// buildAttributionFooter
// ---------------------------------------------------------------------------

describe('buildAttributionFooter', () => {
  it('produces the expected footer format', () => {
    const footer = buildAttributionFooter('alice');
    assert.equal(footer, '\n\n---\nTriggered by: @alice');
  });

  it('trims whitespace from the username', () => {
    const footer = buildAttributionFooter('  bob  ');
    assert.equal(footer, '\n\n---\nTriggered by: @bob');
  });

  it('throws on empty username', () => {
    assert.throws(() => buildAttributionFooter(''), TypeError);
    assert.throws(() => buildAttributionFooter('   '), TypeError);
  });

  it('throws on non-string username', () => {
    assert.throws(() => buildAttributionFooter(null), TypeError);
    assert.throws(() => buildAttributionFooter(42), TypeError);
  });
});

// ---------------------------------------------------------------------------
// buildPrBody
// ---------------------------------------------------------------------------

describe('buildPrBody', () => {
  it('appends attribution footer when isUserToken is false', () => {
    const body = 'Fix the bug.';
    const result = buildPrBody(body, 'alice', false);
    assert.equal(result, 'Fix the bug.\n\n---\nTriggered by: @alice');
  });

  it('returns body unchanged when isUserToken is true', () => {
    const body = 'Fix the bug.';
    const result = buildPrBody(body, 'alice', true);
    assert.equal(result, 'Fix the bug.');
  });

  it('does not double-append the footer (idempotency)', () => {
    const body = 'Fix the bug.\n\n---\nTriggered by: @alice';
    const result = buildPrBody(body, 'alice', false);
    assert.equal(result, body);
  });

  it('handles an empty body string', () => {
    const result = buildPrBody('', 'alice', false);
    assert.equal(result, '\n\n---\nTriggered by: @alice');
  });
});

// ---------------------------------------------------------------------------
// preparePrPayload  (integration)
// ---------------------------------------------------------------------------

describe('preparePrPayload', () => {
  it('uses user token and does not modify body when userGithubToken is present', () => {
    const opts = {
      username: 'alice',
      userGithubToken: 'ghu_usertoken123',
      installationToken: 'ghs_bottoken456',
      prBody: 'My PR description.',
    };
    const { token, body, isUserToken } = preparePrPayload(opts);
    assert.equal(token, 'ghu_usertoken123');
    assert.equal(isUserToken, true);
    assert.equal(body, 'My PR description.');
    assert.ok(!body.includes('Triggered by:'), 'should not add footer when user token used');
  });

  it('uses installation token and appends attribution when no user token', () => {
    const opts = {
      username: 'alice',
      userGithubToken: null,
      installationToken: 'ghs_bottoken456',
      prBody: 'My PR description.',
    };
    const { token, body, isUserToken } = preparePrPayload(opts);
    assert.equal(token, 'ghs_bottoken456');
    assert.equal(isUserToken, false);
    assert.ok(body.includes('Triggered by: @alice'), 'should add attribution footer');
    assert.equal(body, 'My PR description.\n\n---\nTriggered by: @alice');
  });

  it('handles a missing prBody gracefully', () => {
    const opts = {
      username: 'bob',
      installationToken: 'ghs_bottoken456',
    };
    const { body } = preparePrPayload(opts);
    assert.ok(body.includes('Triggered by: @bob'));
  });

  it('guards against missing username (propagates TypeError)', () => {
    const opts = {
      username: '',
      installationToken: 'ghs_bottoken456',
      prBody: 'desc',
    };
    // buildPrBody will call buildAttributionFooter which throws on empty string
    assert.throws(() => preparePrPayload(opts), TypeError);
  });
});
