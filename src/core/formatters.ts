export type CookieLike = {
  name: string;
  value: string;
};

export function formatAsCookieHeader(cookies: CookieLike[]): string {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}
