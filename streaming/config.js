/* What to Watch — settings.
   The TMDB key is public on this static page. Change it here if it ever stops working. */
window.TMDB_CONFIG = {
  apiKey: "b8ce0ed191cb360edc243789be2e6b14", // TMDB API v3 key
  region: "US",                              // country used for watch providers
  language: "en-US",
  apiBase: "https://api.themoviedb.org/3",
  imageBase: "https://image.tmdb.org/t/p",
  thumbSize: "w185",                         // card posters
  posterSize: "w342",                        // poster in the detail view
  backdropSize: "w780",                      // backdrop in the detail view
  logoSize: "w92",                           // service logos
  listSize: 12,                              // titles per category tab
  cacheMinutes: 360                          // keep cached responses this long
};
