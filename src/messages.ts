/**
 * Text of a single terminal cull notification: the title line names the
 * terminal and its idle time, the detail line names the foreground process and
 * its working directory, elided in the middle when the toast exceeds
 * TOAST_LIMIT. A terminal with no live process has no detail line.
 */

// JupyterLab core and the notifications centre cut the message at this length.
const TOAST_LIMIT = 140;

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

/**
 * Shortens text to at most max characters, keeping a slightly larger head and
 * a tail around an ellipsis.
 */
function elideMiddle(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  if (max <= 3) {
    return text.slice(text.length - Math.max(max, 0));
  }
  const kept = max - 3;
  const head = Math.floor(kept / 2) + 1;
  const tail = kept - head;
  return `${text.slice(0, head)}...${text.slice(text.length - tail)}`;
}

export function terminalCullMessage(
  name: string,
  idleMinutes: number,
  process: string | null | undefined,
  cwd: string | null | undefined
): string {
  const title = `Terminal ${name} culled after ${formatIdle(idleMinutes)} idle`;
  if (!process) {
    return title;
  }
  if (!cwd) {
    return `${title}\n${process}`;
  }
  const detailPrefix = `${process} - `;
  const budget = TOAST_LIMIT - title.length - 1 - detailPrefix.length;
  const shownCwd = elideMiddle(cwd, Math.max(budget, 8));
  return `${title}\n${detailPrefix}${shownCwd}`;
}

/**
 * Texts of the per-terminal cull notifications: one per terminal, capped at
 * three, with a single remainder line when more terminals were culled.
 */
export function terminalCullMessages(
  details: Array<{
    name: string;
    idle_minutes: number;
    process?: string | null;
    cwd?: string | null;
  }>
): string[] {
  const messages = details
    .slice(0, 3)
    .map(detail =>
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
