# Aura Glass · iOS 26 / 27 彩色桌面液态玻璃小组件 (Egern 模块)

完全从零编写的 **Egern 液态玻璃（Liquid Glass）** 网络与出口透视模块：保持 iOS **彩色桌面图标模式**，整块小组件即是一片通透的液态玻璃，**无任何内嵌卡片与胶囊框**，以纯净文字排版 + `0.5pt` 渐隐蚀刻玻璃极细线条分区。

---

## ⚡ 一键导入链接（Egern → 工具 → 模块 → `+` → 远程）

- **jsDelivr CDN 加速直链（推荐）**：
  ```text
  https://cdn.jsdelivr.net/gh/Suwuuu/egern-liquid-glass@main/egern-liquid-glass.yaml
  ```
- **GitHub Raw 直链**：
  ```text
  https://raw.githubusercontent.com/Suwuuu/egern-liquid-glass/main/egern-liquid-glass.yaml
  ```

---

## 一、三步开启彩色桌面液态玻璃透明

1. **导入并启用模块**（确认 Egern 主开关已开启）。
2. **截一张空白桌面截图**：长按 iPhone 桌面空白处进入图标抖动状态，滑到最右侧没有任何图标的空白页截屏。
3. **打开内置本地液态玻璃工作台**：在 Safari 打开（或直接在 Egern 模块详情页点打开 / 点击小组件右上角设置图标）：
   ```text
   http://httpforever.com/aura-glass
   ```
   - 选择空白桌面截图（自动识别机型分辨率）→ 选择组件位置与液态玻璃光学预设 → 点击 **「✨ 一键生成并同步到 Egern 小组件」**。
   - 照片 100% 留在手机本地处理，不上传外网、无需开 MITM 证书。

---

## 二、视觉与光学设计

- **去卡片化极简排版**：移除所有发灰的内嵌圆角卡片与胶囊底框，让整块小组件保持一整片连贯通透的液态玻璃观感。
- **0.5pt 蚀刻玻璃细线分区**：使用 3x Retina 精度渐隐矢量细线（`0.47pt`）轻盈划分顶部状态与左右信息栏，两端丝滑淡出不割裂玻璃表面。
- **22pt 物理厚度液态晶体折射着色器**：内置工作台采用 `p=4` Squircle 连续曲率距离场 + 玻璃内壁暗折射厚度环 + 双对角 `1.1pt` 锐利菲涅尔高光边（左上/右下晶莹高光）+ 高饱和丝滑多级柔焦，立体呈现真实晶体玻璃厚度。
- **壁纸亮度自适应文字**：自动采样该位置壁纸平均亮度，亮色壁纸自动切换深曜黑文字，暗色壁纸切换高对比纯白文字。

---

## 三、模块可视化参数

| 参数键名 | 说明 | 可选值 / 默认值 |
| :--- | :--- | :--- |
| `WIDGET_POSITION` | 组件在桌面的位置 | `auto`（跟随工作台）、`top`/`middle`/`bottom`、`top_left`~`bottom_right` |
| `GLASS_TINT` | 内部排版分区风格 | `hairline`（极细玻璃线分区，默认）、`pure`（纯文字无框无分区线）、`tint`（极细线 + 轻透全画布底光） |
| `PROXY_POLICY` | 代理探测策略组 | 留空跟随当前分流规则，或指定策略组名（如 `Proxy`） |
| `HIDE_IP` | 出口 IP 隐私打码 | `false`（默认） / `true` |
| `REFRESH_MINUTES` | 自动刷新周期（分钟） | `5` / `15`（默认） / `30` / `60` |
| `WIDGET_TITLE` | 大号组件标题 | 默认 `Aura Glass` |
