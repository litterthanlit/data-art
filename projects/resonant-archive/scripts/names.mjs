const LETTERS = { agrave: "à", auml: "ä", ccedil: "ç", eacute: "é", egrave: "è", ntilde: "ñ", ouml: "ö", szlig: "ß", uuml: "ü" };
const TONES = { a: "āáǎà", e: "ēéěè", i: "īíǐì", o: "ōóǒò", u: "ūúǔù" };
const TONED = /\b[a-z]*[aeiou][1-4][a-z]{0,3}\b/gi;

// Scores name things in codes from the days of plain ASCII: "gr&eacute;", "Xiu4 he2 ba1o", "GRANDE | FANTAISIE".
export function readable(text) {
  let name = text.replace(/&([a-z]+);/gi, (code, letter) => {
    const plain = LETTERS[letter.toLowerCase()];
    if (!plain) return code;
    return letter[0] === letter[0].toUpperCase() ? plain.toUpperCase() : plain;
  });
  // One word with a number in it may be "No1". Two are Chinese, with its tones.
  if ((name.match(TONED) ?? []).length > 1) {
    name = name.replace(TONED, (word) => word.replace(/([aeiou])([1-4])/i, (_, vowel, tone) => TONES[vowel.toLowerCase()][tone - 1]));
  }
  return name.replace(/\s*\|\s+|\s+\|\s*/g, " ").replaceAll("|", "").replace(/\s+/g, " ").trim();
}

// Older scores were saved in Latin-1, which breaks every umlaut when it is read as UTF-8.
export function decodeScore(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
