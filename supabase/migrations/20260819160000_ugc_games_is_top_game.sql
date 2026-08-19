-- Curated “top game” flag for the new-player feed prefix.
-- Anon can read it via public_select_playable; mods can set it via
-- moderators_update_status. Default false so the live feed is unchanged
-- until rows are designated.

alter table public.ugc_games
  add column if not exists is_top_game boolean not null default false;

create index if not exists ugc_games_is_top_game_idx
  on public.ugc_games (is_top_game)
  where is_top_game = true;

comment on column public.ugc_games.is_top_game is
  'Curated highlight. When true, shuffled onto the front of the feed for a device''s first 3 calendar-day visits.';
