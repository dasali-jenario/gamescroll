import { describe, expect, it, vi } from 'vitest'
import { resolveFeedBoot } from './lib/feedBoot'
import {
  UGC_FEED_COLUMNS,
  UGC_MOD_COLUMNS,
  UGC_MY_COLUMNS,
  topRowsToGames,
} from './lib/ugc'
import { games, type Game } from './games'
import type { UgcGameRow } from './lib/supabase'

const demo: Game = {
  id: 'demo',
  title: 'Demo',
  tip: 'Tap',
  src: '/games/demo.html',
  accent: '#123',
}

describe('resolveFeedBoot', () => {
  it('fetches community only when the shared game is already known', async () => {
    const fetchCommunity = vi.fn(async () => [demo])
    const fetchShared = vi.fn(async () => demo)
    const result = await resolveFeedBoot({
      preferGame: demo,
      sharedParam: 'demo',
      fetchCommunity,
      fetchShared,
    })
    expect(fetchCommunity).toHaveBeenCalledOnce()
    expect(fetchShared).not.toHaveBeenCalled()
    expect(result.prefer).toBe(demo)
    expect(result.community).toEqual([demo])
    expect(result.topGames).toEqual([])
  })

  it('fetches community and shared slug in parallel when needed', async () => {
    let communityStarted = 0
    let shareStarted = 0
    let bothInFlight = false

    const fetchCommunity = vi.fn(async () => {
      communityStarted += 1
      await Promise.resolve()
      if (shareStarted === 1 && communityStarted === 1) bothInFlight = true
      return [demo]
    })
    const shared: Game = { ...demo, id: 'ugc-share', title: 'Shared' }
    const fetchShared = vi.fn(async () => {
      shareStarted += 1
      await Promise.resolve()
      if (shareStarted === 1 && communityStarted === 1) bothInFlight = true
      return shared
    })

    const result = await resolveFeedBoot({
      preferGame: null,
      sharedParam: 'ugc-share',
      fetchCommunity,
      fetchShared,
    })

    expect(fetchCommunity).toHaveBeenCalledOnce()
    expect(fetchShared).toHaveBeenCalledWith('ugc-share')
    expect(bothInFlight).toBe(true)
    expect(result.prefer?.id).toBe('ugc-share')
  })

  it('skips share fetch when there is no shared param', async () => {
    const fetchCommunity = vi.fn(async () => [])
    const fetchShared = vi.fn(async () => demo)
    const result = await resolveFeedBoot({
      preferGame: null,
      sharedParam: null,
      fetchCommunity,
      fetchShared,
    })
    expect(fetchShared).not.toHaveBeenCalled()
    expect(result.prefer).toBeNull()
  })

  it('fetches top games in parallel with community when prioritizing', async () => {
    let communityStarted = 0
    let topStarted = 0
    let bothInFlight = false
    const top: Game = { ...demo, id: 'pong', title: 'Pocket Pong' }

    const fetchCommunity = vi.fn(async () => {
      communityStarted += 1
      await Promise.resolve()
      if (topStarted === 1 && communityStarted === 1) bothInFlight = true
      return [demo]
    })
    const fetchTop = vi.fn(async () => {
      topStarted += 1
      await Promise.resolve()
      if (topStarted === 1 && communityStarted === 1) bothInFlight = true
      return [top]
    })
    const fetchShared = vi.fn(async () => demo)

    const result = await resolveFeedBoot({
      preferGame: null,
      sharedParam: null,
      fetchCommunity,
      fetchShared,
      fetchTop,
      prioritizeTop: true,
    })

    expect(fetchTop).toHaveBeenCalledOnce()
    expect(fetchShared).not.toHaveBeenCalled()
    expect(bothInFlight).toBe(true)
    expect(result.topGames).toEqual([top])
    expect(result.community).toEqual([demo])
  })

  it('skips top fetch when visits are past the new-player window', async () => {
    const fetchCommunity = vi.fn(async () => [])
    const fetchShared = vi.fn(async () => demo)
    const fetchTop = vi.fn(async () => [demo])
    const result = await resolveFeedBoot({
      preferGame: null,
      sharedParam: null,
      fetchCommunity,
      fetchShared,
      fetchTop,
      prioritizeTop: false,
    })
    expect(fetchTop).not.toHaveBeenCalled()
    expect(result.topGames).toEqual([])
  })
})

describe('UGC select columns', () => {
  it('keeps feed selects free of heavy conversation/brief fields', () => {
    expect(UGC_FEED_COLUMNS).toContain('slug')
    expect(UGC_FEED_COLUMNS).toContain('html_path')
    expect(UGC_FEED_COLUMNS).not.toContain('conversation')
    expect(UGC_FEED_COLUMNS).not.toContain('brief')
  })

  it('mod selects include brief (gate context) but never conversation', () => {
    expect(UGC_MOD_COLUMNS).toContain('published_at')
    expect(UGC_MOD_COLUMNS).toContain('brief')
    expect(UGC_MOD_COLUMNS).not.toContain('conversation')
  })

  it('includes the playable fields feed mapping needs', () => {
    for (const col of [
      'id',
      'slug',
      'title',
      'tip',
      'accent',
      'html_path',
      'html_url',
      'updated_at',
      'status',
      'source',
    ]) {
      expect(UGC_FEED_COLUMNS.split(',')).toContain(col)
    }
  })
})

function topRow(
  overrides: Pick<UgcGameRow, 'slug' | 'source'> & Partial<UgcGameRow>,
): UgcGameRow {
  return {
    id: overrides.id ?? overrides.slug,
    creator_id: overrides.source === 'official' ? null : 'creator',
    slug: overrides.slug,
    title: overrides.title ?? 'Title',
    tip: overrides.tip ?? 'Tip',
    accent: overrides.accent ?? '#123456',
    status: overrides.status ?? 'approved',
    source: overrides.source,
    html_path: overrides.html_path ?? `official/${overrides.slug}.html`,
    html_url: overrides.html_url ?? null,
    brief: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    published_at: '2026-01-01T00:00:00Z',
    approved_at: '2026-01-01T00:00:00Z',
    rejection_note: null,
    is_top_game: true,
  }
}

describe('topRowsToGames', () => {
  it('maps official slugs through the static catalog and skips unknown ids', () => {
    const mapped = topRowsToGames([
      topRow({ slug: games[0]!.id, source: 'official', title: 'Wrong title' }),
      topRow({ slug: 'not-a-real-game', source: 'official' }),
    ])
    expect(mapped).toHaveLength(1)
    expect(mapped[0]).toEqual(games[0])
  })

  it('maps user rows that have a playable src', () => {
    const mapped = topRowsToGames([
      topRow({
        slug: 'ugc-hit',
        source: 'user',
        html_url: 'https://example.com/g.html',
        html_path: 'user/ugc-hit.html',
      }),
    ])
    expect(mapped).toHaveLength(1)
    expect(mapped[0]!.id).toBe('ugc-hit')
    expect(mapped[0]!.src).toBeTruthy()
  })
})
