/**
 * ══ THE GIFT LINK, READING IT — the half the gift page runs in the browser ═════════════════════════════════════════
 *
 * A gift link is   https://nesvrta.com/mealpause/gift/#<data>   and a browser never sends the part after "#" to a server.
 * The other half, which makes links on the owner's Mac, is link-write.mjs. The gift page in nesvrta-site carries a
 * byte-for-byte copy of THIS file, so it uses only what a browser has: no import, nothing from Node.
 *
 * ── THE FORMAT, VERSION 1 ─────────────────────────────────────────────────────────────────────────────────────────
 *   bytes   1        the version: 1
 *           2        the use-by date: days since 1 January 1970, high byte first
 *           rest     code, NUL, first name, NUL, note — UTF-8; the name and the note may each be empty
 *           last 64  the signature over EVERY byte before it: ECDSA, P-256, SHA-256, the raw r‖s form of Web Crypto
 *   text    those bytes read as one large number and written in base 62 (0–9, A–Z, a–z), with a "-" after every
 *           100 characters when more follow
 *
 * WHY BASE 62 AND NOT base64url. base64url also uses "-" and "_" wherever they fall. A link can then END in one, which
 * some programs leave out of the link, and "_…_" is italics in some chats. Here every link ends in a letter or a digit by
 * construction. It costs under 1% in length.
 *
 * ⚠️ WHY THE HYPHENS. Apple's link detector, the one that makes a link of an address in a message, gives up on a run of
 * more than 301 letters and digits: it then links only "https://nesvrta.com/mealpause/gift", without the data, and the
 * friend sees a page that could not open the gift. [MEASURED 2026-12-25, NSDataDetector on macOS 27.2: 301 whole, 302
 * cut; with a "-" in between, 1,400 whole.] Without them every link with a longer note would have been cut.
 * The same on iOS 18.6 and 26.2.
 * `tests/link.test.mjs` runs that detector over links from the shortest to the longest.
 *
 * ONE LINK HAS ONE SPELLING. The bytes are written back and compared, so a link with zeros put in front (the same
 * number) or a hyphen moved is refused, as any other changed character is.
 *
 * ⚠️ LINKS ALREADY SENT MUST KEEP OPENING. Never change how version 1 is read; add a version 2 beside it.
 * `tests/link-v1.json` holds one link made on 2026-12-25 that has to open for ever.
 */

const VERSION = 1;
const SIGNATURE_BYTES = 64;
const DAY_MS = 86_400_000;
const PIECE = 100;
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** The longest data either half accepts. 280 Cyrillic letters come to about 1,000; only a wall of emoji gets near this. */
export const LONGEST_DATA = 4096;

/** An Apple offer code: capital letters and digits (the same form the gifting service's loader asks for). */
export const CODE_FORM = /^[A-Z0-9]{6,64}$/;

/** Bytes as text a link can hold. */
export function toText(bytes) {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let text = '';
  for (; n > 0n; n /= 62n) text = DIGITS[Number(n % 62n)] + text;
  const pieces = [];
  for (let i = 0; i < text.length; i += PIECE) pieces.push(text.slice(i, i + PIECE));
  return pieces.join('-');
}

/** The bytes of such a text, or null for anything `toText` would not have written. */
export function fromText(text) {
  if (typeof text !== 'string' || text === '' || text.length > LONGEST_DATA) return null;
  let n = 0n;
  for (const ch of text) {
    if (ch === '-') continue; // its place is checked at the end, by writing the text again
    const digit = DIGITS.indexOf(ch);
    if (digit < 0) return null;
    n = n * 62n + BigInt(digit);
  }
  const bytes = [];
  for (; n > 0n; n /= 256n) bytes.unshift(Number(n % 256n));
  const out = Uint8Array.from(bytes);
  return toText(out) === text ? out : null;
}

/** Is the signature good under at least one of the public keys? A key that cannot be read never stops the next one. */
async function signedByOneOf(publicKeys, signature, signed) {
  for (const text of publicKeys) {
    try {
      const curve = { name: 'ECDSA', namedCurve: 'P-256' };
      const key = await crypto.subtle.importKey('raw', fromText(text), curve, false, ['verify']);
      if (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, signed)) return true;
    } catch {
      // not a key: try the next
    }
  }
  return false;
}

/** The four parts, from bytes whose signature has ALREADY passed. */
function parts(signed) {
  if (signed[0] !== VERSION) return null;
  const useBy = new Date((signed[1] * 256 + signed[2]) * DAY_MS).toISOString().slice(0, 10);
  const texts = new TextDecoder('utf-8', { fatal: true }).decode(signed.slice(3)).split('\0');
  if (texts.length !== 3) return null;
  const [code, name, note] = texts;
  return CODE_FORM.test(code) ? { code, useBy, name, note } : null;
}

/**
 * The gift in a link's data (what follows "#"), or null for every link that does not pass — one answer for every cause,
 * because the page has one state for them all.
 *
 * `publicKeys` is a LIST, so that links already sent keep opening after the key is replaced: the page then holds both.
 * The limits of 40 and 280 are NOT checked here. The signature says the owner's tool made the link, and an older iPhone
 * counts a new emoji differently: a good gift would be refused on it.
 *
 * @returns {Promise<{ code: string, useBy: string, name: string, note: string } | null>} useBy is YYYY-MM-DD
 */
export async function openLink(data, publicKeys) {
  try {
    const bytes = fromText(data);
    if (!bytes || bytes.length <= SIGNATURE_BYTES) return null;
    const signed = bytes.slice(0, -SIGNATURE_BYTES);
    if (!(await signedByOneOf(publicKeys, bytes.slice(-SIGNATURE_BYTES), signed))) return null;
    return parts(signed);
  } catch {
    return null;
  }
}
