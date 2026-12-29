// A window that changes width with a screen open: a folding iPhone opened,
// turned, put beside another app and closed again. A question being sat stays
// as it was, and nothing is wider than the screen. The sizes are the iPhone
// Duo's own (its two displays at 3 pixels a point). Sample data only
// (src/lib/storeDemo.ts); every call to a server is answered here.
const fs = require('fs');
const { test, expect } = require('@playwright/test');

const SIZES = {
  closed: { width: 466, height: 678 },
  open: { width: 951, height: 669 },
  turned: { width: 669, height: 951 },
  beside: { width: 470, height: 669 },
};

// The clock's strip down one side: closed and open on the right, beside
// another app on either side; turned, the bar is along the top.
const STRIP = 84;
const EDGES = {
  closed: { top: 0, right: STRIP, bottom: 21, left: 0 },
  open: { top: 0, right: STRIP, bottom: 21, left: 0 },
  turned: { top: 30, right: 0, bottom: 21, left: 0 },
  beside: { top: 0, right: 0, bottom: 21, left: STRIP },
};

/** The window at one of the sizes, with the edges the phone keeps for itself. */
async function pose(page, size) {
  page.edges ||= await page.context().newCDPSession(page);
  await page.setViewportSize(SIZES[size]);
  await page.edges.send('Emulation.setSafeAreaInsetsOverride', { insets: EDGES[size] });
  await page.waitForTimeout(400);
}

/** Words and buttons under the clock (as measured on the simulator: 20 to 157 points down the strip). */
const underClock = (page, size) => page.evaluate(({ edges }) => {
  const box = edges.top ? { l: 0, r: innerWidth, t: 0, b: edges.top }
    : { l: edges.left ? 0 : innerWidth - edges.right, r: edges.left || innerWidth, t: 20, b: 157 };
  const found = [];
  for (const e of document.querySelectorAll('*')) {
    const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!words && !e.matches('[role=button], button, input, textarea')) continue;
    const r = e.getBoundingClientRect();
    const l = Math.max(r.left, box.l), rr = Math.min(r.right, box.r), t = Math.max(r.top, box.t), b = Math.min(r.bottom, box.b);
    if (rr - l < 2 || b - t < 2) continue;
    const on = document.elementFromPoint((l + rr) / 2, (t + b) / 2);
    if (on && (e.contains(on) || on.contains(e) && on.closest('[role=button]'))) found.push((e.getAttribute('aria-label') || e.textContent).slice(0, 60));
  }
  return found;
}, { edges: EDGES[size] });
const SHOTS = `${__dirname}/results-shots`;
const ALLOW = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

test.use({ viewport: SIZES.closed });
test.beforeAll(() => fs.mkdirSync(SHOTS, { recursive: true }));
test.beforeEach(async ({ context, page }) => {
  await context.route((url) => url.hostname !== '127.0.0.1', (route) => (route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: ALLOW })
    : route.fulfill({ status: 404, headers: ALLOW, contentType: 'application/json', body: '{"detail":"Not in this test"}' })));
  await page.goto('/e2e-signin?access=sample');
  await page.waitForTimeout(1500);
});

async function fold(page, name, check = async () => {}) {
  for (const size of ['open', 'turned', 'beside', 'closed']) {
    await pose(page, size);
    await check(size);
    expect(await underClock(page, size), `${name} ${size}: under the clock`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} ${size}: wider than the screen`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/width-${name}-${size}.png` });
  }
}

test('a question in the middle of a session stays, with its answer', async ({ page }) => {
  await page.goto('/store-demo?screen=question');
  await expect(page.getByText(/5-week-old boy/)).toBeVisible();
  await fold(page, 'explanation', () => expect(page.getByText(/Repeated vomiting of gastric contents/)).toHaveCount(1));
  await page.getByRole('button', { name: 'Next', exact: false }).last().click();
  await expect(page.getByText(/inconsolable crying/)).toBeVisible();
  await fold(page, 'question', () => expect(page.getByText(/inconsolable crying/)).toBeVisible());
  // The sample has no sitting to answer in; ruling an option out is kept the same way.
  await page.getByLabel('Rule out option C', { exact: true }).click();
  await fold(page, 'ruled-out', () => expect(page.getByLabel('Bring back option C', { exact: true })).toHaveCount(1));
  await page.getByLabel('Tools', { exact: true }).last().click();
  await expect(page.getByText('Lab values')).toBeVisible();
  await fold(page, 'sheet');
  await page.getByText('Lab values').click();
  await page.waitForTimeout(600);
  await fold(page, 'labs');
});

test('a finished session fits every size', async ({ page }) => {
  await page.goto('/store-demo?screen=session');
  await expect(page.getByText('Your performance')).toBeVisible();
  await fold(page, 'results');
});

test('home and study fit every size', async ({ page }) => {
  await page.goto('/store-demo?screen=home');
  await expect(page.getByText('Ready for you').filter({ visible: true }).first()).toBeVisible();
  await fold(page, 'home');
  await page.getByRole('tab', { name: 'Study' }).click();
  await expect(page.getByText('Your sessions').filter({ visible: true }).first()).toBeVisible();
  await fold(page, 'study');
});

test('an article stays on the paragraph being read', async ({ context, page }) => {
  const paragraph = (n) => `Paragraph ${n} starts here. ` + 'Words that fill the line and wrap where the window ends, so its height follows the width. '.repeat(4);
  const article = { id: 1, slug: 'sample', title: 'Sample article', summary: 'A sample.', content: '', category_breadcrumbs: [], figure_dims: {}, read: false,
    sections: [1, 2, 3, 4].map((s) => ({ id: `s${s}`, title: `Section ${s}`, variant: 'long', parent_id: null,
      content: Array.from({ length: 12 }, (_, i) => paragraph((s - 1) * 12 + i + 1)).join('\n\n') })) };
  await context.route(/\/api\/v1\/articles\/1(\?|$)/, (route) => route.fulfill({ status: 200, headers: ALLOW, contentType: 'application/json', body: JSON.stringify(article) }));
  await page.goto('/article/1');
  await expect(page.getByText('Sample article').last()).toBeVisible();
  const top = () => page.evaluate(() => {
    const seen = [...document.querySelectorAll('div, span')].filter((e) => /^Paragraph \d+ starts here/.test(e.textContent) && e.children.length === 0)
      .map((e) => ({ n: Number(e.textContent.match(/\d+/)[0]), r: e.getBoundingClientRect() })).filter((x) => x.r.bottom > 58).sort((a, b) => a.r.top - b.r.top);
    return seen[0]?.n ?? 0;
  });
  await pose(page, 'closed');
  await page.mouse.move(230, 400);
  for (let i = 0; i < 40 && (await top()) < 20; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(120); }
  await page.waitForTimeout(600);
  const reading = await top();
  expect(reading).toBeGreaterThanOrEqual(20);
  await fold(page, 'article', async () => {
    await expect.poll(async () => Math.abs((await top()) - reading), { timeout: 8000 }).toBe(0);
    await page.waitForTimeout(500); // and stays there
    expect(await top()).toBe(reading);
  });
});
