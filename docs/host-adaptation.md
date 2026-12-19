# 宿主适配手册

本文说明 I-am-Yuike 与 DeepSeek Harness 的装载契约、实际调用链、当前适配决策和可重复验证方法。插件通过 `package.json` 的 `engines.dsh` 接受宿主，通过 `cordis.patch.yml` 声明 `yuike` preset；`lib/index.js` 与 `lib/client.js` 是无运行副作用的插件入口，不代替 preset 声明。

## 源码基线

本手册中的宿主源码引用以 DSH **0.3.0-rc.4** 为核对基线：发布 tag `dsh-v0.3.0-rc.4` 为 commit `22a53e17f6b4c38096bfa655da76c46f2f9887b3`，本次核对使用的检出为 master 上的 `9e7a0955611d0ce6ad198b8b750cbb90ee1d120b`。宿主仓库内路径均相对 `deepseek-harness` 仓库根目录。该基线用于说明已核对的实现，不代表所有符合版本范围的宿主均已完整运行。

## 版本准入

当前 `engines.dsh` 为 `>=0.2.2-alpha.2 <0.3.0-0 || >=0.3.0-alpha.1`。其中 0.2.2 及 0.3.0 的 prerelease 锚点是有意保留的。

宿主在 `packages/boot/app-boot/src/plugin-compatibility.ts` 对 `engines.dsh` 使用 `semver.satisfies(..., { includePrerelease: true })`。因此，范围能接纳 `0.2.3-alpha.1` 和 `0.2.3-alpha.4`。npm 默认 semver 规则不启用 prerelease 匹配，对这两个版本返回 false；不能把 DSH 的准入结果描述成 npm 默认规则也接受。测试分别覆盖这两种语义。版本声明是宿主装载准入，不等同于每个准入版本都已通过集成或真机测试。

## 装载与求值链

1. 宿主读取插件 manifest，并按 `engines.dsh` 判断兼容性。若存在该字段，它是宿主版本检查的决定依据。
2. `package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`。该 patch 插入一条 `@deepseek-ai/dsh-agent-preset` 声明，id 为 `preset-yuike`，preset id 为 `yuike`。
3. `packages/preset/agent-preset/src/index.ts` 以 `EntryGroup.key` 保留声明子项中的配置表达式；`packages/preset/agent-preset-registry/src/index.ts` 继承声明上下文的 `baseUrl` 并注册 preset。
4. `packages/preset/agent-preset-registry/src/mount.ts` 对 preset 子项执行 `prepareProfileEntries(...)`，再交给 Loader 的 EntryTree。包名和可选资源因此依据声明上下文的宿主解析基准处理。
5. Loader 的 `vendor/loader/src/config/utils.ts` 用 `with (ctx)` 求值 `!!js` 表达式；`vendor/loader/src/config/entry.ts` 在当前 entry context 求 `disabled`。在这里，未限定的 `baseUrl` 来自同一 Cordis context，等于读取 `ctx.baseUrl`；子 entry 从 preset 声明处继承该值。源码回归通过真实 Loader/presetRegistry 装配、条件求值和资源读取验证这一点，不依赖静态文本推断。

可选包探测使用 `baseUrl` 创建 Node `require`，只将资源确实不存在或未公开导出视为不可用；其他解析错误继续抛出，避免错误基准或损坏清单被误报为普通缺包：

```yaml
disabled: !!js (() => { const require = process.getBuiltinModule('node:module').createRequire(baseUrl); try { require.resolve('@deepseek-ai/<package>/package.json'); return false } catch (error) { if (error.code === 'MODULE_NOT_FOUND' || error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') return true; throw error } })()
```

不要把需要在 Loader 表达式内解析的包资源改为依赖插件当前工作目录，也不要在通用 `catch` 中吞掉配置或解析错误。

## 适配契约

| 表面 | 宿主契约与关键入口 | 插件约定 |
| --- | --- | --- |
| Preset composition | `packages/bundle/web-app/presets/standard.patch.yml` 是 standard 预设参考；`agent-preset-registry` 将子项装入独立 preset scope，并审计无法启动的行和泄漏的服务。 | 一个 `preset-yuike` 声明拥有完整 composition；子项 id 全部使用 `yuike-` 前缀，避免与其他插件的 preset 行冲突。提供服务的子组保留 `isolate` 配置。 |
| 可选包与 exports | Loader 按声明 context 的 `baseUrl` 解析包；`package.json` 的 `exports` 决定包根和资源子路径是否公开。 | `time-context`、`tool-schedule`、`tool-cordis`、`tool-document` 按公开 `package.json` 资源探测。缺包或资源未导出时禁用对应行；探测通过不代表工具的服务、权限或 provider 已就绪。 |
| Delegation | `packages/subagent/tool-subagent/src/index.ts` 提供 `modelSelection` / `modelDiscovery`；`packages/subagent/tool-subagent-control/src/index.ts` 的包根入口注册 `list_agents`、`wait_agent` 等控制工具。0.3.0-rc.3 起宿主移除了 `@deepseek-ai/dsh-workflow-ptc`、`@deepseek-ai/dsh-tool-workflow`、`@deepseek-ai/dsh-tool-ralph` 及 `workflowEngine` 服务。 | 使用控制插件包根，不声明旧的发现子路径或旧配置键。spawn 使用 `modelSelection: true`、`modelDiscovery: true`。不再声明已退役的 workflow/ralph 行，也不保留仅供它们使用的 `workflowEngine` 隔离；需要编排时走 subagent。可选 Codex / Claude Code provider 默认禁用；`interrupt_agent` 保持宿主插件原有默认启用行为。 |
| Document tools | `packages/document/tool-document/src/index.ts` 需匹配 Office skill 加载/调用状态，或已有声明的工具；执行时仍需要 Office Kit 等宿主服务。 | package 存在只说明行可解析，不代表无技能的新会话立即出现 document 工具。保留该激活约定，不把探测扩写成能力保证。 |
| Persona prompt | `packages/preset/persona/src/index.ts` 分别注册 prefix/suffix；system prompt 的 complete section 最终独占提示词段。`packages/core/agent-loop/src/index.ts` 注册 `model`、`provider` 变量。 | `complete: true` 会压制独立 suffix，所以人格正文只放静态文本，不写模型信息行，也不引用任何 `{{…}}` 变量；未知或无值变量会在严格渲染时失败。 |
| Runtime context | `includeRuntimeContext: false` 通过 persona 调用 `suppressRuntimeContext()`；`packages/core/system-prompt/src/index.ts` 仍保留 `required` contexts，并在 complete prompt 恢复后独立处理 context 与工具 schema。 | 可选 runtime context 被抑制，但 required context、工具 schema 和独立 Session 消息不被描述成已移除。回归覆盖 required 保留、optional 抑制及 scope 释放后的全局恢复。 |
| Client loading | `package.json` 的 `exports["./client"]` 指向 `lib/client.js`；`dsh.client` 使用 `platform: web`、`immediately: true`。宿主 `packages/client/modules/src/client/system.ts` 通过 `window.__ModuleLoader__.load({ id, factory })` 注册并延迟物化入口。 | 该插件没有 client UI、设置页或 locale 字典，故 `inject` 为空；不注册 `settings.section` / `settings.general.item`，不依赖 locale 或 React peer。Node 入口与 client 入口只提供有效导出，不附带另一套运行时实现。 |

设置槽位定义位于 `packages/client/ui-settings/src/client/contract/slots.ts`，locale 注册面位于 `packages/client/locale/src/client/index.ts`。适配时先判断插件是否真正拥有设置 UI、翻译字典或 React 组件；不要只因宿主公开这些槽位就添加空注册或无用依赖。

人格原文、插件偏好、会话内容和与宿主无关的数据兼容属于插件自身行为，不因宿主 API 适配而删除。修改禁用项应视作产品偏好变化，单独说明，不与宿主契约清理混为一谈。

## 可重复验证

在 PowerShell 中通过环境变量指定目标 Node 与宿主检出；不要在文档或提交中写入个人机器的绝对目录：

```powershell
$env:DSH_NODE_BIN = '<Node 24.22.3 bin directory>'
$env:DSH_HOST_ROOT = '<deepseek-harness checkout>'
$env:PATH = "$env:DSH_NODE_BIN;$env:PATH"
node --version
npm ci --ignore-scripts --no-audit --no-fund
npm run check
npm test
npm run test:host -- "$env:DSH_HOST_ROOT"
npm pack --dry-run --json
git diff --check
```

`test:host` 直接导入 `$env:DSH_HOST_ROOT` 的真实源码，要求该检出提供 `tsconfig.json` 和 `tsx`。当前回归通过真实 YAML parser、patch application、Loader、presetRegistry、persona/systemPrompt、公开包资源解析及 ClientModuleSystem；为隔离变量，未改变的其他工具 provider 在此夹具中使用 stub。

当前源码基线的验证结果：插件测试 **7/7**；真实宿主源码入口回归 **8/8**；静态检查核对 **8** 个 JavaScript 文件和 **33** 条 preset 行；`npm pack --dry-run` 仅列出 **8** 个预期发布文件。另用本检出构建的 0.3.0-rc.4 CLI 在临时 `DSH_HOME` 上执行 `--dump-config`（叠加本插件 patch），组合成功、退出码 0，输出中不再出现 workflow/ralph 行。

本轮没有执行 headless 会话、Web 端启动和真实模型请求：这些需要可用模型凭据与已构建的浏览器包，未纳入本次记录。`--dump-config` 只证明宿主实际加载并解析了该 patch 入口；预设的挂载、提示词装配与客户端入口由上面的宿主源码回归证明。`dsh.client` 的 clientPlugins 列表里没有 I-am-Yuike，因此不声称 client bundle 已在 Web 运行时加载。若 manifest 在核对后变化，必须重新验证当前 manifest，不能从旧快照推断版本准入。

本次记录使用 Node **24.15.0**；宿主 `engines.node` 声明为 `^24.22.3 || >=26.13.1`，更高小版本未在本机复跑。

## 后续适配步骤

1. 固定目标宿主版本与 commit，确认宿主检出和工作区状态；从当前 standard composition、manifest exports 和实际消费者源码重新核对接口，不沿用旧版本笔记推测。
2. 沿“manifest 准入 → bundle patch → declaration → registry → Loader entry context → preset scope → prompt/client consumer”追踪所有受影响调用点；专门验证 `baseUrl`、条件表达式、依赖 id、配置字段和资源公开路径。
3. 只修改宿主契约变化及必要文档。保持 Yuike persona、偏好和无关数据行为不变；对可选宿主能力使用可解释的结构探测，不以版本字符串替代能力探测。
4. 用上述命令跑语法/静态检查、插件回归、真实宿主源码入口回归和 pack。覆盖能力存在/缺失、无效资源基准、完整 prompt 与 required context、client 无依赖装载及卸载恢复。
5. 宿主 build 完整结束后再运行目标 CLI 的 dump-config、headless 或 Web 检查。逐项记录 report 实际证明了什么，分开标记源码测试、CLI、Web、provider、真机与模型验证；不把其中一层扩写成另一层的通过结论。
6. 更新本手册中的当前版本范围、宿主源码事实、回归命令和验证边界；将临时日志与本机绝对路径留在本地工作区，不复制到发布文档。
