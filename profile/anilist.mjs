const query = `query Favorites($name: String!, $page: Int!, $anime: Boolean!, $characters: Boolean!, $stats: Boolean!) {
 User(name:$name) {
  statistics @include(if:$stats) {
   anime {
    minutesWatched episodesWatched statuses { status count }
    genres(limit:4,sort:COUNT_DESC) { genre }
    studios(limit:5,sort:COUNT_DESC) { studio { name } count }
   }
  }
  favourites {
   anime(page:$page,perPage:50) @include(if:$anime) {
    pageInfo { hasNextPage }
    nodes { id title { romaji english native } startDate { year } episodes genres coverImage { extraLarge large } }
   }
   characters(page:$page,perPage:50) @include(if:$characters) {
    pageInfo { hasNextPage }
    nodes { id name { full } image { medium large } }
   }
  }
 }
}`;

function favorite(node, kind) {
  const series = kind === 'anime';
  const link = 'https://anilist.co/' + (series ? 'anime/' : 'character/') + node.id;
  const image = URL.parse(
    series ? node.coverImage?.extraLarge || node.coverImage?.large : node.image?.medium || node.image?.large,
  );
  if (
    !Number.isInteger(node.id) ||
    image?.protocol !== 'https:' ||
    !image.hostname.endsWith('.anilist.co') ||
    image.username ||
    image.password
  )
    throw Error('Invalid AniList item');
  const title = series ? node.title.romaji || node.title.english || node.title.native : node.name.full;
  const subtitle = series
    ? [node.startDate?.year, node.episodes && node.episodes + ' EP'].filter(Boolean).join(' / ')
    : '';
  const item = { id: node.id, link, cover: image.href, title, subtitle };
  if (series) item.genres = node.genres ?? [];
  return item;
}

export async function loadFavorites(name, request = fetch) {
  if (!name) throw Error('Missing AniList username');
  const result = { anime: [], characters: [] };
  const active = { anime: true, characters: true };
  for (let page = 1; active.anime || active.characters; page++) {
    if (page > 100) throw Error('Unexpected AniList pagination');
    const response = await request('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { name, page, stats: page === 1, ...active } }),
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    });
    if (!response.ok) throw Error('AniList returned HTTP ' + response.status);
    const { errors, data } = await response.json();
    if (errors?.length || !data?.User?.favourites) throw Error('Incomplete AniList response');
    if (page === 1 && data.User.statistics?.anime) {
      result.stats = data.User.statistics.anime;
    }
    for (const kind of Object.keys(active)) {
      if (!active[kind]) continue;
      const connection = data.User.favourites[kind];
      if (!Array.isArray(connection?.nodes)) throw Error('Missing AniList favorites');
      for (const node of connection.nodes) result[kind].push(favorite(node, kind));
      active[kind] = connection.pageInfo?.hasNextPage ?? connection.nodes.length === 50;
    }
  }
  return result;
}
