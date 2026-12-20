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

## 选择优先级

每个阶段独立解析：

```text
项目按阶段覆盖 > 项目默认后端 > 全局按阶段覆盖 > 全局默认后端 > 内置默认
```

- `null` 表示继承下一层。
- 一个只覆盖部分阶段的后端可以作为默认；它不支持的阶段会继续尝试后续候选，不会阻塞其他阶段。
- 切换只影响之后的运行；已采纳的 artifact 不改写，并保留原后端来源。
- 当前只随应用安装 shuohao 一个适配器，所以选择器中只有一个真实选项；通过注册新适配器，下一个 Skill 会自动出现在支持的阶段列表中。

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
- 本版交付了**切换、优先级、适配器入口、六阶段确定性校验与存证**。暂未自动向 Agent 发起六阶段创作，也暂未把已通过的分镜自动编译成 OpenTV 画布节点；这两步属于后续编排层，可继续复用上述稳定契约。
- `character-refs` 是多文件资产与图片生成流程，尚无单一 JSON 校验器；本版不会伪造校验成功，调用会收到 `PRODUCTION_OPERATION_UNSUPPORTED`。

## 验证

```powershell
node --experimental-strip-types --test tests/production-backends.test.ts
```

该测试覆盖选择优先级、未知/不支持后端、持久化、真实 shuohao 六阶段样例校验、失败不发布、来源记录和本地 HTTP API。
