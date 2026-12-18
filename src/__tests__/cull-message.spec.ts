import {
  fallbackToastMetrics,
  terminalCullMessage,
  terminalCullMessages
} from '../messages';
import type { ToastMetrics, ToastTextStyle } from '../messages';

const ELLIPSIS = '…';

/** Deterministic text widths: ASCII 7px, wide twice that, bold and path scaled. */
function seamMetrics(lineWidth: number): ToastMetrics {
  return {
    lineWidth,
    measureText(text, style) {
      const charWidth = (ch: string, weight: ToastTextStyle): number => {
        const ascii = weight === 'bold' ? 9 : weight === 'path' ? 6 : 7;
        return (ch.codePointAt(0) ?? 0) > 0x7f ? ascii * 2 : ascii;
      };
      return Array.from(text).reduce(
        (sum, ch) => sum + charWidth(ch, style),
        0
      );
    }
  };
}

/** Renders the Markdown + span HTML subset into the text a reader sees. */
function renderedText(message: string): string {
  return message
    .replace(/<span[^>]*>/g, '')
    .replace(/<\/span>/g, '')
    .replace(/\*\*/g, '')
    .replace(/\\([\\`*_\[\]()~|.:@])/g, '$1')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function visibleChars(message: string): number {
  return Array.from(renderedText(message)).length;
}

function visibleLines(message: string): string[] {
  return message.split('\n').map(renderedText);
}

describe('terminalCullMessage', () => {
  it('lays out title, bold Process line and unlabelled small span path line', () => {
    expect(
      terminalCullMessage('4', 60, 'claude --resume', 'private/x')
    ).toEqual(
      'Terminal 4 culled after 60 min idle\n' +
        'Process: **claude --resume**\n' +
        '<span style="font-size: 0.85em">private/x</span>'
    );
  });

  it('shows a command with its arguments in full when it fits', () => {
    expect(
      terminalCullMessage(
        '3',
        61.2,
        'tail -f /dev/null',
        'private/ai-assistants/rizz-assistant'
      )
    ).toEqual(
      'Terminal 3 culled after 61 min idle\n' +
        'Process: **tail -f /dev/null**\n' +
        '<span style="font-size: 0.85em">private/ai-assistants/rizz-assistant</span>'
    );
  });

  it('truncates a long command line from the right to the measured width', () => {
    const metrics = seamMetrics(300);
    const process = 'python -m pip install --upgrade jupyterlab';
    const message = terminalCullMessage('3', 61.2, process, null, metrics);
    const lines = message.split('\n');
    const visible = visibleLines(message);
    const prefix = Array.from(process).slice(0, 24).join('');
    const nextPrefix = Array.from(process).slice(0, 25).join('');

    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe(`Process: **${prefix}${ELLIPSIS}**`);
    expect(visible[1]).toBe(`Process: ${prefix}${ELLIPSIS}`);
    expect(visible[1].endsWith(ELLIPSIS)).toBe(true);
    expect(visible[1]).not.toContain('\n');
    expect(
      metrics.measureText('Process: ', 'normal') +
        metrics.measureText(`${prefix}${ELLIPSIS}`, 'bold')
    ).toBeLessThanOrEqual(300);
    expect(
      metrics.measureText('Process: ', 'normal') +
        metrics.measureText(`${nextPrefix}${ELLIPSIS}`, 'bold')
    ).toBeGreaterThan(300);
  });

  it('truncates a long relative path from the left to the measured width, keeping the leaf', () => {
    const metrics = seamMetrics(300);
    const cwd = `private/${'a'.repeat(60)}/leaf`;
    const message = terminalCullMessage('3', 61.2, 'claude', cwd, metrics);
    const lines = message.split('\n');
    const visible = visibleLines(message);
    const suffix = Array.from(cwd).slice(-48).join('');
    const expectedShown = `${ELLIPSIS}${suffix}`;

    expect(lines).toHaveLength(3);
    expect(lines[2].startsWith('<span style="font-size: 0.85em">')).toBe(true);
    expect(lines[2].endsWith('</span>')).toBe(true);
    expect(lines[2]).not.toContain('Path:');
    expect(visible[2]).toBe(expectedShown);
    expect(visible[2].startsWith(ELLIPSIS)).toBe(true);
    expect(visible[2].endsWith('/leaf')).toBe(true);
    expect(metrics.measureText(expectedShown, 'path')).toBe(300);
    expect(
      metrics.measureText(
        `${ELLIPSIS}${Array.from(cwd).slice(-49).join('')}`,
        'path'
      )
    ).toBeGreaterThan(300);
  });

  it('truncates a long absolute path from the left to the measured width, keeping the leaf', () => {
    const metrics = seamMetrics(300);
    const cwd = `/home/lab/${'b'.repeat(60)}/project`;
    const message = terminalCullMessage('3', 61.2, 'claude', cwd, metrics);
    const lines = message.split('\n');
    const visible = visibleLines(message);
    const expectedShown = `${ELLIPSIS}${Array.from(cwd).slice(-48).join('')}`;

    expect(lines).toHaveLength(3);
    expect(lines[2]).not.toContain('Path:');
    expect(visible[2]).toBe(expectedShown);
    expect(visible[2].startsWith(ELLIPSIS)).toBe(true);
    expect(visible[2].endsWith('/project')).toBe(true);
    expect(metrics.measureText(expectedShown, 'path')).toBe(300);
    expect(
      metrics.measureText(
        `${ELLIPSIS}${Array.from(cwd).slice(-49).join('')}`,
        'path'
      )
    ).toBeGreaterThan(300);
  });

  it('shows a short path unchanged and without a label', () => {
    const message = terminalCullMessage('3', 60, 'sleep 600', '/tmp');
    const lines = message.split('\n');

    expect(lines[2]).toBe('<span style="font-size: 0.85em">/tmp</span>');
    expect(visibleLines(message)[2]).toBe('/tmp');
  });

  it('shows the title alone when there is no process', () => {
    expect(terminalCullMessage('3', 61.2, null, 'private/x')).toBe(
      'Terminal 3 culled after 61 min idle'
    );
    expect(terminalCullMessage('3', 61.2, undefined, 'private/x')).toBe(
      'Terminal 3 culled after 61 min idle'
    );
    expect(terminalCullMessage('3', 61.2, '', 'private/x')).toBe(
      'Terminal 3 culled after 61 min idle'
    );
  });

  it('shows only the Process line when the cwd is missing or empty', () => {
    expect(terminalCullMessage('3', 61.2, 'claude --resume', null)).toEqual(
      'Terminal 3 culled after 61 min idle\n' + 'Process: **claude --resume**'
    );
    expect(terminalCullMessage('3', 61.2, 'claude --resume', '')).toEqual(
      'Terminal 3 culled after 61 min idle\n' + 'Process: **claude --resume**'
    );
  });

  it('formats idle units as minutes, hours and days', () => {
    expect(terminalCullMessage('3', 60, null, null)).toBe(
      'Terminal 3 culled after 60 min idle'
    );
    expect(terminalCullMessage('3', 120, null, null)).toBe(
      'Terminal 3 culled after 2 hours idle'
    );
    expect(terminalCullMessage('3', 1440, null, null)).toBe(
      'Terminal 3 culled after 1 day idle'
    );
    expect(terminalCullMessage('3', 10080, null, null)).toBe(
      'Terminal 3 culled after 7 days idle'
    );
  });

  it('escapes Markdown and HTML in the process and cwd so they render literally', () => {
    const process = 'a\\b<c>&d`e*f_g[h](i)';
    const cwd = 'private/a&b/<img/src=x>_*[y]';
    const message = terminalCullMessage('3', 60, process, cwd);
    const lines = message.split('\n');

    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(
      'Process: **a\\\\b&lt;c&gt;&amp;d\\`e\\*f\\_g\\[h\\]\\(i\\)**'
    );
    expect(lines[1]).not.toContain('<');
    expect(lines[2]).toBe(
      '<span style="font-size: 0.85em">' +
        'private/a&amp;b/&lt;img/src=x&gt;\\_\\*\\[y\\]</span>'
    );
    expect(lines[2]).not.toContain('<img');
    expect(lines[2]).toContain('&lt;img');
    expect(visibleLines(message)[1]).toBe(`Process: ${process}`);
    expect(visibleLines(message)[2]).toBe(cwd);
  });

  it('escapes URL-like tokens so GFM does not autolink them or change visible text', () => {
    const metrics = seamMetrics(320);
    const process = 'curl https://x.io/a_b_c_d_e';
    const cwd = '/home/lab/projects/www.example.com/a_b';
    const message = terminalCullMessage('3', 60, process, cwd, metrics);
    const lines = message.split('\n');
    const visible = visibleLines(message);

    expect(lines[1]).toBe(
      'Process: **curl https\\://x\\.io/a\\_b\\_c\\_d\\_e**'
    );
    expect(lines[2]).toBe(
      '<span style="font-size: 0.85em">' +
        '/home/lab/projects/www\\.example\\.com/a\\_b</span>'
    );
    expect(visible[1]).toBe(`Process: ${process}`);
    expect(Array.from(visible[1]).length).toBe(36);
    expect(visible[2]).toBe(cwd);

    const mail = terminalCullMessage(
      '3',
      60,
      'ssh user@host.example.com',
      null,
      metrics
    );
    expect(mail.split('\n')[1]).toBe(
      'Process: **ssh user\\@host\\.example\\.com**'
    );
    expect(visibleLines(mail)[1]).toBe('Process: ssh user@host.example.com');
  });

  it('replaces C0 control characters with spaces so no line can break', () => {
    const process = 'sleep\t600\n--foo\r';
    const cwd = 'private/a\tb\nc';
    const message = terminalCullMessage('3', 60, process, cwd);

    expect(message.split('\n')).toHaveLength(3);
    expect(visibleLines(message)[1]).toBe('Process: sleep 600 --foo ');
    expect(visibleLines(message)[2]).toBe('private/a b c');

    for (let code = 0; code < 32; code++) {
      const ch = String.fromCharCode(code);
      const msg = terminalCullMessage('3', 60, `a${ch}b`, null);
      expect(msg.split('\n')).toHaveLength(2);
      expect(visibleLines(msg)[1]).toBe('Process: a b');
    }
  });

  it('keeps the Process line bold when the command line starts or ends with space', () => {
    const message = terminalCullMessage('3', 60, '  cmd\t', null);
    const lines = message.split('\n');

    expect(lines[1]).toBe('Process: **&#32;&#32;cmd&#32;**');
    expect(visibleLines(message)[1]).toBe('Process:   cmd ');
  });

  it('entity-escapes Unicode whitespace at the bold edges so emphasis still opens and closes', () => {
    const cases: Array<[string, string]> = [
      ['foo\u00a0', 'foo&#160;'],
      ['\u00a0foo', '&#160;foo'],
      ['\u3000cmd', '&#12288;cmd'],
      ['cmd\u2028', 'cmd&#8232;'],
      ['\u1680both\u202f', '&#5760;both&#8239;']
    ];
    for (const [process, encoded] of cases) {
      const message = terminalCullMessage('3', 60, process, null);
      const lines = message.split('\n');

      expect(lines[1]).toBe(`Process: **${encoded}**`);
      expect(visibleLines(message)[1]).toBe(`Process: ${process}`);
    }
  });

  it('counts visible characters, not escapes, when measuring the line widths', () => {
    const process = 'a<b&c>d*e_f';
    const message = terminalCullMessage('3', 60, process, null);
    const visible = visibleLines(message);

    expect(visible[1]).toBe(`Process: ${process}`);
    expect(Array.from(visible[1]).length).toBe(
      'Process: '.length + process.length
    );
  });

  it('fits wide glyphs into fewer code points than narrow ones at the same width', () => {
    const metrics = seamMetrics(300);
    const wide = '漢'.repeat(30);
    const narrow = 'a'.repeat(30);
    const wideMessage = terminalCullMessage('3', 60, wide, wide, metrics);
    const narrowMessage = terminalCullMessage('3', 60, narrow, null, metrics);
    const wideVisible = visibleLines(wideMessage);
    const narrowVisible = visibleLines(narrowMessage);

    expect(wideVisible[1]).toBe(`Process: ${'漢'.repeat(12)}${ELLIPSIS}`);
    expect(wideVisible[2]).toBe(`${ELLIPSIS}${'漢'.repeat(24)}`);
    expect(narrowVisible[1]).toBe(`Process: ${'a'.repeat(24)}${ELLIPSIS}`);
    expect(Array.from(wideVisible[1]).length).toBeLessThan(
      Array.from(narrowVisible[1]).length
    );
    expect(metrics.measureText(wideVisible[2], 'path')).toBe(300);
    expect(
      metrics.measureText(`${ELLIPSIS}${'漢'.repeat(25)}`, 'path')
    ).toBeGreaterThan(300);
  });

  it('does not split surrogate pairs when truncating', () => {
    const metrics = seamMetrics(300);
    const emoji = '😀';
    const message = terminalCullMessage(
      '3',
      60,
      emoji.repeat(40),
      emoji.repeat(60),
      metrics
    );
    const visible = visibleLines(message);

    expect(visible[1]).toBe(`Process: ${emoji.repeat(12)}${ELLIPSIS}`);
    expect(visible[2]).toBe(`${ELLIPSIS}${emoji.repeat(24)}`);
    expect(Array.from(visible[1]).length).toBe(9 + 13);
    expect(Array.from(visible[2]).length).toBe(25);
    expect(
      metrics.measureText('Process: ', 'normal') +
        metrics.measureText(visible[1].slice('Process: '.length), 'bold')
    ).toBe(297);
  });

  it('keeps the message at 140 visible chars, shrinking the path before the process', () => {
    const metrics = seamMetrics(300);
    const name = 'x'.repeat(46); // 80 visible chars in the title
    const process = 'p'.repeat(40);
    const cwd = 'd'.repeat(60);
    const message = terminalCullMessage(name, 60, process, cwd, metrics);
    const visible = visibleLines(message);

    expect(visible[0]).toBe(`Terminal ${name} culled after 60 min idle`);
    expect(visibleChars(message)).toBe(140);
    expect(Array.from(visible[0]).length).toBe(80);
    expect(visible[1]).toBe(`Process: ${'p'.repeat(24)}${ELLIPSIS}`);
    expect(visible[2]).toBe(`${ELLIPSIS}${'d'.repeat(23)}`);
    expect(Array.from(visible[2]).length).toBe(24);
    expect(message.split('\n')).toHaveLength(3);
  });

  it('keeps URL-like content at 140 visible chars after GFM rendering', () => {
    const metrics = seamMetrics(320);
    const name = 'x'.repeat(46); // 80 visible chars in the title
    const process = 'curl https://x.io/a_b_c_d_e';
    const cwd = 'www.test.org/a_b_c_d_ef';
    const message = terminalCullMessage(name, 60, process, cwd, metrics);
    const lines = message.split('\n');
    const visible = visibleLines(message);

    expect(visibleChars(message)).toBe(140);
    expect(visible[1]).toBe(`Process: ${process}`);
    expect(visible[2]).toBe(`${ELLIPSIS}w.test.org/a_b_c_d_ef`);
    expect(lines[1]).toBe(
      'Process: **curl https\\://x\\.io/a\\_b\\_c\\_d\\_e**'
    );
    expect(lines[2]).toBe(
      `<span style="font-size: 0.85em">${ELLIPSIS}w\\.test\\.org/a\\_b\\_c\\_d\\_ef</span>`
    );
  });

  it('shrinks the process after the path when the title leaves less room', () => {
    const metrics = seamMetrics(300);
    const name = 'x'.repeat(76); // 110 visible chars in the title
    const process = 'p'.repeat(40);
    const cwd = 'd'.repeat(60);
    const message = terminalCullMessage(name, 60, process, cwd, metrics);
    const visible = visibleLines(message);

    expect(Array.from(visible[0]).length).toBe(110);
    expect(visibleChars(message)).toBe(140);
    expect(visible[2]).toBe(ELLIPSIS);
    expect(visible[1]).toBe(`Process: ${'p'.repeat(17)}${ELLIPSIS}`);
  });

  it('keeps the width fit when the 140 cap shortens a line further', () => {
    const tight: ToastMetrics = {
      lineWidth: 50,
      measureText(text, style) {
        if (style === 'normal') {
          return 0;
        }
        return Array.from(text).reduce((sum, ch) => {
          if (ch === ELLIPSIS) {
            return sum + 15;
          }
          return sum + (style === 'bold' ? 3 : 1);
        }, 0);
      }
    };
    const name = 'x'.repeat(79); // 113 visible chars in the title
    const message = terminalCullMessage(
      name,
      60,
      'a'.repeat(16),
      'd'.repeat(40),
      tight
    );
    const visible = visibleLines(message);

    expect(Array.from(visible[0]).length).toBe(113);
    expect(visible[1]).toBe(`Process: ${'a'.repeat(11)}${ELLIPSIS}`);
    expect(visible[2]).toBe(ELLIPSIS);
    expect(
      tight.measureText(visible[1].slice('Process: '.length), 'bold')
    ).toBe(48);
    expect(visibleChars(message)).toBeLessThanOrEqual(140);
  });

  it('keeps the message within 140 visible chars even for an extreme title', () => {
    const metrics = seamMetrics(300);
    const name = 'n'.repeat(200);

    expect(
      visibleChars(terminalCullMessage(name, 60, null, null))
    ).toBeLessThanOrEqual(140);
    const withDetail = terminalCullMessage(
      name,
      60,
      'p'.repeat(40),
      'd'.repeat(60),
      metrics
    );
    expect(visibleChars(withDetail)).toBeLessThanOrEqual(140);
    expect(withDetail.split('\n')).toHaveLength(3);
  });

  it('falls back to a conservative em estimate without toast CSS', () => {
    const message = terminalCullMessage(
      '3',
      60,
      'a'.repeat(200),
      'b'.repeat(200)
    );
    const visible = visibleLines(message);

    expect(visible[1]).toBe(`Process: ${'a'.repeat(15)}${ELLIPSIS}`);
    expect(visible[2]).toBe(`${ELLIPSIS}${'b'.repeat(28)}`);
    expect(Array.from(visible[1]).length).toBeLessThan(37);
    expect(Array.from(visible[2]).length).toBeLessThan(48);
  });

  it('keeps an ellipsis when it replaces a glyph wider than the ellipsis', () => {
    const metrics: ToastMetrics = {
      lineWidth: 247,
      measureText(text, style) {
        if (style === 'normal') {
          return 57.827;
        }
        return Array.from(text).reduce(
          (sum, ch) => sum + (ch === ELLIPSIS ? 13 : ch === 'W' ? 14.34 : 8.77),
          0
        );
      }
    };
    const process = `${'a'.repeat(20)}W`;
    const message = terminalCullMessage('3', 60, process, null, metrics);
    const visible = visibleLines(message);

    expect(visible[1]).toBe(`Process: ${'a'.repeat(20)}${ELLIPSIS}`);
    expect(
      metrics.measureText('Process: ', 'normal') +
        metrics.measureText(visible[1].slice('Process: '.length), 'bold')
    ).toBeLessThanOrEqual(metrics.lineWidth);
    expect(
      metrics.measureText('Process: ', 'normal') +
        metrics.measureText(process, 'bold')
    ).toBeGreaterThan(metrics.lineWidth);
  });

  it('truncates both sides on the CJK/ASCII ellipsis seam without overflow', () => {
    const metrics: ToastMetrics = {
      lineWidth: 100,
      measureText(text, style) {
        if (style === 'normal') {
          return 0;
        }
        return Array.from(text).reduce((sum, ch) => {
          if (ch === ELLIPSIS) {
            return sum + 20;
          }
          return sum + ((ch.codePointAt(0) ?? 0) > 0x7f ? 30 : 8);
        }, 0);
      }
    };
    const process = `${'a'.repeat(9)}漢`;
    const cwd = `漢${'a'.repeat(9)}`;
    const message = terminalCullMessage('3', 60, process, cwd, metrics);
    const visible = visibleLines(message);

    expect(metrics.measureText(process, 'bold')).toBeGreaterThan(
      metrics.lineWidth
    );
    expect(metrics.measureText(cwd, 'path')).toBeGreaterThan(metrics.lineWidth);
    expect(visible[1]).toBe(`Process: ${'a'.repeat(9)}${ELLIPSIS}`);
    expect(visible[2]).toBe(`${ELLIPSIS}${'a'.repeat(9)}`);
    expect(
      metrics.measureText(visible[1].slice('Process: '.length), 'bold')
    ).toBeLessThanOrEqual(metrics.lineWidth);
    expect(metrics.measureText(visible[2], 'path')).toBeLessThanOrEqual(
      metrics.lineWidth
    );
  });

  it('truncates wide W runs under the fallback within its line width', () => {
    const fallback = fallbackToastMetrics();
    const wide = 'W'.repeat(200);
    const message = terminalCullMessage('3', 60, wide, wide);
    const visible = visibleLines(message);
    const command = visible[1].slice('Process: '.length);

    expect(fallback.measureText('W', 'bold')).toBeGreaterThan(1.103 * 13);
    expect(fallback.measureText('😀', 'bold')).toBeGreaterThan(1.245 * 13);
    expect(visible[1]).toBe(`Process: ${'W'.repeat(10)}${ELLIPSIS}`);
    expect(visible[2]).toBe(`${ELLIPSIS}${'W'.repeat(18)}`);
    expect(
      fallback.measureText('Process: ', 'normal') +
        fallback.measureText(command, 'bold')
    ).toBeLessThanOrEqual(fallback.lineWidth);
    expect(fallback.measureText(visible[2], 'path')).toBeLessThanOrEqual(
      fallback.lineWidth
    );
    expect(
      visibleLines(terminalCullMessage('3', 60, 'W'.repeat(20), null))[1]
    ).toBe(`Process: ${'W'.repeat(10)}${ELLIPSIS}`);
  });
});

describe('terminalCullMessages', () => {
  it('returns no messages for no details', async () => {
    expect(await terminalCullMessages([])).toEqual([]);
  });

  it('formats one detail with the full layout', async () => {
    expect(
      await terminalCullMessages([
        {
          name: '3',
          idle_minutes: 61.2,
          process: 'claude --resume',
          cwd: '/ws'
        }
      ])
    ).toEqual([
      'Terminal 3 culled after 61 min idle\n' +
        'Process: **claude --resume**\n' +
        '<span style="font-size: 0.85em">/ws</span>'
    ]);
  });

  it('returns one message per detail up to three, with no remainder', async () => {
    const messages = await terminalCullMessages([
      { name: '1', idle_minutes: 60 },
      { name: '2', idle_minutes: 70 },
      { name: '3', idle_minutes: 80 }
    ]);
    expect(messages).toEqual([
      'Terminal 1 culled after 60 min idle',
      'Terminal 2 culled after 70 min idle',
      'Terminal 3 culled after 80 min idle'
    ]);
  });

  it('caps at three messages and appends the remainder line', async () => {
    const messages = await terminalCullMessages(
      ['1', '2', '3', '4', '5'].map(name => ({ name, idle_minutes: 60 }))
    );
    expect(messages).toHaveLength(4);
    expect(messages[3]).toEqual(
      '2 more terminals culled - see the server log for details'
    );
  });

  it('loads the toast fonts for the detail text before fitting', async () => {
    let fontsLoaded = false;
    const load = jest.fn((_font: string, _text: string) =>
      Promise.resolve().then(() => {
        fontsLoaded = true;
        return [];
      })
    );
    const originalFonts = (document as Document & { fonts?: unknown }).fonts;
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load }
    });
    const cssVars: Record<string, string> = {
      '--toastify-toast-width': '25em',
      '--jp-ui-font-size1': '13px',
      '--jp-ui-font-family': '"Test Sans"'
    };
    const styleSpy = jest.spyOn(window, 'getComputedStyle').mockImplementation(
      (element: Element) =>
        ({
          getPropertyValue: (name: string) => cssVars[name] ?? '',
          position: element.classList.contains('Toastify__toast-container')
            ? 'fixed'
            : 'static'
        }) as unknown as CSSStyleDeclaration
    );
    const rectSpy = jest
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        width: 200,
        height: 0,
        top: 0,
        left: 0,
        right: 200,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({})
      } as DOMRect);
    const contextSpy = jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(
        () =>
          ({
            font: '',
            measureText: (text: string) => ({
              width: text.length * (fontsLoaded ? 10 : 5)
            })
          }) as unknown as CanvasRenderingContext2D
      );
    try {
      const cwd = 'a'.repeat(100);
      const messages = await terminalCullMessages([
        { name: '1', idle_minutes: 60, process: 'x', cwd }
      ]);
      const path = visibleLines(messages[0])[2];

      // Loaded glyphs are 10px wide, so at most 19 chars fit in lineWidth 198;
      // fitting the unloaded 5px metrics would keep 39.
      expect(Array.from(path).length).toBeLessThanOrEqual(19);
      expect(path.startsWith(ELLIPSIS)).toBe(true);
      expect(load).toHaveBeenCalledTimes(3);
      for (const call of load.mock.calls) {
        expect(call[1]).toContain(cwd);
        expect(call[1]).toContain(ELLIPSIS);
      }
      expect(load.mock.calls.map(call => call[0])).toEqual([
        '13px "Test Sans"',
        'bold 13px "Test Sans"',
        `${13 * 0.85}px "Test Sans"`
      ]);
    } finally {
      contextSpy.mockRestore();
      rectSpy.mockRestore();
      styleSpy.mockRestore();
      if (originalFonts === undefined) {
        delete (document as unknown as { fonts?: unknown }).fonts;
      } else {
        Object.defineProperty(document, 'fonts', {
          configurable: true,
          value: originalFonts
        });
      }
    }
  });
});
