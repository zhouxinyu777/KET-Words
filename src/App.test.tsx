import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from './App';
import { ProgressProvider } from './context/ProgressContext';
import { toDateKey } from './lib/date';
import { applyAnswer, applySession, createEmptyProgress, STORAGE_KEY } from './lib/progress';
import type { ProgressState } from './types';
import { BANK_ENTRIES } from './lib/vocab';

function renderAt(path = '/', progress: ProgressState = createEmptyProgress()) {
  const user = userEvent.setup();

  const result = render(
    <MemoryRouter initialEntries={[path]}>
      <ProgressProvider initialProgress={progress}>
        <AppRoutes />
      </ProgressProvider>
    </MemoryRouter>,
  );

  return { user, ...result };
}

describe('KET Words app', () => {
  it('shows the three libraries on the home page', () => {
    renderAt('/');

    expect(
      screen.getByRole('heading', { level: 1, name: /grow your word bank/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Unit Words' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Topic Words' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Roots & Affixes' })).toBeInTheDocument();
    expect(screen.getByText('/ 2,843')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Choose a library/i })).toBeInTheDocument();
  });

  it('navigates to a library, filters its groups, and opens a topic', async () => {
    const { user } = renderAt('/');
    const unitsLinks = screen.getAllByRole('link', { name: 'Units' });
    await user.click(unitsLinks[0]);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit Words' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Library facts' })).toHaveTextContent('1,486');

    await user.click(screen.getAllByRole('link', { name: 'Topics' })[0]);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Topic Words' }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole('searchbox', { name: /Search topics or entries/i }),
      'Ordinal numbers',
    );
    expect(screen.getByRole('status')).toHaveTextContent('1 of 43 topics shown');

    await user.click(screen.getByRole('link', { name: /Ordinal numbers/ }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ordinal numbers' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Words in this topic' })).toBeInTheDocument();

    await user.type(
      screen.getByRole('searchbox', { name: /Search this topic/i }),
      'first',
    );
    expect(screen.getByRole('status')).toHaveTextContent(/\d+ of 18 entries shown/);

    await user.click(screen.getByRole('button', { name: /^Mastered/ }));
    expect(screen.getByRole('status')).toHaveTextContent('0 of 18 entries shown');
    expect(screen.getByText('No entries match your current search and filter.')).toBeInTheDocument();
  });

  it('runs a meaning-match question and saves the answer', async () => {
    const { user } = renderAt('/test/units/unit-01/en-zh?count=10');

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    expect(screen.getByText('Choose the correct Chinese meaning.')).toBeInTheDocument();

    const answerGroup = screen.getByRole('group', { name: 'Answer choices' });
    const options = within(answerGroup).getAllByRole('button');
    expect(options).toHaveLength(4);

    await user.click(options[0]);

    const feedback = await screen.findByRole('status');
    expect(feedback).toHaveTextContent(/Correct!|Not quite\./);
    expect(screen.getByRole('button', { name: /Next question/ })).toBeInTheDocument();

    await waitFor(() => {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      expect(raw).not.toBeNull();
      const saved = JSON.parse(raw as string) as {
        entries: Record<string, { seen: number }>;
        modeStats: { units: { 'en-zh': { total: number } } };
        dailyStats: Record<string, { answered: number }>;
      };
      expect(saved.modeStats.units['en-zh'].total).toBe(1);
      expect(saved.dailyStats[toDateKey()]?.answered).toBe(1);
      expect(Object.values(saved.entries)[0]?.seen).toBe(1);
    });

    await user.click(screen.getByRole('button', { name: /Next question/ }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
  });

  it('accepts a typed spelling answer and gives feedback', async () => {
    const { user } = renderAt('/test/roots/prefixes/spelling?count=10');

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const input = screen.getByLabelText('Your spelling answer');
    const checkButton = screen.getByRole('button', { name: 'Check answer' });

    expect(checkButton).toBeDisabled();
    await user.type(input, 'test');
    expect(checkButton).toBeEnabled();
    await user.click(checkButton);

    expect(await screen.findByText('Not quite.')).toBeInTheDocument();
    expect(screen.getByText(/Correct answer:/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Next question/ })).toBeInTheDocument();
  });

  it('redirects an unknown test scope back to its library', async () => {
    renderAt('/test/units/does-not-exist/mixed');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit Words' }),
    ).toBeInTheDocument();
  });

  it('shows and resets saved progress', async () => {
    const user = userEvent.setup();
    let progress = createEmptyProgress();
    const entry = BANK_ENTRIES.units[0];
    progress = applyAnswer(progress, {
      entryId: entry.id,
      bank: 'units',
      mode: 'en-zh',
      correct: true,
      now: new Date(),
    });
    progress = applySession(progress, {
      bank: 'units',
      scopeId: entry.groupId,
      mode: 'mixed',
      correct: 1,
      total: 1,
      completedAt: new Date().toISOString(),
    });

    render(
      <MemoryRouter initialEntries={['/progress']}>
        <ProgressProvider initialProgress={progress}>
          <AppRoutes />
        </ProgressProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Progress' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'At a glance' })).toBeInTheDocument();
    expect(screen.getAllByText('Unit 01').length).toBeGreaterThan(0);

    const resetButton = screen.getByRole('button', { name: /Reset all progress/i });
    expect(resetButton).toBeEnabled();
    await user.click(resetButton);

    expect(screen.getByText('Reset all progress?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset everything' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Reset all progress/i })).toBeDisabled();
    });
    expect(screen.queryByText('Unit 01')).not.toBeInTheDocument();
  });
});
