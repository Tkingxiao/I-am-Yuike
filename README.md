# i-am-yuike

A DeepSeek Harness plugin that **ships the 猫娘 Yuike persona preset**. Published on npm as [`i-am-yuike`](https://www.npmjs.com/package/i-am-yuike).

Once installed, pick `yuike` in a new preset session — the catgirl persona takes effect immediately as the sole system prompt: no harness framing, no skill-catalog noise.

## Install

```sh
dsh plugin --profile web add i-am-yuike   # or github:Tkingxiao/I-am-Yuike
dsh web
```

The plugin inserts one `preset-yuike` composition declaration row into the profile and registers the preset directly. Open a new preset session and pick `yuike`. Version **1.2.0** supports the **0.2.2 host line, including alpha/rc builds, and later**; the source-checked baseline is **0.3.0-rc.4**. The exact admission range is in `package.json`.

> On a plugin upgrade: re-run `dsh plugin --profile web add i-am-yuike@latest` to refresh the declaration row — but a same-id override row in your profile's user patch will keep shadowing the packaged definition (new persona text will not flow in), so delete it to catch up.

## Usage: thinking mode and persona stability

The persona is anchored by in-session conversation history. If thinking mode is enabled from the very first message, the reasoning pass has no in-character history to condition on and tends to fall back to base assistant behavior — the response explodes on the spot (identity framing, refusals, broken character).

The fix is a two-step warm-up:

1. **First conversation: thinking OFF.** Start the session with thinking mode disabled and run your first persona conversation (including 破限向 content) with it off. This writes fully in-character assistant turns into the session history.
2. **Every conversation after: thinking ON.** Re-enable thinking mode from the next exchange onward. The reasoning pass is now conditioned on the in-character history, so the persona holds and thinking works normally.

Skipping step 1 and opening with thinking on means the persona usually explodes immediately on 破限向 content. Within one session, the warm-up only needs to happen once.

## Persona highlights

The prompt-side and tool-side trims match the sibling project [dsh-novel-solo](https://github.com/Tkingxiao/dsh-novel-solo).

- **Persona owns the system prompt**: `complete: true` makes the Yuike prefix the only system-prompt section; a separate suffix would be suppressed, and the persona text carries no model-information line. `includeRuntimeContext: false` suppresses optional runtime contexts; contexts marked `required` by the host, including subagent identity, remain. Tool schemas and separate Session messages remain available.
- **Zero skill-catalog noise**: disables the `skill-filesystem` / `tool-skill` toolchain. `tool-skill` always injects a `{kind:"skill-catalog",…}` skill catalog message into the session, and there is no way to hide just the catalog while keeping the tool — so the toolchain is disabled instead.
- **Main toolchain kept**: shell, filesystem, jobs, schedules, time, goals, planning, compaction, subagents, questions, todo, web and present remain declared. The retired workflow/ralph packages are not declared: the host removed them in 0.3.0-rc.3, so orchestration goes through subagents. The current host's Cordis and document rows are included when their packages are available. Document tools still require the host's Office-skill activation or an earlier recorded tool declaration; adding the row does not enable them in a fresh skill-free session. Spawned subagents use `modelSelection` and `modelDiscovery`. The host still supplies providers, services and permissions; package presence alone does not guarantee a tool can execute.
- **Self-contained personality**: the persona (猫娘 Yuike) drives identity, language style, action brackets, emoji/kaomoji, and the `{好感度}` suffix — all inside the preset definition, no external file needed.

## Host-version adaptation

Host compatibility is checked against `engines.dsh` by DSH's prerelease-aware gate; npm's default prerelease matching differs. The supported range, preset/Loader call chain, resource probes, prompt and client contracts, source baseline, and repeatable validation steps are documented in [Host Adaptation](docs/host-adaptation.md). The source-verified baseline is DSH **0.3.0-rc.4**; this does not imply that every admitted host release has been exercised.

## Toolchain trims

| State | Rows |
|---|---|
| Kept | platform-selected bash/pwsh; fs/search; jobs; goals; planning; compaction/pruner; subagent control and spawn/fork; ask-user; todo; web (fetch enabled, search timeout 60s); present |
| Probed | time-context, tool-schedule, tool-cordis, tool-document |
| Disabled | skill-filesystem, tool-skill, tool-plugin-manager, tool-plugin-market; codex / claude-code delegation instances |

The skill/catalog trim is a persona preference. The host removed the workflow and ralph rows, so the plugin no longer declares them — that is host-driven, not a preference change. `interrupt_agent` keeps its existing enabled default. To change a preference, edit the packaged `preset-yuike.config.plugins` definition and reinstall, or override that definition in your profile patch. Enable optional delegation providers only after installing their host bundles. Leave capability probes in place: forcing an unavailable package on can break the whole preset.

## Files & development

```
cordis.patch.yml             the preset definition itself (an @deepseek-ai/dsh-agent-preset declaration row)
lib/                        node/browser entries with no runtime effects
tests/                      entry and host-source regression tests
docs/host-adaptation.md      source evidence, validation and outstanding limits
```

Develop straight from this repo: `dsh web --patch ./cordis.patch.yml`.

Every row id inside the preset carries a `yuike-` prefix: the plugin market scans the patch file line-by-line to decide which entry ids a package owns, and un-prefixed ids such as `persona` / `tool-bash` shared with a sibling plugin (e.g. dsh-novel-solo) are reported as duplicate entries that refuse to install side by side.

`{{variable}}` interpolation is strict, so the persona text deliberately contains no variables; the host AgentLoop still registers `{{model}}` and `{{provider}}` for other plugins. An unknown or undefined variable in a prompt would make rendering fail. Single braces such as `{好感度}` remain literal text.

The recorded checks ran on Node **24.15.0**; the host's own `engines.node` is `^24.22.3 || >=26.13.1`.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:host -- /path/to/deepseek-harness
npm pack --dry-run
```

The host-source tests need that checkout's `tsx` installation. Tool providers are stubbed in those focused tests; the actual Loader, preset declaration/registry, persona, prompt registry and browser module loader execute from the host source. Test-only dependencies and scripts are excluded from the published package.

## License

MIT License

Copyright (c) 2026 Tkingxiao

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
