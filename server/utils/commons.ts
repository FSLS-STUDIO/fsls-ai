import type { PhotoEmbed } from '../../src/lib/chat';

function trustedUrl(raw: string | undefined, host: string, prefix: string) {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.origin === `https://${host}` && !url.username && !url.password && url.pathname.startsWith(prefix) ? url.href : '';
  } catch {
    return '';
  }
}

const entities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
function plainText(value = '') {
  return value.replace(/<[^>]*>/g, ' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, key: string) => {
    if (!key.startsWith('#')) return entities[key] ?? entity;
    const hex = key[1].toLowerCase() === 'x';
    const code = parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
  }).replace(/\s+/g, ' ').trim();
}

type CommonsPage = { title: string; index?: number; imageinfo?: { mime: string; thumburl?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] };

export async function findAircraftPhotos(subject: string): Promise<PhotoEmbed[]> {
  const query = subject.replace(/[^\p{L}\p{N} .-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!query || query.length > 90) return [];
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search',
    gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '10',
    prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '640',
    iiextmetadatafilter: 'Artist|Attribution|LicenseShortName|LicenseUrl|Restrictions', maxlag: '5',
  });
  const contact = process.env.WIKIMEDIA_CONTACT?.trim();
  try {
    const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': `FSLS-AI/1.0 (${contact || 'Flight Sim Live Intelligence Studio; aircraft photo references'})` },
      redirect: 'manual', signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return [];
    const data = await response.json() as { query?: { pages?: CommonsPage[] } };
    return (data.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).flatMap((page): PhotoEmbed[] => {
      const info = page.imageinfo?.[0];
      if (!info || !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime)) return [];
      const meta = info.extmetadata;
      const credit = plainText(meta?.Attribution?.value || meta?.Artist?.value);
      const license = plainText(meta?.LicenseShortName?.value);
      const licenseUrl = trustedUrl(meta?.LicenseUrl?.value?.replace(/^http:\/\//i, 'https://'), 'creativecommons.org', '/');
      const thumbnail = trustedUrl(info.thumburl, 'upload.wikimedia.org', '/wikipedia/commons/');
      const source = trustedUrl(info.descriptionurl, 'commons.wikimedia.org', '/wiki/File:');
      const caption = plainText(page.title.replace(/^File:/i, '').replace(/\.(?:jpe?g|png|webp)$/i, '')).slice(0, 160);
      const reusable = /^(?:CC BY(?:-SA)? \d(?:\.\d)?(?: [A-Z]{2,3})?|CC0|Public domain)$/i.test(license);
      if (!caption || !thumbnail || !source || !reusable || !credit || credit.length > 600 || plainText(meta?.Restrictions?.value)) return [];
      if (/^CC BY/i.test(license) && !licenseUrl) return [];
      return [{ caption, thumbnail, source, credit, license, ...(licenseUrl && { licenseUrl }) }];
    }).slice(0, 3);
  } catch {
    return [];
  }
}
