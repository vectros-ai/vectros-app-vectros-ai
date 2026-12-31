// A delete answered late must not move a page that shows another item or context by then.
import { useMutation } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { TestProviders } from '../test/TestProviders';
import { useNavigateInPlace } from './useNavigateInPlace';
import type { Place } from './useNavigateInPlace';

let answer!: () => void;

function Detail(): React.JSX.Element {
  const [place, setPlace] = useState<Place>({ tenant: 'live', context: 'a', id: '2' });
  const navigateInPlace = useNavigateInPlace(place);
  const remove = useMutation({
    mutationFn: () => new Promise<void>((resolve) => (answer = resolve)),
    onMutate: () => place,
    onSuccess: (_data, _variables, madeIn) => navigateInPlace(madeIn, '/list'),
  });
  return (
    <>
      <button onClick={() => remove.mutate()}>Delete</button>
      <button onClick={() => setPlace({ tenant: 'live', context: 'b', id: '2' })}>Other context</button>
      <button onClick={() => setPlace({ tenant: 'test', context: 'a', id: '2' })}>Other tenant</button>
      <button onClick={() => setPlace({ tenant: 'live', context: 'a', id: '1' })}>Other item</button>
      <p>detail</p>
    </>
  );
}

async function deleteThen(...clicks: string[]): Promise<void> {
  render(
    <TestProviders>
      <Routes>
        <Route path="/" element={<Detail />} />
        <Route path="/list" element={<p>list</p>} />
      </Routes>
    </TestProviders>,
  );
  for (const name of ['Delete', ...clicks]) await userEvent.click(screen.getByRole('button', { name }));
  await act(async () => answer());
}

describe('useNavigateInPlace', () => {
  it('moves the page when it still shows the place the request was made in', async () => {
    await deleteThen();
    expect(await screen.findByText('list')).toBeInTheDocument();
  });

  it.each(['Other context', 'Other tenant', 'Other item'])('does nothing after a switch: %s', async (to) => {
    await deleteThen(to);
    expect(screen.getByText('detail')).toBeInTheDocument();
  });
});
