# SFS-Pack-Maker

在浏览器里制作 Spaceflight Simulator 零件并直接打包成 `.pack` 模组的网页工具。移植自 [mohu233/SFS_Part_Editor](https://github.com/mohu233/SFS_Part_Editor)（原作者 沙漠之狐），并新增了浏览器内直接打包、多平台导出、自定义尾焰、手机端适配等功能。

在线使用：<https://sfs-pack-maker.pages.dev>

## 功能

- **零件编辑**：画截面轮廓生成油箱，支持管路、面片、整流罩和「添加球形」预设；可填质量、密度、简介、不参与碰撞等属性。
- **贴花与材质**：矩形 / 椭圆 / 直线 / 图片 / 画笔贴花，图层顺序、透明度、材质颜色与形状。
- **游戏功能模块**：发动机、RCS、轮子、固体助推器、分离环、整流罩、太阳翼、对接、降落伞、隔热罩、控制模块等。
- **自定义尾焰**：按数值层级自由叠加图层，支持内置贴图、上传图片、调色与透明度。
- **装配与动画**：装配列表、文件夹、铰链动作组、回收系统、镜像与左右对称。
- **统一层级**：顶部工具条「层级」按钮打开，可按装配整组调整或单独调整每个小零件，数值支持小数和负数。
- **多平台导出**：一次导出 Android / Windows / iOS / macOS 四平台的 `.pack`（Android 已验证；其它平台使用各自模板并替换平台着色器与压缩贴图）。
- **离线可用**：Service Worker 缓存 Pyodide 运行时，第二次打开无需重新下载；全部计算在本地浏览器完成，不上传工程。

## 本地运行

需要用 HTTP 服务打开（`file://` 不支持 Service Worker 与 Pyodide）：

```bash
python -m http.server 8133
# 浏览器打开 http://127.0.0.1:8133/index.html
```

## 测试

```bash
node --test tests/*.test.cjs
```

覆盖项目读写、自动保存、画布交互、导出流程、Service Worker 与导出标识等。

## 更新导出器（vendor.zip）

`vendor.zip` 里的 Python 打包器来自 `../sfsparteditor/sfs_export`，修改后运行：

```bash
python tools/rebuild-vendor.py
```

## 数据保存

- 自动保存优先使用 IndexedDB（主存档 + 上一份备份，主存档损坏时自动从备份恢复），浏览器不支持时退回 `localStorage`。
- IndexedDB 下自动保存上限 64 MiB，`localStorage` 回退模式为 8 MiB；超限或写入失败时状态栏会持续提示，直到下一次保存成功。
- 启动时尝试申请持久存储（`navigator.storage.persist()`），降低浏览器回收缓存的概率。
- 仍建议定期点「保存装配图 / 保存零件 JSON」手动备份完整工程。

## 导出说明

- 导出时若勾选多平台，文件名会按所选平台生成，例如 `名字-Windows-iOS.pack`。
- 「压缩包体」会把包体再压一遍（体积约小一半），建议先确认未压缩版本能正常加载后再勾选。
- 非 Android 平台会把 ETC 等压缩贴图替换为未压缩 RGBA32，并把尾焰着色器换成该平台原版编译产物；若某张贴图无法转换，导出结果里会列出「⚠ N 项贴图未转换」。
- 导出超时（5 分钟）或点「取消导出」会终止后台线程，下一次导出会重新启动引擎。

## 已知限制

- 打包模板基于 Unity `6000.1.17f1`；Android 模板版本串通过等长字节替换改为 `6000.1.17f1`。游戏大版本更新后需重新验证模板兼容性。
- 浏览器内打包依赖 Pyodide（约 14 MB 运行时）与 UnityPy，低内存手机导出大型项目时可能较慢。
- 自动保存目前只保存当前工程，没有多工程管理。
- 暂无正式 Release。

## 致谢

- 原作者：沙漠之狐（[mohu233/SFS_Part_Editor](https://github.com/mohu233/SFS_Part_Editor)）
- 移植与扩展：A Future star（[aaaa111ssf/SFS-Pack-Maker](https://github.com/aaaa111ssf/SFS-Pack-Maker)）

## 声明

游戏素材版权归各自权利人所有，本工具仅用于模组创作。
