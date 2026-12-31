// ---------------------------------------------------------------------------
// ContextSwitcher — top-nav control for switching the active AppContext.
//
// The data-plane analogue of admin-app's TenantSwitcher, but at the CONTEXT
// grain — and it spans tenants: the same context name (e.g. `default`) exists in
// both the live and test tenant, so every option is labelled with its tenant
// kind (Live/Test), or with the account's name too for a user in several accounts,
// and the control identifies a `(tenant, context)` pair.
// Selecting one swaps the active selection (a token swap — see
// CurrentContextProvider).
//
// Visibility:
//   - loading → render nothing.
//   - zero reachable contexts → nothing, or the account for a user in several.
//   - exactly one reachable context → a static label (nothing to switch).
//   - two or more → a dropdown; selecting one triggers the switch.
//
// The enumeration + switch live in useCurrentContext(); this component is pure
// presentation over that state.
// ---------------------------------------------------------------------------

import { FormControl, MenuItem, Select, Typography } from '@mui/material';
import type { SelectChangeEvent } from '@mui/material';
import { useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';

import { useCurrentContext, useCurrentTenant } from '../auth';
import type { AppContextOption, TenantMembership } from '../auth';
import { useSaving } from '../lib/useSaving';

/** Stable unique key for a (tenant, context) option — contextId alone is not
 *  unique (the same context exists in more than one tenant). */
function slotKey(option: Pick<AppContextOption, 'tenantId' | 'contextId'>): string {
  return `${option.tenantId}|${option.contextId}`;
}

/** Human label for a tenant kind. */
function kindLabel(intl: IntlShape, kind: AppContextOption['tenantKind']): string {
  return intl.formatMessage({ id: kind === 'live' ? 'context.tenantLive' : 'context.tenantTest' });
}

/** How much of an account id tells two accounts with the same name apart. */
const SHORT_ID_LENGTH = 8;

/** The account's name: the server labels a tenant "<account> (Live)" or "<account> (Test)". */
function accountName(m: TenantMembership): string {
  return m.tenantName.replace(/\s*\((Live|Test)\)\s*$/, '').trim();
}

/**
 * What names each tenant. Within one account the kind is enough (null here). For a user
 * in several, it is the server's label, which names the account and the kind, with the
 * start of the account id where two accounts have the same name.
 */
function accountLabels(memberships: ReadonlyArray<TenantMembership>): ReadonlyMap<string, string> | null {
  if (new Set(memberships.map((m) => m.partnerId)).size < 2) return null;
  const named = memberships.filter((m) => m.tenantName);
  return new Map(
    named.map((m) => {
      const shared = named.some((o) => o.partnerId !== m.partnerId && accountName(o) === accountName(m));
      return [
        m.tenantId,
        shared && m.partnerId ? `${m.tenantName} (${m.partnerId.slice(0, SHORT_ID_LENGTH)})` : m.tenantName,
      ];
    }),
  );
}

/**
 * Build a label resolver that appends the (unique) context id ONLY to options
 * whose "<name> · <tenant>" label collides with another's — so distinct contexts
 * that happen to share a display name stay distinguishable, with no id bloat on
 * the common (unique) case.
 */
function makeLabeler(
  intl: IntlShape,
  contexts: ReadonlyArray<AppContextOption>,
  accounts: ReadonlyMap<string, string> | null,
): (option: AppContextOption) => string {
  const baseLabel = (c: AppContextOption): string =>
    `${c.name} · ${accounts?.get(c.tenantId) ?? kindLabel(intl, c.tenantKind)}`;
  const counts = new Map<string, number>();
  for (const c of contexts) {
    const base = baseLabel(c);
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  return (option) => {
    const base = baseLabel(option);
    return (counts.get(base) ?? 0) > 1 ? `${base} (${option.contextId})` : base;
  };
}

export function ContextSwitcher(): React.JSX.Element | null {
  const { context, activeTenantId, setContext, contexts, loading } = useCurrentContext();
  const { memberships, tenant } = useCurrentTenant();
  const saving = useSaving();
  const intl = useIntl();
  const accounts = accountLabels(memberships);

  // With no context to offer, someone in several accounts still sees which one this is.
  const account = tenant === null ? undefined : accounts?.get(tenant);
  if (!loading && contexts.length === 0 && account) {
    return (
      <Typography variant="body2" sx={{ color: 'inherit', fontWeight: 600 }}>
        {account}
      </Typography>
    );
  }

  // Nothing to show until a context resolves; an empty/error state is surfaced
  // by the page content, not the AppBar control.
  if (loading || contexts.length === 0 || context === null || activeTenantId === null) return null;

  const label = intl.formatMessage({ id: 'layout.contextSwitcherLabel' });
  const active =
    contexts.find((c) => c.tenantId === activeTenantId && c.contextId === context) ?? null;
  const labelFor = makeLabeler(intl, contexts, accounts);

  // Single reachable context → a static label (collapses the switcher). Still
  // shows the tenant kind so the user knows which tenant they're in.
  if (contexts.length === 1) {
    const only = contexts[0];
    return (
      <Typography variant="body2" sx={{ color: 'inherit', fontWeight: 600 }} aria-label={label}>
        {only ? labelFor(only) : context}
      </Typography>
    );
  }

  const handleChange = (event: SelectChangeEvent): void => {
    if (saving) return;
    const nextKey = event.target.value;
    const next = contexts.find((c) => slotKey(c) === nextKey);
    // Select fires onChange only on a real change, but guard anyway: re-selecting
    // the active option would needlessly drop the token cache + refetch.
    if (next && (next.tenantId !== activeTenantId || next.contextId !== context)) {
      setContext(next);
    }
  };

  return (
    <FormControl size="small" variant="standard">
      <Select
        value={active ? slotKey(active) : ''}
        onChange={handleChange}
        variant="standard"
        // Off while a save is under way, so that its page is there to tell how it ended.
        disabled={saving}
        // aria-label on the combobox so the control is reachable without a
        // visible <label> in the dense AppBar (WCAG 4.1.2).
        inputProps={{ 'aria-label': label }}
        sx={{
          color: 'inherit',
          fontWeight: 600,
          '& .MuiSelect-icon': { color: 'inherit' },
        }}
      >
        {contexts.map((c) => (
          <MenuItem key={slotKey(c)} value={slotKey(c)}>
            {labelFor(c)}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
