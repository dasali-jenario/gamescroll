import { officialCatalog } from './generated/officialCatalog'

export type Game = {
  id: string
  title: string
  tip: string
  src: string
  accent: string
}

/** Official feed catalog — metadata emitted by `scripts/generate-games.mjs`. */
export const games: Game[] = officialCatalog.map((entry) => ({
  ...entry,
  src: `/games/${entry.id}.html`,
}))

export type FeedItem = {
  key: string
  game: Game
}

export function getGameById(id: string): Game | undefined {
  return games.find((game) => game.id === id)
}

function shuffleGames(list: Game[]): Game[] {
  const shuffled = [...list]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

/** Insert ~1 community game after every `every` official games. */
export function interleaveCommunity(
  official: Game[],
  community: Game[],
  every = 5,
): Game[] {
  if (!community.length) return official
  const out: Game[] = []
  let u = 0
  for (let i = 0; i < official.length; i++) {
    out.push(official[i])
    if ((i + 1) % every === 0 && community.length) {
      out.push(community[u % community.length])
      u += 1
    }
  }
  return out
}

/** First N calendar-day visits get a shuffled top-game prefix. */
export const NEW_PLAYER_VISIT_LIMIT = 3

export function shouldPrioritizeTopGames(visits: number): boolean {
  return visits > 0 && visits <= NEW_PLAYER_VISIT_LIMIT
}

/**
 * Build a shuffled batch of catalog games for the infinite feed.
 * `preferGame` pins a game first on round 0 (official or UGC).
 * `community` are approved UGC games interleaved into the batch.
 * `topGames` on round 0 are shuffled onto the front before that interleave.
 */
export function buildFeedBatch(
  round: number,
  preferGame?: Game | null,
  community: Game[] = [],
  topGames: Game[] = [],
): FeedItem[] {
  const useTop = round === 0 && topGames.length > 0
  const topIds = new Set(useTop ? topGames.map((game) => game.id) : [])
  const prefix = useTop ? shuffleGames(topGames) : []
  const restOfficial = useTop
    ? shuffleGames(games.filter((game) => !topIds.has(game.id)))
    : shuffleGames(games)
  const communityRest = community.filter((game) => !topIds.has(game.id))
  const mixed = [
    ...prefix,
    ...interleaveCommunity(restOfficial, communityRest, 5),
  ]

  if (preferGame && round === 0) {
    const without = mixed.filter((game) => game.id !== preferGame.id)
    without.unshift(preferGame)
    return without.map((game, i) => ({
      key: `${game.id}-${round}-${i}`,
      game,
    }))
  }

  return mixed.map((game, i) => ({ key: `${game.id}-${round}-${i}`, game }))
}
