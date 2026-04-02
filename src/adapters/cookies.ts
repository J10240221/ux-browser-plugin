import type { CookieLike } from '../core/formatters';

export async function getCookiesForUrl(url: string): Promise<CookieLike[]> {
  return await new Promise((resolve, reject) => {
    chrome.cookies.getAll({ url }, (cookies) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve(cookies);
    });
  });
}
