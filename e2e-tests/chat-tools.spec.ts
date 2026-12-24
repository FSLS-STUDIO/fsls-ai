import { test, expect, type Page } from '@playwright/test';

const id = '0a0549d0-9c5e-4956-9339-87fb890d7e56';
const imageId = 'b21db73d-abf5-41a6-94aa-c675b36923af';
const summary = { id, title: 'Livery review', updatedAt: '2026-01-01T00:00:00Z' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXxoAAAAASUVORK5CYII=', 'base64');

async function stubSession(page: Page) {
  // Exercise the browser interface without live OpenAI calls or customer data.
  await page.route('**/api/auth/get-session*', (route) => route.fulfill({ json: {
    session: { userId: 'chat-tools-test', expiresAt: '2099-01-01T00:00:00Z' },
    user: { id: 'chat-tools-test', name: 'Test pilot', email: 'test@example.com', emailVerified: true },
  } }));
}

test('previews an image and retries an attachment without exposing internal reasoning controls', async ({ page }) => {
  await stubSession(page);
  const conversation = { ...summary, messages: [
    { role: 'user', content: 'Review this livery', imageId },
    { role: 'assistant', content: 'The color contrast is clear.', level: 'medium' },
  ] };
  await page.route('**/api/conversations', (route) => route.fulfill({ json: [summary] }));
  await page.route(`**/api/conversations/${id}`, (route) => route.fulfill({ json: conversation }));
  await page.route(`**/api/images/${imageId}`, (route) => route.fulfill({ contentType: 'image/png', body: png }));
  let attempts = 0;
  await page.route('**/api/chat', async (route) => {
    attempts++;
    const payload = route.request().postDataJSON();
    expect(payload).toMatchObject({ mode: 'auto', message: 'Review this livery', image: expect.stringMatching(/^\/9j\//) });
    if (attempts === 1) {
      await route.fulfill({ status: 502, json: { data: { detail: 'Please try again.' } } });
    } else {
      await route.fulfill({ json: conversation });
    }
  });
  await page.addInitScript(() => sessionStorage.setItem('fsls-model-3-entered','1'));
  await page.goto('/');
  const freshPng = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#0088aa';
    context.fillRect(0, 0, 16, 16);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('Upload image').setInputFiles({ name: 'livery.png', mimeType: 'image/png', buffer: Buffer.from(freshPng, 'base64') });
  await expect(page.getByRole('img', { name: 'Image preview' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Message FSLS AI' }).fill('Review this livery');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('button', { name: 'Retry send' }).click();
  await expect(page.getByRole('article', { name: 'FSLS AI' })).toContainText('The color contrast is clear.');
  await expect(page.getByRole('img', { name: 'Attached image' })).toHaveAttribute('src', `/api/images/${imageId}`);
});

test('searches, renames, and deletes a conversation', async ({ page }) => {
  await stubSession(page);
  let history = [summary];
  await page.route(/\/api\/conversations(?:\?|$)/, route=>{
    const query=(new URL(route.request().url()).searchParams.get('q')||'').toLowerCase();
    return route.fulfill({json:history.filter(item=>item.title.toLowerCase().includes(query))});
  });
  await page.route(`**/api/conversations/${id}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      const { title } = route.request().postDataJSON();
      history = [{ ...summary, title }];
      await route.fulfill({ json: history[0] });
    } else {
      expect(route.request().method()).toBe('DELETE');
      history = [];
      await route.fulfill({ json: { id } });
    }
  });
  await page.addInitScript(() => sessionStorage.setItem('fsls-model-3-entered','1'));
  await page.goto('/');
  const search = page.getByRole('searchbox', { name: 'Search conversations' });
  await search.fill('No match');
  await expect(page.getByText('No chats match your search.')).toBeVisible();
  await search.fill('Livery');
  await page.getByRole('button', { name: 'Options for Livery review' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.getByLabel('Conversation title').fill('Livery ideas');
  await page.getByRole('button', { name: 'Save title' }).click();
  await page.getByRole('button', { name: 'Options for Livery ideas' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete conversation' }).click();
  await search.clear();
  await expect(page.getByText('Your conversations will show up here.')).toBeVisible();
});
