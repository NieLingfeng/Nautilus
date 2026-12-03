/**
 * dsh-nautilus —— 右侧栏的「Nautilus」面板
 * ════════════════════════════════════════════════════════════════════════
 * 能做什么：
 *   · 看两层记忆（语义事实 / 逐轮片段），搜索、按层筛选；
 *   · 直接改一条记忆的文字、标签，或者删掉它；
 *   · 点「整理」把最近的片段蒸馏进语义层（宿主侧走模型编码流水线）；
 *   · 顶部只看统计（总条数、覆盖会话数）。
 *
 * 数据从宿主插件的 HTTP 接口来：/_nautilus 挂载点由宿主用 tapIndex 注入
 * globalThis.__NAUTILUS__ = { base, token }，请求要带 x-sm-token。
 * 没注入时（比如桌面版没装宿主侧）面板显示一句提示而不是白屏。
 */

window.__ModuleLoader__.load({
  id: "dsh-nautilus",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const react = require("react");
    const h = react.createElement;

    const PKG = "dsh-nautilus";
    const KIND = "sharedmemory";
    /** 群聊也走同一个宿主接口，路径挂在 base 的兄弟节点上。 */
    const GROUP_PATH = "/dsh-nautilus/groups";

    let cachedBridge = null;

    function readBridge(raw) {
      if (!raw || typeof raw.base !== "string" || typeof raw.token !== "string") return null;
      return raw;
    }

    /**
     * 拿宿主注入的接口令牌。注入脚本随首页下发；如果当前页面是在插件启用前
     * 打开的（或者被 HMR 直接补了模块），页面里就没有这个全局 —— 这时同源
     * 重新拉一次首页，从 HTML 里把令牌抠出来，不需要用户手动刷新。
     */
    async function resolveBridge() {
      if (cachedBridge !== null) return cachedBridge;
      const injected = readBridge(globalThis.__NAUTILUS__);
      if (injected !== null) {
        cachedBridge = injected;
        return cachedBridge;
      }
      try {
        const response = await fetch("/?_sm=" + Date.now(), { credentials: "same-origin", cache: "no-store" });
        const html = await response.text();
        const match = html.match(/__NAUTILUS__=(\{.*?\})<\/script>/);
        if (match) {
          const parsed = readBridge(JSON.parse(match[1]));
          if (parsed !== null) {
            cachedBridge = parsed;
            globalThis.__NAUTILUS__ = parsed;
            return cachedBridge;
          }
        }
      } catch (error) {
        // 落到下面的回退
      }
      try {
        const tokenResponse = await fetch("/dsh-nautilus/token?ts=" + Date.now(), { cache: "no-store" });
        if (tokenResponse.ok) {
          const body = await tokenResponse.json();
          const parsed = readBridge({ base: body.base, token: body.token });
          if (parsed !== null) {
            cachedBridge = parsed;
            globalThis.__NAUTILUS__ = parsed;
            return cachedBridge;
          }
        }
      } catch (error) {
        // 落到下面的统一报错
      }
      return null;
    }

    /**
     * 统一请求入口：三个面板共用；遇到 403 说明插件重启后令牌变了，
     * 清掉缓存重新取一次令牌再重试，避免用户手动刷新页面。
     */
    async function requestJson(path, action, params, body, retried = false) {
      const bridgeInfo = await resolveBridge();
      if (bridgeInfo === null) {
        throw new Error("没拿到宿主接口令牌：nautilus 插件可能刚被启用，重试一次；仍然失败就重启内核。");
      }
      const url = new URL(path, location.origin);
      url.searchParams.set("action", action);
      for (const [key, value] of Object.entries(params || {})) {
        if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
      }
      const response = await fetch(url, {
        method: body === undefined ? "GET" : "POST",
        credentials: "same-origin",
        headers: Object.assign({ "x-sm-token": bridgeInfo.token }, body === undefined ? {} : { "content-type": "application/json" }),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.status === 403 && !retried) {
        cachedBridge = null;
        delete globalThis.__NAUTILUS__; // 旧注入不清掉，resolveBridge 会原样返回同一个旧 token，重试必然再 403
        return requestJson(path, action, params, body, true);
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.error !== undefined) throw new Error(data.error || ("HTTP " + response.status));
      return data;
    }

    const callApi = (action, params, body) => requestJson("/dsh-nautilus/api", action, params, body);
    const callGroups = (action, params, body) => requestJson(GROUP_PATH, action, params, body);
    const callVault = (action, params, body) => requestJson("/dsh-nautilus/vault", action, params, body);

    const S = {
      wrap: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, fontSize: 13 },
      bar: { display: "flex", gap: 6, alignItems: "center", padding: "6px 8px", flexWrap: "wrap" },
      btn: {
        border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        background: "transparent", color: "inherit", borderRadius: 6,
        padding: "3px 8px", fontSize: 12, cursor: "pointer",
      },
      btnOn: {
        border: "1px solid transparent", borderRadius: 6, padding: "3px 8px",
        fontSize: 12, cursor: "pointer", background: "#2563EB", color: "#fff",
      },
      btnDanger: {
        border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        background: "transparent", color: "#DC2626", borderRadius: 6,
        padding: "2px 6px", fontSize: 11, cursor: "pointer",
      },
      input: {
        flex: 1, minWidth: 80, border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        background: "transparent", color: "inherit", borderRadius: 6, padding: "4px 8px", fontSize: 12,
      },
      stat: { fontSize: 11, opacity: 0.6, padding: "0 8px 6px" },
      list: { flex: 1, overflowY: "auto", minHeight: 0, padding: "0 6px 10px" },
      card: {
        border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.25))",
        borderRadius: 8, padding: "7px 8px", marginBottom: 6,
      },
      head: { display: "flex", gap: 6, alignItems: "center", fontSize: 11, opacity: 0.7, marginBottom: 4 },
      text: { whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.5 },
      textarea: {
        width: "100%", minHeight: 72, boxSizing: "border-box", borderRadius: 6, padding: 6,
        border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        background: "transparent", color: "inherit", fontSize: 12, lineHeight: 1.5,
      },
      hint: { padding: 12, fontSize: 12, opacity: 0.7, lineHeight: 1.6 },
      tag: {
        fontSize: 10, opacity: 0.75, border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.3))",
        borderRadius: 999, padding: "0 6px", marginRight: 4,
      },
    };

    function badge(layer) {
      const semantic = layer === "semantic";
      return h(
        "span",
        {
          style: Object.assign({}, S.tag, {
            color: semantic ? "#2563EB" : "inherit",
            borderColor: semantic ? "rgba(37,99,235,.5)" : undefined,
          }),
        },
        semantic ? "语义" : "片段",
      );
    }

    function MemoryBody() {
      const [items, setItems] = react.useState([]);
      const [stats, setStats] = react.useState(null);
      const [layer, setLayer] = react.useState("all");
      const [query, setQuery] = react.useState("");
      const [note, setNote] = react.useState("");
      const [busy, setBusy] = react.useState(false);
      const [error, setError] = react.useState(null);
      const [editing, setEditing] = react.useState(null);
      const [draft, setDraft] = react.useState("");

      const load = react.useCallback(async (nextLayer, nextQuery) => {
        setBusy(true);
        setError(null);
        try {
          const data = await callApi("list", { layer: nextLayer, q: nextQuery });
          setItems(Array.isArray(data.items) ? data.items : []);
          setStats(data.stats || null);
        } catch (e) {
          setError(e && e.message ? e.message : String(e));
          setItems([]);
        } finally {
          setBusy(false);
        }
      }, []);

      react.useEffect(() => {
        load("all", "");
      }, [load]);

      const applyLayer = (next) => {
        setLayer(next);
        setEditing(null);
        load(next, query);
      };

      const submitSearch = (event) => {
        if (event && event.preventDefault) event.preventDefault();
        setEditing(null);
        load(layer, query);
      };

      const saveEdit = async (item) => {
        setBusy(true);
        try {
          await callApi("update", {}, { id: item.id, text: draft, tags: item.tags, entities: item.entities });
          setEditing(null);
          setNote("已保存");
          await load(layer, query);
        } catch (e) {
          setNote("保存失败：" + (e && e.message ? e.message : e));
        } finally {
          setBusy(false);
        }
      };

      const removeItem = async (item) => {
        if (typeof confirm === "function" && !confirm("删除这条记忆？")) return;
        setBusy(true);
        try {
          await callApi("delete", {}, { id: item.id });
          setNote("已删除");
          await load(layer, query);
        } catch (e) {
          setNote("删除失败：" + (e && e.message ? e.message : e));
        } finally {
          setBusy(false);
        }
      };

      const consolidate = async () => {
        setBusy(true);
        setNote("正在整理最近的片段……");
        try {
          const data = await callApi("encode", {}, {});
          setNote(`整理完成：新增 ${data.added} 条语义事实，合并 ${data.merged} 条。`);
          await load(layer, query);
        } catch (e) {
          setNote("整理失败：" + (e && e.message ? e.message : e));
        } finally {
          setBusy(false);
        }
      };

      const rows = [];
      if (error !== null) {
        rows.push(
          h("div", { key: "err", style: S.hint },
            error,
            h("div", { style: { marginTop: 8 } },
              h("button", {
                style: S.btnPrimary,
                type: "button",
                onClick: () => load(layer, query),
              }, "重试"),
            ),
          ),
        );
      } else if (items.length === 0) {
        rows.push(h("div", { key: "empty", style: S.hint }, busy ? "加载中……" : "这里还没有记忆。随便聊几句，或让模型调用 memory_save 试试。"));
      }
      for (const item of items) {
        const isEditing = editing === item.id;
        rows.push(
          h(
            "div",
            { key: item.id, style: S.card },
            h(
              "div",
              { style: S.head },
              badge(item.layer),
              h("span", null, item.kind || "note"),
              item.supersededBy ? h("span", { style: Object.assign({}, S.tag, { color: "#D97706", borderColor: "rgba(217,119,6,.5)" }) }, "已过时") : null,
              h("span", { style: { flex: 1 } }),
              h("span", null, new Date(item.updatedAt || item.createdAt || Date.now()).toLocaleString()),
            ),
            isEditing
              ? h("textarea", { style: S.textarea, value: draft, onChange: (e) => setDraft(e.target.value) })
              : h("div", { style: S.text }, item.text),
            (item.tags && item.tags.length) || (item.entities && item.entities.length)
              ? h(
                  "div",
                  { style: { marginTop: 4 } },
                  (item.tags || []).map((tag) => h("span", { key: "t-" + tag, style: S.tag }, "#" + tag)),
                  (item.entities || []).map((entity) => h("span", { key: "e-" + entity, style: S.tag }, "@" + entity)),
                )
              : null,
            h(
              "div",
              { style: { display: "flex", gap: 6, marginTop: 6, justifyContent: "flex-end" } },
              isEditing
                ? [
                    h("button", { key: "save", style: S.btnOn, disabled: busy, onClick: () => saveEdit(item) }, "保存"),
                    h("button", { key: "cancel", style: S.btn, onClick: () => setEditing(null) }, "取消"),
                  ]
                : [
                    h(
                      "button",
                      {
                        key: "edit",
                        style: S.btn,
                        onClick: () => {
                          setEditing(item.id);
                          setDraft(item.text);
                        },
                      },
                      "编辑",
                    ),
                    item.supersededBy
                      ? h("button", {
                          key: "restore",
                          style: S.btn,
                          disabled: busy,
                          onClick: async () => {
                            setBusy(true);
                            try {
                              await callApi("update", {}, { id: item.id, supersede: false });
                              setNote("已恢复这条记忆");
                              await load(layer, query);
                            } catch (e) {
                              setNote("恢复失败：" + (e && e.message ? e.message : e));
                            } finally {
                              setBusy(false);
                            }
                          },
                        }, "恢复")
                      : null,
                    h("button", { key: "del", style: S.btnDanger, disabled: busy, onClick: () => removeItem(item) }, "删除"),
                  ],
            ),
          ),
        );
      }

      return h(
        "div",
        { style: S.wrap },
        h(
          "form",
          { style: S.bar, onSubmit: submitSearch },
          h("input", {
            style: S.input,
            value: query,
            placeholder: "搜索记忆……",
            onChange: (e) => setQuery(e.target.value),
          }),
          h("button", { style: S.btn, type: "submit" }, "搜索"),
          h("button", { style: S.btn, type: "button", onClick: () => { setQuery(""); setEditing(null); load(layer, ""); } }, "刷新"),
        ),
        h(
          "div",
          { style: S.bar },
          [["all", "全部"], ["semantic", "语义"], ["episodic", "片段"]].map(([value, label]) =>
            h("button", {
              key: value,
              style: layer === value ? S.btnOn : S.btn,
              onClick: () => applyLayer(value),
            }, label),
          ),
          h("span", { style: { flex: 1 } }),
          h("button", { style: S.btn, type: "button", disabled: busy, onClick: consolidate }, "整理"),
        ),
        stats === null
          ? null
          : h(
              "div",
              { style: S.stat },
              `${stats.total} 条 · 语义 ${stats.semantic} · 片段 ${stats.episodic} · 覆盖 ${stats.sessions} 个会话`,
            ),
        note === "" ? null : h("div", { style: Object.assign({}, S.hint, { padding: "0 8px 6px" }) }, note),
        h("div", { style: S.list }, rows),
      );
    }

    function MemoryTitle() {
      return "Nautilus";
    }

    // ── 微聊群 ────────────────────────────────────────────────────────
    const PKG2 = "dsh-nautilus/groups";
    const KIND2 = "sharedgroups";

    const G = {
      row: { display: "flex", gap: 6, alignItems: "center", padding: "6px 8px", flexWrap: "wrap" },
      chip: {
        border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        background: "transparent", color: "inherit", borderRadius: 999,
        padding: "2px 9px", fontSize: 11, cursor: "pointer",
      },
      chipOn: {
        border: "1px solid transparent", borderRadius: 999,
        padding: "2px 9px", fontSize: 11, cursor: "pointer", background: "#2563EB", color: "#fff",
      },
      list: { flex: 1, overflowY: "auto", minHeight: 0, padding: "0 8px 8px", display: "flex", flexDirection: "column", gap: 6 },
      msg: { border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.22))", borderRadius: 8, padding: "6px 8px" },
      msgMine: { borderColor: "rgba(37,99,235,.45)", background: "rgba(37,99,235,.08)" },
      meta: { fontSize: 10, opacity: 0.6, marginBottom: 2 },
      inputRow: { display: "flex", gap: 6, padding: "6px 8px", borderTop: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.25))" },
      input: {
        flex: 1, minWidth: 60, border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        background: "transparent", color: "inherit", borderRadius: 6, padding: "5px 8px", fontSize: 12,
      },
    };

    function GroupBody() {
      const [rooms, setRooms] = react.useState([]);
      const [room, setRoom] = react.useState("");
      const [messages, setMessages] = react.useState([]);
      const [intents, setIntents] = react.useState([]);
      const [draft, setDraft] = react.useState("");
      const [note, setNote] = react.useState("");
      const [busy, setBusy] = react.useState(false);
      const listRef = react.useRef(null);

      const loadRooms = react.useCallback(async () => {
        try {
          const data = await callGroups("rooms");
          const next = Array.isArray(data.rooms) ? data.rooms : [];
          setRooms(next);
          setRoom((current) => (current === "" ? next[0]?.room ?? "" : current));
        } catch (error) {
          setNote(error && error.message ? error.message : String(error));
        }
      }, []);

      const loadIntents = react.useCallback(async (target) => {
        if (!target) return;
        try {
          const data = await callGroups("intents", { room: target });
          setIntents(Array.isArray(data.items) ? data.items : []);
        } catch (error) {
          // 意图板失败不影响消息流
        }
      }, []);

      const loadMessages = react.useCallback(async (target) => {
        if (!target) return;
        try {
          const data = await callGroups("messages", { room: target });
          setMessages(Array.isArray(data.items) ? data.items : []);
        } catch (error) {
          setNote(error && error.message ? error.message : String(error));
        }
      }, []);

      react.useEffect(() => {
        loadRooms();
      }, [loadRooms]);

      react.useEffect(() => {
        if (!room) return undefined;
        loadMessages(room);
        loadIntents(room);
        const timer = setInterval(() => { loadMessages(room); loadIntents(room); }, 3000);
        return () => clearInterval(timer);
      }, [room, loadMessages]);

      react.useEffect(() => {
        const node = listRef.current;
        if (node) node.scrollTop = node.scrollHeight;
      }, [messages]);

      const send = async () => {
        const text = draft.trim();
        if (text === "" || room === "") return;
        setBusy(true);
        try {
          await callGroups("send", {}, { room, text });
          setDraft("");
          await loadMessages(room);
          await loadRooms();
        } catch (error) {
          setNote("发送失败：" + (error && error.message ? error.message : error));
        } finally {
          setBusy(false);
        }
      };

      const rows = messages.map((message) =>
        h(
          "div",
          { key: message.id, style: Object.assign({}, G.msg, message.role === "user" ? G.msgMine : null) },
          h("div", { style: G.meta },
            message.author,
            message.kind && message.kind !== "message" ? ` · ${message.kind}` : "",
            " · ",
            new Date(message.createdAt || Date.now()).toLocaleTimeString()),
          h("div", { style: S.text }, message.text),
        ),
      );

      return h(
        "div",
        { style: S.wrap },
        h("div", { style: G.row },
          rooms.length === 0
            ? h("span", { style: { fontSize: 11, opacity: 0.6 } }, "还没有房间：让任意会话调用 group_post 就会出现")
            : rooms.map((entry) =>
                h("button", {
                  key: entry.room,
                  style: room === entry.room ? G.chipOn : G.chip,
                  type: "button",
                  onClick: () => {
                    setRoom(entry.room);
                    setMessages([]);
                  },
                }, `${entry.room} · ${entry.count}`),
              ),
          h("span", { style: { flex: 1 } }),
          h("button", { style: S.btn, type: "button", onClick: () => { loadRooms(); loadMessages(room); } }, "刷新"),
        ),
        intents.length === 0
          ? null
          : h("div", { style: { padding: "0 10px 4px", fontSize: 11, opacity: 0.8 } },
              "在做的：" + intents.map((item) => item.author + "：" + item.action + (item.ageMs > 600000 ? "（超时未心跳）" : "")).join("；")),
        note === "" ? null : h("div", { style: Object.assign({}, S.hint, { padding: "0 10px 4px" }) }, note),
        h("div", { style: G.list, ref: listRef },
          rows.length === 0 ? h("div", { style: S.hint }, "这个房间还没有消息") : rows),
        h("div", { style: G.inputRow },
          h("input", {
            style: G.input,
            value: draft,
            placeholder: room === "" ? "先选一个房间" : "在群里说点什么……",
            onChange: (event) => setDraft(event.target.value),
            onKeyDown: (event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            },
          }),
          h("button", { style: S.btnPrimary, type: "button", disabled: busy || room === "", onClick: send }, "发送"),
        ),
      );
    }

    function GroupTitle() {
      return "微聊群";
    }

    // ── 任务方案 ──────────────────────────────────────────────────────
    const PKG3 = "dsh-nautilus/tasks";
    const KIND3 = "sharedtasks";
    const TAG_STYLE = {
      "推荐": { color: "#fff", background: "#2563EB", borderColor: "transparent" },
      "备选": { color: "inherit" },
      "激进": { color: "#DC2626", borderColor: "rgba(220,38,38,.5)" },
      "稳妥": { color: "#059669", borderColor: "rgba(5,150,105,.5)" },
      "省钱": { color: "#D97706", borderColor: "rgba(217,119,6,.5)" },
      "折中": { color: "inherit" },
    };

    const T = {
      wrap: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, fontSize: 13 },
      row: { display: "flex", gap: 6, alignItems: "center", padding: "6px 8px", flexWrap: "wrap" },
      taskChip: {
        border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        background: "transparent", color: "inherit", borderRadius: 999,
        padding: "2px 9px", fontSize: 11, cursor: "pointer",
      },
      taskChipOn: {
        border: "1px solid transparent", borderRadius: 999,
        padding: "2px 9px", fontSize: 11, cursor: "pointer", background: "#2563EB", color: "#fff",
      },
      list: { flex: 1, overflowY: "auto", minHeight: 0, padding: "0 8px 8px" },
      author: { fontSize: 11, opacity: 0.65, margin: "8px 0 4px" },
      card: {
        border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.25))",
        borderRadius: 8, padding: "7px 8px", marginBottom: 6,
      },
      head: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" },
      tag: { fontSize: 10, borderRadius: 999, border: "1px solid", padding: "0 7px", lineHeight: "16px" },
      title: { fontSize: 12, fontWeight: 600 },
      summary: { fontSize: 12, opacity: 0.85, marginTop: 3, lineHeight: 1.5 },
      more: { fontSize: 11, color: "#2563EB", cursor: "pointer", marginTop: 4, userSelect: "none" },
      detail: { marginTop: 6, paddingTop: 6, borderTop: "1px dashed var(--dsw-alias-border-l3, rgba(128,128,128,.3))", fontSize: 12, lineHeight: 1.6 },
      vote: { fontSize: 11, marginTop: 3, opacity: 0.85 },
      inputRow: { display: "flex", gap: 6, padding: "6px 8px", borderTop: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.25))" },
      input: {
        flex: 1, minWidth: 60, border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        background: "transparent", color: "inherit", borderRadius: 6, padding: "5px 8px", fontSize: 12,
      },
    };

    function TaskBody() {
      const [tasks, setTasks] = react.useState([]);
      const [task, setTask] = react.useState("");
      const [view, setView] = react.useState(null);
      const [open, setOpen] = react.useState(() => new Set());
      const [draft, setDraft] = react.useState("");
      const [note, setNote] = react.useState("");
      const [busy, setBusy] = react.useState(false);

      const loadTasks = react.useCallback(async () => {
        try {
          const data = await callGroups("tasks");
          const next = Array.isArray(data.tasks) ? data.tasks : [];
          setTasks(next);
          setTask((current) => (current === "" ? next[0]?.task ?? "" : current));
        } catch (error) {
          setNote(error && error.message ? error.message : String(error));
        }
      }, []);

      const loadTask = react.useCallback(async (target) => {
        if (!target) return;
        try {
          setView(await callGroups("task", { task: target }));
        } catch (error) {
          setNote(error && error.message ? error.message : String(error));
        }
      }, []);

      react.useEffect(() => { loadTasks(); }, [loadTasks]);
      react.useEffect(() => {
        if (!task) return undefined;
        loadTask(task);
        const timer = setInterval(() => loadTask(task), 5000);
        return () => clearInterval(timer);
      }, [task, loadTask]);

      const toggle = (key) => {
        setOpen((prev) => {
          const next = new Set(prev);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
      };

      const sendDirective = async () => {
        const text = draft.trim();
        if (text === "" || task === "") return;
        setBusy(true);
        try {
          await callGroups("directive", {}, { task, text });
          setDraft("");
          setNote("指令已下发，参与的会话会在下一次阅读时看到。");
          await loadTask(task);
        } catch (error) {
          setNote("下发失败：" + (error && error.message ? error.message : error));
        } finally {
          setBusy(false);
        }
      };

      const body = [];
      for (const verdict of (view && view.verdicts) || []) {
        body.push(h("div", { key: "verdict-" + verdict.id, style: Object.assign({}, T.card, { borderColor: "rgba(37,99,235,.55)" }) },
          h("div", { style: T.head }, h("span", { style: Object.assign({}, T.tag, TAG_STYLE["推荐"]) }, "聚合建议")),
          h("div", { style: Object.assign({}, T.summary, { whiteSpace: "pre-wrap" }) }, verdict.text),
        ));
      }
      if (!view || (view.plans || []).length === 0) {
        body.push(h("div", { key: "empty", style: S.hint }, task === "" ? "还没有任务方案。让会话调用 plan_submit 试试。" : "这个任务还没有方案。"));
      } else {
        for (const message of view.plans) {
          body.push(h("div", { key: "author-" + message.id, style: T.author }, message.author, " 的方案"));
          for (const plan of message.payload?.plans ?? []) {
            const key = message.id + ":" + plan.index;
            const votes = (view.votes || []).filter(
              (vote) => vote.payload?.target === message.author && vote.payload?.index === plan.index,
            );
            const expanded = open.has(key);
            body.push(
              h("div", { key, style: T.card },
                h("div", { style: T.head },
                  h("span", { style: Object.assign({}, T.tag, TAG_STYLE[plan.tag] || null) }, plan.tag),
                  h("span", { style: T.title }, `${plan.index}. ${plan.title}`),
                ),
                h("div", { style: T.summary }, plan.summary),
                h("button", {
                  type: "button",
                  style: Object.assign({}, T.more, {
                    background: "transparent", border: "none", padding: 0,
                    font: "inherit", textAlign: "left",
                  }),
                  "aria-expanded": expanded,
                  onClick: () => toggle(key),
                }, expanded ? "收起 ▲" : "展开 ▼"),
                expanded
                  ? h("div", { style: T.detail },
                      plan.reason ? h("div", null, h("strong", null, "推荐理由："), plan.reason) : null,
                      (plan.pros || []).length ? h("div", null, h("strong", null, "好处："), plan.pros.join("；")) : null,
                      (plan.cons || []).length ? h("div", null, h("strong", null, "代价："), plan.cons.join("；")) : null,
                      votes.length
                        ? h("div", null,
                            h("strong", null, "投票："),
                            votes.map((vote) =>
                              h("div", { key: vote.id, style: T.vote },
                                `${vote.payload?.verdict === "oppose" ? "翘板" : "支持"} · ${vote.author}`,
                                vote.payload?.reason ? `：${vote.payload.reason}` : ""),
                            ),
                          )
                        : null,
                    )
                  : null,
              ),
            );
          }
        }
        if ((view.directives || []).length) {
          body.push(h("div", { key: "directives", style: T.author }, "用户指令"));
          for (const directive of view.directives) {
            body.push(h("div", { key: directive.id, style: T.card, },
              h("div", { style: T.summary }, directive.text)));
          }
        }
      }

      return h(
        "div",
        { style: T.wrap },
        h("div", { style: T.row },
          tasks.length === 0
            ? h("span", { style: { fontSize: 11, opacity: 0.6 } }, "暂无任务")
            : tasks.map((entry) =>
                h("button", {
                  key: entry.task,
                  style: task === entry.task ? T.taskChipOn : T.taskChip,
                  type: "button",
                  onClick: () => {
                    setTask(entry.task);
                    setView(null);
                    setOpen(new Set());
                  },
                }, `${entry.task} · ${entry.planSets}`),
              ),
          h("span", { style: { flex: 1 } }),
          h("button", { style: S.btn, type: "button", onClick: () => { loadTasks(); loadTask(task); } }, "刷新"),
        ),
        note === "" ? null : h("div", { style: Object.assign({}, S.hint, { padding: "0 10px 4px" }) }, note),
        h("div", { style: T.list }, body),
        h("div", { style: T.inputRow },
          h("input", {
            style: T.input,
            value: draft,
            placeholder: task === "" ? "先选一个任务" : "给这个任务下达指令……",
            onChange: (event) => setDraft(event.target.value),
            onKeyDown: (event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                sendDirective();
              }
            },
          }),
          h("button", { style: S.btnPrimary, type: "button", disabled: busy || task === "", onClick: sendDirective }, "下达指令"),
        ),
      );
    }

    function TaskTitle() {
      return "任务方案";
    }

    // ── 秘密协议（终极知识库）────────────────────────────────────────
    const PKG4 = "dsh-nautilus/vault";
    const KIND4 = "sharedvault";

    const V = {
      wrap: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, fontSize: 13 },
      bar: { display: "flex", gap: 6, alignItems: "center", padding: "6px 8px", flexWrap: "wrap" },
      chip: {
        fontSize: 10, border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.35))",
        borderRadius: 999, padding: "0 7px", marginRight: 4,
      },
      card: {
        border: "1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.28))",
        borderRadius: 8, padding: "7px 8px", marginBottom: 6,
      },
      title: { fontSize: 12, fontWeight: 600 },
      summary: { fontSize: 12, opacity: 0.8, marginTop: 3, lineHeight: 1.5 },
      body: {
        marginTop: 6, padding: "6px 8px", borderRadius: 6,
        background: "rgba(128,128,128,.08)", whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.6,
      },
      req: { border: "1px dashed rgba(217,119,6,.5)", borderRadius: 8, padding: "6px 8px", marginBottom: 6 },
      list: { flex: 1, overflowY: "auto", minHeight: 0, padding: "0 8px 8px" },
    };

    function VaultBody() {
      const [entries, setEntries] = react.useState([]);
      const [requests, setRequests] = react.useState([]);
      const [openId, setOpenId] = react.useState("");
      const [openBody, setOpenBody] = react.useState("");
      const [form, setForm] = react.useState(null);
      const [note, setNote] = react.useState("");
      const [busy, setBusy] = react.useState(false);

      const load = react.useCallback(async () => {
        try {
          const [list, reqs] = await Promise.all([callVault("list"), callVault("requests")]);
          setEntries(Array.isArray(list.entries) ? list.entries : []);
          setRequests((Array.isArray(reqs.requests) ? reqs.requests : []).filter((item) => item.status === "pending"));
        } catch (error) {
          setNote(error && error.message ? error.message : String(error));
        }
      }, []);

      react.useEffect(() => {
        load();
        const timer = setInterval(load, 5000);
        return () => clearInterval(timer);
      }, [load]);

      const toggleOpen = async (entry) => {
        if (openId === entry.id) {
          setOpenId("");
          setOpenBody("");
          return;
        }
        try {
          const data = await callVault("read", { id: entry.id });
          setOpenId(entry.id);
          setOpenBody(data.body || "");
        } catch (error) {
          setNote("读取失败：" + (error && error.message ? error.message : error));
        }
      };

      const saveForm = async () => {
        if (!form) return;
        setBusy(true);
        try {
          await callVault("save", {}, {
            id: form.id || undefined,
            title: form.title,
            summary: form.summary,
            keys: String(form.keys || "").split(/[,，\s]+/).filter(Boolean),
            body: form.body,
          });
          setForm(null);
          setNote("已保存");
          await load();
        } catch (error) {
          setNote("保存失败：" + (error && error.message ? error.message : error));
        } finally {
          setBusy(false);
        }
      };

      const removeEntry = async (entry) => {
        if (typeof confirm === "function" && !confirm(`删除协议「${entry.title}」？`)) return;
        setBusy(true);
        try {
          await callVault("delete", {}, { id: entry.id });
          setOpenId("");
          await load();
        } catch (error) {
          setNote("删除失败：" + (error && error.message ? error.message : error));
        } finally {
          setBusy(false);
        }
      };

      const decide = async (request, approve) => {
        setBusy(true);
        try {
          const data = await callVault(approve ? "approve" : "deny", {}, approve ? { requestId: request.id } : { requestId: request.id });
          if (approve) {
            setNote(`已批准。把下面这个令牌给会话：${data.token}（5 分钟内有效，只能用一次）`);
          } else {
            setNote("已拒绝该申请");
          }
          await load();
        } catch (error) {
          setNote("处理失败：" + (error && error.message ? error.message : error));
        } finally {
          setBusy(false);
        }
      };

      const rows = [];
      for (const request of requests) {
        rows.push(
          h("div", { key: "req-" + request.id, style: V.req },
            h("div", { style: V.title }, `申请读取：${request.title}`),
            h("div", { style: V.summary }, `${request.author}：${request.reason || "（未写理由）"}`),
            h("div", { style: { display: "flex", gap: 6, marginTop: 6, justifyContent: "flex-end" } },
              h("button", { style: S.btnOn, type: "button", disabled: busy, onClick: () => decide(request, true) }, "批准"),
              h("button", { style: S.btn, type: "button", disabled: busy, onClick: () => decide(request, false) }, "拒绝"),
            ),
          ),
        );
      }
      for (const entry of entries) {
        rows.push(
          h("div", { key: entry.id, style: V.card },
            h("div", { style: { display: "flex", gap: 6, alignItems: "center" } },
              h("span", { style: V.title }, entry.title),
              h("span", { style: { flex: 1 } }),
              h("span", { style: { fontSize: 10, opacity: 0.5 } }, entry.id),
            ),
            entry.summary ? h("div", { style: V.summary }, entry.summary) : null,
            (entry.keys || []).length || (entry.tags || []).length
              ? h("div", { style: { marginTop: 4 } },
                  (entry.keys || []).map((key) => h("span", { key: "k-" + key, style: V.chip }, "🔑 " + key)),
                  (entry.tags || []).map((tag) => h("span", { key: "t-" + tag, style: V.chip }, "#" + tag)))
              : null,
            openId === entry.id ? h("div", { style: V.body }, openBody) : null,
            h("div", { style: { display: "flex", gap: 6, marginTop: 6, justifyContent: "flex-end" } },
              h("button", { style: S.btn, type: "button", onClick: () => toggleOpen(entry) }, openId === entry.id ? "收起" : "展开正文"),
              h("button", { style: S.btn, type: "button", onClick: () => setForm({ id: entry.id, title: entry.title, summary: entry.summary, keys: (entry.keys || []).join(", "), body: "" }) }, "编辑"),
              h("button", { style: S.btnDanger, type: "button", disabled: busy, onClick: () => removeEntry(entry) }, "删除"),
            ),
          ),
        );
      }

      return h("div", { style: V.wrap },
        h("div", { style: V.bar },
          h("span", { style: { fontSize: 11, opacity: 0.6 } }, "本机未加密（provider: none）"),
          h("span", { style: { flex: 1 } }),
          h("button", { style: S.btn, type: "button", onClick: load }, "刷新"),
          h("button", { style: S.btnPrimary, type: "button", onClick: () => setForm({ id: "", title: "", summary: "", keys: "", body: "" }) }, "新建"),
        ),
        form
          ? h("div", { style: Object.assign({}, V.card, { margin: "0 8px 8px" }) },
              h("input", { style: G.input, placeholder: "标题", value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }) }),
              h("input", { style: Object.assign({}, G.input, { marginTop: 4 }), placeholder: "提醒关键词（逗号分隔）", value: form.keys, onChange: (e) => setForm({ ...form, keys: e.target.value }) }),
              h("input", { style: Object.assign({}, G.input, { marginTop: 4 }), placeholder: "摘要（会显示在索引里）", value: form.summary, onChange: (e) => setForm({ ...form, summary: e.target.value }) }),
              h("textarea", { style: Object.assign({}, S.textarea, { marginTop: 4 }), placeholder: "正文（只有批准后才给会话看）", value: form.body, onChange: (e) => setForm({ ...form, body: e.target.value }) }),
              h("div", { style: { display: "flex", gap: 6, marginTop: 6, justifyContent: "flex-end" } },
                h("button", { style: S.btnOn, type: "button", disabled: busy, onClick: saveForm }, "保存"),
                h("button", { style: S.btn, type: "button", onClick: () => setForm(null) }, "取消"),
              ),
            )
          : null,
        note === "" ? null : h("div", { style: Object.assign({}, S.hint, { padding: "0 10px 4px" }) }, note),
        h("div", { style: V.list }, rows.length === 0 ? h("div", { style: S.hint }, "还没有协议。新建一条，把重要结论存进来。") : rows),
      );
    }

    function VaultTitle() {
      return "秘密协议";
    }

    function apply(ctx) {
      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: PKG,
            kind: KIND,
            priority: "builtin",
            title: () => "Nautilus",
            guide: [
              {
                order: 70,
                title: () => "Nautilus",
                description: () => "查看、编辑、删除跨会话记忆；一键整理成语义事实",
              },
            ],
          }),
        "nautilus: 标签类型",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.right.pane.tab", () =>
            ctx.slots.register({ name: "sidebar.right.pane.tab", key: PKG }, MemoryBody),
          ),
        "nautilus: 面板内容",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.right.pane.tab.title", () =>
            ctx.slots.register({ name: "sidebar.right.pane.tab.title", key: PKG }, MemoryTitle),
          ),
        "nautilus: 面板标题",
      );
      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: PKG2,
            kind: KIND2,
            priority: "builtin",
            title: () => "微聊群",
            guide: [
              {
                order: 75,
                title: () => "微聊群",
                description: () => "同一工作目录的会话在这里交流、分工、汇报",
              },
            ],
          }),
        "nautilus: 群聊标签类型",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.right.pane.tab", () =>
            ctx.slots.register({ name: "sidebar.right.pane.tab", key: PKG2 }, GroupBody),
          ),
        "nautilus: 群聊面板内容",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.right.pane.tab.title", () =>
            ctx.slots.register({ name: "sidebar.right.pane.tab.title", key: PKG2 }, GroupTitle),
          ),
        "nautilus: 群聊面板标题",
      );
      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: PKG3,
            kind: KIND3,
            priority: "builtin",
            title: () => "任务方案",
            guide: [
              {
                order: 80,
                title: () => "任务方案",
                description: () => "各会话的三份候选方案、投票与用户指令",
              },
            ],
          }),
        "nautilus: 任务标签类型",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.right.pane.tab", () =>
            ctx.slots.register({ name: "sidebar.right.pane.tab", key: PKG3 }, TaskBody),
          ),
        "nautilus: 任务面板内容",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.right.pane.tab.title", () =>
            ctx.slots.register({ name: "sidebar.right.pane.tab.title", key: PKG3 }, TaskTitle),
          ),
        "nautilus: 任务面板标题",
      );
      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: PKG4,
            kind: KIND4,
            priority: "builtin",
            title: () => "秘密协议",
            guide: [
              {
                order: 85,
                title: () => "秘密协议",
                description: () => "终极知识库：只有你能写，AI 读取需要你批准",
              },
            ],
          }),
        "nautilus: 协议标签类型",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.right.pane.tab", () =>
            ctx.slots.register({ name: "sidebar.right.pane.tab", key: PKG4 }, VaultBody),
          ),
        "nautilus: 协议面板内容",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.right.pane.tab.title", () =>
            ctx.slots.register({ name: "sidebar.right.pane.tab.title", key: PKG4 }, VaultTitle),
          ),
        "nautilus: 协议面板标题",
      );
    }

    exports.apply = apply;
    exports.inject = ["slots", "sidebarRightTabs"];
    return module.exports;
  },
});
