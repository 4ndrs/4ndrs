import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { loadMusic } from './music.mjs';

const sections =
  '<!-- anime:start -->\nold anime\n<!-- anime:end -->\n\n<!-- music:start -->\nold music\n<!-- music:end -->';
const statistics = {
  anime: {
    minutesWatched: 15,
    episodesWatched: 1,
    statuses: [],
    genres: [],
    studios: [],
  },
};
const playlist = 'https://embed.music.apple.com/it/playlist/sample/pl.u-example?theme=dark';
const key = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const config = {
  playlist,
  team: 'AAAAAAAAAA',
  kid: 'BBBBBBBBBB',
  key: key.privateKey.export({ type: 'pkcs8', format: 'pem' }),
};
function song(i, cover = i) {
  return {
    type: 'songs',
    id: String(i),
    attributes: {
      name: 'Track ' + i,
      artistName: 'Artist & Co.',
      url: 'https://music.apple.com/it/song/' + i,
      artwork: { url: 'https://is1-ssl.mzstatic.com/image/' + cover + '/{w}x{h}bb.jpg' },
    },
  };
}
test('reads every playlist page using a signed developer token and selects by distinct song ID', async () => {
  const music = await loadMusic(config, async (url, options) => {
    assert.equal(url.origin, 'https://api.music.apple.com');
    assert.equal(url.pathname, '/v1/catalog/it/playlists/pl.u-example/tracks');
    assert.equal(options.redirect, 'error');
    const [header, body, sig] = options.headers.Authorization.slice(7).split('.');
    assert(
      verify(
        'sha256',
        Buffer.from(header + '.' + body),
        { key: key.publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(sig, 'base64url'),
      ),
    );
    assert.equal(JSON.parse(Buffer.from(header, 'base64url')).alg, 'ES256');
    return Response.json(
      url.search ? { data: [song(2)] } : { data: [song(1), song(1)], next: url.pathname + '?offset=2' },
    );
  });
  assert.equal(music.count, 3);
  assert.equal(music.link, 'https://music.apple.com/it/playlist/sample/pl.u-example');
  assert.deepEqual(
    music.songs.map((s) => s.id),
    ['1', '2'],
  );
  assert.match(music.songs[0].cover, /\/360x360bb.jpg$/);
});

test('does not send credentials off Apple, publish partial results, or include third-party covers', async () => {
  for (const next of ['https://example.com/steal', '/v1/catalog/it/playlists/pl.u-example/tracks']) {
    let calls = 0;
    await assert.rejects(
      loadMusic(config, async () => {
        calls++;
        return Response.json({ data: [song(1)], next });
      }),
      /pagination/,
    );
    assert.equal(calls, 1);
  }
  await assert.rejects(
    loadMusic(config, async () => Response.json({ data: [song(1)], meta: { total: 3 } })),
    /Incomplete/,
  );
  await assert.rejects(
    loadMusic(config, async () => new Response(null, { status: 401 })),
    /401/,
  );
  const fake = song(3);
  fake.attributes.artwork.url = 'https://example.org/no';
  const music = await loadMusic(config, async () => Response.json({ data: [fake, song(4)] }));
  assert.deepEqual(
    music.songs.map((s) => s.id),
    ['4'],
  );
});

test('picks 20 distinct covers from the whole rotation with eight before the fold', async () => {
  const { renderMusic } = await import('./gallery.mjs');
  const music = await loadMusic(config, async () =>
    Response.json({ data: Array.from({ length: 40 }, (_, i) => song(i, i % 20)) }),
  );
  const { markdown, assets } = renderMusic(music);
  const [top, more] = markdown.split('<details>');
  assert.equal(top.match(/https:\/\/is1-ssl.mzstatic.com/g).length, 8);
  assert.equal(more.match(/https:\/\/is1-ssl.mzstatic.com/g).length, 12);
  assert.equal(new Set(markdown.match(/https:\/\/is1-ssl.mzstatic.com[^"]+/g)).size, 20);
  assert.equal(markdown.split(music.link).length - 1, 2);
  assert.match(markdown, /Listen on Apple Music/);
  assert.match(markdown, /Show 12 more tracks/);
  assert.match(Object.values(assets).join(''), /Artist &amp; Co\./);
});

test('keeps AniList order while loading every page and escaping names in the gallery', async () => {
  const { loadFavorites } = await import('./anilist.mjs');
  const { renderAnime } = await import('./gallery.mjs');
  const entry = (id) => ({
    id,
    title: { romaji: '<b> "Episode" &' },
    startDate: { year: 2001 },
    episodes: 3,
    coverImage: {
      large: 'https://s4.anilist.co/file/medium.jpg',
      extraLarge: id === 1 ? 'https://s4.anilist.co/file/large.jpg' : null,
    },
  });
  const favorites = await loadFavorites('test', async (u, opts) => {
    assert.equal(u, 'https://graphql.anilist.co');
    const {
      variables: { page },
    } = JSON.parse(opts.body);
    const anime = { nodes: [entry(page)], pageInfo: { hasNextPage: page === 1 } };
    const characters = {
      nodes: [{ id: 7, name: { full: 'Character' }, image: { large: 'https://s4.anilist.co/file/c.jpg' } }],
      pageInfo: { hasNextPage: false },
    };
    return Response.json({ data: { User: { favourites: { anime, characters } } } });
  });
  assert.deepEqual(
    favorites.anime.map((x) => x.link),
    ['https://anilist.co/anime/1', 'https://anilist.co/anime/2'],
  );
  assert.equal(favorites.characters.length, 1);
  assert.deepEqual(
    favorites.anime.map((item) => item.cover),
    ['https://s4.anilist.co/file/large.jpg', 'https://s4.anilist.co/file/medium.jpg'],
  );
  const { markdown } = renderAnime(favorites);
  assert.match(markdown, /&lt;b&gt; &quot;Episode&quot; &amp;/);
  assert.doesNotMatch(markdown, /details/);
  await assert.rejects(
    loadFavorites('test', async () => Response.json({ errors: [{}] })),
    /AniList/,
  );
});

test('shows 10 series and four character rows with links to complete separate pages', async () => {
  const { loadFavorites } = await import('./anilist.mjs');
  const { renderAnime } = await import('./gallery.mjs');
  const image = { large: 'https://s4.anilist.co/file/cover.jpg' };
  const stats = {
    minutesWatched: 12345,
    episodesWatched: 456,
    statuses: [{ status: 'COMPLETED', count: 32 }],
    genres: [{ genre: 'Adventure' }],
    studios: [{ studio: { name: 'A & B' }, count: 3 }],
  };
  const anime = {
    nodes: Array.from({ length: 11 }, (_, id) => ({
      id,
      title: { romaji: 'Series ' + id },
      coverImage: image,
      genres: ['Comedy'],
    })),
  };
  const characters = {
    nodes: Array.from({ length: 43 }, (_, id) => ({ id, name: { full: 'Character <' + id + '>' }, image })),
  };
  const favorites = await loadFavorites('private-test-viewer', async () =>
    Response.json({ data: { User: { statistics: { anime: stats }, favourites: { anime, characters } } } }),
  );
  const { markdown, assets, pages } = renderAnime(favorites);
  assert.doesNotMatch(
    JSON.stringify({ favorites, markdown, assets, pages }),
    /private-test-viewer|anilist[.]co\/user\//i,
  );
  assert.match(
    markdown,
    /tokyo\.svg.*Favorite series.*View all 11 series.*Favorite characters.*View all 43 characters/s,
  );
  for (const [page, kind, list, visible] of [
    ['anime.md', 'anime', favorites.anime, 10],
    ['characters.md', 'character', favorites.characters, 40],
  ]) {
    const links = (text) =>
      [...text.matchAll(/href="([^"]+)"/g)]
        .map((match) => match[1])
        .filter((url) => url.startsWith('https://anilist.co/' + kind + '/'));
    const expected = list.map((item) => item.link);
    assert.deepEqual(links(markdown), expected.slice(0, visible));
    assert(markdown.includes('href="./' + page + '"'));
    assert.deepEqual(links(pages[page]), expected);
    assert(pages[page].includes('href="./README.md"'));
    assert.doesNotMatch(pages[page], /music\.apple\.com|<details>/);
  }
  assert.match(pages['anime.md'], /href="\.\/characters\.md"/);
  assert.match(pages['characters.md'], /href="\.\/anime\.md"/);
  assert.match(assets['names-7.svg'], /&lt;42&gt;/);
  assert.match(assets['series-page.svg'], /11 SERIES/);
  assert.match(assets['character-page.svg'], /43 CHARACTERS/);
  assert.match(assets['tokyo.svg'], />12,345<.*>456<.*>32<.*>Adventure</s);
  assert.match(assets['breakdown.svg'], /Comedy.*A &amp; B/s);
  assert.match(assets['breakdown.svg'], /@media\s*\(prefers-color-scheme:\s*light\)/);
  assert.doesNotMatch(assets['breakdown.svg'], /undefined|<script/);
});

test('updates only the managed README block and leaves existing files intact on API failure', async (t) => {
  const { update } = await import('./update.mjs');
  const { mkdtemp, readFile, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(tmpdir() + '/profile-');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = dir + '/README.md';
  const previous = 'before\n' + sections + '\nafter';
  await writeFile(file, previous);
  const env = {
    APPLE_PLAYLIST: config.playlist,
    APPLE_TEAM_ID: config.team,
    APPLE_KEY_ID: config.kid,
    APPLE_PRIVATE_KEY: config.key,
    ANILIST_USER: 'private-test-viewer',
  };
  const failed = await update(dir, env, async () => new Response(null, { status: 401 }));
  assert.deepEqual(Object.keys(failed.failures), ['music', 'anime']);
  assert.equal(await readFile(file, 'utf8'), previous);
  const request = async (u) => {
    const empty = { nodes: [], pageInfo: { hasNextPage: false } };
    return String(u).includes('anilist.co')
      ? Response.json({ data: { User: { statistics, favourites: { anime: empty, characters: empty } } } })
      : Response.json({ data: [song(1)] });
  };
  await update(dir, env, request);
  await update(dir, env, request);
  const next = await readFile(file, 'utf8');
  assert(next.startsWith('before\n<!-- anime:start -->'));
  assert(next.endsWith('<!-- music:end -->\nafter'));
  assert.equal(next.split('Listen on Apple Music').length, 2);
  assert.doesNotMatch(next, /PRIVATE KEY|AAAAAAAAAA|BBBBBBBBBB/);
  assert.match(await readFile(dir + '/profile/generated/fuji.svg', 'utf8'), /アニソン/);
});

test('limits the scheduled update to gallery files and the exact checkout', async () => {
  const { changes } = await import('./changes.mjs');
  const env = { GITHUB_SHA: 'a'.repeat(40), GITHUB_REPOSITORY: 'owner/repo', GITHUB_REF_NAME: 'main' };
  const {
    variables: { input },
  } = changes(env, 'M\tREADME.md\nD\tprofile/generated/tracks-4.svg\n', () => Buffer.from('updated'));
  assert.equal(input.expectedHeadOid, env.GITHUB_SHA);
  assert.deepEqual(input.fileChanges.deletions, [{ path: 'profile/generated/tracks-4.svg' }]);
  assert.equal(Buffer.from(input.fileChanges.additions[0].contents, 'base64').toString(), 'updated');
  const poster = 'profile/generated/anime-8-0123456789abcdef.svg';
  const face = 'profile/generated/character-8-abcdef0123456789.svg';
  const { variables } = changes(env, 'A\t' + poster + '\nD\t' + face + '\n', () => Buffer.from('tile'));
  assert.equal(variables.input.fileChanges.additions[0].path, poster);
  assert.equal(variables.input.fileChanges.deletions[0].path, face);
  const updates = [
    'anime.md',
    'characters.md',
    'profile/generated/series-page.svg',
    'profile/generated/character-page.svg',
    'profile/generated/open-anime.svg',
    'profile/generated/open-characters.svg',
    'profile/generated/names-12.svg',
  ];
  const pages = changes(env, updates.map((path) => 'M\t' + path).join('\n'), () => Buffer.from('updated'));
  assert.deepEqual(
    pages.variables.input.fileChanges.additions.map((entry) => entry.path),
    updates,
  );
  assert.throws(() => changes(env, 'M\tother.md\n', () => Buffer.from('unrelated')));
  assert.throws(() => changes(env, 'A\tprofile/generated/anime-8-../x.svg\n', () => {}));
  assert.throws(() => changes(env, 'A\tprofile/generated/key.p8\n', () => {}));
});

test('fits AniList images losslessly, reuses them on refresh and removes retired images', async (t) => {
  const { update } = await import('./update.mjs');
  const { execFileSync } = await import('node:child_process');
  const { mkdtemp, readFile, readdir, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(tmpdir() + '/profile-art-');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = dir + '/README.md';
  const folder = dir + '/profile/generated';
  await writeFile(file, sections);
  const env = {
    APPLE_PLAYLIST: config.playlist,
    APPLE_TEAM_ID: config.team,
    APPLE_KEY_ID: config.kid,
    APPLE_PRIVATE_KEY: config.key,
    ANILIST_USER: 'private-test-viewer',
  };
  const convert = (...args) => execFileSync('convert', args, { stdio: 'pipe' });
  const png = convert(
    '-size',
    '80x105',
    'gradient:blue-red',
    '-depth',
    '8',
    '-define',
    'png:compression-level=0',
    'png:-',
  );
  const jpg = convert('-size', '80x105', 'gradient:black-white', 'jpeg:-');
  const root = 'https://s4.anilist.co/file/';
  const show = { id: 8, title: { romaji: 'Series' }, coverImage: { extraLarge: root + 'poster.png' } };
  const person = {
    id: 8,
    name: { full: 'Favorite' },
    image: { medium: root + 'face.jpg', large: root + 'big.jpg' },
  };
  const favorites = { anime: { nodes: [show] }, characters: { nodes: [person] } };
  const downloads = [];
  const request = async (url, opts) => {
    if (String(url).startsWith('https://api.music.apple.com/')) return Response.json({ data: [song(1)] });
    if (String(url) === 'https://graphql.anilist.co')
      return Response.json({ data: { User: { statistics, favourites: favorites } } });
    assert.equal(opts.redirect, 'error');
    assert(!opts.headers?.Authorization);
    downloads.push(String(url));
    if (String(url) === root + 'broken.png') return new Response('bad', { status: 503 });
    return new Response(String(url).endsWith('.jpg') ? jpg : png);
  };
  assert.deepEqual(await update(dir, env, request), { failures: {}, artworkPrepared: 2, artworkRemoved: 0 });
  assert.deepEqual(downloads.sort(), [root + 'face.jpg', root + 'poster.png']);
  const before = await readFile(file, 'utf8');
  const readPage = (name) => readFile(dir + '/' + name + '.md', 'utf8');
  const beforeCast = await readPage('characters');
  assert.match(beforeCast, /names-1\.svg/);
  assert.match(await readPage('anime'), /anilist\.co\/anime\/8/);
  assert.match(before, /https:\/\/is1-ssl.mzstatic.com/);
  assert.doesNotMatch(before, /s4.anilist.co/);
  const pixels = (input) => execFileSync('convert', ['-', '-depth', '8', 'rgba:-'], { input, stdio: 'pipe' });
  for (const [kind, original, frame, type] of [
    ['anime', png, '152 219', 'webp'],
    ['character', jpg, '78 102', 'jpeg'],
  ]) {
    const name = (await readdir(folder)).find((p) => p.startsWith(kind + '-8-'));
    assert(name && before.includes('./profile/generated/' + name));
    const svg = await readFile(folder + '/' + name, 'utf8');
    assert(svg.includes('viewBox="0 0 ' + frame + '"'));
    assert(svg.includes('preserveAspectRatio="xMidYMin slice"'));
    assert(svg.includes('data:image/' + type + ';base64,'));
    const bytes = Buffer.from(svg.match(/base64,([^"]+)/)[1], 'base64');
    assert(bytes.length <= original.length);
    assert.deepEqual(pixels(bytes), pixels(original));
  }
  assert.deepEqual(await update(dir, env, request), { failures: {}, artworkPrepared: 0, artworkRemoved: 0 });
  assert.equal(downloads.length, 2);
  const old = await readdir(folder);
  show.coverImage.extraLarge = root + 'broken.png';
  favorites.characters.nodes = [];
  assert.match((await update(dir, env, request)).failures.anime, /artwork/);
  assert.equal(await readFile(file, 'utf8'), before);
  assert.equal(await readPage('characters'), beforeCast);
  assert.deepEqual(await readdir(folder), old);
  show.coverImage.extraLarge = root + 'replacement.png';
  assert.deepEqual(await update(dir, env, request), { failures: {}, artworkPrepared: 1, artworkRemoved: 2 });
  const now = await readdir(folder);
  assert(!now.includes('names-1.svg'));
  assert.doesNotMatch(await readPage('characters'), /anilist\.co\/character\/8/);
  assert.doesNotMatch(await readFile(file, 'utf8'), /View all 0 characters/);
  for (const name of old.filter((n) => /^(anime|character)-8-/.test(n))) assert(!now.includes(name));
  assert.equal(now.filter((n) => n.startsWith('anime-8-')).length, 1);
});

test('a provider failure preserves its section and files while the other provider refreshes', async (t) => {
  const { update } = await import('./update.mjs');
  const { mkdtemp, readFile, writeFile, rm, mkdir, readdir } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(tmpdir() + '/profile-partial-');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = {
    APPLE_PLAYLIST: config.playlist,
    APPLE_TEAM_ID: config.team,
    APPLE_KEY_ID: config.kid,
    APPLE_PRIVATE_KEY: config.key,
    ANILIST_USER: 'private-test-viewer',
  };
  const read = (path) => readFile(dir + '/' + path, 'utf8');
  await writeFile(dir + '/README.md', sections);
  await mkdir(dir + '/profile/generated', { recursive: true });
  await writeFile(dir + '/profile/generated/tracks-9.svg', 'old music label');
  const empty = { nodes: [], pageInfo: { hasNextPage: false } };
  const goodAnime = () =>
    Response.json({ data: { User: { statistics, favourites: { anime: empty, characters: empty } } } });
  const bad = () => new Response('private response', { status: 503 });
  const isAnime = (url) => String(url).includes('anilist.co');
  const musicFailed = await update(dir, env, async (url) => (isAnime(url) ? goodAnime() : bad()));
  assert.deepEqual(musicFailed.failures, { music: 'Apple Music returned HTTP 503' });
  assert.equal(await read('profile/generated/tracks-9.svg'), 'old music label');
  const before = await read('README.md');
  assert.match(before, /Favorite series.*<!-- music:start -->\nold music\n<!-- music:end -->/s);
  const oldAnime = await Promise.all(
    ['anime.md', 'characters.md', 'profile/generated/character-page.svg'].map(read),
  );
  const animeFailed = await update(dir, env, async (url) =>
    isAnime(url) ? bad() : Response.json({ data: [song(9)] }),
  );
  assert.deepEqual(animeFailed.failures, { anime: 'AniList returned HTTP 503' });
  const after = await read('README.md');
  assert.equal(after.split('<!-- music:start -->')[0], before.split('<!-- music:start -->')[0]);
  assert.match(after, /Track 9/);
  assert.deepEqual(
    await Promise.all(['anime.md', 'characters.md', 'profile/generated/character-page.svg'].map(read)),
    oldAnime,
  );
  assert(!(await readdir(dir + '/profile/generated')).includes('tracks-9.svg'));
  const incomplete = await update(dir, env, async (url) =>
    isAnime(url)
      ? Response.json({
          data: { User: { statistics: null, favourites: { anime: empty, characters: empty } } },
        })
      : bad(),
  );
  assert.deepEqual(Object.keys(incomplete.failures), ['music', 'anime']);
  assert.equal(await read('README.md'), after);
  const leaked = song(3);
  leaked.attributes.name = env.ANILIST_USER.toUpperCase();
  const blocked = await update(dir, env, async (url) =>
    isAnime(url) ? goodAnime() : Response.json({ data: [leaked] }),
  );
  assert.match(blocked.failures.music, /private account/);
  assert.equal(await read('README.md'), after);
  const bothFailed = await update(dir, env, async () => bad());
  assert.equal(Object.keys(bothFailed.failures).length, 2);
  assert.equal(await read('README.md'), after);
});

test('the profile and both collection pages share theme-aware scenery', async () => {
  const { animeBanner, banner, collectionBanner } = await import('./art.mjs');
  const stats = { minutesWatched: 15, episodesWatched: 1, genres: [], statuses: [] };
  for (const scene of [
    animeBanner(stats),
    banner(24),
    collectionBanner('series', 3),
    collectionBanner('characters', 5),
  ]) {
    assert.match(scene, /@media\s*\(prefers-color-scheme:\s*light\)/);
    assert.match(scene, /prefers-reduced-motion/);
    assert.doesNotMatch(scene, /undefined|{{|<script/);
  }
});
