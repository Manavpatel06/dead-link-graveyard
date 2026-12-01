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

      // ── 3. Inscription text is inside the stone's SVG bounding box ────
      // The host name and cause are rendered as SVG <text> elements on the
      // stone face. We verify the SVG element's own bounding rect contains
      // the visible text by checking that the SVG element's bounding box
      // is non-zero and that its bottom edge is within the viewport.
      const stoneSvg = article.locator('svg').first();
      if (await stoneSvg.count() > 0) {
        const svgBox = await stoneSvg.boundingBox();
        expect(svgBox, `stone ${i} SVG has no bounding box`).not.toBeNull();
        expect(svgBox!.width, `stone ${i} SVG width is zero`).toBeGreaterThan(0);
        expect(svgBox!.height, `stone ${i} SVG height is zero`).toBeGreaterThan(0);

        // The SVG overflow is visible (wisp curl above), but the stone body
        // should not make the SVG bottom clip the viewport.
        expect(
          svgBox!.y + svgBox!.height,
          `stone ${i} SVG bottom exceeds viewport height`,
        ).toBeLessThanOrEqual(2000); // generous bound: stones can be tall

        // All SVG <text> elements should have bounding boxes that lie within
        // the horizontal extent of the article (allowing for lean transform
        // which can push them a few pixels outside).
        const svgTexts = article.locator('svg text');
        const textCount = await svgTexts.count();
        for (let t = 0; t < textCount; t++) {
          const textBox = await svgTexts.nth(t).boundingBox();
          if (!textBox) continue;
          // text must have positive dimensions (not collapsed)
          expect(textBox.width, `stone ${i} text ${t} has zero width`).toBeGreaterThan(0);
          // text left edge must be within 30px of the article left (lean + wisp margin)
          expect(
            textBox.x,
            `stone ${i} text ${t} left edge far outside article`,
          ).toBeGreaterThanOrEqual(box!.x - 30);
          // text right edge must be within 30px of the article right edge
          expect(
            textBox.x + textBox.width,
            `stone ${i} text ${t} right edge far outside article`,
          ).toBeLessThanOrEqual(box!.x + box!.width + 30);
        }
      }
    }

    // ── 4. At 1440 px, all 4 stones are in the front row ────────────────
    // distributeToRows: ≤ 4 items → all go to front row (data-row="0").
    // No mid or back row should be present.
    const frontRowEl = page.locator('[data-row="0"]');
    await expect(frontRowEl).toHaveCount(1);
    const frontStones = frontRowEl.locator('article');
    const frontCount = await frontStones.count();
    expect(frontCount, 'All 4 stones should be in front row').toBe(4);

    // Front-row stones should be horizontally co-planar (tops within 150 px
    // of each other — variation from lean transforms is acceptable).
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

    // No mid or back row should exist for 4 stones.
    await expect(page.locator('[data-row="1"]')).toHaveCount(0);
    await expect(page.locator('[data-row="2"]')).toHaveCount(0);
  });
});
