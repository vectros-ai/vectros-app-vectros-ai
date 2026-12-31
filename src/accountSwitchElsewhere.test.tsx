// ---------------------------------------------------------------------------
// The account is switched in another tab or app while this one is open.
//
// The whole app runs, wired as main.tsx wires it: the real routes, provider,
// token cache, context switcher and SDK. Only the sign-in session and the
// network are stood in for. Whatever the page then sends must not reach the
// account it doesn't show, and the user must be told what was not sent.
// ---------------------------------------------------------------------------

import { QueryClientProvider } from '@tanstack/react-query';
import { act, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CognitoAuthProvider } from '@vectros-ai/react/providers/cognito';
import {
  AuthProvider,
  clearVectrosApiTokenCache,
  CurrentTenantProvider,
  setPartnerApiTokenMinter,
} from '@vectros-ai/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';
import { CurrentContextProvider } from './auth/CurrentContextProvider';
import { API_CONFIG } from './config';
import { IntlProvider } from './i18n/IntlProvider';
import { createQueryClient } from './lib/queryClient';

// The whole app runs here, and a loaded machine can need more than the default second.
// The limit of a test stays above the sum of its waits, so that a failure names its line.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 90_000 });

const REFUSED =
  'Your active account changed, so this request was not sent. Check which account you are in, then try again.';

const MEMBERSHIPS = [
  ['live-a', 'live', 'p-a', 'Alpha (Live)'],
  ['test-a', 'test', 'p-a', 'Alpha (Test)'],
  ['live-b', 'live', 'p-b', 'Beta (Live)'],
  ['test-b', 'test', 'p-b', 'Beta (Test)'],
].map(([tenantId, tenantKind, partnerId, tenantName]) => ({
  tenantId,
  tenantKind,
  partnerId,
  tenantName,
  role: 'OWNER',
  status: 'ACTIVE',
}));

let claim: string | null; // the tenant the shared sign-in names
let person: string;
let signedIn: () => Promise<string | null>; // reads the shared sign-in's token
let accounts: 'usable' | 'none' | 'unreadable';
let writes: string[]; // every write that left the app, with the account it acts on
let reads: string[];

const part = (value: object): string => btoa(JSON.stringify(value)).replace(/=+$/, '');
const idToken = (): string =>
  `${part({ alg: 'none' })}.${part({ sub: person, ...(claim ? { active_tenant: claim } : {}) })}.x`;

function network(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  const bearer = new Headers(init?.headers).get('Authorization')!.replace('Bearer ', '');
  const as = bearer.startsWith('st-')
    ? bearer
    : ((JSON.parse(atob(bearer.split('.')[1]!)) as { active_tenant?: string }).active_tenant ?? 'none');
  const json = (body: unknown): Promise<Response> =>
    Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }));
  if (url.pathname.endsWith('/developer/memberships')) {
    if (accounts === 'unreadable') return Promise.reject(new Error('down'));
    return json(accounts === 'none' ? [] : MEMBERSHIPS);
  }
  if (url.pathname.endsWith('/developer/active-tenant')) {
    claim = (JSON.parse(init!.body as string) as { tenantId: string }).tenantId;
    return json({ tenantId: claim, requiresJwtRefresh: false });
  }
  if (url.pathname.endsWith('/developer/scoped-token')) {
    reads.push(`token as ${as}`);
    return json({
      token: `st-${as}`,
      expiresAt: Math.floor(Date.now() / 1000) + 900,
      resolvedScope: { allowedActions: ['*'], identity: {} },
    });
  }
  const method = init?.method ?? 'GET';
  if (method !== 'GET') {
    writes.push(`${method} ${url.pathname.replace(/^\/\w+/, '')} as ${as}`);
    return json({});
  }
  if (url.pathname.endsWith('/developer/app-contexts')) {
    reads.push(`contexts?${url.searchParams.get('tenant')} as ${as}`);
    const account = as.endsWith('-b') ? 'Beta' : 'Alpha';
    const rows = ['default', 'second'].map((id) => ({ contextId: id, name: `${account} ${id}`, status: 'active' }));
    return json({ data: rows, nextCursor: null });
  }
  if (url.pathname.endsWith('/documents/doc-1')) {
    if (as.endsWith('-b')) {
      const init404 = { status: 404, headers: { 'Content-Type': 'application/json' } };
      return Promise.resolve(new Response(JSON.stringify({ message: 'Not found' }), init404));
    }
    return json({ id: 'doc-1', title: 'Alpha plan', status: 'ACTIVE', storeText: true, version: 1 });
  }
  if (url.pathname.endsWith('/documents/doc-1/text')) return json({ id: 'doc-1', text: 'Alpha body text' });
  return json({ data: [], nextCursor: null });
}

let signOut: ReturnType<typeof vi.spyOn>;

/** This tab comes to the front again. jsdom's page is always visible. */
const look = (): void => void document.dispatchEvent(new Event('visibilitychange'));

async function openApp(path: string): Promise<ReturnType<typeof userEvent.setup>> {
  const provider = new CognitoAuthProvider({
    developerApiBase: API_CONFIG.developerApiBase,
    productName: 'Test',
  });
  vi.spyOn(provider, 'getIdToken').mockImplementation(() => signedIn());
  vi.spyOn(provider, 'getCurrentUser').mockImplementation((() =>
    Promise.resolve({ id: person, sub: person, email: `${person}@example.com`, emailVerified: true })) as never);
  signOut = vi.spyOn(provider, 'signOut');
  setPartnerApiTokenMinter((tenantId, contextId) => provider.mintPartnerApiToken(tenantId, contextId));
  render(
    <QueryClientProvider client={createQueryClient()}>
      <IntlProvider>
        <MemoryRouter initialEntries={[path]}>
          <AuthProvider provider={provider}>
            <CurrentTenantProvider tenancyProvider={provider}>
              <CurrentContextProvider>
                <App />
              </CurrentContextProvider>
            </CurrentTenantProvider>
          </AuthProvider>
        </MemoryRouter>
      </IntlProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('combobox', { name: /context/i });
  return userEvent.setup();
}

async function openDocuments(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = await openApp('/documents');
  await screen.findByText(/no documents yet/i);
  return user;
}

/** Fill in the new-folder dialog (a Vectros API write, with a data token). */
async function fillFolder(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'New folder' }));
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByLabelText(/folder name/i), 'Reports');
  return within(dialog).getByRole('button', { name: 'Create folder' });
}

const switcher = (): HTMLElement => screen.getByRole('combobox', { name: /context/i });

beforeEach(() => {
  claim = 'live-a';
  person = 'sub-p';
  signedIn = () => Promise.resolve(idToken());
  accounts = 'usable';
  writes = [];
  reads = [];
  vi.stubGlobal('fetch', vi.fn(network));
});

afterEach(() => {
  clearVectrosApiTokenCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('an account switched in another tab', () => {
  it.each([
    ['with a token cached before the switch', false],
    ['that needs a new token', true],
  ])('a write %s is not sent; the app moves to the account and says so', async (_, dropToken) => {
    const user = await openDocuments();
    expect(switcher()).toHaveTextContent('Alpha default');
    const submit = await fillFolder(user);
    if (dropToken) clearVectrosApiTokenCache();
    claim = 'live-b';
    reads = [];
    await user.click(submit);

    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(writes).toEqual([]);
    await waitFor(() => expect(switcher()).toHaveTextContent('Beta default'));
    expect(reads.filter((r) => !r.endsWith('live-b'))).toEqual([]);
  });

  it.each([
    ['the sign-in moves to the test tenant of the same account', 'test-a'],
    ['the sign-in names no tenant', null],
  ])('%s: the write is sent and the page stays', async (_, to) => {
    const user = await openDocuments();
    const submit = await fillFolder(user);
    claim = to;
    await user.click(submit);
    await waitFor(() => expect(writes).toEqual(['POST /v1/folders as st-live-a']));
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
    // Hidden while the dialog is still closing.
    expect(screen.getByRole('combobox', { name: /context/i, hidden: true })).toHaveTextContent('Alpha default');
  });

  it('a detail page keeps its address but nothing of the old account', async () => {
    const user = await openApp('/documents/doc-1');
    expect(await screen.findAllByText('Alpha plan')).not.toHaveLength(0);
    expect(await screen.findByText('Alpha body text')).toBeInTheDocument();
    claim = 'live-b';
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(await screen.findByText(/couldn.t load this document/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Alpha');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it('lists the contexts of the account signed in to, live and test, and of no other account', async () => {
    const user = await openDocuments();
    await user.click(switcher());
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'Alpha default · Alpha (Live)',
      'Alpha second · Alpha (Live)',
      'Alpha default · Alpha (Test)',
      'Alpha second · Alpha (Test)',
    ]);
    // Nor is another account's list asked for: the server would answer for the wrong one.
    expect(new Set(reads.filter((r) => r.startsWith('contexts')))).toEqual(new Set(['contexts?live as live-a', 'contexts?test as live-a']));
  });
});

describe('the user was removed from the account the sign-in names', () => {
  it('and opens the app: it works at once, in an account they still have', async () => {
    // The memberships are read after the user, as they usually are.
    vi.mocked(fetch).mockImplementation((async (input: string, init?: RequestInit) => {
      if (input.endsWith('/memberships')) await new Promise((resolve) => setTimeout(resolve, 30));
      return network(input, init);
    }) as never);
    claim = 'live-gone';
    await openApp('/documents');
    await waitFor(() => expect(switcher()).toHaveTextContent('Alpha default'));
    expect(screen.queryByText(/couldn.t load/i)).not.toBeInTheDocument();
    expect(claim).toBe('live-a');
    expect(reads.filter((r) => !r.endsWith('live-a'))).toEqual([]);
  });
});

describe('this tab comes to the front', () => {
  const settle = (ms = 100): Promise<void> => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  it('the same person is signed in: nothing changes, and unsaved input stays', async () => {
    const user = await openDocuments();
    await fillFolder(user);
    reads = [];
    look();
    await settle();
    expect(screen.getByLabelText(/folder name/i)).toHaveValue('Reports');
    expect(reads).toEqual([]);
  });

  it('another person is signed in: the app shows them, with nothing of the first one', async () => {
    const user = await openDocuments();
    await fillFolder(user);
    person = 'sub-q';
    claim = 'live-b';
    look();
    await waitFor(() => expect(switcher()).toHaveTextContent('Beta default'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/alpha/i);
    await user.click(screen.getByRole('button', { name: /account menu|user menu|sub-q/i }));
    expect(await screen.findByText('sub-q@example.com')).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it.each(['none', 'unreadable'] as const)('another person, their accounts %s: nothing of the first one stays', async (theirs) => {
    const user = await openDocuments();
    await fillFolder(user);
    person = 'sub-q';
    claim = 'live-b';
    accounts = theirs;
    look();
    await waitFor(() => expect(document.body.textContent).not.toMatch(/alpha/i));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /account menu|user menu|sub-q/i }));
    expect(await screen.findByText('sub-q@example.com')).toBeInTheDocument();
  });

  it('nobody is signed in: the sign-in page shows, and no other session is ended', async () => {
    const user = await openDocuments();
    await fillFolder(user);
    signedIn = () => Promise.resolve(null);
    look();
    expect(await screen.findByLabelText(/password/i, { selector: 'input' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/alpha/i);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('no token at first, then one (another tab was signing in): nothing changes', async () => {
    const user = await openDocuments();
    await fillFolder(user);
    let looks = 0;
    signedIn = () => Promise.resolve(++looks === 1 ? null : idToken());
    look();
    await waitFor(() => expect(looks).toBe(2));
    await settle();
    expect(screen.getByLabelText(/folder name/i)).toHaveValue('Reports');
    expect(screen.getByRole('combobox', { name: /context/i, hidden: true })).toHaveTextContent('Alpha default');
  });

  it('the sign-in cannot be read: the page stays as it is', async () => {
    const user = await openDocuments();
    await fillFolder(user);
    signedIn = () => Promise.reject(new Error('Network error'));
    look();
    await settle(1300);
    expect(screen.getByLabelText(/folder name/i)).toHaveValue('Reports');
    expect(screen.getByRole('combobox', { name: /context/i, hidden: true })).toHaveTextContent('Alpha default');
  });
});

describe('a read that never answers', () => {
  let answer: Record<string, () => void>; // by tenant and context
  const pick = async (user: ReturnType<typeof userEvent.setup>, option: RegExp): Promise<void> => {
    await user.click(switcher());
    await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: option }));
  };
  const late = async (place: string): Promise<void> => {
    answer[place]!();
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
  };

  /** Every list of documents waits, and names the tenant and context it is for. */
  async function openWaiting(): Promise<ReturnType<typeof userEvent.setup>> {
    answer = {};
    vi.mocked(fetch).mockImplementation(((input: string, init?: RequestInit) => {
      const url = new URL(input);
      const json = (body: unknown): Response =>
        new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
      if (url.pathname.endsWith('/developer/scoped-token')) {
        return Promise.resolve(
          json({
            token: `st-${url.searchParams.get('tenant')}-${url.searchParams.get('context')}`,
            expiresAt: Math.floor(Date.now() / 1000) + 900,
            resolvedScope: { allowedActions: ['*'], identity: {} },
          }),
        );
      }
      if (!url.pathname.endsWith('/v1/documents')) return network(input, init);
      const place = new Headers(init?.headers).get('Authorization')!.replace('Bearer st-', '');
      const before = answer[place];
      return new Promise((resolve) => {
        answer[place] = () => {
          before?.();
          resolve(json({ data: [{ id: place, title: `plan of ${place}`, status: 'ACTIVE' }], nextCursor: null }));
        };
      });
    }) as never);
    const user = await openApp('/documents');
    await waitFor(() => expect(answer).toHaveProperty('live-default'));
    return user;
  }

  it('leaves the context switcher usable, and a late answer does not show under the new context', async () => {
    const user = await openWaiting();
    await pick(user, /second.*Live/);
    await waitFor(() => expect(answer).toHaveProperty('live-second'));
    expect(switcher()).toHaveTextContent('Alpha second');
    expect(switcher()).not.toHaveAttribute('aria-disabled');

    await late('live-default');
    expect(screen.queryByText(/plan of/)).not.toBeInTheDocument();
    await late('live-second');
    expect(await screen.findByText('plan of live-second')).toBeInTheDocument();
    expect(screen.queryByText('plan of live-default')).not.toBeInTheDocument();
  });

  it('two quick switches end on the second choice, whichever answer comes last', async () => {
    const user = await openWaiting();
    await pick(user, /second.*Live/);
    await pick(user, /default.*Test/);
    await waitFor(() => expect(Object.keys(answer).sort()).toEqual(['live-default', 'live-second', 'test-default']));
    await late('test-default');
    await late('live-second');
    await late('live-default');
    expect(switcher()).toHaveTextContent('Alpha default · Alpha (Test)');
    expect(screen.getByText('plan of test-default')).toBeInTheDocument();
    expect(screen.getAllByText(/plan of/)).toHaveLength(1);
  });

  it('a quick switch away and back shows the first context again', async () => {
    const user = await openWaiting();
    await pick(user, /second.*Live/);
    await pick(user, /default.*Live/);
    await waitFor(() => expect(answer).toHaveProperty('live-second'));
    await late('live-second');
    expect(screen.queryByText(/plan of/)).not.toBeInTheDocument();
    await late('live-default');
    expect(await screen.findByText('plan of live-default')).toBeInTheDocument();
    expect(screen.getAllByText(/plan of/)).toHaveLength(1);
  });
});
