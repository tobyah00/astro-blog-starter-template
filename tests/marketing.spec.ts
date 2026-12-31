import { test, expect, type Page } from '@playwright/test';

const routes = ['/', '/about', '/contact', '/sponsor', '/sponsors', '/privacy', '/terms', '/venues-and-bands', '/live-music/', '/live-music/midland-tx/', '/live-music/odessa-tx/'];

test('updates dialog contains focus, closes with Escape, and restores focus', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Get Updates' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Get Beta Updates' });
  await expect(dialog).toBeVisible();
  await expect(page.getByLabel('Email address', { exact: true })).toBeFocused();
  // A modal dialog makes background controls inert, even to explicit focus().
  await trigger.evaluate(el => el.focus());
  await expect(trigger).not.toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Close updates dialog' })).toBeFocused();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate(el => el.contains(document.activeElement) || document.activeElement === document.body)).toBeTruthy();
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('button', { name: 'Close updates dialog' }).click();
  await expect(trigger).toBeFocused();
});

test('mobile menu reports state and Escape restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Open main menu' });
  await expect(button).toHaveAttribute('aria-controls', 'mobile-menu');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#mobile-menu')).toBeVisible();
  await page.locator('#mobile-menu a').first().focus();
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#mobile-menu')).not.toBeVisible();
  await expect(button).toBeFocused();
});

test('all pages expose canonical and social metadata with distinct descriptions', async ({ page }) => {
  const descriptions = new Set<string>();
  for (const route of routes) {
    await page.goto(route);
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical).toBe(`https://livemusiclocal.com${new URL(page.url()).pathname}`);
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(description).toBeTruthy();
    descriptions.add(description!);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', description!);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical!);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /^https:\/\/livemusiclocal\.com\/images\/link-(home|shows|sponsors|venues)\.jpg$/);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  }
  expect(descriptions.size).toBe(routes.length);
});

test('privacy discloses providers and has a stable revision', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('main')).toContainText('Formspree');
  await expect(page.getByRole('main')).toContainText('Google Fonts');
  await expect(page.getByRole('main')).toContainText('Last updated: December 31, 2026');
});


test('all routes retain Tailwind styling and real image assets at desktop and mobile sizes', async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const route of routes) {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('color', 'rgb(218, 185, 255)');
      await expect(page.getByRole('main')).toHaveCSS('background-color', 'rgb(18, 18, 18)');
      expect(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth)).toBeTruthy();
      for (const image of await page.locator('img').all()) {
        await expect(image).toBeVisible();
        await image.scrollIntoViewIfNeeded();
        // Sponsor logos come from the app's storage, so give them a moment.
        await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBeTruthy();
      }
      if (width === 390) await expect(page.getByRole('button', { name: 'Open main menu' })).toBeVisible();
      else await expect(page.getByRole('button', { name: 'Open main menu' })).not.toBeVisible();
    }
  }
});

test('public assets and production sitemap are served; unknown paths are real 404s', async ({ request }) => {
  // The sitemap integration generates XML during build, not in Astro dev.
  const paths = ['/favicon.ico', '/robots.txt', '/images/link-home.jpg', '/images/link-shows.jpg', '/images/link-sponsors.jpg', '/images/link-venues.jpg', '/images/logo-hero.webp'];
  if (process.env.TEST_PRODUCTION === '1') paths.push('/sitemap-index.xml', '/sitemap-0.xml');
  for (const path of paths) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
  }
  expect((await request.get('/not-a-real-page-security-regression')).status()).toBe(404);
});


test('homepage keeps the primary launch action high on mobile without overflow', async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 375, height: 667 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const launch = page.getByRole('link', { name: 'Launch the App', exact: true });
    await expect(launch).toHaveAttribute('href', 'https://app.livemusiclocal.com');
    await expect(launch).toHaveCSS('background-color', 'rgb(218, 185, 255)');
    const bounds = await launch.boundingBox();
    expect(bounds).not.toBeNull();
    // In view without scrolling on a typical phone and laptop.
    if (viewport.height >= 844) {
      expect(bounds!.y).toBeGreaterThan(0);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
    }
    await expect(page.getByRole('button', { name: 'Get Updates' })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth)).toBeTruthy();
  }
});


test('genuine app screenshot is below the hero, responsive and lazy loaded', async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 375, height: 667 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const section = page.getByRole('region', { name: 'A Look Inside the App' });
    const preview = section.getByRole('img');
    await expect(preview).toHaveAttribute('loading', 'lazy');
    await expect(preview).toHaveAttribute('width', '780');
    await expect(preview).toHaveAttribute('height', '1688');
    const launch = await page.getByRole('link', { name: 'Launch the App', exact: true }).boundingBox();
    const position = await section.boundingBox();
    expect(position!.y).toBeGreaterThan(launch!.y + launch!.height);
    await preview.scrollIntoViewIfNeeded();
    await expect(preview).toBeVisible();
    await expect.poll(() => preview.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const image = await preview.boundingBox();
    expect(image!.width).toBeLessThanOrEqual(Math.min(390, viewport.width - 32));
    expect(Math.abs(image!.height / image!.width - 1688 / 780)).toBeLessThan(0.02);
    await expect(section).toContainText('static preview');
    expect(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth)).toBeTruthy();
  }
});

test('city pages name their city, link to each other and always offer the app', async ({ page }) => {
  await page.goto('/live-music/midland-tx/');
  await expect(page).toHaveTitle(/Live Music in Midland, TX/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Live Music in Midland, TX');
  // The built page's link to the app, or the shows the worker put in its place.
  await expect(page.locator('[data-shows="midland-tx"] a').first()).toHaveAttribute('href', /^https:\/\/app\.livemusiclocal\.com/);
  await page.getByRole('main').getByRole('link', { name: 'Odessa, TX' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Live Music in Odessa, TX');
});

test('sponsor page explains the choices and levels, and the form asks for both', async ({ page }) => {
  await page.goto('/sponsor');
  for (const name of ['The platform', 'An artist', 'A venue', 'Money', 'Products', 'Services', 'Platinum', 'Gold', 'Silver', 'Bronze']) {
    await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Ask About Sponsoring' }).click();
  await expect(page.getByRole('heading', { name: "Let's Talk" })).toBeInViewport();
  await page.getByLabel("I'd Like to Sponsor").selectOption('A venue');
  await page.getByLabel('Level', { exact: true }).selectOption('Gold');
  await page.getByLabel("How I'd Like to Help").selectOption('Products');
  await page.getByLabel('Artist or Venue Name (Optional)').fill('Example Venue');
  const sent = await page.locator('#inquiry form').evaluate(el => Object.fromEntries(new FormData(el as HTMLFormElement)));
  expect(sent).toMatchObject({ interest: 'A venue', level: 'Gold', support: 'Products', sponsoring: 'Example Venue' });
});

test('sponsors page always leads to becoming a sponsor', async ({ page }) => {
  await page.goto('/sponsors/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Our Sponsors');
  // The built page's link to the app, or the sponsors the worker put there.
  await expect(page.locator('[data-sponsors] a').first()).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Become a Sponsor' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Become a Sponsor');
});

test('the desktop menu fits on one line at its narrowest', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Venues & Bands' })).toBeVisible();
  expect(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth)).toBeTruthy();
  const app = await page.getByRole('banner').getByRole('link', { name: 'Launch the App' }).boundingBox();
  expect(app!.x + app!.width).toBeLessThanOrEqual(1024);
});

test('venues and bands page explains claiming and how to reach us', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'See how it works' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('For Venues & Bands');
  await expect(page.getByRole('link', { name: 'Find Your Page' })).toHaveAttribute('href', 'https://app.livemusiclocal.com');
  await expect(page.locator('#claim-title + ol > li')).toHaveCount(3);
  await expect(page.locator('#free-note')).toContainText('always be a free option');
  for (const part of ['Get found', 'Book shows', 'Run the show']) {
    await expect(page.getByRole('heading', { level: 4, name: part })).toHaveCount(2);
  }
  for (const path of ['/venues-and-bands/', '/contact/']) {
    await page.goto(path);
    await expect(page.locator('main a[href="tel:+18664322521"]').first()).toContainText('866-432-2521');
    await expect(page.locator('main a[href="mailto:info@livemusiclocal.com"]')).toHaveText('info@livemusiclocal.com');
  }
});

test('shows page has a section for every city', async ({ page }) => {
  await page.goto('/live-music/');
  for (const slug of ['midland-tx', 'odessa-tx']) {
    await expect(page.locator(`#${slug} [data-shows="${slug}"] a`).first()).toHaveAttribute('href', /^https:\/\/app\.livemusiclocal\.com/);
  }
});

// Formspree is always faked here, so tests never send anything.
const fillForm = {
  contact: async (page: Page) => {
    await page.goto('/contact/');
    await page.getByLabel('Name').fill('Test');
    await page.getByLabel('Message').fill('Hello');
    await page.locator('main form [name="email"]').fill('test@example.com');
  },
  sponsor: async (page: Page) => {
    await page.goto('/sponsor/');
    for (const name of ['firstName', 'lastName', 'company']) await page.locator(`[name="${name}"]`).fill('Test');
    await page.locator('main form [name="email"]').fill('test@example.com');
  },
  updates: async (page: Page) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Get Updates' }).click();
    await page.getByLabel('Email address', { exact: true }).fill('test@example.com');
  },
};

for (const [kind, fill] of Object.entries(fillForm)) {
  test(`the ${kind} form is labelled and ends on its own thank-you page`, async ({ page }) => {
    let sent = '';
    await page.route('https://formspree.io/**', async (route) => {
      sent = route.request().postData() || '';
      await route.fulfill({ json: { ok: true }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await fill(page);
    await page.locator('main form button[type="submit"]').click();
    await page.waitForURL(`**/thanks/${kind}/`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(sent).toContain('livemusiclocal.com');
    expect(sent).toMatch(new RegExp(`name="form"\\s+${kind}`));
  });
}

test('a form that fails to send says so and keeps what was typed', async ({ page }) => {
  const answers = [
    { status: 422, says: 'check your email address' },
    { status: 0, says: 'Check your connection' },
  ];
  for (const { status, says } of answers) {
    await page.unrouteAll();
    await page.route('https://formspree.io/**', (route) => (status
      ? route.fulfill({ status, json: { errors: [] }, headers: { 'Access-Control-Allow-Origin': '*' } })
      : route.abort()));
    await fillForm.contact(page);
    await page.getByRole('button', { name: 'Send Message' }).click();
    await expect(page.getByRole('alert')).toContainText(says);
    await expect(page.getByLabel('Message')).toHaveValue('Hello');
    await expect(page.getByRole('button', { name: 'Send Message' })).toBeEnabled();
  }
});

test('a form Formspree refuses is posted the normal way instead', async ({ page }) => {
  const kinds: string[] = [];
  await page.route('https://formspree.io/**', (route) => {
    kinds.push(route.request().resourceType());
    return route.fulfill({ status: 403, body: 'Formspree page', headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await fillForm.contact(page);
  await page.getByRole('button', { name: 'Send Message' }).click();
  await page.waitForURL('https://formspree.io/**');
  expect(kinds).toEqual(['fetch', 'document']);
});
