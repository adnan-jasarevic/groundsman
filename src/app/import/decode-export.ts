export interface DecodedExport {
  text: string;
  /** True when the file didn't say how its letters are stored and isn't valid UTF-8 either. */
  guessed: boolean;
}

/** Symbols that Central European letters (ą, ł, ľ, ş, ż, Ł, Ą) turn into when read as Western European. */
const SYMBOL_IN_WORD = /\p{L}[¹³¾¿£¥]|[¹³¾º¿£¥]\p{L}/u;
/** Bytes Western European has no letter for; Central European has Ť, Ź and ť there. */
const NO_LETTER = /[\x8d\x8f\x9d]/;

/**
 * Reads an export's bytes as text: by its byte order mark, else as UTF-8 if it
 * is that, else by the character set a web page declares, else as Windows text.
 *
 * Windows has a Western and a Central European set with nothing in the file to
 * say which. Central European is picked where the Western reading puts a symbol
 * inside a word. Letters that are real in both, such as è and č or æ and ć,
 * can't be told apart, so those files read as Western and are marked as guessed.
 */
export function decodeExport(bytes: Uint8Array): DecodedExport {
  const known = utf16(bytes);
  if (known) return { text: new TextDecoder(known).decode(bytes), guessed: false };

  const utf8 = new TextDecoder().decode(bytes);
  const bad = utf8.split('\uFFFD').length - 1;
  if (!bad) return { text: utf8, guessed: false };
  // A few broken letters in a UTF-8 file: another set would break all the others.
  const good = utf8.match(/[^\p{ASCII}\uFFFD]/gu)?.length ?? 0;
  if (good > bad) return { text: utf8, guessed: true };

  const declared = declaredCharset(bytes);
  if (declared) return { text: declared.decode(bytes), guessed: false };

  const western = new TextDecoder('windows-1252').decode(bytes);
  const central = SYMBOL_IN_WORD.test(western) || NO_LETTER.test(western);
  return {
    text: central ? new TextDecoder('windows-1250').decode(bytes) : western,
    guessed: true,
  };
}

/** UTF-16 by its byte order mark, or by the empty byte beside every plain letter. */
function utf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  const sample = bytes.subarray(0, 200);
  let even = 0;
  let odd = 0;
  sample.forEach((b, i) => {
    if (b !== 0) return;
    if (i % 2) odd++;
    else even++;
  });
  const most = sample.length * 0.3;
  if (odd > most && !even) return 'utf-16le';
  if (even > most && !odd) return 'utf-16be';
  return null;
}

/** The character set in a web page's meta tag, unless it claims the UTF-8 this isn't. */
function declaredCharset(bytes: Uint8Array): TextDecoder | null {
  const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 4096));
  const label = /<meta[^>]*charset\s*=\s*["']?\s*([\w-]+)/i.exec(head)?.[1];
  if (!label) return null;
  try {
    const decoder = new TextDecoder(label);
    return decoder.encoding.startsWith('utf-') ? null : decoder;
  } catch {
    return null;
  }
}
