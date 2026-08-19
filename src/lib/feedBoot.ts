import type { Game } from '../games'

/**
 * Resolve community UGC, optional shared-slug pin, and optional top-game list.
 * Community, share, and top fetches run in parallel when requested.
 */
export async function resolveFeedBoot(opts: {
  preferGame: Game | null
  sharedParam: string | null
  fetchCommunity: () => Promise<Game[]>
  fetchShared: (slug: string) => Promise<Game | null>
  fetchTop?: () => Promise<Game[]>
  prioritizeTop?: boolean
}): Promise<{ community: Game[]; prefer: Game | null; topGames: Game[] }> {
  const needShare = !opts.preferGame && Boolean(opts.sharedParam)
  const communityPromise = opts.fetchCommunity()
  const sharePromise = needShare
    ? opts.fetchShared(opts.sharedParam!)
    : Promise.resolve(null)
  const topPromise =
    opts.prioritizeTop && opts.fetchTop
      ? opts.fetchTop()
      : Promise.resolve([] as Game[])

  const [community, shared, topGames] = await Promise.all([
    communityPromise,
    sharePromise,
    topPromise,
  ])

  return {
    community,
    prefer: opts.preferGame ?? shared,
    topGames,
  }
}
