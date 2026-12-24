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
- **校验与存证**：每次校验写运行记录；只有后端真正通过的产物才进入项目 `production/artifacts/<stage>/`，带后端版本、上游 revision、validator exit code、输出和内容 SHA-256。
- **Agent 生成链路**：当六个文字前期阶段的当前生效后端均为 shuohao 时，普通的前期创作提示默认一次走完全部阶段并搭建待执行画布；显式 `/novel-*` 命令仍可单独运行一个阶段。每条路径都按项目当前生效后端挂载真实 `SKILL.md` 与资源路径，不再是“设置只保存、不生效”。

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

**默认一句话流程**：项目默认或全局默认选择 shuohao（且六个文字前期阶段没有改选其他后端）时，直接给一个普通创作提示即可，不需要写阶段名或命令。运行时按以下流程执行：

1. 对普通创作请求（如“根据这个故事改编成喜剧 3D 动漫”或“用 shuohao 生成所有待执行画布项目”）挂载完整六阶段：`outline → characters → art → script → staging → storyboard`；状态/检查类问题不触发。
2. 把真实 `SKILL.md` 全文、`skillDir`、可用上游 artifact 路径、强制验证协议和 `production_blueprint` 协议写入该回合的 `mounted_skills`。完整提示明确要求六个阶段都校验通过后，搭建整套待执行画布：剧本/文档、角色三视图、场景/道具参考、每镜关键帧、视频、配音/BGM/音效、最终剪辑节点与连线。
3. **该回合强制为 `canvas-only`**：只允许校验 artifact 和编辑画布，禁止 `run_node`、`run_workflow` 或其他媒体生成。所以节点只进入空闲/待执行状态，之后由用户在画布上检查和修改。
4. Agent 调用共享 MCP 工具 `opentv_production_validate_artifact`（Studio 内嵌 Pi、DSH 以及其他连接 OpenTV MCP 的本地 Agent 都可用）。工具内部强制走当前项目生效后端，模型不能在调用里伪造后端。
5. 失败时返回 `ok:false` 和真实 validator 输出，要求 Agent 修正并重试；只有 `ok:true` 才得到 `artifactId`。最终回答必须报告 artifactId/版本。

示例：

```text
用 shuohao 把下面这部小说做成短剧，并生成所有待执行画布项目；先不要运行生成。
```

也可以不提 shuohao，只要项目生效引擎已经是 shuohao，例如“把这个故事改编成古风喜剧短剧”。两种写法都会加载 shuohao 六阶段 Skill，产出并校验六个 artifact，然后只搭建待执行画布。

如果用户紧接着回复“继续”“继续完成刚才的任务”等续写指令，而没有提出新意图，运行时会向上继承最近一条真实用户请求，仍然走相同的 shuohao 蓝图和 `canvas-only` 边界，不会因为续写文案本身没有阶段词而退回通用 Agent 并开始生成。

高级用法：显式命令 `/novel-outline`、`/novel-characters`、`/novel-art`、`/novel-script`、`/novel-staging`、`/novel-storyboard` 才按单阶段/指定阶段运行，并自动补齐缺失前置阶段；该路径不启用全量画布蓝图协议，仍可使用单阶段审校。

**执行/修正指令不挂载蓝图**：如果用户明确要求直接出视频/图片、调整生成方式（例如「不要拆分成分镜」「不做关键帧了」）或切换到全能模式，该回合不会被当成新的前期创作请求，因此不会挂载会强制 `canvas-only` 的 shuohao 六阶段蓝图，也不会覆盖会话当前模式；显式 `/novel-*` 命令仍按上面的单阶段规则运行。

**强制分步审核流程**：Agent 输入区的「shuohao 分步制作」按钮不依赖自然语言意图识别，直接强制启动 shuohao 的 `outline` 阶段，并固定使用 `canvas-only`。每个回合只挂载当前阶段的 Skill；校验通过后 Agent 必须停下等待审核。用户在审核面板中查看产物并点击「审核通过」后，服务端才记录该 artifact 的审批并发送下一阶段；「退回修改」只重跑当前阶段。分步流程进行期间，普通消息不会自动挂载 shuohao 流程来绕过审核；「结束分步流程」会清除当前运行进度。审批记录与当前阶段保存在项目内，刷新页面后仍可继续审核。

## 存储

| 内容 | 位置 |
| --- | --- |
| 全局设置 | OpenTV 配置目录旁的 `production-settings.json` |
| 项目设置 | `<project>/production/settings.json` |
| 已采纳产物 | `<project>/production/artifacts/<stage>/<artifact-id>.json` |
| 每次校验运行 | `<project>/production/runs/<run-id>.json` |
| 分步审核运行 | `<project>/production/step-run.json` |

未通过校验的运行也会保存 run 记录，但不会生成 artifact。

## API

- `GET /api/production/overview?projectId=<id>` — 适配器、阶段、全局/项目设置和当前生效后端。
- `PUT /api/production/settings/global` — 保存全局选择。
- `PUT /api/production/projects/:id/settings` — 保存项目选择。
- `POST /api/production/projects/:id/stages/:stage/validate` — 用当前生效适配器校验并（通过时）存证一个 artifact。
- `POST /api/production/projects/:id/stage-run/approve` — 记录当前阶段最新 artifact 的用户审核通过结果并推进到下一阶段。
- `DELETE /api/production/projects/:id/stage-run?sessionId=<id>` — 结束当前会话的分步审核流程。
- `GET /api/production/projects/:id/stages/:stage/artifact` — 读取当前阶段最新已校验 artifact 供审核面板展示。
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
- 本版已接入 Agent 生成链路：按阶段挂载真实 Skill、用 MCP 工具强制校验并存证，并支持默认一句话完成六阶段及待执行画布蓝图。编排仍由 Agent 执行，不是无模型的确定性编译；`canvas-only` 是服务端强制边界，不依赖模型自觉。
- `character-refs` 是多文件资产与图片生成流程，尚无单一 JSON 校验器；本版不会伪造校验成功，调用会收到 `PRODUCTION_OPERATION_UNSUPPORTED`。

## 验证

```powershell
node --experimental-strip-types --test tests/production-backends.test.ts
```

该测试覆盖选择优先级、未知/不支持后端、持久化、真实 shuohao 六阶段样例校验、失败不发布、来源记录和本地 HTTP API。

`shared/production.ts` 的阶段识别词表用于服务端意图路由，不是显示给用户的界面文案，因此该文件在 `.oxlintrc.json` 中对 `od/no-cjk-literal` 单独豁免；界面提示仍全部来自中英文 i18n 字典。
