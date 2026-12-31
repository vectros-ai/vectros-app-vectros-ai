// ---------------------------------------------------------------------------
// ContextSwitcher tests — visibility rules + the switch interaction.
//
// Uses CurrentContextProvider's test seeds (initialContexts / initialContext)
// to drive the switcher without the async enumeration. TestProviders supplies
// the AuthProvider / QueryClient / Intl the provider + control read at render.
// ---------------------------------------------------------------------------

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMutation } from '@tanstack/react-query';

import type * as VectrosReact from '@vectros-ai/react';

// No-op the token-cache clear so a switch doesn't touch real module state.
vi.mock('@vectros-ai/react', async (importOriginal) => {
  const actual = await importOriginal<typeof VectrosReact>();
  return { ...actual, clearVectrosApiTokenCache: vi.fn() };
});

import { CurrentTenantProvider } from '@vectros-ai/react';
import type { TenantMembership } from '@vectros-ai/react';

import { ContextSwitcher } from './ContextSwitcher';
import { CurrentContextProvider } from '../auth/CurrentContextProvider';
import type { AppContextOption } from '../auth/useCurrentContext';
import { TestProviders } from '../test/TestProviders';

// The basic MVP scenario: the SAME `default` context in both the live and test
// tenant. Same contextId, different tenants — so options are disambiguated by
// (tenant, context) and labelled by kind (Live/Test).
const TWO: ReadonlyArray<AppContextOption> = [
  { contextId: 'default', name: 'Default', tenantId: 'tnt_live', tenantKind: 'live' },
  { contextId: 'default', name: 'Default', tenantId: 'tnt_test', tenantKind: 'test' },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ContextSwitcher', () => {
  it('renders a dropdown of the reachable contexts and switches on selection', async () => {
    const user = userEvent.setup();
    render(
      <TestProviders>
        <CurrentContextProvider initialContexts={TWO} initialContext="default">
          <ContextSwitcher />
        </CurrentContextProvider>
      </TestProviders>,
    );

    // Initial selection is the first `default` (the live tenant), kind-labelled.
    const combo = screen.getByRole('combobox', { name: 'Active context' });
    expect(combo).toHaveTextContent('Default · Live');

    await user.click(combo);
    // Both tenants' default appear, disambiguated by kind. Switch to Test.
    await user.click(await screen.findByRole('option', { name: 'Default · Test' }));

    // setContext updated provider state (same contextId, different tenant) →
    // the control reflects the test-tenant default.
    expect(
      await screen.findByRole('combobox', { name: 'Active context' }),
    ).toHaveTextContent('Default · Test');
  });

  it('appends the context id ONLY to options whose display name collides', async () => {
    const user = userEvent.setup();
    // Two contexts that share a display name AND tenant kind → the "name · kind"
    // label collides, so each gets its id appended to stay distinguishable.
    const DUP: ReadonlyArray<AppContextOption> = [
      { contextId: 'app-one', name: 'My App', tenantId: 'tnt_live', tenantKind: 'live' },
      { contextId: 'app-two', name: 'My App', tenantId: 'tnt_live', tenantKind: 'live' },
    ];
    render(
      <TestProviders>
        <CurrentContextProvider initialContexts={DUP} initialContext="app-one">
          <ContextSwitcher />
        </CurrentContextProvider>
      </TestProviders>,
    );

    const combo = screen.getByRole('combobox', { name: 'Active context' });
    expect(combo).toHaveTextContent('My App · Live (app-one)');

    await user.click(combo);
    expect(
      await screen.findByRole('option', { name: 'My App · Live (app-two)' }),
    ).toBeInTheDocument();
  });

  it('collapses to a static label when only one context is reachable', () => {
    render(
      <TestProviders>
        <CurrentContextProvider
          initialContexts={[
            { contextId: 'default', name: 'Default', tenantId: 'tnt_test', tenantKind: 'test' },
          ]}
          initialContext="default"
        >
          <ContextSwitcher />
        </CurrentContextProvider>
      </TestProviders>,
    );

    // No interactive dropdown — just the label, still kind-tagged so the user
    // knows which tenant they're in.
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText('Default · Test')).toBeInTheDocument();
  });

  it('renders nothing when there are no reachable contexts', () => {
    const { container } = render(
      <TestProviders>
        <CurrentContextProvider initialContexts={[]}>
          <ContextSwitcher />
        </CurrentContextProvider>
      </TestProviders>,
    );

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent('Active context');
  });
});

describe('ContextSwitcher — the account', () => {
  const member = (tenantId: string, partnerId: string, tenantName: string): TenantMembership => ({
    tenantId,
    tenantName,
    tenantKind: tenantName.includes('Test') ? 'test' : 'live',
    partnerId,
    role: 'OWNER',
    status: 'ACTIVE',
  });
  const show = (memberships: TenantMembership[], contexts: ReadonlyArray<AppContextOption>): void => {
    render(
      <TestProviders>
        <CurrentTenantProvider initialMemberships={memberships} initialTenant="tnt_live">
          <CurrentContextProvider initialContexts={contexts}>
            <ContextSwitcher />
          </CurrentContextProvider>
        </CurrentTenantProvider>
      </TestProviders>,
    );
  };
  const NORTH = [
    member('tnt_live', 'aaaaaaaa-1111', 'North Clinic (Live)'),
    member('tnt_test', 'aaaaaaaa-1111', 'North Clinic (Test)'),
  ];

  it('names the account of a user in several', () => {
    show([...NORTH, member('tnt_south', 'bbbbbbbb-2222', 'South Clinic (Live)')], TWO);
    expect(screen.getByRole('combobox')).toHaveTextContent(/^Default · North Clinic \(Live\)$/);
  });

  it('adds the start of the account id when another account has the same name', () => {
    show([...NORTH, member('tnt_south', 'bbbbbbbb-2222', 'North Clinic (Live)')], TWO);
    expect(screen.getByRole('combobox')).toHaveTextContent('Default · North Clinic (Live) (aaaaaaaa)');
  });

  it('shows only the kind to a user in one account', () => {
    show(NORTH, TWO);
    expect(screen.getByRole('combobox')).toHaveTextContent(/^Default · Live$/);
  });

  it('names the account also when it has no context to offer', () => {
    show([...NORTH, member('tnt_south', 'bbbbbbbb-2222', 'South Clinic (Live)')], []);
    expect(screen.getByText('North Clinic (Live)')).toBeInTheDocument();
  });

  it('shows nothing for one account with no context', () => {
    show(NORTH, []);
    expect(screen.queryByText(/North Clinic/)).not.toBeInTheDocument();
  });
});

describe('ContextSwitcher — while a save is under way', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  let fail!: (e: Error) => void;
  function Save(): React.JSX.Element {
    const save = useMutation({ mutationFn: () => new Promise<void>((_, reject) => (fail = reject)) });
    return (
      <>
        <button onClick={() => save.mutate()}>Save</button>
        {save.isError && <p>Save failed</p>}
      </>
    );
  }
  const off = (): string | null => screen.getByRole('combobox').getAttribute('aria-disabled');
  const start = async (): Promise<void> => {
    vi.useFakeTimers();
    render(
      <TestProviders>
        <CurrentContextProvider initialContexts={TWO} initialContext="default">
          <ContextSwitcher />
          <Save />
        </CurrentContextProvider>
      </TestProviders>,
    );
    expect(off()).toBeNull();
    screen.getByRole('button', { name: 'Save' }).click();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(off()).toBe('true');
  };

  it('is off until the save has ended, and the failure is told', async () => {
    await start();
    fail(new Error('refused'));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(off()).toBeNull();
    expect(screen.getByText('Save failed')).toBeInTheDocument();
  });

  it('a save made after one that hangs turns it off again, for its own 30 seconds', async () => {
    await start();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    screen.getByRole('button', { name: 'Save' }).click();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(off()).toBe('true'); // 40 seconds after the first, 20 after the second
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(off()).toBeNull();
    screen.getByRole('button', { name: 'Save' }).click();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(off()).toBe('true');
    fail(new Error('refused'));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(off()).toBeNull(); // the two that hang don't count any more
  });

  it('is on again after 30 seconds without an answer', async () => {
    await start();
    await act(() => vi.advanceTimersByTimeAsync(29_000));
    expect(off()).toBe('true');
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(off()).toBeNull();
  });
});
