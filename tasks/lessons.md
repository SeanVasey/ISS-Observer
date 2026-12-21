# Lessons Learned

Accumulated patterns from corrections and mistakes. Review at session start.

## CSS Safe Area Handling

- **Pattern**: Don't stack `env(safe-area-inset-*)` on multiple nested elements. Apply the safe area inset once, on the outermost element that touches the edge (e.g., the footer for bottom inset, the hero for top inset).
- **Why**: Stacking body padding + container padding + footer padding creates excessive whitespace on all devices, not just notched ones.
- **Refinement (PR #35)**: "Outermost element" must not be a shared container when its children paint distinct full-width backgrounds. Horizontal insets on `#app` inset the hero's white surface away from the screen edge in landscape, exposing the gray body background beside it. Fold the inset into each section's own padding instead (`calc(5vw + var(--safe-left))` on `.hero`/`main`, plain inset on `.app-footer`) so backgrounds bleed edge-to-edge while content clears the notch. Still applied once per edge per element — never stacked.

## URL Params vs Saved State Precedence

- **Pattern**: When a feature writes URL parameters (share links, deep links), every parameter written must be consumed on load, and explicit URL state must take precedence over persisted local state (localStorage). Add a regression test for the parse path.
- **Why**: The original share link wrote a `pass` param nothing ever read, and `init()` loaded the saved location *after* URL hydration — so share links silently showed the recipient's own saved location. The half of the feature that writes state is easy to demo; the half that consumes it is the part that breaks silently.
- **Corollary**: Leaving shared mode (user picks their own location) should clean the share params via `history.replaceState` so a refresh doesn't resurrect stale context.

## Sticky Positioning Inside Overflow Containers

- **Pattern**: `position: sticky` fails silently inside any ancestor with `overflow` other than `visible` (e.g. `#app { overflow-x: hidden }`). Put sticky bars outside such containers (body level).
- **Why**: The ancestor becomes the scrollport for stickiness; since it doesn't scroll vertically itself, the element never sticks.

## Version Synchronization

- **Pattern**: When bumping the version, update all locations in a single commit: `package.json`, `index.html` version pill, `sw.js` cache name, `README.md` badge, and `CHANGELOG.md`.
- **Why**: Inconsistent versions across files cause confusion and can break cache invalidation in the service worker.

## Offline asset requests

- Module and stylesheet requests can include an Origin header that was absent during precaching. For the explicit list of same-origin public assets, matching without Vary allows an offline reload. Test by turning off networking and reloading the production build in a browser.

## Field testing

- Check both the full geometric pass and the portion that is sunlit while the observer is in darkness. A high peak can be invisible. Keep the search margin on both sides of the forecast.
- Test a globe camera during fast playback at phone widths and high zoom. A mathematically visible marker can sit beneath the map controls.
- Verify the downloaded artifact anonymously as well as testing the signed-in deployment. A healthy server response inside the build environment does not establish that a reviewer can cross an access gateway.
- Hold several tabs open during service-worker updates. A failed precache must preserve the working version and an older client can still need a lazy module.
- Set the release version in package.json and its lockfile, then update the README and changelog. Vite writes the same version into the page and service worker.
- Keep device permission feedback beside the action and test the denied state in a short phone viewport. On success, check that the new pin is visible even if the previous camera faced another continent.
- Treat an open viewing guide as one sighting. Stop at its fade, ignore a late wake-lock grant after cancellation and never switch to a later flight while the user is watching.
