// The page on the owner's own iPhone: it checks the link as the gift page does, with the same file and the same keys, and
// shows the finished text message with "Share" and "Copy". The message is the one "Copy message" in his window makes.
// The name comes from the link and goes in as text and nothing else: no markup is ever read from a string here.
//
// PRACTICE. A practice link holds the word "practice", again and again, and nothing else. It needs no key, because there is
// nothing in it that somebody could write: the page then shows fixed words, and the message says that it holds no gift. The
// link in it opens the gift page's text for a link that does not pass.
import { PUBLIC_KEYS } from '../keys.js';
import { openLink } from '../link-read.js';
import { WORDS } from './words.js';

const GIFT_PAGE = 'https://nesvrta.com/mealpause/gift/';
const PRACTICE = /^practice(?:-practice)*$/;

/** The text message, from the sheet. One pass, so a name can hold "{link}". */
export function messageFor(name, link) {
  return (name ? WORDS.message.withName : WORDS.message.noName).replace(/\{(name|link)\}/g, (_, what) => (what === 'name' ? name : link));
}
export const practiceMessage = (link) => `This is a practice message from MealPause Gift. There is no gift in it. ${link}`;

/** Everything the page shows, as elements that are not in the page yet. */
function build({ document, navigator }, { name, practice, text, link }) {
  const el = (tag, className, ...children) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  };
  const says = el('p', 'send-says');
  says.setAttribute('role', 'status');
  const button = (className, words, work) => {
    const node = el('button', className, words);
    node.type = 'button';
    node.addEventListener('click', async () => { says.textContent = await work(); });
    return node;
  };

  const message = el('p', 'note-text', text);
  const box = el('div', 'note send-message', message);
  box.tabIndex = 0; // a long link makes it scroll, and the keyboard must reach that too
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'The message');

  const share = button('button', 'Share', async () => {
    try {
      await navigator.share({ text }); // the text alone: with a title or an address beside it, apps put together a text of their own
      return practice ? 'Shared. This was practice.' : 'Now answer “Did you send it?” on your Mac.';
    } catch (e) {
      return e?.name === 'AbortError' ? '' : 'Sharing did not work here. Use Copy.';
    }
  });
  const copy = button('send-copy', 'Copy', async () => {
    try {
      await navigator.clipboard.writeText(text);
      return 'The message is on the clipboard.';
    } catch {
      return 'Copying did not work. Hold your finger on the message and choose Copy.';
    }
  });

  const parts = [el('h1', 'send-heading', 'Ready to send')];
  if (practice) parts.push(el('p', 'send-practice', el('strong', '', 'Practice.'), ' There is no gift in this message.'));
  else parts.push(el('p', 'send-for', name ? `For ${name}` : 'This gift has no name on it.'));
  parts.push(box, ...(navigator.share ? [share] : []), copy, says);
  if (!practice) { // a friend who gets this page by mistake still gets the gift
    const there = el('a', '', 'open it here');
    there.href = link;
    parts.push(el('footer', 'small-print', el('p', '', 'This page is for the sender. If the gift is for you, ', there, '.')));
  }
  return parts;
}

/** Shows the message when the link passes the check, and changes nothing when it does not. */
export async function prepare(window, publicKeys = PUBLIC_KEYS) {
  const { document, location } = window;
  const data = location.hash.slice(1);
  const practice = PRACTICE.test(data);
  const gift = practice ? { name: '' } : await openLink(data, publicKeys);
  if (!gift) return;
  const link = `${GIFT_PAGE}#${data}`;
  const parts = build(window, { name: gift.name, practice, link, text: practice ? practiceMessage(link) : messageFor(gift.name, link) });
  document.querySelector('header').parentElement.replaceChildren(document.querySelector('header'), ...parts);
}
