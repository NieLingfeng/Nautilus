# 发布到 GitHub

本仓库只发布源码，不带任何运行时数据。

## 打包

```bash
cd dsh-nautilus
npm pack                     # 产出 dsh-nautilus-4.0.0.tgz（可选，用于分发安装包）
tar -czf ../dsh-nautilus-4.0.0-src.tar.gz --exclude node_modules .
```

## 推到 GitHub

```bash
cd dsh-nautilus
git init -b main
git add -A
git status --short           # 确认没有 *.jsonl / nautilus/ / *.tgz
git commit -m "dsh-nautilus v4.0.0: layered memory, entity graph, plan aggregation, reflection, protected protocols"
git remote add origin git@github.com:<你的账号>/dsh-nautilus.git
git push -u origin main
```

## 发布前自检

```bash
node --check lib/index.js && node --check lib/client.js && node --check lib/graph.js
node bench/tools.mjs && node bench/dataset.mjs && node bench/run.mjs          # 消融基准，应输出 100% / 43%
npm pack --dry-run --json | grep -q '"lib/graph.js"'  # 产物完整性
git ls-files | grep -E '\.(jsonl|tgz|log)$' && echo "有运行时数据，停下" || echo OK
```

容器里没有 git，git 部分请在有 git 的机器上执行。
