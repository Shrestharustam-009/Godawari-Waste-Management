// ============================================================================
// BILINGUAL NEPALI (DEVANAGARI) <-> ENGLISH PHONETIC SEARCH UTILITY
// ============================================================================
// Enables searching Nepali names with English typing (e.g. "dhan bhandari"
// matches "धन भण्डारी") and English names with Nepali typing ("राम" matches
// "Ram Bahadur"), including common Nepali-English spelling variations.
// ============================================================================

const NEPALI_DIGITS = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

const INDEP_VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'अं': 'am', 'अः': 'aha',
};

const MATRAS = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
};

const CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'w', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f',
};

const SPECIAL_CONJUNCTS = {
  'क्ष': 'ksh',
  'त्र': 'tr',
  'ज्ञ': 'gy',
};

const HALANT = '्';
const ANUSVARA = 'ं';
const CHANDRABINDU = 'ँ';
const VISARGA = 'ः';
const NUKTA = '़';

function isDevanagariConsonant(ch) {
  return Boolean(CONSONANTS[ch]);
}

/**
 * Converts a string (Devanagari, English, or mixed) into lowercase Romanized ASCII.
 */
function devanagariToRoman(input) {
  if (!input) return '';
  const str = String(input).trim().toLowerCase();
  let out = '';
  let i = 0;

  while (i < str.length) {
    const ch = str[i];

    if (NEPALI_DIGITS[ch] !== undefined) {
      out += NEPALI_DIGITS[ch];
      i++;
      continue;
    }

    if (INDEP_VOWELS[ch] !== undefined) {
      out += INDEP_VOWELS[ch];
      i++;
      continue;
    }

    if (ch === ANUSVARA || ch === CHANDRABINDU) {
      out += 'n';
      i++;
      continue;
    }

    if (ch === VISARGA) {
      out += 'h';
      i++;
      continue;
    }

    // Check 3-char special conjuncts (क्ष, त्र, ज्ञ)
    let rom = null;
    let step = 1;
    let wasConjunct = false;

    const three = str.slice(i, i + 3);
    if (SPECIAL_CONJUNCTS[three]) {
      rom = SPECIAL_CONJUNCTS[three];
      step = 3;
      wasConjunct = true;
    } else if (CONSONANTS[ch]) {
      rom = CONSONANTS[ch];
      if (str[i + 1] === NUKTA) {
        step = 2;
      }
      // Track if immediately preceded by HALANT (part of a consonant cluster)
      if (i > 0 && str[i - 1] === HALANT) {
        wasConjunct = true;
      }
    }

    if (rom !== null) {
      const nextIdx = i + step;
      const next = str[nextIdx];

      if (next === HALANT) {
        out += rom;
        i = nextIdx + 1;
      } else if (MATRAS[next] !== undefined) {
        out += rom + MATRAS[next];
        i = nextIdx + 1;
      } else {
        // Inherent 'a' logic: keep it unless this is a standalone non-conjunct consonant at word end
        const nextIsBoundary =
          !next || /[\s.,\-_/()0-9]/.test(next) || (!isDevanagariConsonant(next) && !MATRAS[next] && next !== ANUSVARA && next !== CHANDRABINDU && next !== VISARGA);
        const hasPrevSyllable = i > 0 && /[\u0900-\u097F]/.test(str[i - 1]);

        if (nextIsBoundary && hasPrevSyllable && !wasConjunct) {
          // Check that the vowel/consonant isn't the end of a conjunct like ष्ण / ष्ठ
          out += rom;
        } else {
          out += rom + 'a';
        }
        i = nextIdx;
      }
      continue;
    }

    if (MATRAS[ch] !== undefined) {
      out += MATRAS[ch];
      i++;
      continue;
    }

    if (ch === HALANT || ch === NUKTA) {
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Normalizes Romanized or English text into a phonetic key that absorbs common
 * Nepali <-> English spelling differences (e.g. bhandari/vandari, shrestha/srestha,
 * krishna/krisna, shankar/sankar, ram/raam).
 */
function toPhoneticKey(input) {
  let s = devanagariToRoman(String(input || '').replace(/ँ/g, ''));
  if (!s) return '';

  // Normalize digraphs & Nepali/English spelling equivalents
  s = s
    .replace(/ksh/g, 'c')
    .replace(/x/g, 'c')
    .replace(/ph/g, 'p')
    .replace(/f/g, 'p')
    .replace(/[vw]/g, 'b')
    .replace(/sh/g, 's')
    .replace(/chh/g, 'c')
    .replace(/ch/g, 'c')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/bh/g, 'b')
    .replace(/jh/g, 'j')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/ri/g, 'r')
    .replace(/ey\b/g, 'e')
    .replace(/([bcdfghjklmnpqrstvwxz])y\b/g, '$1i');

  // Collapse repeated letters (e.g. ss -> s, ll -> l)
  s = s.replace(/([a-z0-9])\1+/g, '$1');

  // Strip non-alphanumeric except whitespace
  s = s.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return s;
}

function toSchwaDroppedKey(phonetic) {
  if (!phonetic) return '';
  return phonetic
    .split(/\s+/)
    .map((w) => (w.length >= 4 ? w[0] + w.slice(1).replace(/a/g, '') : w))
    .join(' ');
}

function matchesWordPrefixOrLongSubstring(words, text, token) {
  if (!token) return false;
  if (words.some((w) => w.startsWith(token))) return true;
  if (token.length >= 4 && text.includes(token)) return true;
  return false;
}

/**
 * Returns true if every whitespace-separated token in `query` matches at least one
 * field in `fields` via direct substring, compact ID/phone match, Romanized Devanagari word-prefix,
 * or phonetic/schwa-normalized word-prefix.
 */
function matchesBilingualQuery(fields = [], query = '') {
  const q = String(query || '').trim();
  if (!q) return true;

  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const preparedFields = fields
    .filter((f) => f !== null && f !== undefined && f !== '')
    .map((f) => {
      const raw = String(f);
      const lower = raw.toLowerCase();
      const compact = lower.replace(/[^a-z0-9\u0900-\u097f]/g, '');
      const roman = devanagariToRoman(raw);
      const phonetic = toPhoneticKey(raw);
      const skeleton = toSchwaDroppedKey(phonetic);
      return {
        lower,
        compact,
        roman,
        romanWords: roman.split(/\s+/).filter(Boolean),
        phonetic,
        phoneticWords: phonetic.split(/\s+/).filter(Boolean),
        skeleton,
        skeletonWords: skeleton.split(/\s+/).filter(Boolean),
      };
    });

  if (preparedFields.length === 0) return false;

  return tokens.every((token) => {
    const tokenCompact = token.replace(/[^a-z0-9\u0900-\u097f]/g, '');
    const tokenRoman = devanagariToRoman(token);
    const tokenPhonetic = toPhoneticKey(token);
    const tokenSkeleton = toSchwaDroppedKey(tokenPhonetic);

    return preparedFields.some((f) => {
      if (f.lower.includes(token)) return true;
      if (tokenCompact.length >= 2 && f.compact.includes(tokenCompact)) return true;
      if (matchesWordPrefixOrLongSubstring(f.romanWords, f.roman, tokenRoman)) return true;
      if (tokenPhonetic && tokenPhonetic.length >= 2 && matchesWordPrefixOrLongSubstring(f.phoneticWords, f.phonetic, tokenPhonetic)) return true;
      if (tokenSkeleton && tokenSkeleton.length >= 4 && matchesWordPrefixOrLongSubstring(f.skeletonWords, f.skeleton, tokenSkeleton)) return true;
      return false;
    });
  });
}

module.exports = {
  devanagariToRoman,
  toPhoneticKey,
  matchesBilingualQuery,
};
