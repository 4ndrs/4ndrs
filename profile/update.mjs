import { appendFile, mkdir, readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { loadMusic } from './music.mjs';
import { loadFavorites } from './anilist.mjs';
import { prepareCovers } from './covers.mjs';
import { renderAnime, renderMusic } from './gallery.mjs';

function replaceSection(previous, section, markdown) {
  const start = `<!-- ${section}:start -->`;
  const end = `<!-- ${section}:end -->`;
  const from = previous.indexOf(start),
    to = previous.indexOf(end);
  if (
    from < 0 ||
    to < from ||
    previous.lastIndexOf(start) !== from ||
    previous.lastIndexOf(end) !== to ||
    previous.slice(from + start.length, to).includes('<!--')
  )
    throw Error('Invalid profile markers');
  return previous.slice(0, from + start.length) + '\n\n' + markdown + previous.slice(to);
}

async function prepareAnime(folder, env, request) {
  const favorites = await loadFavorites(env.ANILIST_USER, request);
  if (!favorites.stats) throw Error('Incomplete AniList statistics');
  const covers = await prepareCovers(folder, favorites, request);
  const result = renderAnime(covers.favorites);
  return { ...result, covers };
}

async function prepareMusic(env, request) {
  const music = await loadMusic(
    {
      playlist: env.APPLE_PLAYLIST,
      team: env.APPLE_TEAM_ID,
      kid: env.APPLE_KEY_ID,
      key: env.APPLE_PRIVATE_KEY,
    },
    request,
  );
  return renderMusic(music);
}

// Never print HTTP response bodies, signed URLs or credentials to public Actions logs.
function message(error) {
  return (
    error?.message?.match(/^(Apple Music|AniList) returned HTTP \d{3}$/)?.[0] ??
    error?.message?.match(/^Could not prepare AniList artwork [a-z0-9-]+\.svg$/)?.[0] ??
    'Check source data and configuration.'
  );
}

// Only public catalog entries belong in the profile. Never include a viewer's account URL.
function containsAccount(text, username) {
  return (
    /anilist[.]co\/user(?:\/|[?#])/i.test(text) ||
    Boolean(username && text.toLowerCase().includes(username.toLowerCase()))
  );
}

export async function update(dir, env, request = fetch) {
  const file = dir + '/README.md';
  const folder = dir + '/profile/generated';
  let next = await readFile(file, 'utf8');
  await mkdir(folder, { recursive: true });

  // Build each section in memory. A failed provider owns no writes or deletions this run.
  const [music, anime] = await Promise.allSettled([
    prepareMusic(env, request),
    prepareAnime(folder, env, request),
  ]);
  const failures = {},
    assets = {},
    pages = {},
    stale = [];
  const existing = await readdir(folder);
  for (const [section, result, labels] of [
    ['music', music, /^tracks-\d+\.svg$/],
    ['anime', anime, /^(?:open-(?:anime|characters)|(?:series|names)-\d+)\.svg$/],
  ]) {
    if (result.status === 'rejected') {
      failures[section] = message(result.reason);
      continue;
    }
    const part = result.value;
    const output = [part.markdown, ...Object.values(part.pages ?? {}), ...Object.values(part.assets)];
    if (output.some((text) => containsAccount(text, env.ANILIST_USER))) {
      failures[section] = 'Blocked private account information.';
      continue;
    }
    if (
      [part.markdown, ...Object.values(part.pages ?? {})].some((text) => Buffer.byteLength(text) > 500000)
    ) {
      failures[section] = 'Generated gallery is too large.';
      continue;
    }
    next = replaceSection(next, section, part.markdown);
    Object.assign(assets, part.assets, part.covers?.assets);
    Object.assign(pages, part.pages);
    stale.push(
      ...existing.filter((name) => labels.test(name) && !part.assets[name]),
      ...(part.covers?.stale ?? []),
    );
  }

  // Shared validation or filesystem failures must stop the job before the publish step.
  if (containsAccount(next, env.ANILIST_USER)) throw Error('Private account in existing profile');
  if (Buffer.byteLength(next) > 500000) throw Error('Generated profile is too large');
  for (const [name, svg] of Object.entries(assets)) await writeFile(folder + '/' + name, svg + '\n');
  for (const [name, text] of Object.entries(pages)) await writeFile(dir + '/' + name, text.trimEnd() + '\n');
  if (Object.keys(failures).length < 2) await writeFile(file, next);
  for (const name of stale) await unlink(folder + '/' + name);
  const covers = failures.anime ? undefined : anime.value.covers;
  return {
    failures,
    artworkPrepared: Object.keys(covers?.assets ?? {}).length,
    artworkRemoved: covers?.stale.length ?? 0,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { failures, artworkPrepared, artworkRemoved } = await update(process.cwd(), process.env);
    console.log(`Prepared ${artworkPrepared} AniList images and removed ${artworkRemoved} retired images.`);
    for (const [section, reason] of Object.entries(failures)) {
      const name = section === 'music' ? 'Apple Music' : 'AniList';
      console.error(`::error title=${name} refresh failed::${reason} Kept the previous ${name} section.`);
    }
    if (Object.keys(failures).length) {
      // Actions publishes successful sections first, then fails the run. Standalone runs exit nonzero here.
      if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'failed=true\n');
      else process.exitCode = 1;
    }
  } catch {
    console.error('Profile update stopped before publication. Check the README markers and generated files.');
    process.exitCode = 1;
  }
}
