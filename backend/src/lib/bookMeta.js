export const CATALOG_MINIMUM = 200;

const GENRES = [
  'Classics',
  'Adventure',
  'Mystery',
  'Science Fiction',
  'Horror & Gothic',
  'Humor & Satire',
  'Poetry & Drama',
  'Philosophy',
  "Fantasy & Children's",
  'History & Biography',
  'Science & Essays',
];

const GENRE_WORDS = [
  ['mystery', 'Mystery'],
  ['detective', 'Mystery'],
  ['horror', 'Horror & Gothic'],
  ['gothic', 'Horror & Gothic'],
  ['science fiction', 'Science Fiction'],
  ['sci-fi', 'Science Fiction'],
  ['scifi', 'Science Fiction'],
  ['adventure', 'Adventure'],
  ['humor', 'Humor & Satire'],
  ['humour', 'Humor & Satire'],
  ['satire', 'Humor & Satire'],
  ['poetry', 'Poetry & Drama'],
  ['poem', 'Poetry & Drama'],
  ['drama', 'Poetry & Drama'],
  ['play', 'Poetry & Drama'],
  ['philosophy', 'Philosophy'],
  ['fantasy', "Fantasy & Children's"],
  ['children', "Fantasy & Children's"],
  ['history', 'History & Biography'],
  ['biography', 'History & Biography'],
  ['essay', 'Science & Essays'],
  ['classic', 'Classics'],
];

/** First plausible publication year mentioned in a description. */
export function publicationYear(text) {
  const years = [...String(text || '').matchAll(/\b(1[5-9]\d{2}|20[0-2]\d)\b/g)].map((m) => Number(m[1]));
  return years.length ? years[0] : null;
}

export function sourceInfo(fileUrl) {
  const url = String(fileUrl || '');
  if (/standardebooks\.org/i.test(url)) {
    return {
      name: 'Standard Ebooks',
      license: 'Public domain. This edition is from Standard Ebooks and is free to read and download.',
    };
  }
  if (/gutenberg\.org/i.test(url)) {
    return {
      name: 'Project Gutenberg',
      license: 'Public domain in the United States. This text is from Project Gutenberg and is free to read and download.',
    };
  }
  return {
    name: 'Public-domain catalog',
    license: 'ZeBook only offers public-domain books. Download access is granted by your account after the server checks your allowance.',
  };
}

export function genreFromText(text) {
  const lower = String(text || '').toLowerCase();
  for (const [word, genre] of GENRE_WORDS) {
    if (lower.includes(word)) return genre;
  }
  const exact = GENRES.find((genre) => lower.includes(genre.toLowerCase()));
  return exact || '';
}

export { GENRES };
