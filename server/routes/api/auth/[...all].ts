import { defineHandler } from 'nitro';
import { createError, getRequestHeaders, getRequestURL, readRawBody } from 'nitro/h3';
import { neonAuthURL, normalizeAuthCookieHeader } from '../../../utils/session';

const FORWARDED_REQUEST_HEADERS = new Set([
  'accept', 'accept-language', 'authorization', 'content-type', 'cookie', 'origin', 'referer', 'user-agent',
]);

export default defineHandler(async (event) => {
  if (!neonAuthURL) throw createError({ statusCode: 503, statusMessage: 'Account service is not configured' });
  const url = getRequestURL(event);
  const isHttp = url.protocol === 'http:';
  const upstreamPath = url.pathname.slice('/api/auth'.length) || '/';
  if (upstreamPath.includes('\\') || upstreamPath.startsWith('//')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid account path' });
  }
  const forwardedHeaders = new Headers();
  const incomingHeaders = getRequestHeaders(event);
  for (const [key, value] of Object.entries(incomingHeaders)) {
    const headerName = key.toLowerCase();
    if (!value || !FORWARDED_REQUEST_HEADERS.has(headerName)) continue;
    forwardedHeaders.set(headerName, value);
  }
  const cookieHeader = forwardedHeaders.get('cookie');
  if (cookieHeader) {
    const normalizedCookie = normalizeAuthCookieHeader(cookieHeader, isHttp);
    if (normalizedCookie) forwardedHeaders.set('cookie', normalizedCookie);
    else forwardedHeaders.delete('cookie');
  }

  const method = event.method;
  const body = method === 'GET' || method === 'HEAD' ? undefined : await readRawBody(event, false);
  const upstream = await fetch(`${neonAuthURL}${upstreamPath}${url.search}`, {
    method, headers: forwardedHeaders, body: body as BodyInit | undefined,
    redirect: 'manual', signal: AbortSignal.timeout(15000),
  });

  const headers = new Headers();
  upstream.headers.forEach((value, key) => {
    if (!['set-cookie', 'content-encoding', 'content-length', 'transfer-encoding'].includes(key)) headers.set(key, value);
  });
  headers.set('cache-control', 'no-store');
  for (let c of upstream.headers.getSetCookie()) {
    if (isHttp) {
      c = c.replaceAll('__Secure-', '__Secure_').replaceAll('__Host-', '__Host_');
      c = c.replaceAll('; Secure', '').replaceAll(';Secure', '').replaceAll('; Partitioned', '').replaceAll(';Partitioned', '');
      c = c.replace(/;[ ]*Domain=[^;]*/gi, '');
      c = c.replaceAll('; SameSite=None', '; SameSite=Lax').replaceAll(';SameSite=None', ';SameSite=Lax');
    }
    headers.append('set-cookie', c);
  }
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
});
