import type { CookieLike } from '../core/formatters';

export async function getCookiesForUrl(url: string): Promise<CookieLike[]> {
  return await new Promise((resolve) => {
    chrome.cookies.getAll({ url }, (cookies) => {
      resolve(cookies);
    });
  });
}
