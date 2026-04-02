import type { CookieLike } from '../core/formatters';

// Reads the cookies matched by the full page URL and rejects when Chrome reports an API error.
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
