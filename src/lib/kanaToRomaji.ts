import { katakanaToHiragana } from './japaneseCoreLexicon';

const DIGRAPH_ROMAJI: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
  ぢゃ: 'ja', ぢゅ: 'ju', ぢょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
  てぃ: 'ti', でぃ: 'di', とぅ: 'tu', どぅ: 'du',
  うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
  しぇ: 'she', じぇ: 'je', ちぇ: 'che',
  ゔぁ: 'va', ゔぃ: 'vi', ゔぇ: 've', ゔぉ: 'vo',
};

const MONOGRAPH_ROMAJI: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', ゐ: 'wi', ゑ: 'we', を: 'o',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ゔ: 'vu',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  ゃ: 'ya', ゅ: 'yu', ょ: 'yo',
};

function lastVowel(str: string): string {
  for (let i = str.length - 1; i >= 0; i -= 1) {
    const ch = str[i];
    if (ch === 'a' || ch === 'i' || ch === 'u' || ch === 'e' || ch === 'o') {
      return ch;
    }
  }
  return '';
}

/**
 * Converts Japanese hiragana/katakana readings to clean Hepburn romaji.
 */
export function kanaToRomaji(input: string): string {
  const clean = katakanaToHiragana(input || '').trim();
  if (!clean) return '';

  let out = '';
  let geminate = false;
  let i = 0;

  while (i < clean.length) {
    const ch = clean[i];
    if (ch === 'っ') {
      geminate = true;
      i += 1;
      continue;
    }
    if (ch === 'ー') {
      const v = lastVowel(out);
      if (v) out += v;
      i += 1;
      continue;
    }
    if (ch === 'ん') {
      const next = clean[i + 1] ?? '';
      if (/^[あいうえおやゆよ]$/.test(next)) {
        out += "n'";
      } else {
        out += 'n';
      }
      geminate = false;
      i += 1;
      continue;
    }

    const pair = clean.slice(i, i + 2);
    let romaji = DIGRAPH_ROMAJI[pair];
    let step = 2;
    if (!romaji) {
      romaji = MONOGRAPH_ROMAJI[ch];
      step = 1;
    }

    if (romaji) {
      if (geminate) {
        out += romaji.startsWith('ch') ? 't' : romaji[0];
        geminate = false;
      }
      out += romaji;
      i += step;
    } else {
      geminate = false;
      out += ch;
      i += 1;
    }
  }

  return out;
}
