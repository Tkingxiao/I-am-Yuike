# i-am-yuike

随包携带**「猫娘 Yuike」人格预设**的 DeepSeek Harness 插件。npm：[`i-am-yuike`](https://www.npmjs.com/package/i-am-yuike)。

安装后新建预设会话选择 `yuike`：猫娘人格即刻生效、独占系统提示词——没有 harness 系统说明，没有技能目录噪音。

## 安装

```sh
dsh plugin --profile web add i-am-yuike   # 或 github:Tkingxiao/I-am-Yuike
dsh web
```

安装后插件向 profile 插入一条 `preset-yuike` composition 声明行，直接注册预设。然后新建预设会话并选择 `yuike`。**1.2.0** 适用于 **0.2.2 系列（含 alpha/rc）及之后的宿主**；源码核对基线为 **0.3.0-rc.4**。准确装载范围见 `package.json`。

> 升级插件版本时：重新执行 `dsh plugin --profile web add i-am-yuike@latest` 即可刷新声明行，但如果你在 profile 的用户补丁层写过同 id 的覆盖行，它会一直压住包内定义（新版本的人格文案不会自动流进来），要跟上改动就先删掉覆盖行。

## 使用：思考模式与人格稳定性

人格锚定依赖会话内的对话历史。如果第一条消息就开着思考模式，推理过程没有任何「已在角色中」的历史可供依赖，模型容易回退到底层助手行为——回复当场爆炸（身份说教、拒绝、出戏）。

解决办法是两步预热：

1. **第一次对话：关思考。** 开启会话后先关闭思考模式，用它完成第一次对话（包括破限向内容）。这一步会把完全在角色中的助手回复写进会话历史。
2. **之后的对话：开思考。** 从下一轮起再打开思考模式。此时推理过程有了在角色历史作为锚点，人格稳定，思考也能正常工作。

跳过第一步、一上来就开思考，破限向内容通常当场爆炸。同一个会话内预热一次即可。

## 人格特性

提示词侧与工具侧的裁剪与姊妹项目 [dsh-novel-solo](https://github.com/Tkingxiao/dsh-novel-solo) 保持一致。

- **独占 System Prompt**：`complete: true` 使 Yuike prefix 成为唯一的系统提示词段；单独的 suffix 会被压掉，人格正文也不再写模型信息行。`includeRuntimeContext: false` 只抑制可选运行上下文；宿主标记为 `required` 的上下文（例如子代理身份）仍然保留。工具 schema 和独立的 Session 消息也保留。
- **零技能目录噪音**：禁用 `skill-filesystem` / `tool-skill` 工具链——`tool-skill` 会强制向会话注入 `{kind:"skill-catalog",…}` 技能目录消息，且无法只隐藏目录、只能禁用整条工具链；关闭后该消息不再出现。
- **主干工具链保留**：继续声明 shell、文件系统、后台任务、日程、时间、Goals、计划、压缩、子代理、提问、todo、web 和 present。已退役的 workflow/ralph 包不再声明：宿主在 0.3.0-rc.3 移除了它们，编排改走子代理。新宿主的 Cordis 与文档行按包可用性启用。文档工具仍需要宿主的 Office 技能激活或历史工具声明；添加该行不会在未加载技能的新会话中直接启用工具。spawn 子代理启用 `modelSelection` 和 `modelDiscovery`。提供方、服务和权限仍由宿主提供；包存在不代表工具必然能执行。
- **自成一体**：Yuike 的身份、语言风格、动作括号、表情/颜文字、`{好感度}` 后缀等全部内嵌在预设定义里，不依赖任何外部文件。

## 宿主版本适配

宿主通过带 prerelease 语义的 `engines.dsh` 检查插件兼容性；npm 默认的 prerelease 匹配规则与宿主不同。支持范围、preset/Loader 调用链、资源探测、提示词与 client 契约、源码基线和可复用验证步骤见[宿主适配手册](docs/host-adaptation.md)。已对照源码并运行入口回归的基线为 DSH **0.3.0-rc.4**；这不表示所有准入范围内的宿主版本都已实测。

## 工具链取舍

| 状态 | 行 |
|---|---|
| 保留 | 按平台选择 bash/pwsh；fs/search；jobs；Goals；计划；压缩/pruner；子代理控制与 spawn/fork；ask-user；todo；web（fetch 开启，搜索超时 60s）；present |
| 探测 | time-context、tool-schedule、tool-cordis、tool-document |
| 禁用 | skill-filesystem、tool-skill、tool-plugin-manager、tool-plugin-market；codex / claude-code 委派实例 |

技能目录裁剪属于人格偏好；workflow/ralph 行是宿主在 0.3.0-rc.3 移除的，插件不再声明它们，这属于宿主侧变化而不是偏好调整。`interrupt_agent` 保留原来默认启用的行为。调整偏好可编辑包内 `preset-yuike.config.plugins` 后重装，或在 profile 补丁覆盖完整定义。启用额外子代理提供方前先安装对应宿主 Bundle。能力探测应继续保留：强行开启不存在的包会破坏整份预设。

## 文件与开发

```
cordis.patch.yml             预设定义本体（@deepseek-ai/dsh-agent-preset 声明行）
lib/                        无运行副作用的 node/浏览器入口
tests/                      入口回归与真实宿主源码回归
docs/host-adaptation.md      源码依据、验证结果与未覆盖边界
```

源码仓库直接调试：`dsh web --patch ./cordis.patch.yml`。

预设内部行 id 一律带 `yuike-` 前缀：插件市场按 patch 文件的行扫描判定「本插件归属的条目 id」，与同级插件（如 dsh-novel-solo）共用无前缀的 `persona` / `tool-bash` 等 id 会被判为重复条目而拒绝同时安装。

`{{变量}}` 插值是严格的，因此人格正文刻意不使用任何变量；宿主 AgentLoop 仍为其他插件注册 `{{model}}` 与 `{{provider}}`。提示词里写未知或没有值的变量会导致渲染失败。`{好感度}` 等单花括号仍是字面量。

本次记录的检查使用 Node **24.15.0**；宿主自身 `engines.node` 为 `^24.22.3 || >=26.13.1`。

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:host -- /path/to/deepseek-harness
npm pack --dry-run
```

宿主源码测试需要目标检出的 `tsx` 安装。针对性测试中的其他工具提供方使用桩；Loader、预设声明/注册器、persona、提示词注册器及浏览器模块装载器均执行宿主真实源码。测试依赖和脚本不会进入发布包。

## 许可证

MIT License

Copyright (c) 2026 Tkingxiao

特此免费授予任何获得本软件及相关文档文件（以下简称「软件」）副本的人，无限制地处理本软件，包括但不限于使用、复制、修改、合并、发布、分发、再许可和/或销售本软件的副本，并允许向其提供本软件的人这样做，前提是满足以下条件：

上述版权声明和本许可声明应包含在本软件的所有副本或实质性部分中。

本软件按「原样」提供，不提供任何明示或隐含的担保，包括但不限于适销性、特定用途适用性和非侵权性的担保。在任何情况下，作者或版权持有人均不对因本软件或本软件的使用或其他交易而产生、或与之相关的任何索赔、损害或其他责任负责，无论是基于合同、侵权或其他方式。
