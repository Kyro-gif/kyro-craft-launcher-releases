import { OnlineTrack } from '../types/launcher';

export interface CuratedYtTrack extends OnlineTrack {
  genre: string;
  tags: string[];
}

function makeYtTrack(
  id: string,
  title: string,
  artist: string,
  length: number | null,
  genre: string,
  tags: string[]
): CuratedYtTrack {
  return {
    source: 'youtube',
    type: 'video',
    id,
    title,
    artist,
    length,
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    url: `https://www.youtube.com/watch?v=${id}`,
    genre,
    tags,
  };
}

// Verified playable YouTube audio catalog across all genre chips (used seamlessly if Piped/Invidious is rate-limited)
export const FALLBACK_YT_CATALOG: CuratedYtTrack[] = [
  // Minecraft OST
  makeYtTrack('mukiMaOSLEs', 'C418 - Wet Hands (Minecraft Volume Alpha)', 'C418', 90, 'Minecraft OST', ['minecraft ost', 'minecraft', 'c418', 'ambient', 'piano', 'chill']),
  makeYtTrack('laZusNy8QiY', 'C418 - Haggstrom (Minecraft Volume Alpha)', 'C418', 204, 'Minecraft OST', ['minecraft ost', 'minecraft', 'c418', 'ambient', 'chill']),
  makeYtTrack('yJ6Lbsmb1lY', 'Minecraft Music w/ Soft Rain Ambience', 'Drift Away Ambience', 1800, 'Minecraft OST', ['minecraft ost', 'minecraft', 'c418', 'rain', 'chill', 'lo-fi']),
  makeYtTrack('h8UpC5JbMU0', 'Minecraft C418 Music & Relaxing Ambience', 'BeforePhantoms', 1800, 'Minecraft OST', ['minecraft ost', 'minecraft', 'c418', 'relax', 'ambient', 'chill']),
  makeYtTrack('ANkxRGvl1VY', 'Ambient Crafts — Peaceful Minecraft Soundtrack Mix', 'Ambient Crafts', 1800, 'Minecraft OST', ['minecraft ost', 'minecraft', 'ambient', 'chill']),
  makeYtTrack('AUfXW1EdLew', 'Minecraft Full Original Soundtrack OST', 'C418', 1800, 'Minecraft OST', ['minecraft ost', 'minecraft', 'c418', 'ost', 'soundtrack']),

  // Lo-fi
  makeYtTrack('lTRiuFIWV54', '1 A.M Study Session — Lofi Hip Hop Beats', 'Lofi Girl', 3600, 'Lo-fi', ['lo-fi', 'lofi', 'study', 'beats', 'chill', 'hip hop']),
  makeYtTrack('n61ULEU7CO0', 'Best of Lofi Hip Hop — Beats to Relax / Study', 'Lofi Girl', 3600, 'Lo-fi', ['lo-fi', 'lofi', 'beats', 'chill', 'study']),
  makeYtTrack('CLeZyIID9Bo', 'Chill Lofi Mix — Lo-Fi Hip Hop Beats', 'Settle', 3600, 'Lo-fi', ['lo-fi', 'lofi', 'chill', 'beats', 'hip hop']),
  makeYtTrack('4xDzrJKXOOY', 'Synthwave Radio — Beats to Chill / Game To', 'Lofi Girl', 3600, 'Lo-fi', ['lo-fi', 'lofi', 'synthwave', 'gaming', 'chill', 'electronic']),
  makeYtTrack('5qap5aO4i9A', 'Lofi Hip Hop Radio — Beats to Relax / Study To', 'Lofi Girl', 3600, 'Lo-fi', ['lo-fi', 'lofi', 'radio', 'chill']),
  makeYtTrack('DWcJFNfaw9c', 'Lofi Hip Hop Radio — Beats to Sleep / Chill To', 'Lofi Girl', 3600, 'Lo-fi', ['lo-fi', 'lofi', 'sleep', 'chill']),

  // Phonk
  makeYtTrack('w-sQRS-Lc9k', 'KORDHELL - MURDER IN MY MIND', 'KORDHELL', 145, 'Phonk', ['phonk', 'drift phonk', 'kordhell', 'bass', 'gaming']),
  makeYtTrack('mbSp4gsKaU0', 'REVENGE (Super Slowed) — Viral Phonk', '1HXSX', 122, 'Phonk', ['phonk', 'slowed', 'drift', 'funk', 'viral']),
  makeYtTrack('ZZ1FsZt9yUg', 'Viral Phonk / Funk Mix', 'NTL Funk', 1273, 'Phonk', ['phonk', 'funk', 'drift', 'bass']),
  makeYtTrack('XIwy_5Vdw_o', '1 Hour Viral Phonk / Funk Playlist', 'EMPIRE PHONK', 3600, 'Phonk', ['phonk', 'funk', 'drift', 'trending']),
  makeYtTrack('xAgGIDEsnU0', 'High Energy Phonk & Brazilian Funk Mix', 'Lonut', 3600, 'Phonk', ['phonk', 'funk', 'gaming', 'electronic']),

  // Chill
  makeYtTrack('gwDoRPcPxtc', 'Chill Study Beats 2 — Instrumental & Jazz Hip Hop', 'Chillhop Music', 3600, 'Chill', ['chill', 'chillhop', 'jazz', 'lo-fi', 'study']),
  makeYtTrack('xCUIURB0uoc', 'Chill & Relax Jazz Hiphop — Boom Bap Instrumental', 'Beats by Tokyo', 3600, 'Chill', ['chill', 'jazz', 'lo-fi', 'hip hop']),
  makeYtTrack('-sZqtdT-GVw', 'Chill Music — Deep Focus & Inspiring Mix', 'Chill Music Lab', 3600, 'Chill', ['chill', 'focus', 'ambient', 'study']),
  makeYtTrack('jJPMnTXl63E', 'Powfu - death bed (coffee for your head) ft. beabadoobee', 'Powfu', 173, 'Chill', ['chill', 'lo-fi', 'indie', 'pop']),
  makeYtTrack('1G4isv_Fylg', 'Coldplay - Paradise', 'Coldplay', 278, 'Chill', ['chill', 'pop', 'rock', 'melodic']),
  makeYtTrack('lp-EO5I60KA', 'Ed Sheeran - Thinking Out Loud', 'Ed Sheeran', 281, 'Chill', ['chill', 'pop', 'acoustic']),

  // Anime
  makeYtTrack('oomE4oltFRo', 'LiSA - Gurenge (Demon Slayer: Kimetsu no Yaiba OP)', 'LiSA', 237, 'Anime', ['anime', 'ost', 'jpop', 'demon slayer', 'opening']),
  makeYtTrack('AINcGl9l57o', 'Owari No Seraph — Epic Battle Theme OST', 'Hiroyuki Sawano', 189, 'Anime', ['anime', 'ost', 'soundtrack', 'epic', 'cinematic']),
  makeYtTrack('fX7k3W-2BMM', 'Relaxing Anime OST Music for Studying', 'Tobito', 2982, 'Anime', ['anime', 'ost', 'relaxing', 'piano', 'chill']),
  makeYtTrack('RFi98VZETm0', 'Best Anime OST Mix — Epic & Emotional Soundtracks', 'Pandora Heaven', 3186, 'Anime', ['anime', 'ost', 'soundtrack', 'cinematic']),
  makeYtTrack('C3GouGa0noM', 'GODS ft. NewJeans (Official Anthem)', 'League of Legends', 221, 'Anime', ['anime', 'gaming', 'pop', 'anthem', 'electronic']),

  // Electronic
  makeYtTrack('60ItHLz5WEA', 'Alan Walker - Faded', 'Alan Walker', 212, 'Electronic', ['electronic', 'edm', 'ncs', 'chill']),
  makeYtTrack('K4DyBUG242c', 'Cartoon, Jéja - On & On (feat. Daniel Levi)', 'NoCopyrightSounds', 208, 'Electronic', ['electronic', 'ncs', 'edm', 'gaming']),
  makeYtTrack('TW9d8vYrVFQ', 'Elektronomia - Sky High', 'NoCopyrightSounds', 238, 'Electronic', ['electronic', 'ncs', 'progressive house', 'gaming']),
  makeYtTrack('p7ZsBPK656s', 'Disfigure - Blank', 'NoCopyrightSounds', 209, 'Electronic', ['electronic', 'ncs', 'dubstep', 'gaming']),
  makeYtTrack('J2X5mJ3HDYE', 'DEAF KEV - Invincible', 'NoCopyrightSounds', 273, 'Electronic', ['electronic', 'ncs', 'glitch hop', 'gaming']),
  makeYtTrack('YDCDemLIUO0', 'Culture Code - Electricity (feat. Michael Zhonga)', 'NoCopyrightSounds', 190, 'Electronic', ['electronic', 'ncs', 'progressive house']),
  makeYtTrack('_RdMzr-xdmA', 'Far Out - Chains (feat. Alina Renae)', 'NoCopyrightSounds', 194, 'Electronic', ['electronic', 'ncs', 'future bass']),
  makeYtTrack('WBhRHEsyUZE', 'Vaance & Deerock - Electric (feat. Robbie Rosen)', 'NoCopyrightSounds', 218, 'Electronic', ['electronic', 'ncs', 'future house']),
  makeYtTrack('cXLadJlS_nA', 'Electro-Light - Throwback', 'NoCopyrightSounds', 215, 'Electronic', ['electronic', 'ncs', 'hardstyle']),
  makeYtTrack('XnouxUYJRRo', 'Blooom - Be Around', 'NoCopyrightSounds', 203, 'Electronic', ['electronic', 'ncs']),

  // Pop
  makeYtTrack('4NRXx6U8ABQ', 'The Weeknd - Blinding Lights', 'The Weeknd', 200, 'Pop', ['pop', 'synthwave', 'hits']),
  makeYtTrack('JGwWNGJdvx8', 'Ed Sheeran - Shape of You', 'Ed Sheeran', 233, 'Pop', ['pop', 'hits', 'dance']),
  makeYtTrack('dT2owtxkU8k', "Shawn Mendes - There's Nothing Holdin' Me Back", 'Shawn Mendes', 199, 'Pop', ['pop', 'upbeat']),
  makeYtTrack('y83x7MgzWOA', "Ed Sheeran & Justin Bieber - I Don't Care", 'Ed Sheeran', 219, 'Pop', ['pop', 'upbeat']),
  makeYtTrack('kJQP7kiw5Fk', 'Luis Fonsi - Despacito ft. Daddy Yankee', 'Luis Fonsi', 228, 'Pop', ['pop', 'latin', 'hits']),

  // Rock
  makeYtTrack('fJ9rUzIMcZQ', 'Queen - Bohemian Rhapsody', 'Queen', 355, 'Rock', ['rock', 'classic rock', 'queen']),
  makeYtTrack('eVTXPUF4Oz4', 'Linkin Park - In The End', 'Linkin Park', 216, 'Rock', ['rock', 'nu metal', 'alternative']),
  makeYtTrack('hTWKbfoikeg', 'Nirvana - Smells Like Teen Spirit', 'Nirvana', 278, 'Rock', ['rock', 'grunge', 'alternative']),
  makeYtTrack('1w7OgIMMRc4', "Guns N' Roses - Sweet Child O' Mine", 'Guns N Roses', 302, 'Rock', ['rock', 'classic rock']),
  makeYtTrack('lDK9QqIzhwk', "Bon Jovi - Livin' On A Prayer", 'Bon Jovi', 248, 'Rock', ['rock', 'classic rock']),
  makeYtTrack('5NPBIwQyPWE', 'Avril Lavigne - Complicated', 'Avril Lavigne', 244, 'Rock', ['rock', 'pop rock']),
  makeYtTrack('ktvTqknDobU', 'Imagine Dragons - Radioactive', 'Imagine Dragons', 186, 'Rock', ['rock', 'alternative', 'electronic']),
  makeYtTrack('7wtfhZwyrcc', 'Imagine Dragons - Believer', 'Imagine Dragons', 204, 'Rock', ['rock', 'alternative']),
  makeYtTrack('mWRsgZuwf_8', 'Imagine Dragons - Demons', 'Imagine Dragons', 177, 'Rock', ['rock', 'alternative']),
  makeYtTrack('fKopy74weus', 'Imagine Dragons - Thunder', 'Imagine Dragons', 187, 'Rock', ['rock', 'pop rock']),

  // Hip hop
  makeYtTrack('UceaB4D0jpo', 'Post Malone - rockstar ft. 21 Savage', 'Post Malone', 218, 'Hip hop', ['hip hop', 'rap', 'trap']),
  makeYtTrack('r7qovpFAGrQ', 'Lil Nas X - Old Town Road ft. Billy Ray Cyrus', 'Lil Nas X', 157, 'Hip hop', ['hip hop', 'rap', 'country']),
  makeYtTrack('n7WAkWK7Tjw', 'Lil Baby & GloRilla - Redbone', 'Lil Baby', 134, 'Hip hop', ['hip hop', 'rap']),
  makeYtTrack('rwYrEEka1mc', "90's Hip Hop Mix — Classic Beats", 'DJ Noize', 3379, 'Hip hop', ['hip hop', 'old school', 'beats', 'rap']),
  makeYtTrack('pDvhQ557VOY', 'Old School Hip Hop Mix', 'Power Up The Music', 3600, 'Hip hop', ['hip hop', 'rap', '90s']),

  // Cinematic
  makeYtTrack('IqiTJK_uzUY', 'Hans Zimmer — Ultimate Soundtrack Mix', 'Hans Zimmer', 3493, 'Cinematic', ['cinematic', 'soundtrack', 'orchestral', 'epic', 'hans zimmer']),
  makeYtTrack('TIqsKXQHvFI', 'When the Stakes Are High — Epic Cinematic Focus', 'Cinematic Focus', 3614, 'Cinematic', ['cinematic', 'epic', 'focus', 'soundtrack']),
  makeYtTrack('oe9UCcJ03yI', 'The Beauty Of Epic Music — Orchestral Mix', 'Pandora Journey', 3600, 'Cinematic', ['cinematic', 'epic', 'orchestral', 'soundtrack']),
  makeYtTrack('7HzOiUlWhmk', 'The Sound of Cinema — Epic Film Music', 'Ralph Kwappenberg', 3600, 'Cinematic', ['cinematic', 'soundtrack', 'film']),
];

function normText(v: string): string {
  return String(v || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchFallbackYoutubeCatalog(query: string, limit = 14): OnlineTrack[] {
  const qNorm = normText(query);
  if (!qNorm) {
    // Balanced mix across popular launcher vibes when query is blank
    const picks: OnlineTrack[] = [];
    const seen = new Set<string>();
    const perGenre = ['Lo-fi', 'Minecraft OST', 'Phonk', 'Chill', 'Electronic', 'Anime'];
    for (let round = 0; round < 3; round++) {
      for (const g of perGenre) {
        const list = FALLBACK_YT_CATALOG.filter((t) => t.genre === g);
        const item = list[round];
        if (item && !seen.has(item.id)) {
          seen.add(item.id);
          picks.push({ ...item });
        }
      }
    }
    return picks.slice(0, limit);
  }

  const tokens = qNorm
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !['music', 'song', 'songs', 'audio', 'official', 'track', 'tracks'].includes(t));

  const scored = FALLBACK_YT_CATALOG.map((track, idx) => {
    const gNorm = normText(track.genre);
    const titleNorm = normText(track.title);
    const artistNorm = normText(track.artist);
    const tagsNorm = track.tags.map(normText);

    let score = 0;
    if (gNorm === qNorm || gNorm.replace(/-/g, '') === qNorm.replace(/-/g, '')) score += 120;
    if (tagsNorm.some((tag) => tag === qNorm)) score += 90;
    if (titleNorm.includes(qNorm)) score += 80;
    if (artistNorm.includes(qNorm)) score += 75;

    for (const tok of tokens) {
      if (gNorm.includes(tok)) score += 45;
      if (tagsNorm.some((tag) => tag.includes(tok))) score += 35;
      if (titleNorm.includes(tok)) score += 30;
      if (artistNorm.includes(tok)) score += 28;
    }

    // Prefer individual tracks over multi-hour mixes on equal relevance
    const durationBonus = track.length && track.length <= 600 ? 6 : 0;
    return { track, idx, score: score > 0 ? score + durationBonus : 0 };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.idx - b.idx);

  if (scored.length > 0) {
    return scored.slice(0, limit).map(({ track }) => ({ ...track }));
  }

  // If unknown niche query and API is down, still return playable popular radio tracks
  return FALLBACK_YT_CATALOG.filter((t) => !t.length || t.length <= 600)
    .slice(0, limit)
    .map((track) => ({ ...track }));
}

export function getRelatedFallbackTracks(
  current: Pick<OnlineTrack, 'id' | 'title' | 'artist' | 'genre'>,
  seedQuery: string,
  excludeIds: Set<string>,
  excludeTitles: Set<string>,
  limit = 8
): OnlineTrack[] {
  const seedNorm = normText(seedQuery || current.genre || '');
  const titleNorm = normText(current.title);
  const artistNorm = normText(current.artist);

  // Detect genre from current track or seed query
  const matchedCurated = FALLBACK_YT_CATALOG.find((t) => t.id === current.id);
  const targetGenre = matchedCurated?.genre || current.genre || '';

  const scored = FALLBACK_YT_CATALOG.filter((t) => {
    if (t.id === current.id || excludeIds.has(t.id)) return false;
    const nt = normText(t.title);
    if (nt && excludeTitles.has(nt)) return false;
    return true;
  }).map((t, idx) => {
    let score = 0;
    if (targetGenre && t.genre === targetGenre) score += 100;
    if (artistNorm && artistNorm !== 'youtube' && normText(t.artist) === artistNorm) score += 70;
    if (seedNorm) {
      if (normText(t.genre).includes(seedNorm) || seedNorm.includes(normText(t.genre))) score += 85;
      if (t.tags.some((tg) => seedNorm.includes(normText(tg)) || normText(tg).includes(seedNorm))) score += 50;
    }
    if (titleNorm) {
      const words = titleNorm.split(/\s+/).filter((w) => w.length >= 3);
      for (const w of words) {
        if (normText(t.title).includes(w) || t.tags.some((tg) => tg.includes(w))) score += 15;
      }
    }
    // Slight randomization tiebreaker so Auto-Radio keeps feeling fresh
    return { t, score, jitter: ((idx * 17 + current.id.charCodeAt(0)) % 7) };
  });

  scored.sort((a, b) => b.score - a.score || a.jitter - b.jitter);
  return scored.slice(0, limit).map(({ t }) => ({ ...t }));
}
