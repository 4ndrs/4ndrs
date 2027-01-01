import { readFileSync } from 'node:fs';

export const esc = (v) =>
  String(v)
    .replace(/[\x00-\x1f]+/g, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
function fit(s, w, sz) {
  let n = 0,
    v = '';
  for (const c of s) {
    let l = /[^\x00-\xff]/.test(c) ? 1.05 : /[MW@%]/.test(c) ? 0.91 : /[., !'iIl:]/.test(c) ? 0.32 : 0.625;
    if ((n + l) * sz > w - sz * 0.65) return v.trim() + '…';
    v += c;
    n += l;
  }
  return s;
}
const txt = (x, y, s, size, col, weight = 500, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${col}" ${extra}>${esc(s)}</text>`;
const tag = (x, y, s, col, size = 10, spacing = 1.6) =>
  txt(x, y, s, size, col, 700, `class="mono" letter-spacing="${spacing}"`);
const rect = (x, y, w, h, r, c, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" ${extra}/>`;
const circle = (x, y, r, c, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${extra}/>`;
const path = (d, c, more = '') => `<path d="${d}" fill="${c}" ${more}/>`;
const linkArrow = (x, y, c) =>
  `<path d="M${x} ${y}h8v8m0-8-8 8" stroke="${c}" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const star = (x, y, k, col, t = 0) =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path class="spark" style="animation-delay:-${t}s" d="M0-9Q.8-.8 7 0Q.8.8 0 9Q-.8.8-7 0Q-.8-.8 0-9" fill="${col}"/></g>`;
function eq(x, y, n, c, sz = 3, h = 16) {
  return times(n, (i) =>
    rect(
      x + i * (sz + 2),
      y - h * (0.48 + ((i * 17) % 11) * 0.052),
      sz,
      h * (0.48 + ((i * 17) % 11) * 0.052),
      sz / 2,
      c,
      `class="level" style="animation-duration:${0.69 + (i % 5) * 0.11}s;animation-delay:-${i * 0.24}s"`,
    ),
  );
}
function frame(w, h, inside, animate = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>
text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Helvetica Neue",Arial,"Hiragino Sans","Noto Sans CJK JP",sans-serif}.mono{font-family:"SFMono-Regular",Consolas,"Liberation Mono",monospace}
.primary{fill:#1c202b}.secondary{fill:#515d70}.accent{fill:#b24050}.edge{fill:#dad9e3}@media(prefers-color-scheme:dark){.primary{fill:#eff2f8}.secondary{fill:#aab5c5}.accent{fill:#fda89c}.edge{fill:#333646}}
${
  animate
    ? `@media (prefers-reduced-motion:no-preference){
.level{transform-box:fill-box;transform-origin:center bottom;animation:b .9s ease-in-out infinite alternate}
@keyframes clouds{to{transform:translateX(-22px)}}.clouds{animation:clouds 15s ease-in-out infinite alternate}
@keyframes b{0%{transform:scaleY(.28)}35%{transform:scaleY(.87)}58%{transform:scaleY(.48)}100%{transform:scaleY(1.15)}}
.spark{animation:light 3.6s ease-in-out infinite}.shine{animation:light 2.8s ease-in-out infinite}
@keyframes light{0%,100%{opacity:.34}45%{opacity:1}72%{opacity:.52}}
.train{animation:roll 22s linear -8s infinite}@keyframes roll{from{transform:translateX(866px)}to{transform:translateX(-274px)}}
.comet{animation:sky 8s ease-out -1s infinite}@keyframes sky{0%{transform:translate(130px,-48px);opacity:0}6%{opacity:1}18%,100%{transform:translate(-170px,60px);opacity:0}}
.float{animation:bob 4.5s ease-in-out infinite alternate}@keyframes bob{to{transform:translateY(-4px)}}
}`
    : ''
}</style>${inside}</svg>`;
}
// An original layered SVG landscape. Artwork in the galleries is static.
function fuji(overlay) {
  const cream = '#fff4dc',
    ink = '#211b43',
    shadow = '#16162f';
  const daylight = {
    evening: ['#78bdec', '#9dd6f6', '#e1eff9', '#fff1d2', '#ffe9be'],
    peak: ['#304f97', '#4e74b4', '#799ac7', '#b2c7d7'],
    snow: ['#dbedff', '#ffffff', '#fff9ec'],
    water: ['#9fdbe0', '#68c5d5', '#519eca', '#337daa'],
    veil: ['#eaf6ff', '#edf7ff', '#f2f7ff', '#ffffff'],
  };
  const grad = (id, stops, x2 = 0, y2 = 1) =>
    `<linearGradient id="${id}" x2="${x2}" y2="${y2}">${stops.map(([offset, color, alpha = 1]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')}</linearGradient>`;
  const lightStops = Object.entries(daylight)
    .map(([id, colors]) =>
      colors.map((color, i) => `#${id} stop:nth-child(${i + 1}){stop-color:${color}}`).join(''),
    )
    .join('\n');
  const outline =
    'M301 138C369 122 417 106 461 84L487 67 513 45 524 33 530 34 536 31 544 33 551 32 558 35 566 34 582 50 612 75 643 93Q685 114 758 132L800 146H300Z';
  const car = (i) => `<g transform="translate(${i * 80} 0)">
 ${rect(0, 0, 79, 16, 2, ink) + rect(2, 1, 75, 1, 0, '#a46787') + rect(1, 11, 77, 1.3, 0, '#e57473') + rect(10, -2, 21, 2, 1, '#30214d') + rect(49, -2, 20, 2, 1, ink) + times(11, (j) => rect(3 + j * 6.7, 3.5, 4.7, j % 5 ? 5 : 7, 0.4, ['#ffb27b', '#ffeaac', '#f99178', '#aa7190'][(j + i) % 4])) + circle(10, 16, 2, ink) + circle(68, 16, 2, ink)}
 </g>`;
  const pine = (x, y, s) =>
    `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0l-4 12 2-1-5 10 3-1-5 11 3-1-7 11 11-2v8h4v-8l11 2-7-11 3 1-5-11 3 1-5-10 2 1z" fill="${shadow}" class="foreground"/></g>`;
  return frame(
    800,
    208,
    `<style>
 .day{display:none}
 @media(prefers-color-scheme:light){
 ${lightStops}
 #veil stop:nth-child(2){stop-opacity:.98}
 #veil stop:nth-child(3){stop-opacity:.72}
 #halo stop{stop-color:#fff8ce}
 .day{display:inline}
 .comet,.night-sky{display:none}
 .clouds{fill:#fff}
 .sun{fill:#fffbd6}
 .reflection{fill:#e2ffff}
 .city{fill:#557a96}
 .blush{fill:#f4cbd7}
 .ridge{fill:#88b9c9}
 .foothills{fill:#68a3a4}
 .shore{fill:#44787e}
 .sunlit{fill:#99c9e8}
 .shade{fill:#345695}
 .snowfield{fill:#a8c8ed}
 .foreground{fill:#223e5b}
 .caption text{fill:#354d6a}
 .caption text:first-of-type{fill:#874651}
 .caption text:nth-of-type(2){fill:#182f57}
 .caption .level,.caption .spark{fill:#e2675e}
 }
 </style><defs>
 <clipPath id="window">${rect(0, 0, 800, 208, 16, 'white')}</clipPath>
 ${grad(
   'evening',
   [
     [0, '#3a347b'],
     [0.26, '#904e99'],
     [0.49, '#ff8389'],
     [0.68, '#ffb66d'],
     [1, '#ffcf94'],
   ],
   0.08,
   1,
 )}
 ${grad('peak', [
   [0, '#534983'],
   [0.43, '#65518d'],
   [0.83, '#b16e99'],
   [1, '#e8968c'],
 ])}
 ${grad(
   'snow',
   [
     [0, '#ddd1ef'],
     [0.52, '#fff0d9'],
     [1, '#ffbf95'],
   ],
   1,
   0.2,
 )}
 ${grad('water', [
   [0, '#e3949c'],
   [0.25, '#b76f97'],
   [0.66, '#6e5284'],
   [1, '#413a72'],
 ])}
 ${grad(
   'veil',
   [
     [0, '#1c173f', 0.99],
     [0.23, '#302052', 0.88],
     [0.46, '#3b2355', 0.34],
     [0.63, '#492450', 0],
   ],
   1,
   0,
 )}
 ${grad(
   'tail',
   [
     [0, cream],
     [1, cream, 0],
   ],
   1,
   0,
 )}
 <radialGradient id="halo"><stop stop-color="#fff5aa"/><stop offset=".34" stop-color="#ffac64" stop-opacity=".85"/><stop offset="1" stop-color="#ff8f69" stop-opacity="0"/></radialGradient>
 </defs><g clip-path="url(#window)">
 ${rect(0, 0, 800, 208, 0, 'url(#evening)') + circle(660, 95, 145, 'url(#halo)') + circle(660, 95, 38, '#fff0b7', 'class="sun"')}
 <g class="day">
 <path d="M253 57Q265 51 292 51Q303 27 324 38Q340 28 358 48L384 55ZM561 33Q575 27 587 28Q602 14 619 24Q632 18 646 29L684 35ZM714 69Q729 58 738 61Q753 38 773 49L800 53V67Z" fill="#fff" opacity=".8"/>
 <path d="M405 33q5 0 8 4 2-5 8-5m10-12q5-1 7 3 2-5 7-5m-4 22q3 0 5 3 2-4 6-4" stroke="#406897" stroke-width="1.7" fill="none" stroke-linecap="round"/>
 </g>
 <g class="night-sky">${times(69, (i) => circle((i * 167 + 40) % 800, (i * 31 + 7) % 68, (i % 3) * 0.29 + 0.32, cream, `opacity=".${4 + (i % 6)}"`))}
 </g>
 <g class="comet"><path d="M412 48l101-38-89 36z" fill="url(#tail)"/>${circle(412, 48, 1.1, cream)}</g>
 <g fill="#ffc19f" opacity=".72" class="clouds"><path d="M303 78l65-5 29 1 32-6 28 1-20 4 46-2 49 6zM587 49l38-5 19 1 41-8 42-1 35 4-36 1-42 6zm71 33 49-9 22 2 49-9 40 4-2 10z"/></g>
 ${path('M0 138L301 94 349 104 382 92 430 116 486 109 555 125 600 119 683 108 726 94 765 76 800 72V154H0Z', '#cc7393', 'class="ridge"')}
 ${path(outline, 'url(#peak)')}
 ${path('M543 38L566 34 582 50 612 75 643 93Q682 113 741 127L674 119 608 95 630 110 591 88 574 73 594 99 564 73 553 54 544 48Z', '#f39189', 'class="sunlit" opacity=".93"')}
 ${path('M534 41L521 63 495 92 509 69 477 93 448 105 484 84 497 72 460 92 505 58ZM542 45L532 74 524 87 538 76 528 113 545 82 546 65 555 87 564 92 554 57Z', '#55477e', 'class="shade" opacity=".86"')}
 ${path('M487 67L513 45 524 33 530 34 536 31 544 33 551 32 558 35 566 34 582 50 612 75 585 61 597 74 570 54 574 64 562 54 571 72 555 57 550 46 546 60 542 51 535 65 525 73 534 53 509 73 518 58 494 75 504 61 481 72Z', 'url(#snow)')}
 ${path('M524 33L530 34 527 41 513 54 518 47 506 54ZM536 31L541 33 532 49 533 42 521 52ZM543 37L547 39 541 48 539 46 534 53ZM551 34L557 42 560 49 551 44Z', '#b5a7d6', 'class="snowfield"')}
 ${path('M558 35L566 34 583 51 595 61 577 52 569 45 571 51Z', '#fffbe1')}
 <g opacity=".6" fill="#ffc4b2" class="float"><path d="M268 100l77-8 26 2 52-5 42 2 36 4-89 1-41 5zM558 103l63-5 19 1 21-4 48 1 17 2-62 4zM641 107l55-4h39l-29 4Z"/></g>
 ${path('M0 131L320 95 366 102 405 112 430 109 454 119 477 116 523 132 568 125 594 118 638 111 660 119 706 102 751 96 800 66V151H0Z', '#714477', 'class="foothills"')}
 ${path('M0 141L285 121 341 113 397 120 446 126 486 123 539 136 615 128 660 133 707 116 738 117 800 98V148H0Z', '#473766', 'class="shore"')}
 ${times(81, (i) => rect(300 + i * 6.25, 132 - ((i * 41) % 9), 3 + (i % 5), 12, 0, '#433361', 'class="city"') + rect(300 + i * 6.25, 132 - ((i * 23) % 5), 1 + (i % 4), 1, 0, i % 3 ? '#ffc085' : '#f39094'))}
 ${rect(0, 135, 800, 73, 0, 'url(#water)') + times(147, (i) => rect((i * 47) % 798, 135 + ((i * 13) % 73), 4 + ((i * 17) % 35), 0.9, 0, i % 3 ? '#ffbfab' : '#c397c8', 'class="reflection" opacity=".46"')) + times(35, (i) => rect(620 + ((i * 19) % 39), 135 + i * 2, 14 + ((i * 13) % 49), 1.2, 0, '#ffdc9b', 'class="shine" style="animation-delay:-' + i * 0.23 + 's"'))}
 <g fill="${ink}">${times(10, (i) => `<path d="M${i * 89} 169h20l-5 6-1 38h-8l-1-38z"/>`)}<path d="M0 165h800v7H0zM0 162h800v1H0z"/></g>
 <g transform="translate(0 147)"><g class="train" style="animation-delay:-7s">${times(3, car) + circle(1, 9, 1.7, '#fff7c0')}</g></g>
 <g fill="${ink}">${times(5, (i) => `<path d="M${310 + 112 * i} 138h1.7v28H${310 + 112 * i}zm-4 3h10v1h-10z"/>`)}
 <path d="M744 208V36h4v172zM730 52v-3h34v3zM733 62v-3h26v3zM737 43h17v2h-17z"/>
 <path d="M732 50Q683 49 613-6M758 50Q800 50 837 33M735 60Q657 56 598-5M754 60Q800 61 835 47" stroke="${ink}" stroke-width="1.15" fill="none"/></g>
 ${path('M0 153L241 156 283 170 345 180 385 193 413 208H0ZM623 208L711 189 742 183 800 147V208Z', shadow, 'class="foreground"')}
 ${times(17, (i) => pine(678 + i * 8, 190 - i * 2.7 - ((i * 31) % 19), 0.35 + i * 0.047)) + times(16, (i) => pine(223 + i * 10, 95 + i * 6 - ((i * 27) % 21), 1.7 - i * 0.074))}
 ${rect(0, 0, 800, 208, 0, 'url(#veil)') + star(417, 29, 0.7, cream, 0.5) + star(694, 24, 0.76, cream, 1.5) + star(352, 68, 0.49, cream, 2.4) + star(293, 40, 0.75, cream, 1.1)}
 <g class="caption">${overlay}</g>
 </g>`,
    true,
  );
}

export function banner(count) {
  const cream = '#fff4dc';
  return fuji(`${eq(34, 61, 6, '#ffac98', 3, 17) + tag(75, 59, 'MY PLAYLIST', cream, 12, 2.2)}
 ${txt(29, 125, 'アニソン', 56, cream, 800, 'letter-spacing="-2"') + txt(34, 157, count + ' tracks   ·   Apple Music', 16, '#f8d5d9', 500)}`);
}

export function heading(label, count) {
  const peak =
    path('M442 43Q477 39 495 23L501 17 510 17 518 24Q538 39 571 43Z', '#796389') +
    path(
      'M478 35L495 23 501 17 510 17 518 24 529 32 515 27 519 32 509 26 505 30 503 24 491 33 496 27Z',
      '#fda89c',
    ) +
    star(543, 21, 0.58, '#fda89c', 0.5);
  return frame(
    800,
    68,
    star(16, 34, 1.65, '#ef938f', 0.8) +
      star(30, 25, 0.62, '#ef938f', 2) +
      txt(46, 45, label, 27, 'currentColor', 720, 'class="primary" letter-spacing="-.75"') +
      rect(316, 42, 368, 1, 0, 'none', 'class="edge"') +
      peak +
      txt(706, 45, count + ' TOTAL', 12, 'currentColor', 700, 'class="accent mono" letter-spacing="1.2"'),
    true,
  );
}

const [skyline, statsOverlay, end] = readFileSync(new URL('./tokyo.svg', import.meta.url), 'utf8')
  .trimEnd()
  .split(/<!-- \/?overlay -->\n/);

export function animeBanner(stats) {
  const completed = stats.statuses.find((s) => s.status === 'COMPLETED')?.count ?? 0;
  const values = {
    minutes: stats.minutesWatched.toLocaleString('en-US'),
    episodes: stats.episodesWatched.toLocaleString('en-US'),
    completed: completed.toLocaleString('en-US'),
    genres: fit(stats.genres.map((g) => g.genre).join('  ·  '), 395, 15),
  };
  return skyline + statsOverlay.replace(/{{(\w+)}}/g, (_, key) => esc(values[key])) + end;
}

export function breakdown(anime, stats) {
  const counts = new Map();
  for (const series of anime) {
    for (const genre of series.genres) counts.set(genre, (counts.get(genre) ?? 0) + 1);
  }
  const genres = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const studios = stats.studios.map(({ studio, count }) => [studio.name, count]);
  const palette = `<style>
    @media(prefers-color-scheme:light){
      :root {
        --paper:#fff1ea; --writing:#282448; --caption:#574e70; --label:#973f49;
        --track:#eadde0; --line:#ddbdc1;
        --coral:#c55250; --pink:#ac4882; --purple:#8353b3; --blue:#466dbd; --teal:#247e88;
      }
    }
  </style>`;
  const ink = 'var(--writing,#eff1fa)';
  const colors = [
    'var(--coral,#ffab99)',
    'var(--pink,#dc91ca)',
    'var(--purple,#ad92e9)',
    'var(--blue,#899ee7)',
    'var(--teal,#74bdcc)',
  ];
  function chart(x, label, rows) {
    let output = tag(x, 29, label, 'var(--label,#ffab99)', 11);
    for (const [i, [name, count]] of rows.entries()) {
      const y = 56 + 27 * i;
      output +=
        txt(x, y, fit(name, 150, 14), 14, ink, 560) +
        rect(x + 152, y - 9, 161, 7, 3, 'var(--track,#333645)') +
        rect(x + 152, y - 9, Math.round((161 * count) / Math.max(1, rows[0][1])), 7, 3, colors[i]) +
        txt(x + 352, y, count, 14, ink, 650, 'text-anchor="end"');
    }
    return output;
  }
  return frame(
    800,
    222,
    palette +
      rect(0, 0, 800, 222, 12, 'var(--paper,#161a24)') +
      chart(21, 'GENRES IN MY ' + anime.length + ' FAVORITES', genres) +
      rect(399, 22, 1, 145, 0, 'var(--line,#333645)') +
      chart(421, 'TOP STUDIOS BY ANIME COUNT', studios) +
      txt(
        400,
        205,
        'Anime can have multiple genres and studios.',
        13,
        'var(--caption,#b7bdd3)',
        480,
        'text-anchor="middle"',
      ),
  );
}

export function captions(items, columns) {
  const w = 800 / columns,
    music = columns === 4;
  const start = ((columns - items.length) * w) / 2;
  function labels(size) {
    return items
      .map(({ title, subtitle }, i) => {
        const x = start + w * i + 6;
        return (
          txt(x, 21, fit(title, w - (music ? 31 : 12), size), size, 'currentColor', 700, 'class="primary"') +
          txt(x, 45, fit(subtitle, w - 12, size - 2), size - 2, 'currentColor', 500, 'class="secondary"') +
          (music ? linkArrow(x + w - 30, 10, '#ed8988') : '')
        );
      })
      .join('');
  }
  return frame(
    800,
    55,
    '<style>.compact{display:none}@media(max-width:500px){.compact{display:inline}.wide{display:none}}</style>' +
      '<g class="wide">' +
      labels(16) +
      '</g><g class="compact">' +
      labels(21) +
      '</g>',
  );
}

export function collectionBanner(kind, count) {
  const series = kind === 'series';
  const label = series ? 'Favorite series' : 'Favorite characters';
  const overlay = [
    '<g class="collection" transform="translate(0 ' + (series ? 0 : 14) + ')">',
    star(37, 34, 1.1, '#ffb098'),
    tag(56, 38, 'ANILIST  /  ' + count + ' ' + kind.toUpperCase(), '#ffccb8', 12, 2),
    txt(28, 98, label, series ? 43 : 37, '#fff3de', 760, 'letter-spacing="-1.3"'),
    txt(
      31,
      136,
      series ? 'お気に入りのアニメ' : 'お気に入りのキャラクター',
      16,
      '#f3d9e8',
      520,
      'letter-spacing="2.3"',
    ),
    '</g>',
  ].join('');
  return series ? skyline + overlay + end : fuji(overlay);
}

export function collectionLink(label) {
  const gap = label.includes('series') ? 112 : 139;
  return frame(
    800,
    51,
    `<style>
    .label{fill:#812f43}.rule{stroke:#d9d4e5}
    @media(prefers-color-scheme:dark){.label{fill:#ffc2ac}.rule{stroke:#35364b}}
    @media(prefers-reduced-motion:no-preference){.arrow{animation:move 2s ease-in-out infinite}@keyframes move{50%{transform:translateX(4px)}}}
    </style>
    <path class="rule" d="M24 24H${386 - gap}M${414 + gap} 24H776"/>
    ${star(386 - gap, 24, 0.9, '#ef938f')}
    ${txt(391, 30, label, 18, 'currentColor', 650, 'class="label" text-anchor="middle"')}
    <path class="arrow" d="M${383 + gap} 24h17m-7-7 7 7-7 7" stroke="#e6847e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  );
}

export function characterNames(row, columns) {
  const width = 784 / columns;
  const start = (784 - width * row.length) / 2;
  const names = row.map(({ title }, i) => {
    const x = start + (i + 0.5) * width;
    const [first, ...rest] = title.trim().split(/\s+/);
    function line(name, y, size, weight, style) {
      const fontSize = Math.min(size, 155 / Math.max(1, Math.min(14, name.length)));
      return txt(
        x,
        y,
        fit(name, width - 5, fontSize),
        fontSize,
        'currentColor',
        weight,
        'class="' + style + '" text-anchor="middle"',
      );
    }
    return line(first, 19, 15, 650, 'primary') + line(rest.join(' '), 37, 13, 500, 'secondary');
  });
  return frame(784, 46, names.join(''));
}
