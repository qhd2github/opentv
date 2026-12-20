# 可替换的短剧前期制作后端

OpenTV 把"从小说到分镜"的前期制作建模为**阶段 + 适配器**，而不是绑定某一个 Skill 的品牌或内部 JSON。本页描述第一版落地范围以及如何接入新的、更好的 Skill。

![OpenTV 制作引擎设置页面](assets/production-backends.png)

## 已落地

- **统一阶段**：`outline`、`characters`、`art`、`script`、`staging`、`storyboard`、`character-refs`。
- **适配器注册表**：[server/production/registry.ts](../server/production/registry.ts)。后端声明能力阶段和可做确定性校验的阶段。
- **内置 shuohao 适配器**：固定上游 `d40251d278d60b0e88c812685fb005e835334125`（Apache-2.0），源码快照在 [production-backends/shuohao](../production-backends/shuohao)。
  - 七个阶段可被选择用于 Agent 创作指引。
  - 其中六个阶段（除 `character-refs`）可以由 OpenTV 直接调用上游官方 `validate --no-log`，不信任调用方自报"通过"。
- **两级选择**：
  1. 全局默认与全局按阶段覆盖。
  2. 项目默认与项目按阶段覆盖。
- **设置入口**：`设置 → 制作引擎`（`/settings/production`）。
- **单步快捷指令**：选用 shuohao 的项目会在 Agent 输入区显示六个阶段按钮（大纲、角色、美术、剧本、开场站位、分镜）。点击只把对应 `/novel-*` 命令和起始提示填入输入框，不自动发送；当前轮运行中或等待确认时禁用，避免“继续”一次触发全部后续阶段。
- **原生审片台（MVP）**：在快捷指令区点“打开审片台”。阶段标签显示已通过校验/已批准/要求修改状态；分镜以“集 → 段 → 镜头卡片”展示时长、景别/运镜、动作、人物与道具、参考图/连续性、折叠的分镜图提示词和 H3 提示词。可通过 `POST /api/production/projects/:id/stages/:stage/review` 保存批准或带修改意见的“要求修改”；修改意见可一键带回 Agent 输入框。审查只绑定当前 artifact 版本，新版本需要重新确认。
- **校验与存证**：每次校验写运行记录；只有后端真正通过的产物才进入项目 `production/artifacts/<stage>/`，带后端版本、上游 revision、validator exit code、输出和内容 SHA-256。
- **Agent 生成链路**：下一轮明确要求生成或重写前期阶段时，OpenTV 按项目当前生效后端挂载对应阶段的真实 `SKILL.md` 与资源路径，不再是“设置只保存、不生效”。

## 选择优先级

每个阶段独立解析：

```text
项目按阶段覆盖 > 项目默认后端 > 全局按阶段覆盖 > 全局默认后端 > 内置默认
```

- `null` 表示继承下一层。
- 一个只覆盖部分阶段的后端可以作为默认；它不支持的阶段会继续尝试后续候选，不会阻塞其他阶段。
- 切换只影响之后的运行；已采纳的 artifact 不改写，并保留原后端来源。
- 当前只随应用安装 shuohao 一个适配器，所以选择器中只有一个真实选项；通过注册新适配器，下一个 Skill 会自动出现在支持的阶段列表中。

## Agent 如何真正使用所选后端

当用户在 Agent 对话中提出生成或重写请求，并点到某个前期阶段时，运行时按以下流程执行：

1. 从文案识别阶段意图（如“改编成剧本，并拆解分镜” → `script` + `storyboard`）；状态/检查类问题不触发。也可使用显式命令 `/novel-outline`、`/novel-script`、`/novel-storyboard` 等。
2. 解析每个阶段的项目生效后端。缺少前置阶段时补上：`storyboard → script → outline`；`characters/art → outline`；`staging → script`。
3. 若上游已有同后端的已采纳 artifact，则直接把它作为输入，不再重复挂载；否则把前置阶段一起挂载。
4. 调用适配器的 `buildAgentPrompt`，把真实 `SKILL.md` 全文、`skillDir`、已采纳 artifact 路径与强制验证协议写入该回合的 `mounted_skills`。`{baseDir}` 解析为实际目录。
5. Agent 调用共享 MCP 工具 `opentv_production_validate_artifact`（Studio 内嵌 Pi、DSH 以及其他连接 OpenTV MCP 的本地 Agent 都可用）。工具内部强制走当前项目生效后端，模型不能在调用里伪造后端。
6. 失败时返回 `ok:false` 和真实 validator 输出，要求 Agent 修正并重试；只有 `ok:true` 才得到 `artifactId`。最终回答必须报告 artifactId/版本，画布节点再以通过校验的 artifact 为准生成。

示例：

```text
帮我根据这篇小说改编成剧本，并拆解分镜
```

会自动挂载 `shuohao` 的 `novel-outline`、`novel-script`、`novel-storyboard`，产出并校验 `production/artifacts/outline|script|storyboard/`。下一次当 outline 和 script 已被采纳后再说“重新生成分镜”，只挂载 `novel-storyboard`，并引用已有 script artifact 作为输入。

## 存储

| 内容 | 位置 |
| --- | --- |
| 全局设置 | OpenTV 配置目录旁的 `production-settings.json` |
| 项目设置 | `<project>/production/settings.json` |
| 已采纳产物 | `<project>/production/artifacts/<stage>/<artifact-id>.json` |
| 每次校验运行 | `<project>/production/runs/<run-id>.json` |

未通过校验的运行也会保存 run 记录，但不会生成 artifact。

## API

- `GET /api/production/overview?projectId=<id>` — 适配器、阶段、全局/项目设置和当前生效后端。
- `PUT /api/production/settings/global` — 保存全局选择。
- `PUT /api/production/projects/:id/settings` — 保存项目选择。
- `POST /api/production/projects/:id/stages/:stage/validate` — 用当前生效适配器校验并（通过时）存证一个 artifact。
- MCP `opentv_production_validate_artifact` — Studio 内嵌 Agent 和外部 MCP Agent 共用的校验入口；服务端始终以项目当前生效后端为准。

选择请求体：

```json
{
  "defaultBackend": "shuohao",
  "stages": { "storyboard": "shuohao" }
}
```

校验请求体：

```json
{
  "artifact": { "...": "技能产出的 JSON" },
  "inputs": { "script": { "...": "上游产物 JSON" } },
  "sourceText": "仅 novel-characters 必需的原作正文"
}
```

## 接入下一个更强的 Skill

1. 把固定版本的上游快照放到 `production-backends/<your-id>/`，保留 LICENSE/NOTICE，并在 `NOTICE` 中署名。
2. 新建 `server/production/<your-id>.ts`，实现 `ProductionBackend`：
   - `info`：id、版本、固定 revision、能力阶段、可校验阶段、可用性。
   - `validate(input)`：只在受控临时目录中通过参数数组调用你的脚本；返回 `{ ok, exitCode, output }`。有校验脚本才声明 `validationStages`。
3. 在 [server/production/registry.ts](../server/production/registry.ts) 的 `createProductionRegistry` 中注册它。
4. 如果随桌面应用分发，把目录加入 [desktop/electron-builder.yml](../desktop/electron-builder.yml) 的 `extraResources`。
5. 添加真实样例校验、设置优先级与 API 测试，并跑 `npm run typecheck`、`npm run verify`、桌面打包。

无需改数据库、设置 UI、项目结构或路由：选择列表来自注册表，产物只依赖版本化 envelope 与阶段 id。若要支持"每个阶段不同输出 schema 的规范化"，扩展 adapter 的 normalize 输出即可，原始 vendor payload 继续保存在 artifact 中。

## 当前 MVP 边界

- 文字创作仍由具备推理能力的 Agent 按 `SKILL.md` 完成；OpenTV 不把整套 Skill 塞进通用提示词市场。
- 本版已接入 Agent 生成链路：按阶段挂载真实 Skill、用 MCP 工具强制校验并存证。Agent 在校验通过后继续用 OpenTV 工具搭建节点；独立的确定性“无 Agent 自动六阶段/自动画布编译”仍属于后续编排层。
- `character-refs` 是多文件资产与图片生成流程，尚无单一 JSON 校验器；本版不会伪造校验成功，调用会收到 `PRODUCTION_OPERATION_UNSUPPORTED`。

## 验证

```powershell
node --experimental-strip-types --test tests/production-backends.test.ts
```

该测试覆盖选择优先级、未知/不支持后端、持久化、真实 shuohao 六阶段样例校验、失败不发布、来源记录和本地 HTTP API。

`shared/production.ts` 的阶段识别词表用于服务端意图路由，不是显示给用户的界面文案，因此该文件在 `.oxlintrc.json` 中对 `od/no-cjk-literal` 单独豁免；界面提示仍全部来自中英文 i18n 字典。
