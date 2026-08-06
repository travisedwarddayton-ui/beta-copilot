/**
 * The service worker, X4.a and S11.4.
 *
 * Caching the day is pointless if the application cannot load to show it. The
 * day was being cached in IndexedDB and a reload in a coverage hole failed on
 * the first request for the page, so the representative in the country between
 * Vienne and Valence got a browser error rather than the route they were
 * driving.
 *
 * Two strategies, because the two kinds of request fail differently.
 *
 * The shell is cached first and revalidated in the background. It changes only
 * when a release changes it, and a rep opening the app on a bad connection
 * should get yesterday's interface immediately rather than wait for a network
 * that is not going to answer.
 *
 * The API is network first. Stale data is worse than no data for a plan, and
 * the application already has its own cache of the day with an age on it, so
 * this must not silently serve an old answer that the interface would then
 * present as current.
 *
 * Nothing here caches a POST. Audio, notes and consent are not in this cache at
 * any point, which keeps S14.3 true of the browser as well as the server.
 */
const SHELL = "beta-shell-v1";

self.addEventListener("install", (event) => {
  // The shell only. Hashed assets arrive through the fetch handler as they are
  // first requested, so a release does not have to enumerate its own filenames.
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/", "/index.html"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;                  // never a note, never audio

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // Maps and the like are theirs

  // The API is network first and is never served stale: the interface keeps its
  // own copy of the day with an age attached, and a silently old plan here
  // would be presented as current.
  const isApi = ["/plan", "/debrief", "/voice", "/injection", "/health", "/transcribe", "/dev-login"]
    .some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`));
  if (isApi) return;

  event.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req)
      .then((res) => {
        if (res && res.ok) void cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);

    // Cache first for the shell, and revalidated behind the rep's back.
    if (hit) { void fresh; return hit; }
    const res = await fresh;
    if (res) return res;

    // A navigation with nothing cached still gets the shell if we have it, so
    // the application can start and explain itself rather than showing the
    // browser's offline page.
    if (req.mode === "navigate") {
      const shell = await cache.match("/index.html");
      if (shell) return shell;
    }
    return new Response("", { status: 504, statusText: "hors connexion" });
  })());
});
