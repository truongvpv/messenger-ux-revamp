/** Messenger has two homes: under /messages on facebook.com, and at the root of messenger.com. */

export function isMessengerCom(hostname: string = window.location.hostname): boolean {
  return hostname === 'messenger.com' || hostname.endsWith('.messenger.com');
}

/** Where messenger.com shows conversations. Its sign-in, call and legal pages are not among them. */
export const MESSENGER_COM_ROUTE = /^\/(?:t|e2ee|c|new|marketplace|requests|archived)(?:\/|$)/;

const FACEBOOK_THREAD_LINKS = [
  'a[href*="/messages/t/"]',
  'a[href*="/messages/e2ee/t/"]',
  'a[href*="/messages/c/"]',
];
const MESSENGER_COM_THREAD_LINKS = [
  '/t/',
  '/e2ee/t/',
  '/c/',
  '/marketplace/t/',
  '/requests/t/',
  '/archived/t/',
].map((start) => `a[href^="${start}"]`);

/** Links to a conversation; `within` is a selector they have to sit inside. */
export function threadLinkSelector(within = ''): string {
  const links = isMessengerCom() ? MESSENGER_COM_THREAD_LINKS : FACEBOOK_THREAD_LINKS;
  return links.map((link) => (within ? `${within} ${link}` : link)).join(', ');
}

/** The path of the conversation a link or address points at, or '' when it is not one. */
export function threadPath(href: string): string {
  const pattern = isMessengerCom()
    ? /^(?:\/(?:e2ee|marketplace|requests|archived))?\/t\/[^/?#]+|^\/c\/[^/?#]+\/t\/[^/?#]+/
    : /\/messages(?:\/e2ee)?\/t\/[^/?#]+/;
  return href.match(pattern)?.[0] ?? '';
}
