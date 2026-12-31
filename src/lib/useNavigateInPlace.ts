import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

/** What a page shows: an item, by its id, in a tenant and a context. */
export interface Place {
  readonly tenant: string;
  readonly context: string;
  readonly id: string;
}

/**
 * `navigate`, for use when a request has finished. A mutation's `onSuccess` still runs
 * after its page is gone or shows another item or context, and would then move that page. Pass
 * the place the request was made in: this does nothing unless the page still shows it.
 */
export function useNavigateInPlace({ tenant, context, id }: Place): (madeIn: Place, to: string) => void {
  const navigate = useNavigate();
  const shown = useRef<Place | null>(null);
  useEffect(() => {
    shown.current = { tenant, context, id };
    return () => {
      shown.current = null;
    };
  }, [tenant, context, id]);
  return useCallback(
    (madeIn, to) => {
      const now = shown.current;
      if (now?.tenant === madeIn.tenant && now.context === madeIn.context && now.id === madeIn.id) void navigate(to);
    },
    [navigate],
  );
}
