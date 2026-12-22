# 雨の街 · Rainy Corner

使用 JavaScript 与 Three.js 制作的雨夜日式便利店微缩场景，可拖拽旋转、滚轮或双指缩放。画面取法江户的立版古（把版画剪下来立成纸剧场）与大正昭和的新版画雨夜：普鲁士蓝的夜色，墨线，晕染，湿路上拉长的灯影，外面留一圈和纸边。打开时会像印版画一样，先印墨线，再印蓝版和色版，最后亮灯。无人物、无界面控件。

在线体验：https://ame-no-machi.ycai0417.chatgpt.site

## 本地运行

安装 Node.js 后，在项目目录执行：

```sh
npm run dev
```

浏览器打开 http://localhost:4173 。依赖已包含在项目中，无需 npm install。请通过本地服务器运行，不要直接双击 HTML；浏览器需要支持 WebGL。

## 源码结构

场景

- `dist/index.html`：网页入口、纸边、题签与印章、模块配置。
- `dist/scene.js`：总装。相机、灯光、时间、画质自适应、键盘操作。
- `dist/shop.js`：店铺外观、招牌、雨棚、自动门、屋顶、后巷。
- `dist/interior.js`：货架、商品、冷柜、收银台及室内分区。
- `dist/street.js`：底座、路面、人行道、护栏、路灯、信号灯、电线杆与电线。
- `dist/props.js`：自动贩卖机、自行车、邮筒、红枫与盆栽、告示板、三花猫。
- `dist/town.js`：远处的镇子、山、天空与雾。
- `dist/water.js`：湿路与积水的倒影。
- `dist/weather.js`：雨丝、落点水花、屋檐滴水、蒸汽。

印制

- `dist/kit.js`：调色板、统一的“墨”材质、表面纹理、几何与文字工具，以及把零件合并成少数几次绘制的 `bake()`。
- `dist/print.js`：印刷流程。先算出墨线，再依次做环境遮蔽、辉光、色调、木纹、纸纹和开场。

其他

- `dist/vendor/`：Three.js、附加模块、日文字体和第三方许可。
- `scripts/preview.mjs`：本地静态预览服务器。
- `scripts/subset-fonts.py`：按场景里用到的文字重新裁剪字体。改过招牌、标签或标题的文字后要运行一次，否则新字会缺字形。需要 Python、fontTools、brotli，以及本机装有思源宋体 CN Heavy 和 Noto Sans SC。

`dist` 包含可直接阅读和修改的源码，无需构建。部署时将其作为静态网站根目录。

## 第三方许可

Three.js 及其附加模块使用 MIT 许可，见 `dist/vendor/THREE-LICENSE.txt`。三个字体文件（Noto Sans JP、思源宋体与 Noto Sans SC 的裁剪版）均为 SIL OFL 1.1，见 `dist/vendor/FONT-LICENSE.txt`。
