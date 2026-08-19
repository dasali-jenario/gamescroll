import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildFeedBatch,
  games,
  getGameById,
  NEW_PLAYER_VISIT_LIMIT,
  shouldPrioritizeTopGames,
} from './games'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('games catalog', () => {
  it('has unique ids', () => {
    const ids = games.map((g) => g.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('entries have required fields and matching src paths', () => {
    for (const game of games) {
      expect(game.id).toMatch(/^[a-z][a-z0-9-]*$/)
      expect(game.title.length).toBeGreaterThan(0)
      expect(game.tip.length).toBeGreaterThan(0)
      expect(game.src).toBe(`/games/${game.id}.html`)
      expect(game.accent).toMatch(/^#[0-9a-fA-F]{3,8}$/)
    }
  })

  it('getGameById finds known games and rejects unknown', () => {
    expect(getGameById(games[0].id)?.title).toBe(games[0].title)
    expect(getGameById('not-a-real-game')).toBeUndefined()
  })

  it('is backed by the generator-emitted officialCatalog', async () => {
    const { officialCatalog } = await import('./generated/officialCatalog')
    expect(officialCatalog).toHaveLength(games.length)
    expect(games.map((g) => g.id)).toEqual(officialCatalog.map((e) => e.id))
    for (let i = 0; i < games.length; i++) {
      expect(games[i].title).toBe(officialCatalog[i].title)
      expect(games[i].tip).toBe(officialCatalog[i].tip)
      expect(games[i].accent).toBe(officialCatalog[i].accent)
      expect(games[i].src).toBe(`/games/${officialCatalog[i].id}.html`)
    }
  })
})

describe('buildFeedBatch', () => {
  it('returns one item per catalog game with stable key shape', () => {
    const batch = buildFeedBatch(2)
    expect(batch).toHaveLength(games.length)
    expect(batch.every((item) => item.key.startsWith(`${item.game.id}-2-`))).toBe(
      true,
    )
    expect(new Set(batch.map((item) => item.game.id)).size).toBe(games.length)
  })

  it('pins preferGame first on round 0', () => {
    const preferGame = games[games.length - 1]
    vi.spyOn(Math, 'random').mockReturnValue(0.42)
    const batch = buildFeedBatch(0, preferGame)
    expect(batch[0].game.id).toBe(preferGame.id)
  })

  it('ignores preferGame outside round 0', () => {
    const preferGame = games[games.length - 1]
    // random ≈ 1 → Fisher–Yates is a no-op, so catalog order is preserved
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    const batch = buildFeedBatch(3, preferGame)
    expect(batch[0].game.id).toBe(games[0].id)
    expect(batch[0].key).toBe(`${games[0].id}-3-0`)
  })

  it('interleaves community games into the batch', () => {
    const community = [
      {
        id: 'ugc-demo',
        title: 'Demo',
        tip: 'Tap',
        src: 'https://example.com/g.html',
        accent: '#123456',
      },
    ]
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    const batch = buildFeedBatch(1, null, community)
    expect(batch.some((item) => item.game.id === 'ugc-demo')).toBe(true)
    expect(batch.length).toBeGreaterThan(games.length)
  })

  it('prefixes shuffled top games on round 0', () => {
    const topGames = [games[2]!, games[5]!, games[8]!]
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    const batch = buildFeedBatch(0, null, [], topGames)
    const prefixIds = batch.slice(0, topGames.length).map((item) => item.game.id)
    expect(prefixIds).toEqual(topGames.map((game) => game.id))
    expect(new Set(prefixIds).size).toBe(topGames.length)
    expect(batch[0].game.id).toBe(topGames[0]!.id)
    const restIds = batch.slice(topGames.length).map((item) => item.game.id)
    expect(restIds).not.toContain(topGames[0]!.id)
    expect(restIds).not.toContain(topGames[1]!.id)
    expect(restIds).not.toContain(topGames[2]!.id)
    expect(batch).toHaveLength(games.length)
  })

  it('keeps community after the top-game prefix', () => {
    const topGames = [games[0]!, games[1]!, games[2]!]
    const community = [
      {
        id: 'ugc-demo',
        title: 'Demo',
        tip: 'Tap',
        src: 'https://example.com/g.html',
        accent: '#123456',
      },
    ]
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    const batch = buildFeedBatch(0, null, community, topGames)
    const prefixIds = batch.slice(0, topGames.length).map((item) => item.game.id)
    expect(prefixIds).toEqual(topGames.map((game) => game.id))
    expect(prefixIds).not.toContain('ugc-demo')
    const demoIndex = batch.findIndex((item) => item.game.id === 'ugc-demo')
    expect(demoIndex).toBeGreaterThanOrEqual(topGames.length)
  })

  it('still pins preferGame first when top games are present', () => {
    const preferGame = games[games.length - 1]!
    const topGames = [games[0]!, games[1]!, preferGame]
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    const batch = buildFeedBatch(0, preferGame, [], topGames)
    expect(batch[0].game.id).toBe(preferGame.id)
    const prefixIds = batch.slice(0, topGames.length).map((item) => item.game.id)
    expect(prefixIds).toEqual([preferGame.id, games[0]!.id, games[1]!.id])
    expect(batch.filter((item) => item.game.id === preferGame.id)).toHaveLength(1)
  })

  it('does not repeat a community game that is also a top game', () => {
    const communityTop = {
      id: 'ugc-top',
      title: 'Top UGC',
      tip: 'Tap',
      src: 'https://example.com/g.html',
      accent: '#123456',
    }
    const topGames = [games[0]!, communityTop]
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    const batch = buildFeedBatch(0, null, [communityTop], topGames)
    expect(batch.filter((item) => item.game.id === 'ugc-top')).toHaveLength(1)
    expect(batch[1].game.id).toBe('ugc-top')
  })

  it('ignores top games outside round 0', () => {
    const topGames = [games[2]!, games[5]!]
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    const batch = buildFeedBatch(2, null, [], topGames)
    expect(batch[0].game.id).toBe(games[0]!.id)
    expect(batch.map((item) => item.game.id)).toEqual(games.map((game) => game.id))
  })

  it('matches the current shuffle when the top list is empty', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.42)
    const without = buildFeedBatch(0)
    vi.mocked(Math.random).mockReturnValue(0.42)
    const withEmpty = buildFeedBatch(0, null, [], [])
    expect(withEmpty.map((item) => item.game.id)).toEqual(
      without.map((item) => item.game.id),
    )
  })
})

describe('shouldPrioritizeTopGames', () => {
  it('qualifies visits 1 through the new-player limit', () => {
    expect(shouldPrioritizeTopGames(0)).toBe(false)
    expect(shouldPrioritizeTopGames(1)).toBe(true)
    expect(shouldPrioritizeTopGames(NEW_PLAYER_VISIT_LIMIT)).toBe(true)
    expect(shouldPrioritizeTopGames(NEW_PLAYER_VISIT_LIMIT + 1)).toBe(false)
  })
})
