/**
 * Where the representative is, and how they get to the next stop.
 *
 * Two separate things that both come down to a coordinate.
 *
 * The position is asked for once, when the day is loaded, and the plan is built
 * around it: without it the first drive of the morning is unknown, so it was
 * counted as zero and the day appeared to begin at the first customer's door.
 * Permission may be refused, and the day still works: the plan is a plan
 * either way, it just cannot cost the drive out.
 *
 * Navigation hands off to the map the rep already uses rather than drawing one.
 * A copilot that builds its own turn by turn is a copilot competing with Google
 * on the one thing Google is unarguably better at, and losing that comparison
 * in a car. The link is the documented Maps URL scheme, which needs no key and
 * opens the installed app on Android and iOS and the website on a desktop.
 *
 * Specification: R2.2, R35.1. Evidence: S6.1.1, S11.3.
 */

export interface Geo { lat: number; lon: number }

export type PositionFailure = "unsupported" | "denied" | "unavailable" | "timeout";

/**
 * The current position, or a reason there is none.
 *
 * Resolves rather than rejects, because a refused permission is an ordinary
 * outcome of asking and not an error condition: the caller carries on and
 * plans a day without a starting point.
 */
export function currentPosition(
  timeoutMs = 8000,
): Promise<{ geo: Geo } | { failure: PositionFailure }> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve({ failure: "unsupported" });
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ geo: { lat: pos.coords.latitude, lon: pos.coords.longitude } }),
      (err) => resolve({
        failure: err.code === err.PERMISSION_DENIED ? "denied"
          : err.code === err.TIMEOUT ? "timeout" : "unavailable",
      }),
      // A stale fix from a few minutes ago is fine for planning a day and much
      // faster than waiting for a fresh one at the kerb.
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 300_000 },
    );
  });
}

const coord = (g: Geo) => `${g.lat.toFixed(6)},${g.lon.toFixed(6)}`;

/**
 * Directions to one stop.
 *
 * The destination is given as a coordinate with the business name as the label,
 * rather than as a name to be searched: a search for "Garage Dupont" near Lyon
 * can find the wrong Garage Dupont, and the coordinate is the thing the plan
 * was actually built on.
 */
export function directionsTo(destination: Geo, origin?: Geo, label?: string): string {
  const params = new URLSearchParams({
    api: "1",
    destination: coord(destination),
    travelmode: "driving",
  });
  if (origin) params.set("origin", coord(origin));
  if (label) params.set("destination_place_id", "");
  params.delete("destination_place_id");
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * The whole day as one route.
 *
 * Maps takes intermediate stops as waypoints in order, which is the point: the
 * sequence was computed here and handing over only the final destination would
 * throw it away and let the map re optimise into a different day.
 *
 * Maps caps the waypoints it will accept in a URL, so a long day is truncated
 * and says so rather than silently dropping the afternoon.
 */
export const MAX_WAYPOINTS = 9;

export function directionsForDay(
  stops: Geo[], origin?: Geo,
): { url: string; truncatedAfter: number | null } | null {
  if (stops.length === 0) return null;
  const destination = stops[stops.length - 1]!;
  const middle = stops.slice(0, -1);
  const kept = middle.slice(0, MAX_WAYPOINTS);

  const params = new URLSearchParams({
    api: "1",
    destination: coord(destination),
    travelmode: "driving",
  });
  if (origin) params.set("origin", coord(origin));
  if (kept.length) params.set("waypoints", kept.map(coord).join("|"));

  return {
    url: `https://www.google.com/maps/dir/?${params.toString()}`,
    truncatedAfter: middle.length > kept.length ? kept.length : null,
  };
}
