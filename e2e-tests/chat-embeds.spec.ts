import { test, expect } from '@playwright/test';

test('shows the rebrand and a credited photo gallery alongside a written comparison', async ({ page }) => {
  const source = 'https://commons.wikimedia.org/wiki/File:Example_aircraft.jpg';
  const thumbnail = 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/00/Example_aircraft.jpg/640px-Example_aircraft.jpg';
  const id = '0a0549d0-9c5e-4956-9339-87fb890d7e56';
  const question = 'Show me photos of the Boeing 747-400 and explain what makes it distinctive.';
  const conversation = { id, title: 'Boeing 747-400', updatedAt: '2026-01-01T00:00:00Z', messages: [
    { role: 'user', content: question },
    { role: 'assistant', level: 'medium', content: 'The 747-400 has a distinctive upper deck.',
      cards: [{ kind: 'comparison', title: 'What stands out', rows: [{ label: 'Profile', value: 'Raised upper deck' }] }],
      photos: [{ caption: 'Boeing 747-400 on approach', thumbnail, source, credit: 'Example Photographer', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' }],
    },
  ] };

  // Stub responses so the rendering test does not depend on billable AI calls or external media.
  await page.route('**/api/auth/get-session*', (route) => route.fulfill({ json: {
    session: { userId: 'embeds-test', expiresAt: '2099-01-01T00:00:00Z' },
    user: { id: 'embeds-test', name: 'Test pilot', email: 'test@example.com', emailVerified: true },
  } }));
  await page.route('**/api/conversations', (route) => route.fulfill({ json: [] }));
  await page.route(`**/api/conversations/${id}`, (route) => route.fulfill({ json: conversation }));
  await page.route(thumbnail, (route) => route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXxoAAAAASUVORK5CYII=', 'base64') }));
  await page.route('**/api/chat', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ message: question, mode: 'auto' });
    await route.fulfill({ json: conversation });
  });

  await page.clock.install();
  await page.goto('/');
  await page.clock.runFor(7050);
  await page.getByRole('button',{name:'ENTER FSLS AI'}).click();
  await expect(page.getByRole('heading', { name: 'Where are we headed today?' })).toBeVisible();
  await page.getByRole('button', { name: /Find aircraft photos/ }).click();
  await page.getByRole('button', { name: 'Send message' }).click();

  const reply = page.getByRole('article', { name: 'FSLS AI' });
  await expect(reply.getByText('The 747-400 has a distinctive upper deck.')).toBeVisible();
  await expect(reply.getByRole('region', { name: 'Comparison' })).toContainText('Raised upper deck');
  const gallery = reply.getByRole('region', { name: 'Aircraft photos' });
  await expect(gallery.getByRole('img', { name: 'Boeing 747-400 on approach' })).toBeVisible();
  await expect(gallery.getByText('Credit: Example Photographer')).toBeVisible();
  await expect(gallery.getByRole('link', { name: 'Source' })).toHaveAttribute('href', source);
});
