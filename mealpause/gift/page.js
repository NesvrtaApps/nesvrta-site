// The gift page: opens the link's data and, when it passes, puts the gift in the place of the text index.html holds.
// The first name and the note come from the link. They go in as text nodes and nothing else: no markup is ever read from
// a string on this page, so what they contain can be neither an element nor a link.
import { PUBLIC_KEYS } from './keys.js';
import { openLink } from './link-read.js';
import { WORDS } from './words.js';

const LANDING_PAGE = 'https://nesvrta.com/mealpause/';
const TERMS = 'https://nesvrta.com/mealpause/terms.html';
/** Apple's redemption address for MealPause (App Store id 6807880851). The code is all that comes from the link, and
 *  link-read.js has let only capital letters and digits through. */
const REDEEM = 'https://apps.apple.com/redeem?ctx=offercodes&id=6807880851&code=';
/** The finest camera code the page draws: 117 squares a side, about 2.5 px each. Beyond that it says to open the link. */
const FINEST_CODE = 25;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 2027-06-23 → June 23, 2027. Read from the text itself, so no time zone can move the day. */
export function writtenDate(useBy) {
  const [year, month, day] = useBy.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

/** An iPhone, also one set to ask for desktop pages: it then calls itself a Mac, but has a touch screen of a phone's width. */
export function isIPhone({ navigator, screen }) {
  if (/iPhone/.test(navigator.userAgent)) return true;
  return /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 500;
}

/** Everything the page shows for a gift, as elements that are not in the page yet. `code` is the camera code's grid. */
function build(document, gift, { iPhone, code, qrPath }) {
  const el = (tag, className, ...children) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    node.normalize(); // one text, not three beside each other: the date's full stop is then spaced as in the design
    return node;
  };
  const link = (address, className, text = address) => {
    const node = el('a', className, text);
    node.href = address;
    return node;
  };
  /** One of legal's paragraphs: the date and the addresses filled in, each address a plain link. */
  const paragraph = (words) => el('p', '', ...words.split(/(\[[^\]]+\]|https:\/\/\S+)/).filter(Boolean).map((piece) => {
    if (piece === '[date]') return writtenDate(gift.useBy);
    if (piece === '[address of the landing page]') return link(LANDING_PAGE);
    if (piece === '[address of the Terms]') return link(TERMS);
    return piece.startsWith('https://') ? link(piece) : piece;
  }));

  const [first, second] = gift.name ? WORDS.greeting.withName : WORDS.greeting.noName;
  const greeting = el('h1', 'greeting', el('span', gift.name ? 'greeting-name' : '', first.replace('{name}', () => gift.name)), ' ', el('span', '', second));

  const dot = WORDS.signature.indexOf(' · ');
  const signature = (tag, className) => el(tag, className, el('strong', '', WORDS.signature.slice(0, dot)), el('span', 'signature-role', WORDS.signature.slice(dot)));
  const note = gift.note ? el('blockquote', 'note', el('p', 'note-text', gift.note), signature('footer', 'signature')) : signature('p', 'signature is-alone');

  const parts = [greeting, note, el('h2', 'gift-line', WORDS.giftLine), el('p', 'gift-sentence', WORDS.sentence)];
  if (iPhone) {
    parts.push(
      link(REDEEM + gift.code, 'button', WORDS.button),
      el('p', 'hint', `${WORDS.hint} ${WORDS.free}`),
      el('h2', 'steps-heading', WORDS.stepsHeading),
      el('ol', 'steps', ...WORDS.steps.map((step) => el('li', '', el('p', '', step)))),
      el('p', 'after-steps', WORDS.afterSteps),
    );
  } else {
    const elsewhere = el('section', code ? 'elsewhere' : 'elsewhere has-no-code', el('h2', 'elsewhere-heading', WORDS.elsewhereHeading), el('p', 'elsewhere-text', code ? WORDS.elsewhereWithCode : WORDS.elsewhereNoCode));
    if (code) {
      const drawing = (tag, attributes) => {
        const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
        return node;
      };
      const svg = drawing('svg', { viewBox: `0 0 ${code.length} ${code.length}` });
      svg.append(drawing('path', { stroke: '#17324D', d: qrPath(code) }));
      const picture = el('div', 'code', svg);
      picture.setAttribute('role', 'img');
      picture.setAttribute('aria-label', WORDS.alt);
      elsewhere.append(el('div', 'code-tile', picture));
    }
    parts.push(elsewhere);
  }
  return [...parts, el('footer', 'small-print', ...WORDS.smallPrint.map(paragraph))];
}

/** The largest of the three sizes at which the first name fits on one line; at the smallest it may wrap. */
function fitGreeting(window) {
  const name = window.document.querySelector('.greeting-name');
  if (!name) return;
  for (const size of ['', 'is-long', 'is-longer']) {
    name.className = `greeting-name ${size}`.trim();
    if (name.offsetHeight < parseFloat(window.getComputedStyle(name).lineHeight) * 1.5) break;
  }
}

/**
 * Some apps let the iPhone make links of the dates, numbers and addresses in any page they show (iOS 18.6 did, in a test;
 * the page's own format-detection tag does not reach them). In the name and the note the plain text is put back. The
 * count ends it, should an app ever do it again and again.
 */
function keepPlain(window, node) {
  if (!node) return;
  const text = node.textContent;
  let left = 5;
  const watch = new window.MutationObserver(() => {
    if (node.children.length === 0) return;
    if (left-- > 0) node.textContent = text;
    else watch.disconnect();
  });
  watch.observe(node, { childList: true, subtree: true });
}

/** Shows the gift when the link passes the check, and changes nothing when it does not. */
export async function openGift(window, publicKeys = PUBLIC_KEYS) {
  const { document, location } = window;
  const gift = await openLink(location.hash.slice(1), publicKeys);
  if (!gift) return;
  const how = { iPhone: isIPhone(window), code: null };
  if (!how.iPhone) {
    try {
      const { qrGrid, qrPath } = await import('./qr.js');
      how.qrPath = qrPath;
      how.code = qrGrid(location.origin + location.pathname + location.hash, 'L', FINEST_CODE);
    } catch {
      // no code: the page has a text for that
    }
  }
  const parts = build(document, gift, how); // everything first, so that nothing half-made is ever shown
  document.querySelector('header').parentElement.replaceChildren(document.querySelector('header'), ...parts);
  for (const plain of ['.greeting-name', '.note-text']) keepPlain(window, document.querySelector(plain));
  fitGreeting(window);
  document.fonts?.ready.then(() => fitGreeting(window));
  window.addEventListener('resize', () => fitGreeting(window));
}
