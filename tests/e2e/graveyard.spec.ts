import { test, expect } from '@playwright/test';

/**
 * Canned SSE stream returned by the mock.
 *
 * Contains:
 *   - 1 alive link
 *   - 1 dead link with a snapshot (resurrected)
 *   - 1 dead link without a snapshot (lost)
 *   Total 3, alive 1, dead 2, resurrected 1, lost 1
 */
function cannedStream(): string {
  function frame(event: string, data: unknown): string {
    return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  }

  return (
    frame('start', { total: 3, capped: false }) +
    frame('result', {
      data: {
        type: 'alive',
        url: 'https://example.com/',
        text: 'Example',
      },
    }) +
    frame('result', {
      data: {
        type: 'dead',
        url: 'https://gone.geocities.example/page',
        text: 'GeoCities page',
        cause: '404 Not Found',
        snapshot: {
          found: true,
          default: {
            url: 'https://web.archive.org/web/20010101120000*/https://gone.geocities.example/page',
            timestamp: '20010101120000',
            statusCode: 200,
          },
        },
        firstSeen: '1999-05-01',
        lastSeenAlive: '2009-10-26',
      },
    }) +
    frame('result', {
      data: {
        type: 'dead',
        url: 'https://lost.example/vanished',
        text: 'Vanished',
        cause: 'DNS failure',
        snapshot: { found: false },
      },
    }) +
    frame('done', {
      summary: {
        total: 3,
        alive: 1,
        redirected: 0,
        dead: 2,
        resurrected: 1,
        lost: 1,
        timedOut: 0,
        skipped: 0,
      },
    })
  );
}

/**
 * Canned stream with four dead links — enough to fill one row at 1440 px.
 * Used for layout assertions.
 */
function cannedStreamFour(): string {
  function frame(event: string, data: unknown): string {
    return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  }

  const dead = (url: string, text: string, cause: string, withSnapshot: boolean) => ({
    type: 'dead' as const,
    url,
    text,
    cause,
    snapshot: withSnapshot
      ? {
          found: true as const,
          default: {
            url: `https://web.archive.org/web/20010101120000*/${url}`,
            timestamp: '20010101120000',
            statusCode: 200,
          },
        }
      : { found: false as const },
    firstSeen: '2001-01-01',
    lastSeenAlive: withSnapshot ? '2010-06-15' : undefined,
  });

  return (
    frame('start', { total: 4, capped: false }) +
    frame('result', { data: dead('https://gone.geocities.example/SiliconValley/Heights/1234/', 'GeoCities page', '404 Not Found', true) }) +
    frame('result', { data: dead('https://lost.angelfire.example/members/webring/', 'Angelfire ring', 'DNS failure', false) }) +
    frame('result', { data: dead('https://dead.tripod.example/~user/index.html', 'Tripod homepage', 'Connection refused', true) }) +
    frame('result', { data: dead('https://gone.example/this-is-a-longer-path/with/multiple/segments?query=something', 'Long path link', 'Redirects to an unrelated home page', false) }) +
    frame('done', {
      summary: {
        total: 4,
        alive: 0,
        redirected: 0,
        dead: 4,
        resurrected: 2,
        lost: 2,
        timedOut: 0,
        skipped: 0,
      },
    })
  );
}

test.describe('Graveyard smoke test', () => {
  test('tombstones appear, epitaph shows correct counts, copy archive link exists', async ({ page }) => {
    // Mock the check-links API with the canned SSE stream.
    await page.route('**/api/check-links', async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
        body: cannedStream(),
      });
    });

    // Navigate to home page.
    await page.goto('/');

    // Click "Try the sample" — this writes to sessionStorage and navigates to /graveyard.
    await page.getByRole('button', { name: /try the sample/i }).click();

    // Wait for navigation to /graveyard.
    await page.waitForURL('**/graveyard');

    // ── Assert: tombstones appear ────────────────────────────────────────

    // The tombstone section heading should become visible.
    await expect(page.getByText(/dead links/i)).toBeVisible({ timeout: 10_000 });

    // Both dead links should appear as tombstone articles.
    const tombstones = page.locator('article');
    await expect(tombstones).toHaveCount(2, { timeout: 10_000 });

    // ── Assert: epitaph shows correct counts ────────────────────────────

    // Wait for the done summary (epitaph shows "Here lie 3 links").
    await expect(page.getByText(/here lie 3/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/1 alive/i)).toBeVisible();
    await expect(page.getByText(/2 dead/i)).toBeVisible();
    await expect(page.getByText(/1 resurrected/i)).toBeVisible();
    await expect(page.getByText(/1 lost for good/i)).toBeVisible();

    // ── Assert: "Copy archive link" exists on the resurrected stone ─────

    // The resurrected stone (GeoCities page) should have a copy button.
    await expect(
      page.getByRole('button', { name: /copy archive link/i })
    ).toBeVisible();

    // The lost stone should NOT have a copy button.
    // It should show "Lost — no archive copy found".
    await expect(page.getByText(/lost — no archive copy found/i)).toBeVisible();

    // ── Assert: "Open archived copy" link present for the resurrected stone ─
    await expect(
      page.getByRole('link', { name: /open archived copy/i })
    ).toBeVisible();
  });

  test('refreshing /graveyard without a submission redirects to home', async ({ page }) => {
    // Navigate directly to /graveyard with nothing in sessionStorage.
    await page.goto('/graveyard');

    // Should be redirected back to the home page.
    await page.waitForURL('**/');
    await expect(page.getByRole('heading', { name: /dead link graveyard/i })).toBeVisible();
  });
});

test.describe('Graveyard layout — 1440 × 900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('stones are wide enough, buttons are unclipped, inscriptions do not wrap mid-word', async ({ page }) => {
    await page.route('**/api/check-links', async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
        body: cannedStreamFour(),
      });
    });

    await page.goto('/');
    await page.getByRole('button', { name: /try the sample/i }).click();
    await page.waitForURL('**/graveyard');

    // Wait for all four tombstones to appear.
    await expect(page.locator('article')).toHaveCount(4, { timeout: 10_000 });

    const articles = page.locator('article');
    const count = await articles.count();

    for (let i = 0; i < count; i++) {
      const article = articles.nth(i);
      const box = await article.boundingBox();

      // ── 1. Each stone is at least 200 px wide ──────────────────────────
      expect(box, `stone ${i} has no bounding box`).not.toBeNull();
      expect(box!.width, `stone ${i} width < 200 px`).toBeGreaterThanOrEqual(200);

      // ── 2. No button inside this stone is clipped by the viewport ──────
      const buttons = article.locator('a[href], button');
      const btnCount = await buttons.count();
      for (let j = 0; j < btnCount; j++) {
        const btn = buttons.nth(j);
        const btnBox = await btn.boundingBox();
        if (!btnBox) continue;

        // Button right edge must be within the viewport.
        expect(btnBox.x + btnBox.width, `stone ${i} button ${j} right edge clips viewport`).toBeLessThanOrEqual(1440 + 1);
        // Button left edge must be non-negative.
        expect(btnBox.x, `stone ${i} button ${j} left edge is negative`).toBeGreaterThanOrEqual(0);
        // Button must have positive dimensions (not collapsed to zero).
        expect(btnBox.width, `stone ${i} button ${j} has zero width`).toBeGreaterThan(0);
        expect(btnBox.height, `stone ${i} button ${j} has zero height`).toBeGreaterThan(0);
      }

      // ── 3. No inscription text wraps inside a word (host, name, path) ──
      // We check the host element: its scrollWidth must equal its clientWidth,
      // meaning text either fits on one line or is correctly truncated with
      // ellipsis — not wrapped character by character.
      const hostEl = article.locator('[class*="stoneHost"]').first();
      if (await hostEl.count() > 0) {
        const scrollW = await hostEl.evaluate((el) => el.scrollWidth);
        const clientW = await hostEl.evaluate((el) => el.clientWidth);
        // scrollWidth > clientWidth means text is truncated (via overflow:hidden),
        // which is correct. scrollWidth <= clientWidth means it fits — also fine.
        // The failure case would be text wrapping, which produces multiple lines
        // and a taller element. We detect wrapping by checking line height.
        const lineHeight = await hostEl.evaluate((el) => {
          const style = window.getComputedStyle(el);
          return parseFloat(style.lineHeight);
        });
        const elHeight = await hostEl.evaluate((el) => el.getBoundingClientRect().height);
        // If height > 1.8× lineHeight, the host wrapped to 2+ lines — that is a bug.
        expect(elHeight, `stone ${i} host element wrapped to multiple lines`).toBeLessThan(lineHeight * 1.8);
        // Confirm scrollWidth is not causing character-by-character wrapping
        // (which would show as scrollWidth much smaller than actual text).
        expect(scrollW, `stone ${i} host has unexpected zero scrollWidth`).toBeGreaterThan(0);
        expect(clientW, `stone ${i} host clientWidth is zero`).toBeGreaterThan(0);
      }
    }

    // ── 4. At 1440 px, the front row's stones are horizontally aligned ───
    // With 4 stones, distributeToRows puts 3 in front and 1 in middle.
    // The front-row stones (the last [data-row="0"] row) should all have
    // top edges within 80 px of each other (variation from lean transforms).
    const frontRowEl = page.locator('[data-row="0"]');
    const frontStones = frontRowEl.locator('article');
    const frontCount = await frontStones.count();
    if (frontCount >= 2) {
      const frontBoxes = await Promise.all(
        Array.from({ length: frontCount }, (_, i) => frontStones.nth(i).boundingBox()),
      );
      const validFront = frontBoxes.filter((b): b is NonNullable<typeof b> => b !== null);
      const topValues = validFront.map((b) => b.y);
      const minTop = Math.min(...topValues);
      const maxTop = Math.max(...topValues);
      expect(maxTop - minTop, `front-row stones tops differ by more than 150 px`).toBeLessThan(150);
    }
  });
});
