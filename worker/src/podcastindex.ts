const USER_AGENT = 'recomanador-proxy/1.0';

export async function podcastIndexHeaders(
  key: string,
  secret: string,
  nowSec: number,
): Promise<Record<string, string>> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${key}${secret}${nowSec}`));
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return {
    'User-Agent': USER_AGENT,
    'X-Auth-Date': String(nowSec),
    'X-Auth-Key': key,
    Authorization: hash,
  };
}
