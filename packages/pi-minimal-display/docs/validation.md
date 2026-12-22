# Validation

Version: `0.2.8`. Questionnaire cards default to compact; the actual `@juicesharp/rpiv-ask-user-question@2.13.8` answer/cancel and collapse/reopen paths were checked on Linux x64 with Node 24.19.0 and Pi 1.2.0. Accepts Pi 1.2.0's model-request event handler; 0.2.x adds completed-failure cards with local failure counts and render-time model-request event folding. Pi 1.11.0 is the pinned development host for CI. The earlier Pi 1.2.0 change also passed the package check on Pi 0.99.1 and 1.1.0 before its host pin moved. Thinking display follows Pi's native `hideThinkingBlock` setting; the plugin has no corresponding setting. Older evidence below is historical.

## Pi 1.11.0 host

[Issue #69](https://github.com/AllenYolk/pi-extensions/issues/69) restores compact display on Pi 1.11.0. Only this package's development host (Pi and pi-tui) moves to 1.11.0. The package stays at 0.2.8 until a separate patch release.

### Measured host changes

On macOS arm64 with Node 24.18.0, npm 12.0.1 and Python 3.12.13, we temporarily pinned this workspace's host to 1.10.0 and then pinned it to 1.11.0. For each pin, `npm install --package-lock-only --ignore-scripts` and `npm ci --ignore-scripts` exited 0. The SDK probe resolved both host modules from this workspace. The CLI probe loaded only a measuring extension in the real `dist/bundle/cli.js` through the existing Python PTY harness. Neither probe loaded the display adapter or patched the host. Both set `PI_CODING_AGENT_DIR` to disposable profiles before loading Pi. The fullscreen measurement set `radiusIntroShown: true` to bypass the one-time intro.

From `packages/pi-minimal-display`, the temporary probes `node work/pi-69/measure.mjs sdk` and `node work/pi-69/measure.mjs cli` exited 0 on both versions. They saved each method's `Function.prototype.toString` output and its SHA-256. The CLI command was `uv run --no-project --python 3.12 python test/pty.py <node> <resolved-cli> --offline --no-session --no-context-files --no-skills --no-prompt-templates --no-extensions --tui-mode fullscreen -e work/pi-69/measure-cli.ts /display-probe`.

| Method | 1.10.0 SDK | 1.11.0 SDK | 1.10.0 CLI | 1.11.0 CLI |
| --- | --- | --- | --- | --- |
| `Container.render` | `f7a85113…` | `d1c5d48b…` | `74e886d0…` | `f8f48dd1…` |
| `Container.handleMouse` | `8c793e06…` | unchanged | `2240e3f3…` | unchanged |
| `AssistantMessageComponent.updateContent` | `459e3519…` | unchanged | `1360563a…` | unchanged |
| `AssistantMessageComponent.render` | `569f936d…` | unchanged | `c3e31d85…` | unchanged |
| `InteractiveMode.setToolsExpanded` | `e8f44ff2…` | unchanged | `90657218…` | unchanged |
| `InteractiveMode.showStatus` | `0974240c…` | unchanged | `ac16eeb7…` | unchanged |
| `InteractiveMode.toggleThinkingBlockVisibility` | `8bb49631…` | unchanged | `ceb99f44…` | unchanged |
| `InteractiveMode.handleEvent` | `23aaac20…` | `a59fb949…` | `b9cf3d5b…` | `82953fed…` |
| `AgentSession.abortRetry` | `bb861a58…` | unchanged | `c4d7c104…` | unchanged |

**`Container.render` — orthogonal to the presentation seam.** Both builds move the child render and cache assignment behind the private `RENDER_CHILD_LINES` symbol, then return `this[RENDER_CHILD_LINES](width).joinLines()` instead of `this.childLines.lines`. The helper still reads the current `this.children` and writes `this.childLines`, so the adapter's temporarily projected children still determine the layout used by the unchanged mouse handler. The parent only uses the unjoined fast path when the child's `render` is the original function by identity; patched containers still go through `child.render(width)`. The adapter does not need to patch the new helper.

**`InteractiveMode.handleEvent` — orthogonal to retry classification.** Both builds replace `renderSessionEntries(retainedEntries.filter(...))` with `renderKeptEntriesBelowNotice(retainedEntries.filter(...), event.entry.tokensBefore)` in the appended compaction entry branch, and `renderSessionEntries(entries.slice(1))` with `renderKeptEntriesBelowNotice(entries.slice(1), event.result.tokensBefore)` in the successful `compaction_end` branch. The helper renders the same retained entries under a native notice. The adapter ignores both event types and still delegates to the host. Retry, message and settled branches are unchanged.

The temporary `node work/pi-69/verify-diff.mjs` probe confirmed exactly those changes in both saved sources and byte-for-byte equality for the other seven methods. Pi 1.10.0 matched the existing 1.8.0 entries, including the retry seams. Pi 1.11.0 adds two complete presentation signatures and two `handleEvent` hashes. `abortRetry` needs no new entry. There are no adapter logic changes, and the compatibility gate remains exact and fail-closed.

| Pi 1.11.0 full SHA-256 | SDK | Bundled CLI |
| --- | --- | --- |
| `Container.render` | `d1c5d48b2ab92c28d24d3db54dbbe1a4bd0731c844b7ba0aaa79aa838b2022ad` | `f8f48dd119205d5397968c9295c4414798a8f16b9ee5a73fc44d0ff869b37774` |
| `InteractiveMode.handleEvent` | `a59fb94924b054bca98dacfd21d0dde02ed84c310507b26305334e06dbe1fdee` | `82953fed462dbbb24daf34d68b36c902ba90c7c98b59c5d86a16449a85201cfd` |

### Checks

Test commands used disposable profiles and synthetic sessions. The package check set `PI_OFFLINE=1`; the root check left it unset for local Git collection updates.

| Command | Result |
| --- | --- |
| `cd packages/pi-minimal-display && node --test test/cli.test.mjs` on 1.10.0 | 1/1 passed; exit 0 |
| Same targeted command on 1.11.0 before the allowlist edit | 0/1 passed; exit 1: `Container.render` stayed native |
| Same targeted command on 1.11.0 after the edit | 1/1 passed; exit 0 |
| `cd packages/pi-minimal-display && node --test test/cli.test.mjs test/first-paint.test.mjs` on 1.11.0 | 5/5 passed, including fresh and resumed regular/fullscreen first paint; exit 0 |
| `cd packages/pi-minimal-display && node work/pi-69/verify-cli.mjs` | Real bundled CLI grouped and reloaded ten times. Captured PTY stdout and stderr contained no `incompatible` diagnostic; exit 0 |
| `npm --workspace @allenyolk/pi-minimal-display run check` | Typecheck clean, 52/52 passed; exit 0 |
| `npm run check` | All typechecks clean, 296/296 passed (143 compaction, 63 delete, 52 display, 38 repository integration); exit 0 |

Local evidence is macOS arm64 only; Linux, Windows, other Node versions, provider-backed conversations and daily profiles were not exercised. The extension's rendering code did not change, so no benchmark was run.

## Pi 1.8.0 host

[Issue #66](https://github.com/AllenYolk/pi-extensions/issues/66) adds only the two measured `InteractiveMode.handleEvent` signatures, following [PR #61](https://github.com/AllenYolk/pi-extensions/pull/61) (`45e1100`). The adapter's retry classification, rendering, lifecycle and compatibility gate are unchanged. Only this package's development host moves to Pi/pi-tui 1.8.0; the package version remains 0.2.7 with a pending patch changeset.

### Measured host changes

Measurements used macOS arm64, Node 24.18.0 and npm 12.0.1. SDK methods came from the host resolved by this workspace, first at 1.7.0 and then at 1.8.0. CLI methods came from each real `dist/bundle/cli.js` running in the existing Python PTY harness, with only a measuring extension loaded. That extension patched nothing. Each run set `PI_CODING_AGENT_DIR` to a fresh disposable profile before loading Pi and used no model account or personal session.

The temporary probes ran as `node work/pi-66/measure.mjs sdk` and `node work/pi-66/measure.mjs cli` on each version (all exit 0). They saved `Function.prototype.toString.call(method)` and its SHA-256, without importing this adapter or deriving test expectations from it. The CLI invocation used `uv run --no-project --python 3.12 python packages/pi-minimal-display/test/pty.py <node> <resolved-cli> --offline --no-session --no-context-files --no-skills --no-prompt-templates --no-extensions -e <measuring-extension> /measure-host`.

| Method | Pi 1.7.0 SDK | Pi 1.8.0 SDK | Pi 1.7.0 CLI | Pi 1.8.0 CLI |
| --- | --- | --- | --- | --- |
| `Container.render` | `f7a85113…` | unchanged | `74e886d0…` | unchanged |
| `Container.handleMouse` | `8c793e06…` | unchanged | `2240e3f3…` | unchanged |
| `AssistantMessageComponent.updateContent` | `459e3519…` | unchanged | `1360563a…` | unchanged |
| `AssistantMessageComponent.render` | `569f936d…` | unchanged | `c3e31d85…` | unchanged |
| `InteractiveMode.setToolsExpanded` | `e8f44ff2…` | unchanged | `90657218…` | unchanged |
| `InteractiveMode.showStatus` | `0974240c…` | unchanged | `ac16eeb7…` | unchanged |
| `InteractiveMode.toggleThinkingBlockVisibility` | `8bb49631…` | unchanged | `ceb99f44…` | unchanged |
| `InteractiveMode.handleEvent` | `0f8dffb4…` | `23aaac20…` | `dfacb8c3…` | `b9cf3d5b…` |
| `AgentSession.abortRetry` | `bb861a58…` | unchanged | `c4d7c104…` | unchanged |

The full new `handleEvent` hashes are:

- SDK: `23aaac20a94ffb424be0a2e8343b9fd252da5a116901ef01698f6caa4750a64c`
- CLI: `b9cf3d5bb273ebf620233cf65c8023057e49e0e73c5b1f82cb0a18fa32014b3e`

The full SDK method diff from `diff -u work/pi-66/1.7.0-sdk-InteractiveMode.handleEvent.js work/pi-66/1.8.0-sdk-InteractiveMode.handleEvent.js` is this one block in `entry_appended` (exit 1 denotes the difference):

```diff
-                else if (event.entry.type === "usage" && event.entry.kind === "cache_warm") {
-                    this.addCacheWarmingUsage(event.entry);
+                else if (event.entry.type === "usage") {
+                    // Every usage entry changes the footer's totals; only cache warming has a transcript notice.
+                    if (event.entry.kind === "cache_warm")
+                        this.addCacheWarmingUsage(event.entry);
                     this.ui.requestRender();
                 }
```

The bundled CLI has exactly the same change: `else if(event.entry.type==="usage"&&event.entry.kind==="cache_warm")this.addCacheWarmingUsage(event.entry),this.ui.requestRender();` becomes `else if(event.entry.type==="usage")event.entry.kind==="cache_warm"&&this.addCacheWarmingUsage(event.entry),this.ui.requestRender();`. The rest of each handler is unchanged. `node work/pi-66/verify.mjs` independently compared the saved sources against that exact replacement and checked the other eight methods byte-for-byte (exit 0 for SDK and CLI).

Pi 1.8.0 requests a footer repaint for every appended usage entry, while only cache warming adds a transcript notice. The adapter ignores `entry_appended` when classifying retry chains and delegates every event to the original handler, preserving the new repaint. Message, retry and settled branches are unchanged. This change is orthogonal to retry-chain classification, so no adapter logic changed. Both full seven-method signatures and both `abortRetry` sources/hashes are unchanged, already allowlisted, and gained no entries.

### Checks on the 1.8.0 host

Dependencies were installed with `npm ci --ignore-scripts`. After updating this package's two host pins, `npm install --package-lock-only --ignore-scripts` and `npm ci --ignore-scripts` both exited 0; `uv python install 3.12` confirmed the PTY interpreter was available. Builds preceded the direct model-error runs because the tests import `dist/`.

Every test command set `PI_CODING_AGENT_DIR="$(mktemp -d)"`; test fixtures used their own disposable profiles and synthetic sessions. The direct model-error and package checks also set `PI_OFFLINE=1`. The root check leaves that variable unset so the local Git-collection update tests can reconcile their served branch.

| Command | Result |
| --- | --- |
| `npm --workspace @allenyolk/pi-minimal-display run build` before/after the allowlist edit | exit 0 both times |
| `cd packages/pi-minimal-display && node --test test/model-errors.test.mjs` before the allowlist edit | 8 tests: 2 passed, 6 failed; exit 1, unfolded native errors instead of model-request summaries |
| Same model-error command after the allowlist edit | 8/8 passed; exit 0 |
| `npm --workspace @allenyolk/pi-minimal-display run check` | typecheck clean, 52/52 passed; exit 0 |
| `npm run check` | all typechecks clean, 296/296 passed: 143 compaction, 63 delete, 52 display, 38 repository integration; exit 0 |

The first root invocation reached repository integration before the command runner's 60-second timeout; the background rerun completed successfully. Git-collection fixtures serve committed `HEAD`; verification of the committed candidate is recorded in the PR.

The package check covers the real bundled CLI with ten reloads, regular/fullscreen first paint, replay/branch/stream/image behavior, native keyboard/mouse expansion, retry success/failure/cancellation and packed-artifact loading without installed peers. Existing behavioral fixtures and expected values needed no changes. Neither model-request nor presentation-method incompatibility diagnostics appeared in the successful check logs. A separate run of the existing bundled-CLI probe captured raw PTY output through ten reloads and asserted `/incompatible/i` was absent (exit 0).

### Not covered

Local checks cover macOS arm64 and Node 24.18.0 only. Linux, Windows, other Node versions, provider-backed conversations and the daily profile were not exercised. No rendering code changed, so `npm run benchmark` was not rerun. No version command or publication was performed; release remains a separate version PR and release workflow.

## Pi 1.7.0 host

[Issue #60](https://github.com/AllenYolk/pi-extensions/issues/60) adds two `InteractiveMode.handleEvent` signatures and nothing else, without changing the adapter's rendering, grouping, lifecycle or configuration logic. Pi 1.6.1 was measured in the same pass: its SDK and bundled-CLI seams are byte-identical to the allowlisted Pi 1.6.0 entries, so 1.6.1 already activated before this change and needed none of its own.

Every hash below was measured on this machine (macOS arm64, Node 24.18.0), the SDK ones from the package's own development host and the CLI ones from inside the real `dist/bundle` with only a measuring extension loaded that patches nothing, so no seam was patched when they were taken.

| Seam | Pi 1.6.1 SDK | Pi 1.7.0 SDK | Pi 1.6.1 CLI | Pi 1.7.0 CLI |
| --- | --- | --- | --- | --- |
| 7-method presentation signature | `f7a85113…:…:8bb49631…` | unchanged | `74e886d0…:…:ceb99f44…` | unchanged |
| `InteractiveMode.handleEvent` | `bbd5aa0d…` | `0f8dffb4…` | `083d0f1e…` | `dfacb8c3…` |
| `AgentSession.abortRetry` | `bb861a58…` | unchanged | `c4d7c104…` | unchanged |

Only `handleEvent` changed. The full SDK source diff of `handleEvent` from 1.6.1 to 1.7.0 is one added block at the top:

```js
// The session file, and with it the resume command, appears when the first prompt is written, which
// happens after its message_end reaches listeners. The reply's message_start or the run's end sees it.
if (event.type === "message_start" || event.type === "agent_settled")
    this.programResume?.reportIfNone();
```

The adapter's `handleEvent` wrapper only observes the event and then delegates to the original, so this side effect is orthogonal to retry-chain classification; the allowlisted 1.6.0 presentation and `abortRetry` signatures still match, so no other allowlist changed and the compatibility gate was neither removed nor weakened.

### Checks on the 1.7.0 host

Before the change, on the 1.7.0 host, model-request folding failed closed exactly as the owner reported: `node --test test/model-errors.test.mjs` ran 8 tests, 2 passed and 6 failed, every failure an unfolded native error where a `model request · …` summary was expected (the process exited; no hang).

After adding the two verified signatures, `npm --workspace @allenyolk/pi-minimal-display run check` passes 52/52 with a clean typecheck and exit 0, and neither `presentation methods are incompatible` nor `Model-request presentation is incompatible` appears anywhere in its output or in the root run. That covers the real bundled CLI with ten reloads, regular and fullscreen first paint, replay/branch/stream/image behavior, native keyboard and mouse expansion, retry success/failure/cancellation, and the packed tarball loading without installed peers. No test fixture needed changing. The root `npm run check` passes all 286 checks (143 compaction, 56 delete, 52 display, 35 repository integration).

### Not covered

These checks covered macOS arm64 and Node 24.18.0 only. Linux, Windows and other Node versions were not rerun locally, no provider-backed or model-account run was made, the extension was not activated in the daily profile, and publication is not part of this verification. Git-collection fixtures serve committed `HEAD`, so the repository-integration checks must be rerun against the committed candidate. CI re-verifies on its own matrix in `.github/workflows/check.yml`.

## Pi 1.6.0 host

[Issue #44](https://github.com/AllenYolk/pi-extensions/issues/44) adds two presentation signatures and no event-handler signatures, without changing the adapter's rendering, grouping, lifecycle or configuration logic. Pi 1.5.2 was measured in the same pass: its SDK and bundled-CLI signatures are byte-identical to the allowlisted Pi 1.5.1 entries, so 1.5.2 already activated before this change and needed none of its own.

Every hash below was measured on this machine (macOS arm64, Node 24.18.0), the SDK ones from the package's own 1.6.0 development host and the CLI ones from inside the real 1.6.0 `dist/bundle` with no display extension loaded, so nothing was patched when they were taken. Both 1.6.0 columns reproduce the values recorded in issue #44 exactly.

| Method | Pi 1.5.1 SDK | Pi 1.6.0 SDK | Pi 1.5.1 CLI | Pi 1.6.0 CLI |
| --- | --- | --- | --- | --- |
| `Container.render` | `3f8010cd…` | `f7a85113…` | `1bd938ca…` | `74e886d0…` |
| `Container.handleMouse` | `702b6e2d…` | `8c793e06…` | `9316e9de…` | `2240e3f3…` |
| `AssistantMessageComponent.updateContent` | `459e3519…` | unchanged | `1360563a…` | unchanged |
| `AssistantMessageComponent.render` | `b32d71cf…` | `569f936d…` | `706329ba…` | `c3e31d85…` |
| `InteractiveMode.setToolsExpanded` | `e8f44ff2…` | unchanged | `90657218…` | unchanged |
| `InteractiveMode.showStatus` | `0974240c…` | unchanged | `ac16eeb7…` | unchanged |
| `InteractiveMode.toggleThinkingBlockVisibility` | `8bb49631…` | unchanged | `ceb99f44…` | unchanged |
| `InteractiveMode.handleEvent` | `bbd5aa0d…` | unchanged | `083d0f1e…` | unchanged |
| `AgentSession.abortRetry` | `bb861a58…` | unchanged | `c4d7c104…` | unchanged |

Exactly three methods changed, all consequences of one pi-tui 1.6.0 change. `handleEvent` and `abortRetry` still hash to the allowlisted Pi 1.5.1 entries, so the model-event and retry allowlists gained no entries and retry-chain classification is unaffected. `Container`, `Text`, `Box`, `Spacer`, `MouseRegion`, `truncateToWidth`, `parseColor`, `backgroundAnsi`, `foregroundAnsi`, `AssistantMessageComponent`, `InteractiveMode`, `ToolExecutionComponent`, `keyText` and `AgentSession` are all still exported by the 1.6.0 SDK and by the bundle.

### What changed in pi-tui 1.6.0

`Container` now caches its rendered child lines across frames instead of rebuilding them every frame:

```js
render(width) { this.childLines = renderChildLines(this.children, width, this.childLines); return this.childLines.lines; }
handleMouse(event) { /* uses this.childLines instead of this.mouseLayout */ }
```

`renderChildLines(children, width, previous)` always calls `child.render(width)` for every child; it returns `previous` unchanged only when the width matches, the children are element-wise identical *and* every part is element-wise equal. `mouseLayout` no longer exists anywhere in pi-tui or pi-coding-agent 1.6.0. `Box` uses the same layout object, and `AssistantMessageComponent.render` now copies the shared array once per change (`this.zoneLines`, keyed on `source !== lines`) instead of mutating it in place, because container output is shared across frames. The exported contract states that callers must treat returned lines as read-only.

### Why the adapter's assumptions still hold

Each point below was re-read in the installed 1.6.0 source before either signature was allowlisted.

- **Render projection.** The adapter assigns `this.children = projected`, calls the original `render`, then restores `this.children = source`. Because `renderChildLines` renders every child unconditionally, the projection is rendered fresh on every frame and the cached layout describes the projection; the next frame compares `source` against it, misses, and rebuilds. Nothing stale is reused. `this.childLines` is read only by `Container.render`/`handleMouse` and by `Box`'s own copies — no other host code reads it — so leaving it pointed at the projection after the call is the same ownership situation as `mouseLayout` in 1.5.x.
- **Mouse dispatch.** The adapter's `handleMouse` wrapper re-renders at `event.width` before delegating, so the cached layout always matches the projected children at that width. `dispatchMouseToChildLines` derives child heights from the same parts array, so behavior is equivalent to 1.5.x.
- **Read-only output.** The adapter never mutates a lines array returned by a host render; it only reads `.length` and builds its own arrays, and the main-screen renderer already copies (`this.render(width).map(...)`) before applying resets. The 1.6.0 read-only contract is satisfied. This is now also expressed in the type: the patched `render` declares `ReturnType<Container['render']>` so it matches whichever host is installed — `readonly string[]` on 1.6.0, `string[]` on 1.5.x. That is a type-level change only; the emitted JavaScript is unchanged and the previously certified hosts still typecheck.
- **Private state.** `tool-execution.js` changed only by replacing `lines.push(...contentLines)` with a loop; the fields the adapter reads (`toolName`, `toolCallId`, `args`, `expanded`, `isPartial`, `result`, `ui`) are unchanged. `bash-execution.js` is byte-identical. `InteractiveMode`'s `setToolsExpanded`, `showStatus`, `toggleThinkingBlockVisibility`, `handleEvent` and `AgentSession.abortRetry` are unchanged, so action-scoped status routing and retry-chain classification are unaffected.

### Checks on the 1.6.0 host

Before the change, on the 1.6.0 host, the adapter failed closed exactly as the owner reported. A direct activation probe recorded:

```text
pi 1.6.0 | dispose: undefined
diagnostics: ["Pi 1.6.0 presentation methods are incompatible; using native display"]
```

The focused activation regression `summary cards use native padding, theme and separate count/status lines` failed with `TypeError: dispose is not a function` at its `finally { dispose(); }`, the fail-closed symptom. Moving only this package's development host to Pi/Tui 1.6.0 also broke `npm run typecheck` with four `TS4104` errors, because pi-tui 1.6.0 narrowed `Component.render` to `readonly string[]`; that is the read-only contract above and is fixed by the return-type change, not by a behavior change.

After adding the two verified signatures, `npm --workspace @allenyolk/pi-minimal-display run check` passes 52/52 with a clean typecheck and exit 0, and no compatibility diagnostic appears anywhere in the output. Per file: `cli` 1/1, `config` 4/4, `first-paint` 4/4, `host` 2/2, `lifecycle` 4/4, `model-errors` 8/8, `package` 1/1, `presentation` 28/28. That covers the real bundled CLI with ten reloads, regular and fullscreen first paint, replay/branch/stream/image behavior, native keyboard and mouse expansion, retry success/failure/cancellation, and the packed tarball loading without installed peers. No test fixture needed changing. The root `npm run check` passes all 229 checks (143 compaction, 16 delete, 52 display, 18 repository integration).

### Rendering measurement against the Pi 1.5.1 baseline

The same synthetic 320-call workload renders 320/5,560 compact and 3,640/5,560 native collapsed/expanded lines on Pi 1.6.0, identical to Pi 1.5.1 and to the recorded baseline, so rendered output is unchanged. Medians below are over eight `npm run benchmark` runs per host, alternated on this machine in one session; the per-run figure is itself a median of seven measured renders.

| View | Pi 1.5.1 native | Pi 1.6.0 native | Pi 1.5.1 compact | Pi 1.6.0 compact |
| --- | ---: | ---: | ---: | ---: |
| Collapsed | 0.367 ms | 0.179 ms | 0.403 ms | 0.409 ms |
| Expanded | 0.215 ms | 0.170 ms | 0.442 ms | 0.519 ms |

pi-tui 1.6.0's cross-frame line caching makes the **native** path substantially faster on the same workload: native collapsed halves (0.367 → 0.179 ms) and native expanded drops about a fifth (0.215 → 0.170 ms). The adapter's compact path gets none of that benefit, which is the expected consequence of rebuilding the projection every frame — the projected `children` array and its group components are new objects each frame, so `renderChildLines` never hits its identity cache. The result is a measurable regression in the adapter's own hot path relative to Pi 1.5.1:

- compact collapsed is flat within noise (0.403 → 0.409 ms, +1.5%);
- **compact expanded regresses 0.442 → 0.519 ms, about +17%**;
- the compact-to-native ratio on the same host widens from 2.1× to 3.1× expanded and from 1.1× to 2.3× collapsed.

So the answer to the question issue #44 asked is yes: the per-frame projection rebuild does show up as a regression against 1.6.0's cross-frame line caching. The absolute cost remains sub-millisecond on this synthetic workload, and these figures describe that workload only. Projection caching is an explicit non-goal of #44 and was not implemented; the numbers above are the evidence for a follow-up.

### Not covered

These checks covered macOS arm64 and Node 24.18.0 only. Linux, Windows and other Node versions were not rerun locally, no provider-backed or model-account run was made, the extension was not activated in the daily profile, and publication is not part of this verification. Git-collection fixtures serve committed `HEAD`, so the 18 repository-integration checks must be rerun against the committed candidate. CI re-verifies on its own matrix in `.github/workflows/check.yml`.

## Pi 1.5.1 host

[Issue #13](https://github.com/AllenYolk/pi-extensions/issues/13) adds two presentation signatures and two event-handler signatures without changing the adapter's rendering or lifecycle logic. Five of the seven patched presentation methods and both `abortRetry` signatures are byte-identical to Pi 1.5.0; only `InteractiveMode.setToolsExpanded` and `InteractiveMode.handleEvent` changed. Every hash below was measured on this machine, the SDK ones from the package's own 1.5.1 development host and the CLI ones from inside the real 1.5.1 `dist/bundle` with no extension loaded, so nothing was patched when they were taken.

| Method | Pi 1.5.1 SDK | Pi 1.5.1 bundled CLI |
| --- | --- | --- |
| `Container.render` | `3f8010cd…` (unchanged) | `1bd938ca…` (unchanged) |
| `Container.handleMouse` | `702b6e2d…` (unchanged) | `9316e9de…` (unchanged) |
| `AssistantMessageComponent.updateContent` | `459e3519…` (unchanged) | `1360563a…` (unchanged) |
| `AssistantMessageComponent.render` | `b32d71cf…` (unchanged) | `706329ba…` (unchanged) |
| `InteractiveMode.setToolsExpanded` | `e8f44ff2…` | `90657218…` |
| `InteractiveMode.showStatus` | `0974240c…` (unchanged) | `ac16eeb7…` (unchanged) |
| `InteractiveMode.toggleThinkingBlockVisibility` | `8bb49631…` (unchanged) | `ceb99f44…` (unchanged) |
| `InteractiveMode.handleEvent` | `bbd5aa0d…` | `083d0f1e…` |
| `AgentSession.abortRetry` | `bb861a58…` (unchanged) | `c4d7c104…` (unchanged) |

The host seam was re-verified before either signature was allowlisted, in the SDK source and in the bundle:

- `setToolsExpanded` differs only by iterating a third container, `[loadedResourcesContainer, chatContainer, pendingMessagesContainer]`. It is still synchronous, still ends with the exact `` `Tool output: ${expanded ? 'expanded' : 'collapsed'}` `` status, and still requests no render itself, so the adapter's action-scoped `showStatus` routing and its own `ui.requestRender()` remain correct. The extra container holds deferred user-bash output, which the adapter neither reads nor patches.
- `handleEvent`'s `agent_settled` case now calls `flushPendingBashComponents()` and `this.ui.requestRender()` before `await this.checkShutdownRequested()`. The adapter observes every event before delegating to the host, so retry-chain classification is unaffected, and the flushed components are `BashExecutionComponent`, which extends `Container` rather than `ToolExecutionComponent`: they stay native and end the current display group instead of joining it. `chainSpan` only inspects indices between a chain's first and last member, so components appended after it do not disturb the projection.
- The private state the adapter reads is unchanged: `tool-execution.js`, `assistant-message.js` and `bash-execution.js` are byte-identical between 1.5.0 and 1.5.1, `AgentSession`'s `auto_retry_start`/`auto_retry_end`/`agent_settled` emission is unchanged, and `InteractiveMode`'s `session`/`sessionManager` accessors are unchanged.

On macOS arm64 with Node 24.18.0, the Pi 1.5.0 baseline passed 52/52 package tests and rendered 320/5,560 compact and 3,640/5,560 native lines. After moving only this package's development host to Pi/Tui 1.5.1, the activation regression reproduced `Pi 1.5.1 presentation methods are incompatible; using native display`; the whole package run reported 53 tests, 9 passed, 43 failed and 1 cancelled, and every failure was the fail-closed gate. Per file: `cli` 0/1, `config` 4/4, `first-paint` 0/4, `host` 0/2, `lifecycle` 1/4, `model-errors` 0/8 with 1 cancelled, `package` 0/1, `presentation` 4/28. In that state `model-errors.test.mjs` never exits: `harness()` throws at its `typeof dispose === 'function'` assertion before `close()` runs, so the `InteractiveMode` and `AgentSessionRuntime` it created are never disposed and the child process keeps the loop alive. That is a property of the existing fail-closed test path, not of Pi 1.5.1, and it disappears once the signatures are accepted.

Adding the verified signatures restored 52/52 with no compatibility diagnostic, including regular/fullscreen first paint, replay, native keyboard/mouse expansion and images, retry success/failure/cancellation, ten real bundled-CLI reloads, and the six-file npm tarball loading without installed peers. One test fixture changed: the garbage-collection probe in `lifecycle.test.mjs` calls the real `setToolsExpanded` on a hand-built host-shaped object, which now also needs `pendingMessagesContainer`. The root `npm run check` passes all 84 checks (16 delete, 52 display, 16 repository integration), the same total as the Pi 1.5.0 baseline. Git-collection fixtures serve committed `HEAD`, so that portion must be rerun against the committed candidate; its exact-commit evidence and CI results are recorded in issue #13 and its release PR. The display source and packed-artifact probes load the candidate on Pi 1.5.1.

The same synthetic 320-call workload renders 320/5,560 compact and 3,640/5,560 native collapsed/expanded lines on Pi 1.5.1, identical to Pi 1.5.0 and to the recorded baseline. Pi 1.5.1 native/compact medians are 0.417/0.388 ms collapsed and 0.221/0.437 ms expanded; the Pi 1.5.0 medians measured on this machine in the same session were 0.354/0.403 ms and 0.230/0.461 ms, and the recorded Pi 1.5.0 figures are 0.375/0.461 ms and 0.231/0.457 ms. These sub-millisecond differences are run-to-run noise across host versions, not an adapter hot-path change, and support no speed claim. A separate scratch probe also hashed the adapter's rendered output for native collapsed, native expanded, compact collapsed, compact expanded and post-dispose restoration on both hosts: all five SHA-256 values are identical between Pi 1.5.0 and Pi 1.5.1.

These checks covered macOS arm64 and Node 24.18.0 only. Linux, Windows and other Node versions were not rerun locally, no provider-backed or model-account run was made, the extension was not activated in the daily profile, and publication is not part of this verification.

## Pi 1.5.0 host

[Issue #9](https://github.com/AllenYolk/pi-extensions/issues/9) adds two presentation signatures and one bundled-CLI event signature without changing the adapter's rendering or lifecycle logic. `AssistantMessageComponent.updateContent` now reuses Markdown slots, supplies transform context and inserts spacers lazily; the state fields used by this adapter remain unchanged. The SDK `handleEvent` and both `abortRetry` signatures still match Pi 1.2.0. The bundled `handleEvent` differs only in generated identifier names. Unknown methods and third-party wrappers still fail closed.

On macOS arm64, Node 24.18.0, the Pi 1.2.0 baseline passed 52/52 package tests. After moving only this package's development host to Pi/Tui 1.5.0, the focused activation regression reproduced `Pi 1.5.0 presentation methods are incompatible; using native display`; the component suite passed only 4/28. Adding the verified signatures restored 52/52, including regular/fullscreen first paint, replay, native keyboard/mouse expansion and images, retry success/failure/cancellation, ten real bundled-CLI reloads, and the six-file npm tarball loading without installed peers. The activation regression now also rejects compatibility diagnostics.

The initial `npm run check` passed all 84 checks (16 delete, 52 display, 16 repository integration). Git-collection fixtures serve committed HEAD, so their release validation must be rerun after committing the candidate; that exact-commit evidence and CI results are recorded in issue #9 and its release PR. The display source and packed-artifact probes load the candidate on Pi 1.5.0. These initial local checks covered macOS arm64 and Node 24.18.0, not Linux, Windows or other Node versions; they did not activate the extension in the daily profile.

The same synthetic 320-call workload renders 320/5,560 compact and 3,640/5,560 native collapsed/expanded lines on both Pi 1.2.0 and 1.5.0. Pi 1.5.0 native/compact medians are 0.375/0.461 ms collapsed and 0.231/0.457 ms expanded. The Pi 1.2.0 compact baseline was 0.427/0.426 ms. These measurements compare host versions, not an adapter hot-path change, and establish no speedup.

## Pi 1.2.0 host

On Pi 1.2.0 the tool-card seam and `abortRetry` matched the 1.1.0 signatures, but `InteractiveMode.handleEvent` changed in the SDK and bundle, so model-request folding fell back to native errors with `Model-request presentation is incompatible (Pi 1.2.0 retry events)`. The only source change in `handleEvent` passes a border color to the compaction status indicator; `auto_retry_start`/`auto_retry_end`/`agent_settled` handling and `AgentSession` retry emission are unchanged. With development dependencies on Pi/Tui 1.2.0, `npm run check` failed 13/49 before and passed 49/49 after adding the two 1.2.0 `handleEvent` signatures, on macOS arm64 and Node 24.18.0; the bundled CLI hashes match the installed Pi 1.2.0 release. The synthetic 320-call benchmark renders the same 320/5,560 compact and 3,640/5,560 native collapsed/expanded lines on 1.1.0 and 1.2.0; medians stay within run-to-run noise (compact 0.383/0.420 ms versus 0.413/0.419 ms).

## Pi 0.99.1 host

Issue pi-minimal-display#26 adds Pi 0.99.1 as a tested host without changing the fingerprint mechanism or runtime behavior. The v0.1.1 adapter failed closed on Pi 0.99.1 because two fingerprints changed: the bundled `AssistantMessageComponent.updateContent` only by a minifier rename, and `InteractiveMode.showStatus` in both the SDK and the bundle, which now renders through `ThemedText` so notices recolor after theme changes. The adapter only shadows `showStatus` during the two native toggle actions; the other five methods are byte-identical to the Pi 0.85.1 signatures.

With development dependencies on Pi/Tui 0.99.1 and the v0.1.1 allowlist, `npm run check` passed only 8/41, and every failure was the fail-closed gate. With the 0.99.1 SDK and bundled-CLI signatures it passes 41/41 on Pi 0.99.1 and on Pi 0.85.1 without test changes, on macOS arm64 and Node 24.18.0. Pi 0.99.1 needs no extra test-only package, and the packed artifact still contains only the six approved files. The CLI reload and packaged-artifact probes run under Pi 0.99's default `system` theme but do not check card colors; color coverage remains the component-level dark/light tests. On the synthetic 320-call benchmark in that environment, both hosts render 320/5,560 compact collapsed/expanded lines. Collapsed/expanded medians are 0.377/0.340 ms compact and 0.285/0.205 ms native on Pi 0.99.1, versus 0.426/1.298 ms compact and 3.209/0.991 ms native on Pi 0.85.1. Pi's native rendering changed between the hosts, so these numbers support no plugin speed claim.

## Host compatibility

The release candidate removes the exact-version gate. It still requires the tested exports, writable descriptors and complete presentation-method signature; incompatible hosts fail closed to native display. This avoids a plugin release for Pi changes outside the patched seam. Pi 0.85.1 changed its bundled Assistant/status fingerprints, so that bundle received a separate allowlisted signature only after the full real-CLI suite passed; the unbundled presentation seam remained compatible. Pi core imports are `"*"` peers per Pi's package guidance, while development dependencies pin the latest tested host.

On macOS arm64 and Node 24.12.0, all 40 checks pass against Pi 0.85.1. The same release working tree also passes 40/40 after installing Pi/Tui 0.85.0 plus its development-only undeclared `pi-server` import without changing the lockfile; the release package does not ship or require that workaround. `npm ci` then restores the locked 0.85.1 host. The 0.85.1 synthetic 320-call benchmark renders 320/5,560 compact lines with 0.609/1.646 ms collapsed/expanded medians; this is compatibility evidence, not a speed claim. CI runs both hosts across macOS/Ubuntu and Node 22/24.

## Native thinking visibility

Rollout diagnosis confirmed that MiniMax-M3 is reasoning-capable and the latest local spikingjelly-v2 rollout contains non-empty `thinking` blocks. The prior apparent conflict came from rc.4's plugin-level `hideThinking` default overriding Pi's native `hideThinkingBlock: false`. Issue pi-minimal-display#18 removed that field; issue pi-minimal-display#20 now uses only the native Assistant component state to omit its hidden placeholder. Hidden-only thinking no longer splits adjacent managed tools, while visible thinking and assistant text remain boundaries.

For migration, an old boolean `hideThinking` key is validated and ignored rather than copied into the new runtime config; it no longer controls rendering.

40 local checks pass. The rc.6 regression covers hidden-only merging, mixed hidden-thinking/visible-text ordering, runtime native visibility changes, existing components, streaming and disposal restoration. The adapter patches tested Assistant update/render methods but adds no visibility state and never changes session/model content. On the same synthetic 320-call workload, rc.5 → rc.6 compact medians were 0.854 → 0.704 ms collapsed and 1.855 → 2.091 ms expanded; displayed lines remained 320/5,560. These sub-millisecond run-to-run differences do not support a performance claim.

## Silent native expansion

The adapter keeps Pi's certified `setToolsExpanded` implementation and temporarily routes only its exact synchronous `Tool output: expanded/collapsed` call away from `showStatus`, then requests the render that notification previously triggered. It restores any instance-local status method in `finally`; other statuses during the action and identical status text outside it remain visible. The setter wrapper is fingerprint-gated, owner-aware, reversible and inert after disposal. There is no transcript string filter, key interception, Starship coupling, timer or new setting.

## Silent native thinking visibility

Issue pi-minimal-display#24 applies the same action-scoped status routing to Pi's native `toggleThinkingBlockVisibility` method. Native state changes, persistence and repaint remain authoritative; only the exact synchronous `Thinking blocks: hidden/visible` status is suppressed. Status text emitted outside the toggle and unrelated status calls remain visible. The added regression covers both directions and the failure path that restores the original status method.

For pi-minimal-display#24, `npm run check` passed 41/41 on Pi 0.85.0 and Pi 0.85.1, including real host Ctrl+T toggles in both directions; `npm run benchmark` passed on Pi 0.85.1. The npm 0.1.1 tarball contains only the six approved package files and loads its source entry without bundled Pi runtime dependencies.

38 local checks pass. Real Ctrl+O/custom Ctrl+G and ten CLI reloads toggle/repaint without either mode line. A later same-turn ReadSeek call remains in the adjacent group, proving the removed line no longer creates a boundary. Failure restoration, preexisting/later wrappers, first paint, package loading, images, native expansion and session/UI GC remain covered. The same public 391-call benchmark renders 2,983/14,889 collapsed/expanded lines; local native → plugin medians were 2.749 → 1.928 ms collapsed and 3.659 → 4.123 ms expanded. The toggle path is not part of this render-only benchmark, so no performance claim follows. Exact independent review, CI and deployment evidence is recorded in issue pi-minimal-display#16 before promotion.

## Native cards and automatic minimal

37 local checks pass. Fresh and resumed bundled-CLI sessions in regular/fullscreen show all six fixture tool counts (including ReadSeek and an unknown tool) before any command or key input; the PTY sends only exit after observing the complete minimal summary. A negative control using rc.2 fails because native raw tool output appears. Fresh UI events are deterministic test injection through the real InteractiveMode initial-render lifecycle, not a provider/model run.

Real-host checks cover Ctrl+O and a custom Ctrl+G binding, native image/control preservation, and ordered groups. Actual CLI reloads alternate global expansion and preserve it. Entry lifecycle tests cover startup/new/resume/fork reset, reload preservation, status-only queries, conflict refusal and rollback if the native transition fails. Render tests cover dark/light themes, failure-over-pending precedence, native padding, 20-column wrapping, colored-padding clicks and non-clickable gaps. The GC probe includes a UI getter retaining the session and confirms disposal releases it.

The same public 391-call workload renders 2,983 collapsed lines (rc.2: 2,135) and 14,889 expanded lines (unchanged). The additional 848 lines are the approved card spacing and second summary line. Local native → plugin medians: collapsed 2.462 → 1.939 ms; expanded 3.735 → 3.653 ms. These measurements do not imply a speedup over rc.2; native card styling deliberately costs more space/work. Full CI, independent review and exact deployment evidence are recorded in issue pi-minimal-display#14 before promotion.

## Native-expansion trial update

The rc.2 implementation includes ordering fix pi-minimal-display#10 and removes the raw appendix plus its serialized-layout cache per pi-minimal-display#12. Ctrl+O uses native renderers without changing original arguments/results/details. The write-renderer regression compares complete expanded output against native output, not merely absence of a heading; session/model and native image/control checks remain.

27 local checks pass, including real host ordering and CLI/tarball loading. The public 914-message/391-call fixture renders 2,135 collapsed lines and 14,889 expanded lines; the earlier ordered appendix version rendered 24,802 expanded lines. Local native → plugin medians: collapsed 2.726 → 0.686 ms; expanded 3.759 → 3.497 ms. These are workload-specific measurements, not a general speed guarantee. Exact reviewed/deployed commit, CI and uninstall evidence are tracked in issue pi-minimal-display#12.

## Ponytail follow-up

[pi-minimal-display#8](../../../docs/archive/pi-minimal-display.md) replaces the internal installation result object/flag/no-op implementation and separate owner token with one optional disposer. It removes dead startup cleanup and a redundant collapsed-click condition. Public behavior and necessary boundary checks remain unchanged; production source shrinks by 13 lines without new dependencies.

All 24 checks pass. Against `a65066a`, five alternating before/after trials of the public recorded fixture produced byte-identical folded/expanded output (1,996/24,802 lines). Median-of-medians: folded 0.478 → 0.581 ms, expanded 4.713 → 5.047 ms. These timings do not establish a speedup; this change targets simpler ownership. Follow-up independent review and CI evidence are tracked in issue pi-minimal-display#8; the reviews below refer to the baseline, not automatically to later commits.

## Standards

Subsequent owner feedback in [pi-minimal-display#10](../../../docs/archive/pi-minimal-display.md) corrects the original whole-turn grouping requirement: tools must not move across narrative/native output. The ordering fix has 26 passing checks, including real host event construction and expanded/collapsed relative-order assertions. Five alternating trials against `a158d7d` retain identical native output; corrected compact output intentionally changes order. Public recorded-session medians: collapsed 0.515 → 0.730 ms (1,996 → 2,135 lines), expanded 4.942 → 5.258 ms (24,802 lines). More headers are the cost of preserving order; no speedup is claimed. The installed trial snapshot and Retained data appendix are unchanged. This follow-up is not covered by the historical baseline reviews below.

No remaining release blockers or actionable heuristic smells. The independent reviewer reran all 24 checks and the public recorded-session benchmark. Prior gaps in real-host integration and recorded-transcript evidence are closed. The adapter's private host access remains confined to the explicitly approved presentation boundary.

## Spec

No remaining release-blocking findings against issue pi-minimal-display#1. Earlier thinking restoration, native controls, retained data, streaming expansion, image-only boundaries, RPC/conflict, disposal and host-evidence findings are closed with regressions. This reviewer independently inspected pinned CI and reran the recorded benchmark; local file-writing host/package probes were not rerun by that reviewer.

Summary: Standards 0 unresolved findings; Spec 0 unresolved findings. Independent reviews are evidence, not a guarantee that every environment is covered.

## Local evidence

On macOS arm64, Node 24.12.0 and Pi 0.85.0, 24 checks passed after building/type checking:

- Profile defaults, exact overrides, malformed configuration and native fallback.
- Real Pi component rendering, user/skill boundaries, direct transcript-array edits, pending+failed summaries, native recovery, narrow commands and mouse expansion.
- Repeated install/dispose with native thinking visibility and preservation of original streaming/message data.
- Real bundled Pi CLI in a PTY executing a fixed `printf` fixture, rendering a group and reloading ten times while alternating native expansion state.
- Actual npm tarball inspection and isolated installation with peer auto-install disabled, followed by real CLI loading and two reloads.
- Review regressions: image-only user turns, native thinking visibility, newly arriving expanded members, native result rendering, RPC inactivity, prior prototype conflicts, and native renderer buttons.
- Disposed sessions are garbage-collectible even when another extension retains a wrapper; stale mouse wrappers are inert, and session-projection faults report once and recover native rendering.
- Real InteractiveMode with an isolated runtime: saved JSONL reopening and replay, branch/fork persistence and transcript rebuilding, editor Ctrl+O dispatch, mouse group expansion/collapse, follow-up queue presentation and non-consumption, synthetic streaming/partial/failure/abort events, and byte-identical native/expanded iTerm2 PNG payloads. Rendering and expansion preserve session/model snapshots.

The loader test initially failed with a built ESM entry inside the development tree, which resolved a different host class instance. The shipped source entry runs through Pi's extension loader; the adapter receives the host module objects from that entry.

These probes do not use an LLM. The InteractiveMode probe invokes real host methods without starting its terminal/provider loop; its streaming events are deterministic fixtures. The separate PTY probe exercises actual terminal startup and reload. Together they do not certify provider-driven queue delivery, the interactive `/fork` selector, physical terminal image display, or every terminal/image protocol.

## Synthetic rendering measurement

Same process/host, 40 user turns, 8 bash calls per turn, 12 retained output lines per call, width 100. The populated SessionManager has 680 branch entries, so the extension measurement includes the production branch traversal and tool-to-turn mapping. Two warmups and seven measured renders; medians below. The fixture contains no user session data.

| View | Native lines | Compact lines | Native median | Compact median |
| --- | ---: | ---: | ---: | ---: |
| Collapsed | 3,640 | 160 | 4.455 ms | 0.787 ms |
| Expanded | 5,560 | 9,080 | 1.463 ms | 1.794 ms |

Expanded output includes an additional retained-data appendix so that successful result blocks hidden by native renderers remain inspectable. Its first implementation rebuilt text layout every frame (15.873 ms median); caching by serialized content reduced that cost. The cache is weakly keyed by tool component, detects in-place content changes, and is discarded on disposal.

These numbers describe this synthetic workload only. Reproduce with `npm run benchmark`; do not infer tool-execution, model-latency or real-session performance from them.

## Public recorded-session measurement

Source: Pi's [large-session.jsonl at v0.85.0](https://github.com/earendil-works/pi/blob/v0.85.0/packages/coding-agent/test/fixtures/large-session.jsonl), a public recorded session dated 2025-11-20. SHA-256: `f029e59c3aec82fd6227eae51fc8839862a92b5e2426731ea9715eaf968a0ba4`. No private owner session was read. The fixture is downloaded into ignored work space, not redistributed in the package.

The benchmark imports its 914 message entries into an in-memory session and constructs real user/assistant/tool components, without executing recorded commands or migrating the source file. It includes 88 user messages and 391 tool calls (bash/read/edit/write). This is a component-level rendering benchmark, distinct from the InteractiveMode replay check above. Same Node/Pi/platform, width, warmups and samples as the synthetic measurement; the fixture uses Pi's native thinking visibility.

| View | Native lines | Compact lines | Native median | Compact median |
| --- | ---: | ---: | ---: | ---: |
| Collapsed | 7,502 | 1,996 | 2.326 ms | 0.623 ms |
| Expanded | 14,892 | 24,802 | 3.546 ms | 4.655 ms |

Expanded rendering is slower and longer because the appendix exposes retained arguments/text/details in addition to native output. The benchmark does not establish a universal speedup.

To reproduce after `npm ci --ignore-scripts`:

```sh
mkdir -p work
curl --fail --location https://raw.githubusercontent.com/earendil-works/pi/v0.85.0/packages/coding-agent/test/fixtures/large-session.jsonl --output work/upstream-large-session.jsonl
shasum -a 256 work/upstream-large-session.jsonl
npm run benchmark -- work/upstream-large-session.jsonl
```

## Certification limits

Pi 0.85.0, 0.85.1, 0.99.1, 1.1.0, 1.2.0, 1.5.0, 1.5.1, 1.6.0, 1.7.0 and 1.8.0 are historically tested hosts. Pi 1.5.2, 1.6.1 and 1.10.0 match the existing 1.5.1, 1.6.0 and 1.8.0 signatures, respectively. The current development host that CI re-verifies is 1.11.0. A future Pi version is accepted only while its presentation seam matches an allowlisted tested signature; matching is compatibility evidence, not full release certification. The historical four-job CI matrix (retired-repository run 33959587401) passed on Linux/macOS with Node 22.19.0/24.12.0 at commit `bc3c8b2`; the Pi 0.99.1 release evidence is recorded in issue pi-minimal-display#26. Windows and alternative Pi runtimes are not tested by this candidate. The adapter's per-frame projection rebuild gives up pi-tui 1.6.0's cross-frame line caching and costs about 17% on compact expanded rendering; see the Pi 1.6.0 host section for the measured numbers.
