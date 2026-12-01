import { terminalCullMessage, terminalCullMessages } from '../messages';

describe('terminalCullMessage', () => {
  it('names the terminal, the idle time, the process and the cwd', () => {
    expect(
      terminalCullMessage('3', 61.2, 'claude', '/home/lab/ws/graphs')
    ).toEqual(
      'Terminal 3 culled after 61 min idle\nclaude - /home/lab/ws/graphs'
    );
  });

  it('shows the title alone when no process was running', () => {
    expect(terminalCullMessage('3', 61.2, null, null)).toEqual(
      'Terminal 3 culled after 61 min idle'
    );
  });

  it('shows the process alone when the cwd is unknown', () => {
    expect(terminalCullMessage('3', 61.2, 'claude', null)).toEqual(
      'Terminal 3 culled after 61 min idle\nclaude'
    );
  });

  it('names hours for an idle time of an hour or more', () => {
    expect(terminalCullMessage('3', 120, null, null)).toEqual(
      'Terminal 3 culled after 2 hours idle'
    );
    expect(terminalCullMessage('3', 60, null, null)).toEqual(
      'Terminal 3 culled after 60 min idle'
    );
  });

  it('names days for an idle time of a day or more', () => {
    expect(terminalCullMessage('3', 1440, null, null)).toEqual(
      'Terminal 3 culled after 1 day idle'
    );
    expect(terminalCullMessage('3', 10080, null, null)).toEqual(
      'Terminal 3 culled after 7 days idle'
    );
  });

  it('elides a long cwd in the middle so the toast fits', () => {
    const cwd = `/${'a'.repeat(194)}/leaf`;
    const message = terminalCullMessage('3', 61.2, 'claude', cwd);
    expect(message.length).toBeLessThanOrEqual(140);
    expect(message).toContain('...');
    expect(message.endsWith('/leaf')).toBe(true);
    expect(message.split('\n')[1].startsWith('claude - ')).toBe(true);
  });
});

describe('terminalCullMessages', () => {
  it('returns no messages for no details', () => {
    expect(terminalCullMessages([])).toEqual([]);
  });

  it('returns the single message for one detail', () => {
    expect(
      terminalCullMessages([
        { name: '3', idle_minutes: 61.2, process: 'claude', cwd: '/ws' }
      ])
    ).toEqual(['Terminal 3 culled after 61 min idle\nclaude - /ws']);
  });

  it('returns one message per detail up to three, with no remainder', () => {
    const messages = terminalCullMessages([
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

  it('caps at three messages and appends the remainder line', () => {
    const messages = terminalCullMessages(
      ['1', '2', '3', '4', '5'].map(name => ({ name, idle_minutes: 60 }))
    );
    expect(messages).toHaveLength(4);
    expect(messages[3]).toEqual(
      '2 more terminals culled - see the server log for details'
    );
  });
});
