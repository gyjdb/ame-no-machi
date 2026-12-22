# 雨の街 · Rainy Corner

**[走进雨夜的便利店](https://ame-no-machi.pairwise.chatgpt.site/)**

街角的告示板上贴着一张寻猫启事，找的是一只叫「小春」的三花猫。转一转画面，看看它躲在哪儿避雨。

《雨の街》是用 JavaScript 和 Three.js 搭建的三维微缩场景。它借用了江户时期「立版古」的做法，把一层层版画立起来，搭成纸剧场。开场时，和纸上先浮出墨线，再套印普鲁士蓝的夜色和街景。最后，便利店亮起灯，窗光在积水里拉成长长的倒影。

## 视角与操作

从初始视角**向下拖动画面**，让视线越过屋檐。屋顶会渐渐淡去，露出货架、冷柜和收银台。再往上拖，就能回到街边。

| 操作 | 鼠标或触屏 | 键盘 |
| --- | --- | --- |
| 绕着街角旋转 | 左右拖动 | `←` `→` |
| 调整俯视角度 | 上下拖动 | `↑` `↓` |
| 拉近或拉远 | 鼠标滚轮或双指缩放 | `+` 或 `=` 拉近，`-` 拉远 |
| 恢复初始视角 | — | `Home` |

使用键盘前，先点击画面或按 `Tab` 选中它。若系统开启了「减少动态效果」，页面会跳过套印开场，雨景动画也会放慢。

## 本地运行

安装 Node.js，使用支持 WebGL 2 的浏览器。项目已包含 Three.js、附加模块和字体，无需 `npm install`。

```sh
git clone https://github.com/gyjdb/ame-no-machi.git
cd ame-no-machi
npm run dev
```

用浏览器打开 [http://localhost:4173](http://localhost:4173/)。如果端口已占用，可运行 `npm run dev -- --port 4174`，再访问 [http://localhost:4174](http://localhost:4174/)。

[预览脚本](scripts/preview.mjs) 通过 HTTP 提供页面和模块。直接双击 `index.html` 可能导致模块加载失败。

## 修改与部署

[`dist/`](dist/) 里就是可编辑的源码。修改后刷新预览页即可。发布时，把整个 `dist/` 目录作为静态网站根目录，保留 `vendor/` 下的文件及目录结构，无需构建。

| 想改什么 | 从这里开始 |
| --- | --- |
| 和纸边框、题签、印章与字体加载 | [index.html](dist/index.html) |
| 镜头、动画时序、按键与自适应画质 | [scene.js](dist/scene.js) |
| 灯光与阴影 | [light.js](dist/light.js) |
| 便利店外墙、招牌、自动门、屋顶与店内陈设 | [shop.js](dist/shop.js) · [interior.js](dist/interior.js) |
| 道路、信号灯、贩卖机、告示板与三花猫 | [street.js](dist/street.js) · [props.js](dist/props.js) |
| 远山、雾、雨丝、屋檐滴水与路面倒影 | [town.js](dist/town.js) · [weather.js](dist/weather.js) · [water.js](dist/water.js) |
| 调色板、材质、几何合并与文字绘制 | [kit.js](dist/kit.js) |
| 新版画风格的墨线、辉光、木纹、纸纹与套印开场 | [print.js](dist/print.js) |

### 修改招牌或题签

项目使用裁剪过的字体。新增文字时，在项目根目录运行 `python scripts/subset-fonts.py`，并检查输出中的 `missing` 列表。

[字体裁剪脚本](scripts/subset-fonts.py) 需要 Python、fontTools、Brotli，以及思源宋体 CN Heavy 和 Noto Sans SC 可变字体。脚本默认使用 Windows 字体路径，其他环境需先调整 `SERIF` 和 `SANS`。

## 第三方许可

- Three.js 及附加模块使用 [MIT 许可](dist/vendor/THREE-LICENSE.txt)。
- Noto Sans JP、Noto Sans SC 和思源宋体的字体子集使用 [SIL Open Font License 1.1](dist/vendor/FONT-LICENSE.txt)。
