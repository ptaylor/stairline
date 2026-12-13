/** Search is pure so it can be tested without a canvas or DOM. */

export function fold(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function searchEvents(prepared, query, limit = 200) {
  const folded = fold(query);
  if (!folded) return [];
  return prepared.events
    .filter((event) => event.searchText.includes(folded))
    .slice(0, limit);
}

/** Match the track itself, independent of whether it has an event. */
export function searchTracks(prepared, query) {
  const folded = fold(query);
  if (!folded) return [];
  return prepared.tracks.filter((track) => fold(track.name).includes(folded));
}
