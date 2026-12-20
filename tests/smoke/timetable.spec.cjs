const { expect, test } = require('@playwright/test');
const { createHash } = require('node:crypto');
const { instructors: [fixtureInstructor] } = require('../../server/__fixtures__/marianatek/class-detail-with-layout.json');

test('mock sign-in opens Home and Timetable filters classes by gym', async ({ page, baseURL }) => {
  const errors = [];
  const origin = new URL(baseURL).origin;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && url.pathname.startsWith('/api/') && response.status() >= 400) {
      errors.push(`${response.request().method()} ${url.pathname} returned ${response.status()}`);
    }
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname !== '/api/timetable') return route.continue();

    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const json = await response.json();
    for (const event of json.events || []) {
      if (event.gymId === 'jab-boxing' && event.name === 'TRAIN - Full Body Conditioning') {
        event.isCancelled = true;
      }
    }
    return route.fulfill({ response, json });
  });

  await test.step('Sign in and reach Home', async () => {
    await page.goto('/');
    await page.locator('button[data-auth-mode="login"]').click();
    const loginForm = page.locator('#app-login-form');
    await loginForm.getByLabel('Email Address').fill('dev@psycle.com');
    await loginForm.getByLabel('Password', { exact: true }).fill('local-fixture');
    await loginForm.getByRole('button', { name: 'Log In' }).click();
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await page.locator('.app-onb-finish').click();
    await expect(page.locator('#app-panel-home')).toBeVisible();
  });

  const gymFilter = page.locator('#app-ms-gym');
  const classes = page.locator('#app-timetable-grid');
  const psycleClasses = classes.locator('[data-gym="psycle-london"]').filter({ hasText: /Ride|Barre/i });
  const jabClasses = classes.locator('[data-gym="jab-boxing"]').filter({ hasText: /Boxing|Train|Recovery/i });

  await test.step('Render the Psycle fixture timetable', async () => {
    await page.locator('button[data-tab="class-timetable"]:visible').click();
    // Today's list only holds classes that have not started, so late in the day it
    // has no Ride or Barre. Tomorrow's fixture schedule is the same at any hour.
    // following:: (not following-sibling::) so Sunday reaches Monday on the next week page.
    await page.locator('#app-timetable-carousel .app-wk-day.active').locator('xpath=following::*[contains(@class,"app-wk-day")][1]').click();
    await expect(psycleClasses.first()).toBeVisible();
  });

  await test.step('Show JAB classes when the JAB filter is selected', async () => {
    await gymFilter.getByRole('button', { name: 'All Gyms' }).click();
    await gymFilter.getByRole('checkbox', { name: 'JAB Boxing Club' }).check();
    await expect(jabClasses.first()).toBeVisible();
    await expect(classes.locator('[data-gym="psycle-london"]')).toHaveCount(0);
  });

  await test.step('Show a cancelled JAB class with booking actions disabled', async () => {
    const cancelled = jabClasses.filter({ hasText: 'Full Body Conditioning' });
    await expect(cancelled).toBeVisible();
    const action = cancelled.locator('button.primary');
    await expect(action).toHaveText('Cancelled');
    await expect(action).toBeDisabled();
    await expect(cancelled.getByRole('button', { name: 'More actions' })).toHaveCount(0);
  });

  await test.step('Serve an instructor portrait from the local fixture', async () => {
    const version = createHash('sha256').update(fixtureInstructor.photo_urls.thumbnail_url).digest('hex');
    const response = await page.request.get(`/api/instructor-photo/jab-boxing/${fixtureInstructor.id}?size=thumb&v=${version}`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/webp');
  });

  expect(errors).toEqual([]);
});
