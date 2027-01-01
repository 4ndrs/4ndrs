import { createPrivateKey, sign } from 'node:crypto';

function developerToken({ team, kid, key }) {
  if (![team, kid].every((id) => /^[A-Z0-9]{10}$/.test(id)))
    throw Error('Invalid Apple Music Team ID or Key ID');
  const privateKey = createPrivateKey(key);
  if (privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
    throw Error('Expected an Apple Music P-256 key');
  const iat = Math.floor(Date.now() / 1000);
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const input = encode({ alg: 'ES256', kid }) + '.' + encode({ iss: team, iat, exp: iat + 600 });
  const signature = sign('sha256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return input + '.' + signature.toString('base64url');
}

function track({ type, id, attributes: a }) {
  if (type !== 'songs' || !id || !a?.name || !a.artistName || !a.artwork?.url || !a.url) return null;
  const cover = URL.parse(a.artwork.url.replaceAll('{w}', '360').replaceAll('{h}', '360'));
  const link = URL.parse(a.url);
  if (!cover?.hostname.endsWith('.mzstatic.com') || link?.hostname !== 'music.apple.com') return null;
  if ([link, cover].some((u) => u.protocol !== 'https:' || u.port || u.username || u.password)) return null;
  return { id, title: a.name, subtitle: a.artistName, cover: cover.href, link: link.href };
}

export async function loadMusic(config, request = fetch) {
  const playlist = URL.parse(config.playlist);
  if (
    !playlist ||
    !['embed.music.apple.com', 'music.apple.com'].includes(playlist.host) ||
    playlist.protocol !== 'https:' ||
    playlist.username ||
    playlist.password
  )
    throw Error('Invalid Apple Music playlist URL');
  const path = playlist.pathname.replace(/\/$/, '');
  const match = /^\/([a-z]{2})\/playlist\/(?:[^/]+\/)?(pl\.[\w.-]+)$/.exec(path);
  if (!match) throw Error('Expected an Apple Music playlist link');
  const endpoint = '/v1/catalog/' + match[1] + '/playlists/' + match[2] + '/tracks';
  const origin = 'https://api.music.apple.com';
  const headers = { Authorization: 'Bearer ' + developerToken(config) };
  const seen = new Set(),
    songs = new Map();
  let next = endpoint,
    count = 0,
    total;
  while (next) {
    const url = new URL(next, origin);
    if (
      url.origin !== origin ||
      url.pathname !== endpoint ||
      url.username ||
      url.password ||
      seen.has(url.href) ||
      seen.size >= 1000
    )
      throw Error('Unexpected Apple Music pagination');
    seen.add(url.href);
    const response = await request(url, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error('Apple Music returned HTTP ' + response.status);
    const page = await response.json();
    if (!Array.isArray(page.data) || (page.next != null && typeof page.next !== 'string'))
      throw Error('Unexpected Apple Music response');
    if (Number.isInteger(page.meta?.total)) total = page.meta.total;
    count += page.data.length;
    for (const entry of page.data) {
      const song = track(entry);
      if (song) songs.set(song.id, song);
    }
    next = page.next;
  }
  if (total != null && count !== total) throw Error('Incomplete Apple Music playlist');
  if (!songs.size) throw Error('No playable covers available');
  return { link: 'https://music.apple.com' + path, count, songs: [...songs.values()] };
}
