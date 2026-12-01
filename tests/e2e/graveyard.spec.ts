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
