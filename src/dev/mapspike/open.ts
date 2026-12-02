// Whether the busy-map spike is open (plan.md, RS). Dev builds only, at ?map-spike: the dev server
// sends the cross-origin isolation headers SharedArrayBuffer needs only for that URL, so the
// console's `mapspike` reloads the page there rather than opening over the game.
export const mapSpikeOpen =
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('map-spike');
