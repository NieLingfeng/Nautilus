# dsh-nautilus（Nautilus · 鹦鹉螺）

> 版本 1.0.0 ｜ 作者：聂凌锋 + DeepSeek ｜ DSH 的「学习层」：同一模型，越用越熟练。
> 名字来自鹦鹉螺的分室壳——每一次迭代都长出新的一室，和技能沉淀同构。


给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 加一层**跨会话协作底座**：
所有会话共用一份分层记忆，能在一个「微聊群」里交流分工，能给同一个任务各出三份方案并互相投票，
还能把重要结论存进**受保护协议**（终极知识库），AI 读取必须先申请、由用户批准。

灵感来源：[MeMo: Memory as a Model](https://github.com/arunv3rma/MeMo)（分层记忆、编码流水线、三段式查询）
与 [MemoRAG](https://github.com/qhjqhj00/MemoRAG)（记忆先行的召回线索）。本插件不训练小模型，用当前对话模型充当编码器。

## 能力

**1. 分层共享记忆**

- `semantic`（蒸馏出的自包含事实）/ `episodic`（逐轮原始片段），召回时语义层优先。
- 每轮结束 15 秒后自动编码：事实抽取 → 自包含改写 → 实体提取 → 合并去重 → 跨会话综合。
- 召回三段式：grounding → entity identification → answer seeking；同会话内容不重复召回。
- 工具：`memory_save` / `memory_recall` / `memory_consolidate` / `memory_stats` / `memory_forget`。

**2. 微聊群**

- 同一工作目录的会话共用一个房间，消息落盘、可回看。
- 工具：`group_post` / `group_read` / `group_list`；右侧栏「微聊群」面板可直接发言。

**3. 任务方案与投票（每会话三份）**

- `plan_submit` 强制每个会话提交**恰好三份**方案，每份带标签（推荐 / 备选 / 激进 / 稳妥 / 省钱 / 折中）、
  好处、代价、推荐理由。
- `plan_vote` 支持或翘板（反对必须写理由）；`plan_read` 汇总；`plan_directive` 记录用户指令。
- 右侧栏「任务方案」面板：标签色区分、长内容折叠展开、投票记录、指令输入框。

**4. 架构增强（v4）**

- 实体图扩展 + RRF 融合：共享实体但词面不命中的记忆也能召回。
- 三因子召回：相关性 + 新近度 + 重要性（`importance` 1-10）。
- 新旧事实裁决：编码器可声明 `supersedes`，旧记录降权并强制排在替代者之后，面板可恢复。
- 方案聚合 `plan_aggregate`：MoA 式分层聚合，保留少数意见原文。
- 反思层 `memory_reflect`：按实体簇合成洞察，要求至少两条来源支撑、非复述、非重复。
- 消融基准与 UI 冒烟脚本在 `bench/`，结果见 `docs/BENCHMARK.md`。

**5. 秘密协议 / 终极知识库**

- 索引明文（标题、关键词、摘要），正文默认不可读。
- AI 读取走 `protocol_request` → 用户批准 → 一次性限时令牌 → `protocol_read`，全程审计。
- 提醒点：会话命中协议关键词时提示「这里有受保护条目」，但不暴露正文。
- 工具：`protocol_list` / `protocol_request` / `protocol_read`；右侧栏「秘密协议」面板由用户创建、编辑、批准。

## 安装

**方式一（推荐）**：DSH 的 **Plugins → Add plugin**，选择本目录。

**方式二**：把目录放进 profile 的 `node_modules` 并在该 profile 的 `cordis.patch.yml` 插入：

```yaml
- insert:
    - id: nautilus
      name: dsh-nautilus
      config:
        autoRecall: true
        recallLimit: 4
        encode: true
```

安装后刷新页面，右侧栏出现「共享记忆」「微聊群」「任务方案」「秘密协议」四个标签。

## 配置

在 profile 的 `cordis.patch.yml` 覆盖 `nautilus` 行的 `config`：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `root` | `<DSH_HOME>/nautilus` | 数据目录 |
| `autoRecall` / `recallLimit` / `recallMaxChars` | `true` / `4` / `1600` | 每轮自动召回 |
| `autoCapture` / `captureMaxChars` | `true` / `500` | 每轮自动留痕 |
| `encode` / `encodeDelayMs` / `encodeBatchTurns` / `encodeMaxFacts` | `true` / `15000` / `6` / `3` | 编码流水线 |
| `encodeProvider` / `encodeModel` | 空 | 编码路由，留空跟随默认模型 |
| `backfillSessions` / `backfillTurnsPerSession` | `40` / `80` | 首次回填范围 |
| `maxRecords` | `20000` | 记忆条数上限 |
| `promptSection` | `true` | 是否注入提示段 |
| `graph` / `graphHops` / `graphSeeds` / `graphMaxRecords` | `true` / `1` / `8` / `5000` | 实体图扩展与规模上限 |
| `importance` / `supersedePenalty` | `true` / `true` | 三因子召回与新旧裁决（消融可关） |
| `reflect` / `reflectMinCluster` / `reflectMaxClusters` | `true` / `3` / `2` | 反思层 |
| `redact` | `true` | 落盘前对疑似密钥/口令脱敏 |
| `captureSubagents` / `digestFallback` | `false` / `true` | 子代理留痕、未命中动向摘要 |

## 数据

```
<DSH_HOME>/nautilus/
├── memories.jsonl        记忆（语义 + 片段）
├── groups.jsonl          群聊、方案、投票、指令
├── vault.jsonl           受保护协议（索引 + 正文）
├── vault-requests.jsonl  读取申请
├── vault-audit.jsonl     协议访问审计
└── .backfilled-v1        历史回填标记
```

## 安全说明

**诚实边界（发布前请读）**：本机 `provider: none` 时协议正文是**明文**存在 `vault.jsonl`，任何与 Harness 同权限的进程都可以直接读文件——「AI 读取必须先申请」只在 `protocol_*` 工具层成立，不防同机读盘。面板的 `x-sm-token` 内嵌在页面里，拿到页面即可走 owner 读取与批准接口。需要真正的保密性，请在有系统钥匙串的平台上切 `os` provider。

**数据出境面**：编码流水线与反思层会把会话片段/事实发到当前模型路由（可由 `encodeProvider`/`encodeModel` 指定）；`autoCapture` 默认开启。介意的话把 `encode: false`、`autoCapture: false`。

**数据位置**：默认在 `<DSH_HOME>/nautilus`（仓库外）。不要把 `root` 配到仓库目录内；`.gitignore` 已挡住 `*.jsonl` 与 `nautilus/`，发布前仍建议 `git status --short` 看一眼。

**语言**：右侧栏四个面板目前只有中文文案；`locale/en.json` 只覆盖插件商店里的展示信息。


本机默认 `provider: none`：没有系统钥匙串可用，协议正文**只靠权限与访问闸门保护，不是加密存储**，
面板顶部会一直标注这一档位。设计上把「存储格式 / 密钥来源 / 访问授权」三层解耦，
有系统钥匙串的平台上可切换到 `os` 或 `passphrase`，无需迁移索引。详见
[docs/PROTOCOL.md](docs/PROTOCOL.md) 的威胁模型：能防离线拷贝与备份泄露，不能防同权限进程。

## 文档

- [docs/DETAIL.md](docs/DETAIL.md)：完整功能与实现细节
- [docs/PROTOCOL.md](docs/PROTOCOL.md)：秘密协议的跨环境设计与威胁模型
- [docs/BENCHMARK.md](docs/BENCHMARK.md)：消融基准方法与结果
- [PUBLISH.md](PUBLISH.md)：发布到 GitHub 的步骤与自检

## License

MIT

## 状态与限制（2026-12-03，v4.9.21）

**已实现**

- 分层记忆（episodic / semantic）、群聊、计划、协议库；默认 core 10 个工具，`DSH_NAUT_TOOLS=full` 开 35 个。
- RSI 闭环：决策日志（precondition/quality/envHash）→ idle 自动蒸馏步骤序列 → 外部 `bench/skill-verify.mjs` 复现 → 门控（≥5 次、≥60%）→ 已验证卡 → 命中注入。
- 降级：环境不符 → `待重验`；同环境失败 → `已废弃`；更优卡 → `被取代`（自动 + 手动）。
- 白箱面板：`/dsh-nautilus/whitebox`（仅本机，只读，5 秒刷新）。
- 效率：冗余调用提醒（同工具同参重复时提示复用）、极短问题直答（≤30 字且无排查类关键词）。

**实测数据**

- 面板 403 题：162s → 130.6s，工具 42 → 29 次，token 79.9 万 → 62.4 万。
- 简单问题（1+1）：10.5s，与裸模型持平。
- 技能注入 A/B（5 次/臂）：质量两臂 5/5；耗时约 −7%（方差大，未达统计显著）。

**已知限制**

- 「技能卡提升质量」尚未被数据证明，目前收益主要来自流程精简。
- DSH 的 `tools/pre-execute` 不支持返回结果，只读工具缓存无法安全实现（已放弃）。
- 每次 `dsh` 调用有约 10–11 秒进程启动成本；GUI 常驻场景不付这笔，仅影响脚本基准。
- 插件在 web profile 曾长期 `disabled: true`，已修复；代码更新后需重启 App 生效。

## RSI 自我迭代（学习层）

- 决策日志：`precondition / observation / quality / envHash`
- 质量标注：成功且非重复 = good；重复 = neutral；报错 = bad
- 自动蒸馏：空闲时把连续 good 决策合成步骤序列技能卡
- 复现门控：`bench/skill-verify.mjs` 跑 N 次，≥5 次且成功率 ≥60% 才转正
- 降级：环境不符 → 待重验；同环境反例 → 已废弃；更优卡 → 被取代
- 注入：命中已验证卡时只给一行提醒

## 白箱与工具档位

- 白箱：`http://127.0.0.1:3080/dsh-nautilus/whitebox`（仅本机、只读、5 秒刷新）
- 默认 core 10 个工具；`DSH_NAUT_TOOLS=full` 开 35 个
- 数据目录：`~/.dsh/nautilus`

## 内部基准（2026-12-03，非标准评测）

| 维度 | 结果 |
|---|---|
| 同类重复（基线 vs 插件） | 中位 387s（4/5） vs **230s（5/5）** |
| 私有约定（外脑） | 5/5，中位 27.7s |
| 跨文件诊断（过程技能） | 5/5，中位 37.8s，首轮 113s 后收敛 |
| 同类新题迁移 | 5/5，中位 56.7s，有下降但波动 |

局限：关键词判分、每维 5 样本、同机同模型；不宣称统计显著。
