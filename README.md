# HappyEat · 快乐解馋（干饭小饕餮：深夜光盘大作战）

第一视角深夜美食微距吃播解压小游戏（纯前端 Canvas 2D + 真实 ASMR 音效 + 深夜 Lo-Fi BGM）。

## 核心特性（v1.0.0）
- **桌餐总览 + 微距特写双视角**：支持自由点菜，默认 6 道经典夜宵（脆皮鸡排、五花肉串、拉丝烤冷面、蒜蓉烤鱿鱼、加臭螺蛳粉、冰糖山楂串）并内置扩展菜品素材。
- **单拇指双原子手势（Tap + Hold）+ 左侧金色大口节拍弧**：兼容移动端全屏与 Safari 满屏体验，满辣度支持连续啃咬，搭配冰可乐触发 **❄️冰爽暴走 FEVER**。
- **底部 5 款灵魂蘸料坞**：折耳根、红油酸笋、青芥末、二八麻酱、邪修跳跳糖，一键泼洒触发专属弹幕与倍率。
- **真实 ASMR + 深夜 Lo-Fi BGM**：酥脆/多汁/拉丝/吸溜/冰可乐/跳跳糖真实音效无缝衔接。
- **45 秒黄金节奏 + 吃商评分结算**：多维度防重随机抽卡与吃商类型称号。
- **渐进式首屏加载**：空闲时段菜品预烘焙，消除首屏黑屏。

## 目录结构
```text
.
├── .github/workflows/ci.yml  # CI 校验与静态包构建
├── .githooks/post-commit     # dev / main 提交自动打版本 tag 钩子
├── assets/                   # 菜品立绘、切面内芯、桌景与真实 ASMR 音频
├── data/
│   └── gameData.js           # 数据驱动的菜品、蘸料、弹幕、节奏与吃商配置
├── js/
│   ├── audio.js              # ASMR 音效与 Lo-Fi BGM 调度器
│   ├── biteRenderer.js       # 离屏咬痕遮罩与微距切面渲染
│   ├── engine.js             # 60fps Canvas 2D 渲染、拉丝/吸溜与粒子引擎
│   └── main.js               # 游戏状态机、自由点菜、双原子手势与结算逻辑
├── scripts/
│   ├── build.mjs             # 静态资源完整性检查与 dist/ 打包脚本
│   └── version-tag.mjs       # 版本号升级与自动打 tag 脚本
├── CHANGELOG.md              # 版本变更记录
├── index.html                # 9:16 舞台入口
├── package.json              # 版本号与常用 npm 脚本
└── styles.css                # 响应式布局、安全区适配与深夜食堂视觉
```

## 分支与版本号规范
| 分支 | 用途 | Tag 命名规则 | 示例 |
| :--- | :--- | :--- | :--- |
| `main` | Web H5 正式发布版（Cloudflare Pages） | `v<major>.<minor>.<patch>` | `v1.0.0`、`v2.0.0` |
| `dev` | 下一版本日常开发分支（当前为 2.0） | `v<major>.<minor>.<patch>-dev.<n>` | `v2.0.0-dev.0`、`v2.0.0-dev.1` |
| `douyin` | 抖音小站移动端 Canvas 2D 双场景独立包 | `v<major>.<minor>.<patch>-douyin` | `v1.0.0-douyin` |

### 自动打 Tag 工作流
首次克隆仓库后启用本地 Git Hook：
```bash
npm run hooks:install
```
启用后：
- 在 **`dev`** 分支每次 `git commit`，会自动基于 `package.json` 的主版本号递增生成 `v2.0.0-dev.<n>` 注释 tag。
- 在 **`main`** 分支每次 `git commit`（或合并发布），会自动生成 `v<major>.<minor>.<patch>` 正式版 tag（若当前版本已存在则自动递增 patch）。
- 推送代码与 tag：
  ```bash
  git push origin <branch> --follow-tags
  ```
- 如需手动切换大/中版本号（例如从 `1.0.0` 升级到 `2.0.0`）：
  ```bash
  npm run tag:release -- 2.0.0
  ```
- 临时跳过自动打 tag：`SKIP_AUTO_TAG=1 git commit -m "..."`。

## 本地运行与构建验证
```bash
# 本地启动静态服务（访问 http://127.0.0.1:8765/）
npm run dev

# 执行 CI 同款校验与 dist/ 构建
npm run build
```
