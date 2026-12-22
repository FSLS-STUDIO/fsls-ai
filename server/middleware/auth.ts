import { defineHandler } from 'nitro';
import { createError, getRequestHeader, getRequestURL, setResponseHeader } from 'nitro/h3';
import { getSessionFromCookie } from '../utils/session';

export default defineHandler(async (event) => {
  const url = getRequestURL(event);
  if (!url.pathname.startsWith('/api/') || url.pathname.startsWith('/api/auth/')) return;
  setResponseHeader(event, 'cache-control', 'no-store');
  const origin = getRequestHeader(event, 'origin');
  if (event.method !== 'GET' && event.method !== 'HEAD' && origin !== url.origin) {
    throw createError({ statusCode: 403, statusMessage: 'Request origin not allowed' });
  }
  const session = await getSessionFromCookie(getRequestHeader(event, 'cookie') ?? null, url.protocol === 'http:');
  if (!session?.user?.id || !session.user.emailVerified) {
    throw createError({ statusCode: 401, statusMessage: 'Sign in with a verified email to continue' });
  }
  event.context.verifiedUser = session.user;
  event.context.userId = session.user.id;
});
