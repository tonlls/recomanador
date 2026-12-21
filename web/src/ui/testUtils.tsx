import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import type { Item, MediaType } from '../domain/types'

export function makeItem(type: MediaType, id: string, title: string, extra: Partial<Item> = {}): Item {
  return { key: `${type}:${id}`, type, id, title, genres: [], popularity: 0.5, url: `https://example.com/${id}`, ...extra }
}

export function freshClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

export function renderWithClient(ui: ReactElement, client = freshClient()) {
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}
