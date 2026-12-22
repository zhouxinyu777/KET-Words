import { afterEach, describe, expect, it, vi } from 'vitest';
import { canVibrate, getHapticPattern, vibrate } from './haptics';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('optional haptics (Vibration API)', () => {
  it('degrades gracefully when navigator.vibrate is missing', () => {
    expect(canVibrate()).toBe(false);
    expect(vibrate('correct')).toBe(false);
    expect(vibrate('milestone')).toBe(false);
  });

  it('plays short correct pulses and longer milestone patterns where supported', () => {
    const vibrateMock = vi.fn(() => true);
    vi.stubGlobal('navigator', { vibrate: vibrateMock });

    expect(canVibrate()).toBe(true);
    expect(vibrate('light')).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith(8);
    expect(vibrate('correct')).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith(16);
    expect(vibrate('wrong')).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith([12, 36, 14]);
    expect(vibrate('milestone')).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith([18, 40, 18, 40, 30]);
    expect(vibrate('full-bloom')).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith([20, 50, 20, 50, 28, 40, 40]);
    expect(vibrate('results')).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith([18, 40, 18, 40, 30]);
  });

  it('returns copies of patterns so callers cannot mutate the table', () => {
    const pattern = getHapticPattern('milestone') as number[];
    pattern[0] = 999;
    expect(getHapticPattern('milestone')).toEqual([18, 40, 18, 40, 30]);
  });

  it('never throws when the browser rejects or throws from vibrate', () => {
    vi.stubGlobal('navigator', { vibrate: vi.fn(() => false) });
    expect(vibrate('correct')).toBe(false);
    vi.stubGlobal('navigator', {
      vibrate: vi.fn(() => {
        throw new Error('vibration blocked');
      }),
    });
    expect(vibrate('correct')).toBe(false);
  });
});
