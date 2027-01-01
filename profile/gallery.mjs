import { randomInt } from 'node:crypto';
import {
  animeBanner,
  banner,
  breakdown,
  captions,
  characterNames,
  collectionBanner,
  collectionLink,
  heading,
  esc,
} from './art.mjs';

function rotation(songs) {
  const shuffled = songs.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picks = new Map();
  for (const song of shuffled) {
    if (!picks.has(song.cover)) picks.set(song.cover, song);
    if (picks.size === 20) break;
  }
  return [...picks.values()];
}

const center = (html) => '<p align="center">' + html + '</p>\n\n';
const img = (src, alt, width) => '<img src="' + esc(src) + '" alt="' + esc(alt) + '" width="' + width + '">';
const link = (url, content, label) =>
  '<a href="' + esc(url) + '" title="' + esc(label) + '">' + content + '</a>';

function gallery() {
  const assets = {};
  function svg(key, body, alt) {
    assets[key + '.svg'] = body;
    return img('./profile/generated/' + key + '.svg', alt, '100%');
  }
  function rows(list, columns, kind) {
    const html = [];
    for (let i = 0; i < list.length; i += columns) {
      const row = list.slice(i, i + columns);
      // Thin spaces keep the caption columns aligned even on narrow screens.
      const images = row
        .map((item) => {
          const alt = [item.title, item.subtitle].filter(Boolean).join(' — ');
          return link(
            item.link,
            img(item.cover, alt, { 4: '24%', 5: '19%', 7: '13.5%', 10: '8.6%' }[columns]),
            alt,
          );
        })
        .join('&#8201;');
      // Each tile links independently. Apple artwork stays on the Apple CDN.
      let labels = '';
      if (kind) {
        const body = kind === 'names' ? characterNames(row, columns) : captions(row, columns);
        labels = '<br>' + svg(kind + '-' + (i / columns + 1), body, '');
      }
      html.push(center(images + labels));
    }
    return html;
  }

  return { assets, svg, rows };
}

export function renderAnime({ anime, characters, stats }) {
  const { assets, svg, rows } = gallery();
  function viewAll(page, kind, count) {
    if (!count) return '';
    const label = 'View all ' + count + ' ' + kind;
    return center(link('./' + page + '.md', svg('open-' + page, collectionLink(label), label), label));
  }

  function collection(kind, count, content) {
    const series = kind === 'series';
    const title = series ? 'Favorite series' : 'Favorite characters';
    const key = series ? 'series-page' : 'character-page';
    const navigation = [
      '<a href="./README.md">← Profile</a>',
      series ? '<strong>Series</strong>' : '<a href="./anime.md">Series</a>',
      series ? '<a href="./characters.md">Characters</a>' : '<strong>Characters</strong>',
    ];
    const separator = ' &nbsp; · &nbsp; ';
    return (
      '<a name="top"></a>\n\n' +
      center(navigation.join(separator)) +
      center(svg(key, collectionBanner(kind, count), title)) +
      content +
      center([...navigation, '<a href="#top">↑ Top</a>'].join(separator))
    );
  }

  const overview = stats
    ? center(svg('tokyo', animeBanner(stats), 'Anime stats from AniList')) +
      '<details>\n<summary>Show genres and studios</summary>\n\n' +
      center(svg('breakdown', breakdown(anime, stats), 'Genres among favorites and top anime studios')) +
      '</details>\n\n'
    : '';
  const seriesRows = rows(anime, 5, 'series');
  const markdown =
    overview +
    center(svg('anime', heading('Favorite series', anime.length), 'Favorite series')) +
    seriesRows.slice(0, 2).join('') +
    viewAll('anime', 'series', anime.length) +
    center(svg('cast', heading('Favorite characters', characters.length), 'Favorite characters')) +
    rows(characters.slice(0, 40), 10).join('') +
    viewAll('characters', 'characters', characters.length);
  const pages = {
    'anime.md': collection('series', anime.length, seriesRows.join('')),
    'characters.md': collection('characters', characters.length, rows(characters, 7, 'names').join('')),
  };
  return { markdown, pages, assets };
}

export function renderMusic(music) {
  const { assets, svg, rows } = gallery();
  const hero = svg('fuji', banner(music.count), 'アニソン · ' + music.count + ' tracks on Apple Music');
  const badge = img('./profile/listen.png', 'Listen on Apple Music', 150);
  const playlist = (body) => center(link(music.link, body, 'Open アニソン on Apple Music'));
  const songs = rotation(music.songs);
  const tracks = rows(songs, 4, 'tracks');
  const moreMusic =
    songs.length > 8
      ? '<details>\n<summary>Show ' +
        (songs.length - 8) +
        ' more tracks</summary>\n\n' +
        tracks.slice(2).join('') +
        '</details>\n\n'
      : '';
  const markdown = playlist(hero) + tracks.slice(0, 2).join('') + playlist(badge) + moreMusic;
  return { markdown, assets };
}
