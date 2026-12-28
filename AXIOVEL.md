# Axiovel fork of Skybrush Live

Axio Control is Axiovel's production ground GUI for indoor drone-light shows.
It is developed inside the AxioStack superproject, which pins it together with
`axio-server`, the RTLS firmware and ArduPilot. Cross-repo facts (message
formats, show files, timing, simulation) live in AxioStack `contracts/`, not
here.

## What the fork adds

| Area                                                                                                  | Code                                                | Contract (AxioStack `contracts/`)                                                           |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| RTLS tags and anchors panels, fleet health, anchor health and manual sleep/wake                       | `src/features/rtls/`, `src/views/rtls/`             | `rtls-fleet-health.md`, `rtls-client-api.md`                                                |
| Anchor lock: lock/unlock, frozen anchor actions, show step                                            | `src/features/rtls/`, `src/views/show-control/`     | `rtls-client-api.md` (`X-RTLS-LOCK`, `anchorLock`)                                          |
| Cell settings: ranging rate and anchor TX level for the whole cell                                    | `src/features/rtls/`                                | `rtls-client-api.md` (`X-RTLS-CELL`, `cellSettings`)                                        |
| Anchor survey: sketch, run, fit, commit gate, commit, then the lock; survey state of anchors and tags | `src/features/rtls/`, `src/views/rtls/`             | `rtls-client-api.md` (`X-RTLS-SURVEY`, `survey` in `X-RTLS-INF`), `rtls-anchor-geometry.md` |
| `.gdm` shows: load, preview, upload gate                                                              | `src/features/show/gdm/`                            | `gdm-format.md`, `show-artifacts.md`                                                        |
| Venue: import a hall, its plan and stages, align them with the anchors                                | `src/features/venue-plan/`, `src/views/venue-plan/` | `venue-package.md`; the steps are in axio-showkit `docs/VENUES.md`                          |
| 3D view: live drones, show preview, limits and marks in the hall                                      | `src/features/three-d/`, `src/views/three-d/`       | `venue-package.md`                                                                          |
| Show music on the server's player                                                                     | `src/features/show-audio/`                          | `show-timing.md`                                                                            |
| ArduPilot flight-firmware update                                                                      | `src/features/firmware-update/`                     | none; the server's `X-AP-OTA` handler is the other half                                     |
| In-app E2E bridge                                                                                     | `src/e2e/` (see its README)                         | `control-e2e-bridge.md`                                                                     |

## Rules

- Keep upstream compatibility: protocol identifiers, file formats and the
  `@skybrush` packages stay as upstream has them.
- Keep upstream-owned files close to upstream so merges stay cheap. Fork notes
  go in this file or next to fork code, never in `CHANGELOG.md`; upstream's
  `AGENTS.md` carries only the pointer to this file.
- The anchors own the geometry: each stores its position and a survey ID and
  advertises them, and a tag builds its table from the air. The GUI never
  writes a position: the server ranges, fits and writes the anchors'
  positions, at the operator's Commit; Control sends the sketch and shows the
  server's state. A tag keeps no anchor list and no per-anchor bias, so
  Control shows, edits and requires none; the anchors a tag's masks name come
  from the table its own telemetry reports.
- The ground only monitors devices and sends the operator's explicit commands;
  nothing in Control acts on a device by itself. Sleeping anchors always asks
  first, and `SLEEP` is never written from the parameter dialog.
- Every command that changes a drone's state is confirmed; no setting turns
  it off. A command to every drone (show panel in broadcast, toolbar with the
  header broadcast on) takes a second click on the same button within 3 s
  (`src/features/uav-control/two-click.ts`); other commands ask through
  `confirmDroneCommand` (`src/features/uav-control/confirm.ts`), naming the
  drones they reach. Hold and Land for the selection take one click: they are
  the abort, and a mistaken one is safe. Light signals and read-only console
  queries are sent without asking.
- Control disables anchor changes while locked; the show gate is the server's
  verdict.
- Nothing in application code imports `src/e2e/`; the bridge is compiled in
  only with `AXIO_E2E=1`.

## Build, run, test

Upstream's `AGENTS.md` says never to build, run or add tests. That does not
apply here: test what you change, in simulation first, then on hardware.

- `npm test` runs Jest. CI does not run it; CI runs only `format:check`,
  `lint:check` and `type:check`, so run all four yourself.
- To see a change working, drive the app through the `axio-e2e` harness
  (`repos/sw/axio-e2e`). It builds Control with the bridge, starts a server at
  the fidelity you pick (`mock`, `virtual` or `sim`) and gives back state and
  screenshots. Only the `sim` profile says anything about the production stack.
