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
  poolSize: 40,                              // titles loaded per category tab for filtering
  catalogParallel: 6,                        // US provider lookups run at once for catalog cards
  searchSize: 40,                            // titles loaded per search
  searchPages: 2,                            // TMDB search pages combined per search
  cacheMinutes: 360,                         // keep cached responses this long
  sportsCacheMinutes: 5,                     // keep sports schedules this long
  sportsDays: 7                              // days of upcoming games to show
};
