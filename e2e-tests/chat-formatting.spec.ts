import { test, expect } from '@playwright/test';

test('renders structured Markdown in an assistant reply without changing the typed message', async ({ page }) => {
  const question = 'Tell me about **propeller aircraft**.';
  const updatedAt = '2026-01-01T00:00:00Z';
  const id = '0a0549d0-9c5e-4956-9339-87fb890d7e56';
  const summary = { id, title: question, updatedAt };
  const conversation = {
    ...summary,
    messages: [
      { role: 'user', content: question },
      { role: 'assistant', content: '## Propeller aircraft\n\nThey use a **propeller** to move air.\n\n- Piston aircraft\n- Turboprops\n\n| Type | Trait |\n| --- | --- |\n| Turboprop | Turbine-powered |' },
    ],
  };

  // Stub the browser API responses to test rendering independently of account setup and model output.
  await page.route('**/api/auth/get-session*', (route) => route.fulfill({ json: {
    session: { userId: 'markdown-test', expiresAt: '2099-01-01T00:00:00Z' },
    user: { id: 'markdown-test', name: 'Test pilot', email: 'test@example.com', emailVerified: true },
  } }));
  await page.route('**/api/conversations', (route) => route.fulfill({ json: [] }));
  await page.route(`**/api/conversations/${id}`, (route) => route.fulfill({ json: conversation }));
  await page.route('**/api/chat', (route) => route.fulfill({ json: conversation }));

  await page.clock.install();
  await page.goto('/');
  await page.clock.runFor(7050);
  await page.getByRole('button',{name:'ENTER FSLS AI'}).click();
  await page.getByRole('textbox', { name: 'Message FSLS AI' }).fill(question);
  await page.getByRole('button', { name: 'Send message' }).click();

  const reply = page.getByRole('article', { name: 'FSLS AI' });
  await expect(reply.getByRole('heading', { name: 'Propeller aircraft', level: 2 })).toBeVisible();
  await expect(reply.locator('strong')).toHaveText('propeller');
  await expect(reply.getByRole('listitem')).toHaveText(['Piston aircraft', 'Turboprops']);
  await expect(reply.getByRole('cell', { name: 'Turbine-powered' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'You' })).toHaveText(question);
});
