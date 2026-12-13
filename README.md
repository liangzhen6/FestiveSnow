# 节日雪 · FestiveSnow

<p align="center">
  <img src="docs/icon.png" width="120" alt="节日雪图标" />
</p>

<p align="center">
  为 Windows 与 macOS 桌面带来一场轻盈、可切换的节日飘雪。<br/>
  圣诞的彩灯、圣诞树与驯鹿雪橇，春节的灯笼、春联、糖葫芦与烟花。
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-lightgrey.svg" /></a>
  <img alt="Tauri 2" src="https://img.shields.io/badge/Built%20with-Tauri%202-orange" />
  <img alt="Platforms" src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-blue" />
</p>

---

## 这是什么

**节日雪** 是一个常驻桌面的节日氛围应用：一层透明的、置顶且鼠标穿透的全屏特效层，雪花会一直轻轻飘落，并在应用窗口的标题栏和程序坞（Dock）顶面慢慢堆成雪脊。应用不会抢占焦点，也不会挡住你对其他软件的任何操作。

它参考了 macOS 开源项目 [SnowTale](https://github.com/yike-shi/WINTER_IS_COMING)（Swift + SpriteKit）的创意，但用 **Tauri 2 + Canvas 2D** 从零实现为跨平台应用，并刻意做减法：没有几十项可调参数，只保留三档雪量、主题切换与少量开关。

> 当前版本聚焦「氛围」：飘雪、窗口与 Dock 积雪、节日装饰、桌面小伙伴与天幕特效。拖拽伙伴等需要接管鼠标的深度交互暂未包含。

## 截图

| 圣诞主题 | 春节主题 |
| --- | --- |
| ![圣诞主题](docs/preview-christmas.png) | ![春节主题](docs/preview-spring.png) |

![控制面板](docs/preview-panel.png)

> 截图为开发预览模式合成的模拟桌面，用于展示特效层在浅色 / 深色窗口上的可读性。

## 特性

- **透明覆盖层**：置顶、点击穿透、跨全部桌面空间（含其他应用全屏之上），不抢焦点。
- **多显示器**：为每块屏幕各创建一个覆盖窗口，插拔显示器自动重建。
- **三层景深飘雪**：远、中、近三层不同大小与速度的雪花，叠加阵风摆动；近处雪花带轻微冷暖投影，浅色窗口上也看得清。
- **窗口与 Dock 积雪**：自动读取每个应用窗口的顶边和程序坞（macOS）/ 任务栏（Windows）的顶面，雪花会落在上面慢慢堆成一条条小雪脊，而不是堆在屏幕最底部；读取窗口与 Dock 位置不需要辅助功能权限。窗口被拖动、切换桌面或关闭时，积雪会连同雪球、礼物一起被抖落；窗口移动期间雪脊、彩灯和小人物都会紧贴窗口同步移动（位置轮询会自动升频）。Dock 或任意窗口顶面积雪够厚时，会各自派出一辆小铲雪车沿着顶面开过清扫（窗口上的铲雪车按比例缩小）；撞到雪人会把整摞雪球撞翻，雪球散开后直接掉出屏幕清走，不会重新落回 Dock。面板里的「清扫积雪」按钮不等雪量阈值，点一下就会立刻让所有窗口顶面和 Dock 同时出车清扫。
- **滚雪球与雪人**：在窗口顶边或 Dock 的积雪上横向滑动鼠标就能滚出雪球，滚过的地方积雪会真的变少，雪球也随之越滚越大；滚动的雪球还会把前方的雪球推走。按住鼠标可以把雪球拎起来拖到别处，抓雪人的任意一颗球都会整摞一起移动；把三颗雪球摞在一起就会变成戴红围巾、胡萝卜鼻子、树枝手臂的雪人。把雪球拖到空中松手，它会像雪花一样慢慢飘落（带轻微左右摆动），落到 Dock 上或一直飘到应用底部。没摞完的雪球和雪人会被铲雪车直接推下 Dock；铲雪车铲起的雪也会受重力往下落。读取积雪和鼠标按键状态都不需要辅助功能权限。
- **窗口彩灯**：圣诞主题除了顶部彩灯串，还会给每个可见窗口的顶边挂上一串彩灯；灯泡更大更亮，会呼吸闪烁，窗口被拖动时整串灯会跟着晃动。
- **桌面小伙伴**：圣诞主题六位伙伴——小狗、企鹅、麋鹿、姜饼人、北极熊、小精灵，造型、比例与配色按 SnowTale 原版逐项移植；春节主题是福娃、小舞狮、玉兔、小老虎、小财神与小金龙。它们会在 Dock 顶面和窗口标题栏的积雪上散步、驻足、挥手，并紧跟着被拖动的窗口一起移动；按住任意一个小人就能把它拖到别的窗口或 Dock 上，松手后会撑开一顶小降落伞慢慢飘下去；铲雪车经过时，站在同一块雪面上的小伙伴会吓得跳一下；同一块雪面上的小人会频繁地互相抛雪球打雪仗（双方同时对抛），被砸中会惊跳并溅起一团雪雾；走路时也会突然助跑几步，然后踩上红色小雪板俯冲滑行一小段，板尾扬起雪沫；看到落在自己雪面上的圣诞礼物还会跑过去抱起来，带走一小段后礼物化作星光消失，避免礼物越堆越多。
- **背景音乐**：圣诞主题循环播放《Jingle Bells》（Kevin MacLeod，CC BY 4.0），春节主题循环播放本项目原创的国风电音《新春电音》（古筝 / 琵琶 / 笛子 + 电子鼓组，MIT）；默认关闭，可在面板里的「背景音乐」开关随时启用或关闭，切主题会自动换成对应曲目。音频授权与署名见 [AUDIO-LICENSES.md](AUDIO-LICENSES.md)。
- **圣诞主题**：顶部彩灯串、每个窗口顶边的彩灯串、左右两棵圣诞树（挂饰、树顶星、树底礼物，整棵树都可以按住拖到 Dock 或窗口上，松手后同样只会往下落到下一层承接面或地面）、随机飘落的礼物盒（落地后也能拖动）、偶尔飞过的圣诞老人与四只驯鹿雪橇（沿途频频抛撒礼物，有时一次撒两个）。
- **春节主题**：
  - 顶部横幅、左右春联、灯笼与流苏绘制在独立的桌面背景层，位于普通应用窗口之下；窗口可以正常盖住它们，不会挡在窗口前面影响操作
  - 高挂的红灯笼（带福字、流苏、暖光与随风轻摆）
  - 左右春联「瑞雪兆丰年 / 红梅报新春」与顶部横批「恭贺新禧」
  - 中国结、倒贴的福字、红纸菱形
  - 插在稻草靶子上的糖葫芦（糖壳高光、顶部薄雪）；按住靶子可以把它拖到 Dock 或任意窗口顶边；松手后只会落到**下方**的承接面上（下一层窗口、Dock 或地面），不会向上吸回头顶的窗口，站稳后跟着窗口一起移动；铲雪车经过时也会跳一下
  - 地上落下的红包、金钱等小物和圣诞主题的礼物盒都可以按住拖动，松手后同样会慢慢飘落而不是直接砸下去
  - 一枝带雪梅花与飘落的花瓣；按住梅枝可以把它拖到 Dock 或任意窗口顶边，松手后只落到**下方**的承接面上，站稳后跟着窗口一起移动；点一下会轻轻抖动并抖落枝头积雪
  - 周期性绽放的红金烟花（升空拖尾 + 爆裂火星）
  - 飘落的红包与方孔金钱
- **控制面板**：不抢焦点的磨砂小卡片，可选「随节日自动切换」、圣诞 / 春节主题、小雪 / 中雪 / 大雪、装饰开关、暂停、一键放烟花（或圣诞巡游）、一键扫雪、开机自启、退出。
- **托盘菜单**：不打开面板也能快速切换主题、雪量、装饰、暂停与触发特效。
- **单实例常驻**：重复启动不会开出第二份飘雪，只会把已运行的控制面板唤到最前；退出走托盘菜单。
- **完全离线**：无联网请求、无遥测、无账号。
- **轻量**：Tauri 使用系统 WebView（macOS WKWebView / Windows WebView2），安装包与内存占用都远小于 Electron。

## 技术选型

| | 本项目 |
| --- | --- |
| 桌面容器 | Tauri 2（Rust） |
| 渲染 | 原生 Canvas 2D，无前端框架、无打包器 |
| 窗口特性 | 透明、无边框、置顶、点击穿透、不抢焦点 |
| macOS 全屏覆盖 | 通过 `NSWindow` 原生层级 `1000`（screen-saver）+ `canJoinAllSpaces` / `fullScreenAuxiliary` 实现 |
| 窗口 / Dock 识别 | macOS `CGWindowListCopyWindowInfo` + 私有 `CoreDockGetRect`；Windows `EnumWindows` + `SHAppBarMessage`，均无需辅助功能权限 |
| 托盘 / 菜单 | Tauri 原生菜单（中文） |
| 设置存储 | 用户配置目录下的 `settings.json` |
| 测试 | Node.js 内置 `node:test`（主题判定纯函数） |

选 Tauri 而不是 Electron 的原因：这是常驻后台的氛围型小工具，用户对安装包体积和日常内存很敏感。Tauri 版本安装包约 10 MB 量级，Electron 通常在 100 MB 以上。代价是需要一点 Rust 与 macOS 原生窗口层级的代码，这部分已经封装在 `src-tauri/src/lib.rs` 中。

## 开发

### 环境要求

- Node.js ≥ 20（用于 Tauri CLI）
- Rust ≥ 1.77（[rustup](https://rustup.rs/)）
- macOS：Xcode Command Line Tools（`xcode-select --install`）
- Windows：Visual Studio C++ Build Tools + WebView2 Runtime（Windows 10/11 通常已内置）

### 本地运行

```sh
npm install          # 安装 @tauri-apps/cli
npm run dev          # 编译并启动，托盘出现雪花图标
npm test             # 主题判定单元测试
```

启动后：

- 屏幕右上角（macOS）/ 右下角（Windows）出现托盘图标；
- **左键**托盘图标：打开控制面板；
- **右键**托盘图标：打开快捷菜单；
- 首次运行默认「随节日自动切换」：春节前 14 天到正月十六用春节主题，11 月 15 日至次年 1 月 7 日用圣诞主题，其余时间取更近的节日。

### 构建安装包

```sh
# macOS（在 macOS 上执行）
npm run build:mac
# 产物：src-tauri/target/release/bundle/dmg/*.dmg 与 macos/*.app

# Windows（在 Windows 上执行）
npm run build:win
# 产物：src-tauri/target/release/bundle/nsis/*.exe
```

Windows 安装包建议在 Windows 机器或 CI 上构建（Tauri 官方不支持从 macOS 直接交叉编译到 Windows）。

### 自动化打包（GitHub Actions）

仓库内的 `.github/workflows/build.yml` 会一次产出两个平台的安装包：

- **推送 tag**：`git tag v0.1.0 && git push origin v0.1.0`，构建完成后生成一个**草稿 Release**，包含 macOS universal `.dmg` 与 Windows `.exe`，检查无误后在 GitHub 上发布即可。
- **手动触发**：在 Actions 页面选择 `Build` → `Run workflow`，不会创建 Release，安装包在该次运行的 Artifacts 中下载。

macOS 打包会自动完成代码签名、公证和钉票，用户下载后可直接打开。首次配置需要在仓库 Settings → Secrets and variables → Actions 中添加以下 secrets：

| Secret | 值 |
| --- | --- |
| `APPLE_CERTIFICATE` | 导出的 Developer ID Application 证书（.p12）的 base64 |
| `APPLE_CERTIFICATE_PASSWORD` | 导出 .p12 时设置的密码 |
| `APPLE_SIGNING_IDENTITY` | 证书完整名称，如 `Developer ID Application: Name (TEAMID)` |
| `APPLE_ID` | 证书所属开发者团队的 Apple ID 邮箱 |
| `APPLE_PASSWORD` | 该 Apple ID 的 App 专用密码（不是账号密码） |
| `APPLE_TEAM_ID` | 证书对应的 Team ID |

缺少任一 secret 时，macOS 任务会在构建前直接报错并列出缺失项。

> Windows 安装包暂未签名，首次运行 SmartScreen 会提示：选择「更多信息」→「仍要运行」。
> macOS 版已签名并公证；如遇旧系统或网络原因仍被拦截，也可右键应用选择「打开」。

## 预览模式（开发用）

渲染层可以脱离 Tauri 直接在任何 Chromium / WebKit 中打开，并自带模拟桌面背景与「预热模拟」参数，方便截图与调参：

```sh
# 在项目根目录起一个静态服务器
python3 -m http.server 8899 --directory src

# 圣诞 + 圣诞老人 + 预热 6 秒
open "http://127.0.0.1:8899/overlay.html?preview=1&theme=christmas&effect=sky&effectDelay=4&warm=10"

# 春节 + 烟花 + 预热 2.6 秒
open "http://127.0.0.1:8899/overlay.html?preview=1&theme=spring&effect=sky&effectDelay=2.4&warm=4"

# 面板预览
open "http://127.0.0.1:8899/panel.html?theme=spring"
```

参数说明：

- `theme`：`christmas` / `spring` / `auto`
- `intensity`：`light` / `medium` / `heavy`
- `decor=0`：隐藏装饰，只保留雪
- `effect`：`sky`（当前主题特效）/ `plow`（铲雪车）
- `snowman=1`：预热后在预览里直接摆一个三层雪人，方便截图（需同时给出 `warm`）
- `effectDelay`：预热模拟时特效触发的秒数，用来截到烟花绽放或圣诞老人飞到半空的瞬间
- `warm`：预热模拟秒数（同步跑完该时长的物理后再绘制）
- `preview=1`：绘制模拟桌面背景（真实运行时为全透明）

## 目录结构

```text
.
├── src/                       # 前端（无构建步骤，原生 ES Module）
│   ├── overlay.html           # 透明覆盖层
│   ├── panel.html             # 控制面板
│   ├── styles/
│   │   ├── overlay.css
│   │   └── panel.css
│   └── renderer/
│       ├── core.js            # 节日判定 / 设置默认值（含春节日期表）
│       ├── overlay.js         # 渲染入口、分层绘制、Tauri 通信、预热模拟
│       ├── snow.js            # 雪花、窗口/Dock 积雪、滚雪球与雪人、铲雪车
│       ├── pets.js            # 桌面小伙伴：姜饼人 / 小企鹅 / 福娃 / 小舞狮
│       ├── theme.js           # 主题基类：飘落小物、金色浮尘、事件调度
│       ├── christmas.js       # 圣诞：彩灯串（含窗口彩灯）、圣诞树、礼物、圣诞老人雪橇
│       ├── spring.js          # 春节：灯笼、春联、中国结、糖葫芦、梅花、福字、烟花、红包
│       ├── panel.js           # 控制面板交互与插画
│       └── util.js            # Canvas 工具、预渲染贴图
├── src-tauri/
│   ├── src/lib.rs             # 窗口 / 托盘 / 设置持久化 / macOS 层级 / 多显示器
│   ├── icons/                 # 应用与托盘图标（含 macOS 模板图标）
│   ├── tauri.conf.json
│   └── Cargo.toml
├── scripts/gen-icons.swift    # 用 CoreGraphics 生成图标（无需第三方依赖）
├── tests/core.test.mjs
├── docs/                      # README 截图
└── .github/workflows/build.yml
```

## 自定义

- **春节 / 圣诞日期与主题判定**：`src/renderer/core.js`（春节日期表 `CNY_DATES`、季节窗口、回退规则）。
- **雪量档位**：`src/renderer/snow.js` 顶部的 `INTENSITY`。
- **装饰与配色**：`src/renderer/christmas.js` / `spring.js`，全部是 Canvas 手绘，改颜色或加元素都很直接。
- **应用名 / 图标**：`src-tauri/tauri.conf.json` 的 `productName` 与 `src-tauri/icons/`；修改 `scripts/gen-icons.swift` 后运行 `swift scripts/gen-icons.swift && npx tauri icon build/icon.png`。
- **面板文案与布局**：`src/panel.html` 与 `src/styles/panel.css`。

## 已知限制

- 暂未内置屏保。
- 桌面小伙伴暂不支持攀爬等复杂动作；拖动、降落伞、滑雪、打雪仗与捡礼物均已支持。
- 窗口顶面位置每约 0.5 秒轮询一次；轻微移动时积雪、彩灯和小人会紧贴窗口同步移动，快速拖动或切换桌面时则会把积雪抖落。
- Windows 全屏独占游戏之上无法显示（系统限制）。
- macOS 若开启「自动隐藏菜单栏」，顶部装饰仍按菜单栏高度留白，属预期行为。

## 开源协议与致谢

本项目以 [MIT License](LICENSE) 开源；`src/audio/jingle-bells.mp3` 除外，按 CC BY 4.0 发布。春节曲《新春电音》为本项目原创，随 MIT 发布，详见 [AUDIO-LICENSES.md](AUDIO-LICENSES.md)。

- 创意灵感来自 [SnowTale](https://github.com/yike-shi/WINTER_IS_COMING)（MIT）及其致谢的 [WINTER_IS_COMING](https://github.com/yike-shi/WINTER_IS_COMING)。
- 圣诞六位桌面伙伴（小狗、企鹅、麋鹿、姜饼人、北极熊、小精灵）及窗口彩灯的造型、尺寸与配色移植自 SnowTale 的 MIT 开源矢量绘制代码。
- 背景音乐《Jingle Bells》由 Kevin MacLeod 创作，以 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授权，取自 SnowTale 的 `assets/music`。
- 春节背景音乐《新春电音》为本项目原创合成（生成脚本见 `scripts/gen-spring-edm.py`），D 宫五声音阶、126 BPM、约 91 秒可循环，随项目以 MIT 许可发布，可商用、无需署名。
- `build/chinese-new-year-alternative.m4a` 是之前试过的《Chinese New Year》（Geoff Harvey / Purple Planet Music，CC BY 4.0）备选文件，当前不打包进应用；如需改用，请保留其署名。
- `scripts/gen-spring-music.py` 另保留了一首更舒缓的原创春节备用曲，可离线生成、以 MIT 许可使用（当前未打包进应用）。
- 感谢 Tauri、WebView2 与 Windows / macOS 平台提供的透明窗口能力。
- 春节元素（灯笼、春联、糖葫芦、梅花、中国结、烟花、红包、福字）均为 Canvas 手绘实现，无外部素材版权问题。
