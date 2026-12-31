import { describe, expect, it } from 'vitest';
import { ConflictError, EXPIRED, GitHubClient, authorOf, decodeBase64, fromBase64 } from '../src/github/client';
import { photoError } from '../src/tiers/people';
import { FakeGitHub, fileBody, json } from './fake';

const client = (gh: FakeGitHub, onRateLimit?: (r: unknown) => void) =>
  new GitHubClient({ token: () => 'tok', fetch: gh.fetch, onRateLimit });

describe('GitHubClient', () => {
  it('sends the bearer token', async () => {
    const gh = new FakeGitHub().on('GET', '/user', { login: 'a' });
    await client(gh).getUser();
    expect(gh.seen[0].headers.Authorization).toBe('Bearer tok');
  });

  it('revalidates with the ETag and reuses the cached body on 304', async () => {
    let n = 0;
    const gh = new FakeGitHub().on('GET', '/repos/o/r/contents/schedule.yml', (req) => {
      n++;
      if (req.headers['If-None-Match'] === '"v1"') return json(null, 304, { etag: '"v1"' });
      return json(fileBody('schedule.yml', 'timezone: Europe/Berlin\n'), 200, { etag: '"v1"' });
    });
    const c = client(gh);
    const first = await c.getContents('o', 'r', 'schedule.yml');
    const second = await c.getContents('o', 'r', 'schedule.yml');
    expect(n).toBe(2);
    expect(gh.seen[0].headers['If-None-Match']).toBeUndefined();
    expect(gh.seen[1].headers['If-None-Match']).toBe('"v1"');
    expect(second).toEqual(first);
    expect(second?.text).toBe('timezone: Europe/Berlin\n');
  });

  it('keeps the browser cache out, and a write drops the read however it was cased', async () => {
    let text = 'v1';
    const gh = new FakeGitHub()
      .on('GET', /\/repos\/Org\/R\/contents\/a\.yml/, () => json(fileBody('a.yml', text), 200, { etag: `"${text}"` }))
      .on('PUT', /\/repos\/org\/r\/contents\/a\.yml/, () => {
        text = 'v2';
        return { body: { content: { sha: 'n' }, commit: { sha: 'c' } } };
      });
    const c = client(gh);
    expect((await c.getContents('Org', 'R', 'a.yml'))?.text).toBe('v1');
    await c.putContents({ owner: 'org', repo: 'r', path: 'a.yml', text: 'v2', sha: 's', message: 'm', author: { name: 'a', email: 'a@x' } });
    expect((await c.getContents('Org', 'R', 'a.yml'))?.text).toBe('v2');
    expect(gh.seen[2].headers['If-None-Match']).toBeUndefined();
    expect(gh.seen.every((r) => r.cache === 'no-store')).toBe(true);
  });

  it('turns a missing file into null', async () => {
    expect(await client(new FakeGitHub()).getContents('o', 'r', 'nope.yml')).toBeNull();
  });

  it('decodes UTF-8 content', () => {
    expect(decodeBase64(btoa(String.fromCharCode(...new TextEncoder().encode('Friedrichstraße'))))).toBe('Friedrichstraße');
  });

  it('writes sha-conditionally, as the signed-in user', async () => {
    const gh = new FakeGitHub().on('PUT', '/repos/o/semester-config/contents/instructors.yml', { content: { sha: 'new' }, commit: { sha: 'c1' } });
    const author = authorOf({ login: 'octo', id: 7, name: null, email: null, avatar_url: '' });
    const r = await client(gh).putContents({ owner: 'o', repo: 'semester-config', path: 'instructors.yml', text: 'instructors: []\n', sha: 'old', message: 'instructors: edit', author });
    const body = gh.seen[0].body as Record<string, unknown>;
    expect(body.sha).toBe('old');
    expect(body.author).toEqual({ name: 'octo', email: '7+octo@users.noreply.github.com' });
    expect(decodeBase64(body.content as string)).toBe('instructors: []\n');
    expect(r).toEqual({ sha: 'new', commit: 'c1' });
  });

  it('omits the sha when creating a file', async () => {
    const gh = new FakeGitHub().on('PUT', /contents\/new\.md$/, { content: { sha: 'n' }, commit: { sha: 'c' } });
    await client(gh).putContents({ owner: 'o', repo: 'r', path: 'new.md', text: 'x', sha: null, message: 'm', author: { name: 'a', email: 'a@x' } });
    expect((gh.seen[0].body as Record<string, unknown>).sha).toBeUndefined();
  });

  it('writes bytes as they are (an uploaded photo)', async () => {
    const gh = new FakeGitHub().on('PUT', /contents\/_images\/pp\/a\.png$/, { content: { sha: 'n' }, commit: { sha: 'c' } });
    await client(gh).putContents({ owner: 'o', repo: 'o.github.io', path: '_images/pp/a.png', text: new Uint8Array([0x89, 0x50, 0xff]), sha: null, message: 'm', author: { name: 'a', email: 'a@x' } });
    expect([...fromBase64((gh.seen[0].body as Record<string, string>).content)]).toEqual([0x89, 0x50, 0xff]);
  });

  it('raises ConflictError when the file moved on', async () => {
    const gh = new FakeGitHub().on('PUT', /contents/, () => json({ message: 'is at abc but expected def' }, 409));
    await expect(
      client(gh).putContents({ owner: 'o', repo: 'r', path: 'a', text: 'x', sha: 'def', message: 'm', author: { name: 'a', email: 'a@x' } }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('drops cached reads of a repo after writing to it', async () => {
    let gets = 0;
    const gh = new FakeGitHub()
      .on('GET', '/repos/o/r/contents/a', () => { gets++; return json(fileBody('a', 'v1'), 200, { etag: '"e"' }); })
      .on('PUT', '/repos/o/r/contents/a', { content: { sha: 's' }, commit: { sha: 'c' } });
    const c = client(gh);
    await c.getContents('o', 'r', 'a');
    await c.putContents({ owner: 'o', repo: 'r', path: 'a', text: 'v2', sha: 'blob-sha', message: 'm', author: { name: 'a', email: 'a@x' } });
    await c.getContents('o', 'r', 'a');
    expect(gets).toBe(2);
    expect(gh.seen[2].headers['If-None-Match']).toBeUndefined();
  });

  it('surfaces the rate limit headers', async () => {
    let seen: unknown = null;
    const gh = new FakeGitHub().on('GET', '/user', () => json({ login: 'a' }, 200, { 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4990', 'x-ratelimit-reset': '1790000000' }));
    const c = client(gh, (r) => (seen = r));
    await c.getUser();
    expect(c.rateLimit).toEqual({ limit: 5000, remaining: 4990, reset: 1790000000 });
    expect(seen).toEqual(c.rateLimit);
  });

  /** GitHub accepting only `good`, and a client whose token `renew` may replace. */
  const expiring = (good: string, renew: (set: (t: string) => void) => boolean) => {
    const gh = new FakeGitHub().on('PUT', /contents\/a\.yml$/, (req) =>
      req.headers.Authorization === `Bearer ${good}` ? { body: { content: { sha: 'n' }, commit: { sha: 'c' } } } : json({ message: 'Bad credentials' }, 401),
    );
    let token = 'old';
    let renews = 0;
    const c = new GitHubClient({ token: () => token, fetch: gh.fetch, renew: async () => (renews++, renew((t) => (token = t))) });
    const save = () => c.putContents({ owner: 'o', repo: 'r', path: 'a.yml', text: 'x', sha: 's', message: 'm', author: { name: 'a', email: 'a@x' } });
    return { gh, save, renews: () => renews };
  };

  it('renews an expired token and sends the same request again', async () => {
    const { gh, save, renews } = expiring('new', (set) => (set('new'), true));
    expect(await save()).toEqual({ sha: 'n', commit: 'c' });
    expect(renews()).toBe(1);
    expect(gh.seen.map((r) => r.headers.Authorization)).toEqual(['Bearer old', 'Bearer new']);
    expect(gh.seen[1].body).toEqual(gh.seen[0].body);
  });

  it('says the sign-in has expired when the token cannot be renewed', async () => {
    const { gh, save, renews } = expiring('new', () => false);
    await expect(save()).rejects.toMatchObject({ name: 'GitHubError', status: 401, message: EXPIRED });
    expect([renews(), gh.seen.length]).toEqual([1, 1]);
  });

  it('gives up after one more try when the new token is refused too', async () => {
    const { gh, save, renews } = expiring('never', (set) => (set('new'), true));
    await expect(save()).rejects.toThrow(EXPIRED);
    expect([renews(), gh.seen.length]).toEqual([1, 2]);
  });

  it('uses a token replaced while the request was on its way, without renewing again', async () => {
    let token = 'old';
    let renews = 0;
    const gh = new FakeGitHub().on('GET', '/user', (req) => {
      if (req.headers.Authorization === 'Bearer new') return json({ login: 'a' });
      token = 'new';
      return json({ message: 'Bad credentials' }, 401);
    });
    const c = new GitHubClient({ token: () => token, fetch: gh.fetch, renew: async () => (renews++, true) });
    expect((await c.getUser()).login).toBe('a');
    expect([renews, gh.seen.length]).toEqual([0, 2]);
  });

  it("keeps GitHub's own words for a 401 without a token", async () => {
    let renews = 0;
    const gh = new FakeGitHub().on('GET', '/user', () => json({ message: 'Requires authentication' }, 401));
    const c = new GitHubClient({ token: () => null, fetch: gh.fetch, renew: async () => (renews++, true) });
    await expect(c.getUser()).rejects.toThrow('Requires authentication');
    expect([renews, gh.seen.length]).toEqual([0, 1]);
  });

  it('dispatches with return_run_details and returns the run', async () => {
    const gh = new FakeGitHub().on('POST', '/repos/o/.github/actions/workflows/console.yml/dispatches', { workflow_run_id: 99, run_url: 'u', html_url: 'h' });
    const r = await client(gh).dispatchWorkflow({ owner: 'o', repo: '.github', workflow: 'console.yml', ref: 'main', inputs: { request: '{}' } });
    expect(gh.seen[0].body).toEqual({ ref: 'main', inputs: { request: '{}' }, return_run_details: true });
    expect(r?.workflow_run_id).toBe(99);
  });

  it('pages through the user orgs', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({ login: `o${i}` }));
    const gh = new FakeGitHub()
      .on('GET', '/user/orgs?per_page=100&page=1', page1)
      .on('GET', '/user/orgs?per_page=100&page=2', [{ login: 'last' }]);
    const orgs = await client(gh).listUserOrgs();
    expect(orgs).toHaveLength(101);
  });

  it('reads runs, jobs, check runs, topics and a tree', async () => {
    const gh = new FakeGitHub()
      .on('GET', '/repos/o/r/actions/runs/5', { id: 5, status: 'completed' })
      .on('GET', '/repos/o/r/actions/runs/5/jobs', { jobs: [{ id: 1, name: 'console' }] })
      .on('GET', '/repos/o/r/commits/main/check-runs', { check_runs: [{ id: 3, name: 'Validate schedule' }] })
      .on('GET', '/repos/o/r/topics', { names: ['dsl-course-hub'] })
      .on('GET', '/repos/o/r/git/trees/HEAD', { sha: 't', tree: [], truncated: false })
      .on('GET', /^\/search\/repositories/, { items: [{ name: 'course-materials-f2026' }] });
    const c = client(gh);
    expect((await c.getRun('o', 'r', 5)).id).toBe(5);
    expect((await c.listJobs('o', 'r', 5))[0].name).toBe('console');
    expect((await c.listCheckRunsForRef('o', 'r', 'main'))[0].name).toBe('Validate schedule');
    expect(await c.getRepoTopics('o', 'r')).toEqual(['dsl-course-hub']);
    expect((await c.listTree('o', 'r', 'HEAD'))?.sha).toBe('t');
    expect((await c.searchRepos('org:o course-materials'))[0].name).toBe('course-materials-f2026');
  });
  it('takes a PNG, JPEG or WebP photo up to 2 MB, and says why not otherwise', () => {
    expect(photoError({ type: 'image/png', size: 2 * 1024 * 1024 })).toBeNull();
    expect(photoError({ type: 'image/webp', size: 10 })).toBeNull();
    expect(photoError({ type: 'image/gif', size: 10 })).toBe('Not uploaded: a photo must be a PNG, JPEG or WebP image.');
    expect(photoError({ type: 'image/jpeg', size: 2 * 1024 * 1024 + 1 })).toBe('Not uploaded: the image is over 2 MB.');
  });
});
