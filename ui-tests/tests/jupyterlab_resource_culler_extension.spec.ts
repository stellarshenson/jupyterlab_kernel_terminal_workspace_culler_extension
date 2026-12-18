import { expect, test } from '@jupyterlab/galata';

const PLUGIN_ID = '@stellarshenson/jupyterlab-resource-culler-extension:plugin';
const STATUS_URL = '/jupyterlab-resource-culler-extension/status';
// ServerConnection sends cache: 'no-store', appending a cache-buster query.
const CULL_RESULT_URL = '**/jupyterlab-resource-culler-extension/cull-result*';

const LONG_ASCII_PROCESS =
  'python -m http.server 8000 --directory /srv/data/export';
const LONG_RELATIVE_CWD =
  'notes/2026/December/weekly-review/attachments-archive';
const SPECIAL_PROCESS =
  'ls <b>x</b>*s* _u_&\n\t\u001b--almost-all --human-readable /srv/data';
const WIDE_UPPERCASE_CWD =
  '/WORKSPACE/PROJECTS/REPORTS/2026/DECEMBER/東京/EXPORT-東京';
const TOAST_TITLES = [
  'Terminal 1 culled after 2 hours idle',
  'Terminal 2 culled after 30 min idle'
];

const CULL_RESULT = {
  kernels_culled: [],
  terminals_culled: ['1', '2'],
  workspaces_culled: [],
  terminal_details: [
    {
      name: '1',
      idle_minutes: 120,
      process: LONG_ASCII_PROCESS,
      cwd: LONG_RELATIVE_CWD
    },
    {
      name: '2',
      idle_minutes: 30,
      process: SPECIAL_PROCESS,
      cwd: WIDE_UPPERCASE_CWD
    }
  ]
};

test.describe('activation', () => {
  /**
   * Don't load JupyterLab webpage before running the tests.
   * This is required to ensure we capture all log messages.
   */
  test.use({ autoGoto: false });

  test('should emit an activation console message', async ({ page }) => {
    const logs: string[] = [];

    page.on('console', message => {
      logs.push(message.text());
    });

    await page.goto();

    expect(
      logs.filter(
        s =>
          s ===
          'JupyterLab extension @stellarshenson/jupyterlab-resource-culler-extension is activated!'
      )
    ).toHaveLength(1);
  });
});

test('settings editor shows the idle limits with their defaults', async ({
  page
}) => {
  await page.evaluate(async () => {
    await window.jupyterapp.commands.execute('settingeditor:open', {
      query: 'Resource Culler'
    });
  });

  // the settings form titles each field with a heading, not a <label>
  const field = (title: string) =>
    page
      .getByRole('heading', { name: title, exact: true })
      .locator('xpath=following::input[1]');

  await expect(field('Terminal Maximum Idle (minutes)')).toHaveValue('10080');
  await expect(field('Terminal Idle Timeout (minutes)')).toHaveValue('60');
  await expect(field('Workspace Idle Timeout (minutes)')).toHaveValue('10080');
});

test('a changed terminal maximum idle reaches the server', async ({ page }) => {
  await page.evaluate(async id => {
    const registry = await window.galata.getPlugin(
      '@jupyterlab/apputils-extension:settings'
    );
    await registry.set(id, 'terminalCullMaxIdleTimeout', 1440);
  }, PLUGIN_ID);

  await expect
    .poll(async () => {
      const response = await page.request.get(STATUS_URL);
      return (await response.json()).settings.terminalCullMaxIdleTimeout;
    })
    .toBe(1440);

  await page.evaluate(async id => {
    const registry = await window.galata.getPlugin(
      '@jupyterlab/apputils-extension:settings'
    );
    await registry.remove(id, 'terminalCullMaxIdleTimeout');
  }, PLUGIN_ID);
});

test('terminal cull toasts fit their detail lines through the notifications renderer', async ({
  page
}) => {
  test.setTimeout(180_000);

  await page.route(CULL_RESULT_URL, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(CULL_RESULT)
    })
  );

  await page.evaluate(async id => {
    const registry = await window.galata.getPlugin(
      '@jupyterlab/apputils-extension:settings'
    );
    await registry.set(id, 'cullCheckInterval', 1);
  }, PLUGIN_ID);

  const snapshots = await page.evaluate(async expectedTitles => {
    const renderedToasts = () => {
      const toasts = [];
      for (const toast of Array.from(
        document.querySelectorAll('.Toastify__toast')
      )) {
        const message = toast.querySelector('.jp-toast-message');
        if (!message || !message.hasAttribute('data-jp-notif-rendered')) {
          continue;
        }
        const p = message.querySelector('p');
        if (p) {
          toasts.push({ toast, p });
        }
      }
      return toasts;
    };
    const titleOf = p => {
      const text = Array.from(p.childNodes).find(
        node =>
          node.nodeType === Node.TEXT_NODE &&
          (node.textContent ?? '').trim().length > 0
      );
      return (text?.textContent ?? '').trim();
    };
    const seenTitles = () => renderedToasts().map(({ p }) => titleOf(p));

    const deadline = Date.now() + 115_000;
    while (!expectedTitles.every(title => seenTitles().includes(title))) {
      if (Date.now() > deadline) {
        throw new Error(
          `Terminal cull toasts did not render; saw titles ${JSON.stringify(
            seenTitles()
          )}`
        );
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    const rectsFor = (node, source) => {
      if (!node) {
        return [];
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      return Array.from(range.getClientRects()).map(rect => ({
        source,
        top: rect.top,
        height: rect.height
      }));
    };
    const textNodesIn = node => {
      if (!node) {
        return [];
      }
      const nodes = [];
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          nodes.push(child);
        } else {
          nodes.push(...textNodesIn(child));
        }
      }
      return nodes;
    };
    const toasts = renderedToasts();
    return expectedTitles.map(title => {
      const found = toasts.find(({ p }) => titleOf(p) === title);
      if (!found) {
        throw new Error(`Toast for "${title}" is not rendered`);
      }
      const { toast, p } = found;
      const directTextNodes = Array.from(p.childNodes).filter(
        node => node.nodeType === Node.TEXT_NODE
      );
      const labelNode = directTextNodes.find(node =>
        (node.textContent ?? '').startsWith('Process: ')
      );
      const strong = p.querySelector('strong');
      const span = p.querySelector('span');
      const processRects = [
        ...rectsFor(labelNode, 'label'),
        ...textNodesIn(strong).flatMap(node => rectsFor(node, 'strong'))
      ];
      const pathRects = textNodesIn(span).flatMap(node =>
        rectsFor(node, 'path')
      );

      // Counts what the notifications renderer keeps under its 140-character
      // walk: text-node characters plus one per <br>, whitespace-only nodes
      // skipped.
      let left = 140;
      let visibleChars = 0;
      let rendererCut = false;
      const walk = node => {
        for (const child of Array.from(node.childNodes)) {
          if (rendererCut) {
            return;
          }
          if (child.nodeType === Node.TEXT_NODE) {
            const value = child.nodeValue ?? '';
            if (value.trim().length === 0) {
              continue;
            }
            const count = Array.from(value).length;
            if (count > left) {
              visibleChars += left + 1;
              left = 0;
              rendererCut = true;
              return;
            }
            left -= count;
            visibleChars += count;
            continue;
          }
          if (child.nodeName === 'BR') {
            if (left > 0) {
              left -= 1;
              visibleChars += 1;
            } else {
              visibleChars += 1;
              rendererCut = true;
              return;
            }
            continue;
          }
          walk(child);
          if (rendererCut) {
            return;
          }
        }
      };
      walk(p);

      const toastFontSize = parseFloat(getComputedStyle(toast).fontSize);
      const spanFontSize = span
        ? parseFloat(getComputedStyle(span).fontSize)
        : 0;
      return {
        title: titleOf(p),
        directTexts: directTextNodes
          .map(node => node.textContent ?? '')
          .filter(text => text.length > 0),
        childTags: Array.from(p.querySelectorAll('*')).map(el => el.tagName),
        strongText: strong ? (strong.textContent ?? '') : '',
        spanText: span ? (span.textContent ?? '') : '',
        spanStyle: span ? span.getAttribute('style') : null,
        pathFontRatio: toastFontSize > 0 ? spanFontSize / toastFontSize : 0,
        processRects,
        pathRects,
        visibleChars,
        rendererCut
      };
    });
  }, TOAST_TITLES);

  await page.evaluate(async id => {
    const registry = await window.galata.getPlugin(
      '@jupyterlab/apputils-extension:settings'
    );
    await registry.remove(id, 'cullCheckInterval');
  }, PLUGIN_ID);

  const expectOneLine = rects => {
    expect(rects.length).toBeGreaterThan(0);
    const tops = rects.map(rect => rect.top);
    const heights = rects.map(rect => rect.height);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(3);
    expect(Math.min(...heights)).toBeGreaterThan(0);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(5);
  };
  const expectToastFrame = (snapshot, title) => {
    expect(snapshot.title).toBe(title);
    expect(snapshot.directTexts).toEqual([title, 'Process: ']);
    expect(snapshot.childTags).toEqual(['BR', 'STRONG', 'BR', 'SPAN']);
    expect(snapshot.spanStyle).toMatch(/^font-size:\s*0\.85em$/i);
    expect(Math.abs(snapshot.pathFontRatio - 0.85)).toBeLessThan(0.02);
    expect(snapshot.visibleChars).toBeLessThanOrEqual(140);
    expect(snapshot.rendererCut).toBe(false);
    expectOneLine(snapshot.processRects);
    expectOneLine(snapshot.pathRects);
  };

  expect(snapshots).toHaveLength(2);
  const [first, second] = snapshots;
  expectToastFrame(first, TOAST_TITLES[0]);
  expectToastFrame(second, TOAST_TITLES[1]);

  expect(first.strongText.startsWith('python -m http')).toBe(true);
  expect(first.strongText.endsWith('…')).toBe(true);
  expect(first.strongText.length).toBeLessThan(LONG_ASCII_PROCESS.length);
  expect(first.spanText.startsWith('…')).toBe(true);
  expect(first.spanText.endsWith('attachments-archive')).toBe(true);
  expect(first.spanText.endsWith('…')).toBe(false);
  expect(first.spanText.length).toBeLessThan(LONG_RELATIVE_CWD.length);

  expect(second.strongText.startsWith('ls <b>x</b>*s* _u_&')).toBe(true);
  expect(second.strongText.endsWith('…')).toBe(true);
  expect(second.strongText).not.toMatch(/[\u0000-\u001f]/);
  expect(second.strongText.length).toBeLessThan(SPECIAL_PROCESS.length);
  expect(second.spanText.startsWith('…')).toBe(true);
  expect(second.spanText.endsWith('EXPORT-東京')).toBe(true);
  expect(second.spanText.endsWith('…')).toBe(false);
  expect(second.spanText.length).toBeLessThan(WIDE_UPPERCASE_CWD.length);
});
