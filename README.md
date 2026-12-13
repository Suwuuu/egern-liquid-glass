# Aura Glass · iOS 26 / 27 原生液态玻璃 Egern 小组件模块

完全从零编写的 **Egern 原生液态玻璃（Liquid Glass）** 网络与出口透视模块，不依赖任何截图伪透明方案，直接激活 **iOS 26 / iOS 27 `ChronoKit` 系统级原生液态玻璃折射材质**。

---

## ⚡ 一键导入链接（直接复制到 Egern → 工具 → 模块 → `+`）

- **GitHub Raw 直链（推荐，实时同步）**：
  ```text
  https://raw.githubusercontent.com/Suwuuu/egern-liquid-glass/main/egern-liquid-glass.yaml
  ```
- **jsDelivr CDN 加速链接**：
  ```text
  https://cdn.jsdelivr.net/gh/Suwuuu/egern-liquid-glass@main/egern-liquid-glass.yaml
  ```
- **单文件内联版直链**：
  ```text
  https://raw.githubusercontent.com/Suwuuu/egern-liquid-glass/main/egern-liquid-glass-single.yaml
  ```

---

## 一、原生液态玻璃（Liquid Glass）实现原理

在 iOS 26 与 iOS 27 中，小组件的实时液态玻璃折射、边缘超椭圆透镜畸变与环境陀螺仪高光由系统宿主（`SpringBoardHome` / `ChronoKit`）统一接管：

1. **零不透明度根容器（`backgroundColor: "#00000000"`）**：不向根级 `widget` 注入任何实色背景或遮挡图层，使 Egern 底层的 SwiftUI `.containerBackground(for: .widget)` 保持完全透明画布，从而让系统原生液态玻璃直接穿透渲染。
2. **全链路无实色抗泛白设计**：在 iOS 26/27 的 **「清透（Clear）」** 与 **「色调（Tinted）」** 主屏幕模式下，任何 `alpha = 1.0` 的实色内卡片都会被系统亮度合成器渲染为泛白实心色块。本组件内部所有舱体与胶囊均采用 **低 Alpha 斜向菲涅尔高光渐变（`0.04 ~ 0.44`）+ `0.8pt` 镜面高光细边 + `borderRadius: "auto"` 同心圆角**，在浅色、深色、清透、色调四种桌面模式下都能保持晶莹通透的层次感。

---

## 二、通过 Egern 模块导入步骤

### 方式 A：单文件内联模块一键导入（最快，无需单独配置 `.js`）

如果你希望只导入**一个文件**即可生效，直接使用目录中的 `egern-liquid-glass-single.yaml`（已将完整脚本以 Base64 Data URI 内联进 `script_url`）：
1. 打开 **Egern** → **工具** → **模块** → 点击右上角 **`+`**。
2. 选择 **本地** 导入 `egern-liquid-glass-single.yaml`（或填入该文件的远程直链），保存并启用即可。

> 若当前 Egern 版本限制 `script_url` 仅接受 `http(s)` 或本地脚本文件名，请使用下方官方标准的方式 B 或方式 C。

### 方式 B：标准远程链接导入（适合托管在 GitHub / Gist / 私有服务器）

1. 将 `egern-liquid-glass.js` 与 `egern-liquid-glass.yaml` 上传至你的 GitHub 仓库、Gist 或任意静态服务器。
2. 将 `egern-liquid-glass.yaml` 顶部的 `SCRIPT_URL` 默认值替换为 `egern-liquid-glass.js` 的直链（如 `https://raw.githubusercontent.com/.../egern-liquid-glass.js`）。
3. 打开 **Egern** → **工具** → **模块** → 点击右上角 **`+`**：
   - 类型选择 **远程**，填入 `egern-liquid-glass.yaml` 的 URL，保存并启用。

### 方式 C：纯本地标准导入（无需任何服务器）

1. 将 `egern-liquid-glass.js` 放入 Egern 本地脚本：
   - 打开 **Egern** → **工具** → **脚本** → 点击右上角 **`+`**
   - 名称填 `aura-liquid-glass-script`，类型选 **`generic`**，文件位置选 **本地**，文件名填写 **`egern-liquid-glass.js`**，粘贴 `egern-liquid-glass.js` 内容并保存。
2. 导入本地模块文件：
   - 打开 **Egern** → **工具** → **模块** → 点击右上角 **`+`**
   - 选择 **本地** 并导入 `egern-liquid-glass.yaml`（默认 `SCRIPT_URL` 已指向本地 `egern-liquid-glass.js`，无需修改），保存并启用。

---

## 三、添加到 iOS 26 / 27 桌面并开启最佳液态玻璃效果

1. 打开 Egern 底部 **分析** 标签页 → 点击左上角进入 **小组件画廊**，确认「模块小组件」下已出现 **`Aura Glass · 液态玻璃`**。
2. 返回 iOS 主屏幕，长按桌面空白处 → 点击左上角 **`+`** → 搜索 **Egern** → 选择小号、中号或大号尺寸添加。
3. 长按刚添加的小组件 → **编辑小组件** → 选择 **`Aura Glass · 液态玻璃`**。
4. **开启 iOS 26/27 全局清透玻璃（可选，效果最佳）**：长按桌面空白处 → 左上角 **编辑** → **自定义** → 选择 **清透（Clear）**，即可体验最纯粹的双层光学折射液态玻璃质感。

---

## 四、模块可视化参数（在 Egern 模块详情页直接调节）

| 参数键名 | 说明 | 可选值 / 默认值 |
| :--- | :--- | :--- |
| `GLASS_TINT` | 液态玻璃光学质感 | `crystal`（纯净晶透，默认）、`aurora`（极光色散）、`obsidian`（暗曜熏黑，适合高亮白底壁纸） |
| `PROXY_POLICY` | 代理探测策略组 | 留空跟随默认规则，或填写策略组名称（如 `Proxy`） |
| `HIDE_IP` | 出口 IP 隐私打码 | `false`（默认） / `true`（打码为 `104.28.*.*`） |
| `REFRESH_MINUTES` | 自动刷新周期（分钟） | `5` / `15`（默认） / `30` / `60` |
| `WIDGET_TITLE` | 大号组件左上角标题 | 默认 `Aura Glass` |
