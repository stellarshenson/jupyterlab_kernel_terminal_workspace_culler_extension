/**
 * Text of a single terminal cull notification: the title line names the
 * terminal and its idle time, then the foreground command line in bold and
 * its working directory in a smaller unlabelled span. Each detail line is
 * fitted to the rendered width of the notifications toast in the JupyterLab
 * UI font; the path also gives up room first when the message would exceed
 * TOAST_LIMIT visible characters. A terminal with no live process has no
 * detail lines.
 */

// JupyterLab core and the notifications centre cut the message at this length.
const TOAST_LIMIT = 140;
const PROCESS_LABEL = 'Process: ';
const ELLIPSIS = '…';
// Slack for kerning across the normal label and bold command boundary.
const KERNING_SLACK_PX = 2;
// Toast chrome outside the message text: container, toast and body padding
// (8 + 8 + 12), icon (20 + 10) and message padding (16), in CSS pixels.
const TOAST_CHROME_PX = 74;
const DEFAULT_FONT_SIZE = 13;

export type ToastTextStyle = 'normal' | 'bold' | 'path';

/** Rendered text measurements for the toast, in CSS pixels. */
export type ToastMetrics = {
  /** Usable width of one detail line. */
  lineWidth: number;
  /** Rendered width of text in the given style. */
  measureText(text: string, style: ToastTextStyle): number;
};

/** Rounds idle minutes to the shortest unit that fits the title. */
function formatIdle(minutes: number): string {
  const n = Math.round(minutes);
  if (n >= 1440) {
    const days = Math.round(n / 1440);
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }
  if (n >= 120) {
    const hours = Math.round(n / 60);
    return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }
  return `${n} min`;
}

/** C0 control characters become a space so a detail line can never break. */
function displayText(text: string): string {
  return Array.from(text, ch => (ch.charCodeAt(0) < 0x20 ? ' ' : ch)).join('');
}

/** Keeps the head of text within max visible characters, ending in an ellipsis. */
function truncateRight(text: string, max: number, truncated = false): string {
  const letters = Array.from(text);
  if (max <= 0) {
    return '';
  }
  if (!truncated && letters.length <= max) {
    return text;
  }
  return `${letters.slice(0, max - 1).join('')}${ELLIPSIS}`;
}

/** Keeps the tail of text within max visible characters, starting with an ellipsis. */
function truncateLeft(text: string, max: number, truncated = false): string {
  const letters = Array.from(text);
  if (max <= 0) {
    return '';
  }
  if (!truncated && letters.length <= max) {
    return text;
  }
  return `${ELLIPSIS}${letters.slice(letters.length - (max - 1)).join('')}`;
}

/** Font settings the toast message inherits, or null outside a styled browser. */
function toastFontSetup(): { family: string; size: number } | null {
  if (
    typeof document === 'undefined' ||
    !document.body ||
    typeof getComputedStyle !== 'function'
  ) {
    return null;
  }
  const host = document.createElement('div');
  host.className = 'jp-ThemedContainer';
  host.style.cssText =
    'position:absolute;left:-10000px;top:0;width:0;height:0;' +
    'visibility:hidden;pointer-events:none;overflow:visible;background:transparent';
  document.body.appendChild(host);
  try {
    const style = getComputedStyle(host);
    const family = style.getPropertyValue('--jp-ui-font-family').trim();
    const size = parseFloat(style.getPropertyValue('--jp-ui-font-size1'));
    return family && size > 0 ? { family, size } : null;
  } finally {
    host.remove();
  }
}

/**
 * Loads the webfont faces the toast will render text with before canvas
 * measurement runs. An unloaded webfont is measured with fallback glyphs and
 * then widens when the DOM renders and loads it, wrapping a fitted line.
 */
async function loadToastFonts(text: string): Promise<void> {
  if (
    typeof document === 'undefined' ||
    !document.body ||
    typeof getComputedStyle !== 'function' ||
    !document.fonts ||
    typeof document.fonts.load !== 'function'
  ) {
    return;
  }
  const rootStyle = getComputedStyle(document.documentElement);
  if (
    !rootStyle.getPropertyValue('--toastify-toast-width').trim() ||
    !rootStyle.getPropertyValue('--jp-ui-font-size1').trim()
  ) {
    return;
  }
  const setup = toastFontSetup();
  if (!setup) {
    return;
  }
  const { family, size } = setup;
  const specs = [
    `${size}px ${family}`,
    `bold ${size}px ${family}`,
    `${size * 0.85}px ${family}`
  ];
  await Promise.all(
    specs.map(spec => document.fonts.load(spec, text).catch(() => []))
  );
}

/** Measures the real notifications toast, or null when its CSS or canvas is unavailable. */
function browserToastMetrics(): ToastMetrics | null {
  if (
    typeof document === 'undefined' ||
    !document.body ||
    typeof getComputedStyle !== 'function'
  ) {
    return null;
  }
  const rootStyle = getComputedStyle(document.documentElement);
  if (
    !rootStyle.getPropertyValue('--toastify-toast-width').trim() ||
    !rootStyle.getPropertyValue('--jp-ui-font-size1').trim()
  ) {
    return null;
  }

  // A hidden probe using the real toast classes lets the browser compute the
  // message column width from the current JupyterLab theme and toast CSS.
  const host = document.createElement('div');
  host.className = 'jp-ThemedContainer';
  host.style.cssText =
    'position:absolute;left:-10000px;top:0;width:0;height:0;' +
    'visibility:hidden;pointer-events:none;overflow:visible;background:transparent';
  const container = document.createElement('div');
  container.className =
    'Toastify__toast-container Toastify__toast-container--bottom-right';
  const toast = document.createElement('div');
  toast.className =
    'Toastify__toast Toastify__toast-theme--light Toastify__toast--info jp-Notification-Toast-info';
  const body = document.createElement('div');
  body.className = 'Toastify__toast-body';
  const icon = document.createElement('div');
  icon.className = 'Toastify__toast-icon';
  const content = document.createElement('div');
  const message = document.createElement('div');
  message.className = 'jp-toast-message';
  const line = document.createElement('p');
  message.appendChild(line);
  content.appendChild(message);
  body.appendChild(icon);
  body.appendChild(content);
  toast.appendChild(body);
  container.appendChild(toast);
  host.appendChild(container);
  document.body.appendChild(host);
  try {
    const hostStyle = getComputedStyle(host);
    const fontFamily = hostStyle.getPropertyValue('--jp-ui-font-family').trim();
    const fontSize = parseFloat(
      hostStyle.getPropertyValue('--jp-ui-font-size1')
    );
    if (!fontFamily || !(fontSize > 0)) {
      return null;
    }
    const lineWidth = line.getBoundingClientRect().width - KERNING_SLACK_PX;
    if (getComputedStyle(container).position !== 'fixed' || !(lineWidth > 0)) {
      return null;
    }
    const canvas = document.createElement('canvas');
    let context: CanvasRenderingContext2D | null = null;
    try {
      context = canvas.getContext('2d');
    } catch {
      context = null;
    }
    if (!context || typeof context.measureText !== 'function') {
      return null;
    }
    const ctx = context;
    const fonts: Record<ToastTextStyle, string> = {
      normal: `${fontSize}px ${fontFamily}`,
      bold: `bold ${fontSize}px ${fontFamily}`,
      path: `${fontSize * 0.85}px ${fontFamily}`
    };
    return {
      lineWidth,
      measureText(text, style) {
        ctx.font = fonts[style];
        return ctx.measureText(text).width;
      }
    };
  } finally {
    host.remove();
  }
}

/**
 * Conservative advance bounds in em from the JupyterLab UI fonts. The ASCII
 * classes round up the widest glyph of DejaVu Sans and Liberation Sans at both
 * weights (DejaVu Sans bold W is 1.103em); DejaVu Sans reaches 2.016em on its
 * widest glyph, so every non-ASCII glyph is charged the 2.05em ceiling.
 */
function fallbackEm(ch: string): number {
  if (ch === ' ') {
    return 0.35;
  }
  if (ch >= 'a' && ch <= 'z') {
    if (ch === 'm') {
      return 1.05;
    }
    if (ch === 'w') {
      return 0.93;
    }
    if ('ijl'.includes(ch)) {
      return 0.35;
    }
    if ('cfrstxz'.includes(ch)) {
      return 0.65;
    }
    return 0.72;
  }
  if (ch >= 'A' && ch <= 'Z') {
    if (ch === 'W') {
      return 1.12;
    }
    if (ch === 'M') {
      return 1.0;
    }
    return 0.86;
  }
  if ((ch >= '0' && ch <= '9') || ch === '$') {
    return 0.7;
  }
  if ('{}'.includes(ch)) {
    return 0.72;
  }
  if ('#+=<>^~'.includes(ch)) {
    return 0.84;
  }
  if (ch === '&') {
    return 0.88;
  }
  if ('%@'.includes(ch)) {
    return 1.02;
  }
  if ('\\/|-.,:;'.includes(ch)) {
    return 0.42;
  }
  if ('?!"\'()*_`[]'.includes(ch)) {
    return 0.62;
  }
  return 2.05;
}

/** Conservative em-based estimate used when the toast stylesheet is absent. */
export function fallbackToastMetrics(): ToastMetrics {
  const lineWidth = Math.max(
    1,
    DEFAULT_FONT_SIZE * 25 - TOAST_CHROME_PX - KERNING_SLACK_PX
  );
  return {
    lineWidth,
    measureText(text, style) {
      let em = 0;
      for (const ch of text) {
        em += fallbackEm(ch);
      }
      return em * DEFAULT_FONT_SIZE * (style === 'path' ? 0.85 : 1);
    }
  };
}

type Fit = { count: number; truncated: boolean };

/**
 * Largest count of code points, including an ellipsis when cut, that fits;
 * `fits` receives the candidate visible text.
 */
function fitRightChars(
  letters: string[],
  maxChars: number,
  fits: (text: string) => boolean
): Fit {
  const limit = Math.min(letters.length, maxChars);
  if (limit === letters.length && fits(letters.join(''))) {
    return { count: letters.length, truncated: false };
  }
  for (let kept = Math.max(1, limit); kept >= 1; kept--) {
    if (fits(`${letters.slice(0, kept - 1).join('')}${ELLIPSIS}`)) {
      return { count: kept, truncated: true };
    }
  }
  return { count: 1, truncated: true };
}

/** As fitRightChars, keeping the tail and leading with an ellipsis when cut. */
function fitLeftChars(
  letters: string[],
  maxChars: number,
  fits: (text: string) => boolean
): Fit {
  const limit = Math.min(letters.length, maxChars);
  if (limit === letters.length && fits(letters.join(''))) {
    return { count: letters.length, truncated: false };
  }
  for (let kept = Math.max(1, limit); kept >= 1; kept--) {
    if (
      fits(`${ELLIPSIS}${letters.slice(letters.length - (kept - 1)).join('')}`)
    ) {
      return { count: kept, truncated: true };
    }
  }
  return { count: 1, truncated: true };
}

/**
 * Escapes HTML and Markdown, including autolink punctuation, so an OS string
 * renders as literal visible text with the same character count.
 */
function escapeLiteral(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_[\]()~|.:@]/g, '\\$&');
}

/**
 * Escapes bold content: GFM emphasis cannot open or close next to whitespace,
 * so edge whitespace becomes entities the reader still sees as whitespace.
 */
function escapeBold(text: string): string {
  return escapeLiteral(text).replace(/^\s+|\s+$/gu, spaces =>
    Array.from(spaces, ch => `&#${ch.codePointAt(0)};`).join('')
  );
}

export function terminalCullMessage(
  name: string,
  idleMinutes: number,
  process: string | null | undefined,
  cwd: string | null | undefined,
  metrics?: ToastMetrics
): string {
  const title = `Terminal ${name} culled after ${formatIdle(idleMinutes)} idle`;
  if (!process) {
    return truncateRight(title, TOAST_LIMIT);
  }

  const rawProcess = displayText(process);
  const rawPath = cwd ? displayText(cwd) : '';
  const hasPath = rawPath.length > 0;

  const processLineOverhead = 1 + PROCESS_LABEL.length;
  const pathLineOverhead = hasPath ? 1 : 0;
  const minProcess = 1;
  const minPath = hasPath ? 1 : 0;
  const titleBudget =
    TOAST_LIMIT - processLineOverhead - minProcess - pathLineOverhead - minPath;
  const shownTitle =
    Array.from(title).length > titleBudget
      ? truncateRight(title, titleBudget)
      : title;

  const available =
    TOAST_LIMIT -
    Array.from(shownTitle).length -
    processLineOverhead -
    pathLineOverhead;
  const resolvedMetrics =
    metrics ?? browserToastMetrics() ?? fallbackToastMetrics();
  const labelWidth = resolvedMetrics.measureText(PROCESS_LABEL, 'normal');
  const fitsProcess = (command: string): boolean =>
    labelWidth + resolvedMetrics.measureText(command, 'bold') <=
    resolvedMetrics.lineWidth;
  const fitsPath = (path: string): boolean =>
    resolvedMetrics.measureText(path, 'path') <= resolvedMetrics.lineWidth;

  const processLetters = Array.from(rawProcess);
  const pathLetters = Array.from(rawPath);
  let processFit = fitRightChars(processLetters, available, fitsProcess);
  let pathFit: Fit = hasPath
    ? fitLeftChars(pathLetters, available, fitsPath)
    : { count: 0, truncated: false };

  let excess = processFit.count + pathFit.count - available;
  if (excess > 0) {
    // The path line gives up room first, then the command line.
    const pathShrink = Math.min(excess, pathFit.count - minPath);
    pathFit = {
      count: pathFit.count - pathShrink,
      truncated: pathFit.truncated || pathShrink > 0
    };
    excess -= pathShrink;
    if (excess > 0) {
      const processShrink = Math.min(excess, processFit.count - minProcess);
      processFit = {
        count: processFit.count - processShrink,
        truncated: processFit.truncated || processShrink > 0
      };
    }
  }
  // A truncation introduced by the 140-character cap adds an ellipsis, which
  // can be wider than the character it replaces.
  if (processFit.truncated) {
    processFit = fitRightChars(processLetters, processFit.count, fitsProcess);
  }
  if (hasPath && pathFit.truncated) {
    pathFit = fitLeftChars(pathLetters, pathFit.count, fitsPath);
  }

  const lines = [
    shownTitle,
    `${PROCESS_LABEL}**${escapeBold(
      truncateRight(rawProcess, processFit.count, processFit.truncated)
    )}**`
  ];
  if (hasPath) {
    lines.push(
      `<span style="font-size: 0.85em">${escapeLiteral(
        truncateLeft(rawPath, pathFit.count, pathFit.truncated)
      )}</span>`
    );
  }
  return lines.join('\n');
}

/**
 * Texts of the per-terminal cull notifications: one per terminal, capped at
 * three, with a single remainder line when more terminals were culled. Loads
 * the toast fonts for the detail text before fitting so measurement uses the
 * faces the notification renderer draws.
 */
export async function terminalCullMessages(
  details: Array<{
    name: string;
    idle_minutes: number;
    process?: string | null;
    cwd?: string | null;
  }>
): Promise<string[]> {
  const selected = details.slice(0, 3);
  if (selected.length === 0) {
    return [];
  }
  const fontSample: string[] = [
    'Terminal 0123456789 culled after min hour hours day days idle',
    PROCESS_LABEL,
    ELLIPSIS
  ];
  for (const detail of selected) {
    fontSample.push(detail.name, detail.process ?? '', detail.cwd ?? '');
  }
  await loadToastFonts(fontSample.map(displayText).join(''));
  const messages = selected.map(detail =>
    terminalCullMessage(
      detail.name,
      detail.idle_minutes,
      detail.process,
      detail.cwd
    )
  );
  const remaining = details.length - messages.length;
  if (remaining > 0) {
    messages.push(
      `${remaining} more terminal${remaining === 1 ? '' : 's'} culled - see the server log for details`
    );
  }
  return messages;
}
