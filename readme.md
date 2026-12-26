# 即看TV JikanTV

<p align="center"><img src="assets/brand/logo-mark.png" width="96" alt="即看TV JikanTV"></p>

即看TV（JikanTV）是免费、无内置广告的影视聚合搜索与播放应用，支持安卓手机、安卓平板、Windows 电脑和 Android TV，装上就能用，不需要部署服务器。

本项目基于 [KeyRotate/LibreTV-App](https://github.com/KeyRotate/LibreTV-App)（[LibreSpark/LibreTV](https://github.com/LibreSpark/LibreTV) 的 Tauri 2 客户端版本）改造：换用 B 站风格的 ArtPlayer 播放器，修复全屏和封面加载问题，参考爱奇艺、B 站 App 重做了手机和大屏布局，并新增了 Android TV 原生客户端。

## 目录

- [界面预览](#界面预览)
- [下载安装](#下载安装)
  - [Android 手机 / 平板](#android-手机--平板)
  - [Windows 电脑](#windows-电脑)
  - [Android TV](#android-tv)
  - [安装时的安全提示](#安装时的安全提示)
- [功能](#功能)
- [Android TV 使用说明](#android-tv-使用说明)
- [自定义视频源](#自定义视频源)
- [问题反馈与诊断信息](#问题反馈与诊断信息)
- [开发](#开发)
- [投屏（未并入主线）](#投屏未并入主线)
- [云端打包与发版](#云端打包与发版)
- [项目结构](#项目结构)
- [致谢](#致谢)
- [免责声明](#免责声明)
- [许可证](#许可证)

## 界面预览

<table>
  <tr>
    <td valign="top"><b>Android 手机</b></td>
    <td>
      <img src="docs/screenshots/home-mobile.png" height="360" alt="手机首页">
      <img src="docs/screenshots/search-mobile.png" height="360" alt="手机搜索">
      <img src="docs/screenshots/detail-mobile.png" height="360" alt="手机详情与选集">
      <img src="docs/screenshots/player-mobile.png" height="360" alt="手机播放">
    </td>
  </tr>
  <tr>
    <td valign="top"><b>大屏 / Windows</b></td>
    <td>
      <img src="docs/screenshots/home-desktop.png" height="260" alt="大屏首页">
      <img src="docs/screenshots/detail-desktop.png" height="260" alt="大屏详情">
    </td>
  </tr>
  <tr>
    <td valign="top"><b>Android TV</b></td>
    <td>
      <img src="docs/screenshots/tv-home.png" height="190" alt="TV 首页">
      <img src="docs/screenshots/tv-detail.png" height="190" alt="TV 详情">
      <img src="docs/screenshots/tv-diagnostic.png" height="190" alt="TV 诊断信息">
    </td>
  </tr>
</table>

截图源文件见 [docs/screenshots](docs/screenshots)。

## 下载安装

到 [Releases 页面](https://github.com/Vayne-bit/LibreTV-App/releases/latest) 下载最新版本：

| 平台 | 文件 | 说明 |
|---|---|---|
| 安卓手机 / 平板 | `JikanTV_<版本>_android_universal.apk` | 安卓 7.0 及以上，一个包通用所有设备 |
| Android TV | `JikanTV-TV_<版本>_android.apk` | 安卓 5.0 及以上，遥控器操作，安装见 [Android TV 使用说明](#android-tv-使用说明) |
| Windows | `JikanTV_<版本>_x64-setup.exe` | Windows 10 / 11（64 位），推荐 |
| Windows | `JikanTV_<版本>_x64_zh-CN.msi` | 和 exe 二选一 |
| Windows | `JikanTV_<版本>_windows_portable.zip` | 免安装便携版，解压双击 `JikanTV.exe` 即用 |

### Android 手机 / 平板

- 安卓安装时如果提示"未知来源"，在弹窗里允许即可。新版本可以直接覆盖安装，历史记录和设置会保留。
- 手机用底部导航栏，平板横屏自动切换为大屏布局（顶部导航 + 整页详情）。

### Windows 电脑

- Windows 首次运行可能弹出 SmartScreen"未知发布者"，点"更多信息" →"仍要运行"。Windows 10 如果没有 WebView2，安装程序会自动下载。
- Windows 安装包如果提示**无法打开要写入的文件**，多半是安全软件（联想电脑管家 / 火绒等）拦住了安装器写 `app.exe`：先退出该软件再装，或者直接用上面的便携版解压运行。

### Android TV

见下方 [Android TV 使用说明](#android-tv-使用说明)。

### 安装时的安全提示

两个平台装的时候都可能弹提示，**都是正常的，不是安装包损坏或被篡改**。原因和应对如下。

**Windows：SmartScreen「未知发布者」**

安装包没有购买代码签名证书，Windows 无法验证发布者身份，所以默认拦一下。点「更多信息」→「仍要运行」即可，之后不会再问。

受信任的代码签名证书（EV 证书）要按年付费，这个项目没有商业化，暂时没买。想彻底消除这个提示只能走那条路，其它免费方式都绕不过 SmartScreen 的信誉门槛。

**安卓：「有害应用」「风险应用」或厂商安全中心的拦截**

华为的纯净模式、小米的应用安全检测、OPPO / vivo 的安全中心都可能弹这个。原因有三点：

- 应用不在任何应用商店上架，系统查不到来源和信誉，默认按"未知来源"处理
- 应用本身是影视聚合工具，在厂商的风控模型里属于敏感品类
- 没有做应用备案

这三条都不是签名或安装包配置能解决的，换签名、重新打包都不会变。**处理办法是关掉对应开关再装**：

- 华为：「设置 → 系统和更新 → 纯净模式」关闭，或在安装弹窗点「仍然安装」
- 小米：「设置 → 应用设置 → 应用管理 → 右上角设置 → 安装未知应用」允许对应来源；弹「安全检测」时选「继续安装」
- OPPO / vivo / 其它：安装弹窗里选「仍然安装」或「继续安装」，部分机型需要在安全中心里关闭「外部来源应用检测」

装完之后系统一般不会再提示。如果某个机型怎么都装不上，可以在 [Issues](https://github.com/Vayne-bit/LibreTV-App/issues) 里带上机型和系统版本反馈。

## 功能

### 首页

- 顶部频道：推荐 / 电影 / 电视剧 / 动漫 / 综艺 / 纪录片。
- 推荐页有轮播大图（左右按钮手动切换，4 秒自动翻页），下面是「继续观看」和按热门电影、热门剧集、高分佳作、国产剧、热门动漫、热门综艺、最新电影、美剧、韩剧分组横排展示，每组可以点"更多"。
- 频道页可以按类型、地区、年份、排序筛选，滑到底自动加载。
- 推荐数据来自豆瓣，可以在设置里关闭。
- 大屏（≥960px）：顶部导航栏（频道 + 搜索 + 设置）、全宽 Hero、横排海报、整页详情。

### 搜索

- 同时搜索多个视频源，结果边搜边显示，可以按来源筛选。只保留标题和关键词匹配的条目，采集站硬塞的热门推荐会被过滤掉。
- 显示最近搜索和热搜。从别的页面切回搜索页会保留上一次的结果，不用重新搜一遍。
- 支持**拼音首字母**：输入 `lbxx` 可以找到「蜡笔小新」（大屏 / Android TV 端）。

### 详情与选集

- 多条播放线路切换，集数多时每 50 集一组，支持正序 / 倒序、复制播放链接。
- 看过的剧集会显示"继续看"。
- 详情页会补豆瓣评分、简介、导演、主演；大屏下是整页版式（剧照背景 + 横向排布）。

### 播放器

（[ArtPlayer](https://github.com/zhw2590582/ArtPlayer) + hls.js + mpegts.js）

- 支持 m3u8、FLV、MP4 等格式。
- 全屏：安卓上进入沉浸式全屏并按视频方向自动横屏，返回键先退出全屏；Windows 上整个窗口全屏。
- 左右滑动调进度、长按 3 倍速、倍速播放、锁屏、画面比例 / 翻转 / 填充模式切换，Windows 上支持画中画。
- 按住进度条拖动时，画面中央显示目标时间和总时长，松手后自动消失。
- 下一集按钮、自动连播、记住播放进度并自动续播。
- **跳过片头**：按剧名分别记住片头长度，下次播这部剧的任何一集都自动跳过。全屏顶部条上有「以当前位置为片头结束」按钮，播放器设置面板里也能点。
- **广告过滤**：按播放列表结构识别插入的广告分片并整块删除，不是靠时间戳碰运气（可在设置里关闭）。
- **缓冲深度**可选自动 / 浅（起播快）/ 深（抗卡顿），单码率片源自动用深缓冲。
- **卡顿自动换源**：一分钟内卡顿达到 6 次时自动换源，最多换 2 次；还能降档时优先降档，不换源。
- 全屏顶部信息条显示标题、时间、电量，下载和片头标记两个按钮也在这条上。

### 换源

- 每个源有**健康分**（可用率 40%、稳定性 35%、起播速度 15%、画质 10%），7 天半衰期衰减，长期不用回到基准分。
- 自动换源有**预算**：每集最多 2 次、两次之间至少 90 秒；失败源进入 300 秒**冷却**。手动换源不占预算。
- 换源面板按健康分排序，冷却中的源标「冷却中」并排到最后；换源会尽量保持当前集数和播放进度。

### 历史记录

- 按今天 / 昨天 / 更早分组，显示观看进度，点击直接续播。

### 离线下载

- 选集列表每一集后面有下载角标，播放器全屏顶部条也有下载按钮。
- 下载弹窗在平板和电脑上按两到四列排，打开时自动滚到当前播放的这一集。
- 「下载本季」一次把整季加入队列，最多同时下 2 集，每集内部 4 个分片并发。
- 下载时自动剔掉广告分片，存的是干净的正片。
- 已下过的分片会跳过，中断后自动接着下（换页面也会继续）。
- 「我的 → 下载」里显示进度、速度、剩余时间、错误原因，支持单条删除、多选删除、全部清空，点一下直接播放。

### 分片缓存

- 看过的分片会存到本地，回看和重看同一集时不用重新下载，上限 2GB，按最近使用淘汰。
- 可以在设置里关掉，也可以单独清空。

### 跨设备同步（可选，通过坚果云 WebDAV）

- 在多台设备之间同步观看进度、收藏和同步记录。
- 删除记录后会保留删除标记 90 天，不会被其它设备合并回来。
- 设置页有同步码、设备列表和同步记录。

### 外观

- 深浅模式：深色 / 浅色 / 跟随系统。
- 6 套主题色：玫瑰粉（默认）、竹青绿、天青蓝、琥珀橙、紫罗兰、绯红。

### 设置

- 勾选或自定义视频源接口，支持粘贴订阅链接自动导入源列表（LibreTV-SourceList / TVBOX），黄色内容过滤、去广告、豆瓣推荐、分片缓存开关。
- 存储管理：查看离线下载和分片缓存的实际占用，分别清空。
- 配置导入 / 导出。
- 诊断信息：播放列表结构、上次播放的缓冲与卡顿数据、画面尺寸与错误码、设备兼容性等，遇到问题可以直接复制出来。

### 多设备适配

- 手机用底部导航栏；平板横屏和电脑（≥960px）改为顶部导航栏 + 全宽首页 + 整页详情，播放页变成左边视频、右边选集的两栏布局。
- 海报网格随屏幕宽度从 3 列到 8 列自动调整，适配刘海屏，安卓支持分屏。
- 封面图通过应用内置的图片代理加载，解决防盗链导致的封面不显示。
- 内核较老的设备（Chrome 88 以前，部分车机和电视盒子的 WebView 停在这里）做了兜底：播放器高度和封面比例不再塌成 0，`inset` 简写和 `dvh` 单位也补了等价写法。这些兜底只在老内核上生效，现代内核行为不变。

### Windows 快捷键

| 按键 | 作用 |
|---|---|
| 空格 | 播放 / 暂停 |
| ← / → | 快退 / 快进 |
| ↑ / ↓ | 音量 |
| F | 全屏 |
| Alt + ← / → | 上一集 / 下一集 |
| Esc | 退出全屏 |

## Android TV 使用说明

Android TV 版是独立的**原生客户端**（`tv/`，Kotlin + Media3 ExoPlayer），不是手机版 WebView 套壳：支持 Android 5.0 及以上，1080p / 4K 电视都能用，不需要 Google 服务（GMS）。

### 安装

**方法一：U 盘安装（最省事）**

1. 从 Releases 下载 `JikanTV-TV_<版本>_android.apk`，拷到 U 盘（FAT32）
2. U 盘插到电视上，打开电视自带的「文件管理 / 媒体中心 / U 盘安装」
3. 找到 APK 点安装；提示「未知来源」时先允许

**方法二：ADB 安装**

TCL / 雷鸟电视：进入「设置 → 关于本机」，用遥控器依次按 **上、下、左、右**，弹出「开发者面板」，打开 **ADB 调试**；然后用电脑执行：

```bash
adb connect <电视 IP>:5555
adb install -r JikanTV-TV_<版本>_android.apk
```

部分固件断电后开发者面板会重置，需要重新打开。装好后桌面会出现「即看TV」的 banner 入口，也可以在「我的应用」里找到。

**TCL 85Q6H（目标测试机型）**：MT9653 芯片、4 + 64GB、4K 120Hz。国产固件对第三方 APK 有安装限制，先用上面的开发者面板或 U 盘方式；装不上时确认已在系统里允许「未知来源」。

### 遥控器操作

| 按键 | 作用 |
|---|---|
| 方向键 | 移动焦点 |
| 确定 / OK | 点击 / 播放暂停 |
| 左 / 右（控制栏隐藏时） | 快退 / 快进 10 秒 |
| 上 | 打开选集面板 |
| 下 | 打开换源面板（线路 + 其它源） |
| 菜单键 | 显示 / 隐藏控制栏 |
| 返回 | 关面板 → 隐藏控制栏 → 退出播放 |

### TV 设置里能调什么

- 主题色 6 种（默认玫瑰粉）与字号：标准 / 大号 / 特大号
- 画面渲染：SurfaceView / TextureView（部分乐视机型换台后画面比例异常时切换）
- 缓冲深度：自动 / 浅 / 深
- 画面比例：适应 / 铺满 / 拉伸
- 数据源：勾选启用哪些源，可添加自定义源（格式同手机版）
- 遇到问题：诊断信息（拍照反馈）

## 自定义视频源

设置页可以添加自己的视频源接口（最多 5 个）。

**只填域名，不要带接口路径。** 应用会自己在后面拼 `/api.php/provide/vod/?ac=videolist&wd=关键词`，如果整段接口地址贴进去，请求会重复拼接成 `.../api.php/provide/vod/api.php/provide/vod/?...`，必然失败。

- 正确：`https://abc.com`
- 错误：`https://abc.com/api.php/provide/vod/`

**加之前先自查**：在电脑浏览器里打开

```
https://abc.com/api.php/provide/vod/?ac=videolist&wd=测试
```

返回一段带 `list` 数组的 JSON 才说明这个源能用。打不开、返回 HTML、或者返回「暂不支持搜索」，这个源就加进来也搜不到东西——不少采集站只开分页拉取，把关键词搜索关掉了。

加了源之后如果搜不到结果，按这个顺序排查：

1. 源列表里是否**勾选**了（新加的默认会勾上）
2. 设置里的「过滤成人内容」是否开着——被标记 18+ 的源在开关打开时不显示结果
3. 换一部常见电影的名字再搜（部分源对中文关键词匹配很差）
4. 地址是否多带了接口路径（见上）

搜索结果上方会显示本次**哪些源失败了、为什么失败**（超时 / HTTP 错误 / 返回的不是 JSON）。如果所有源都失败，说明是源站集体失效，不是应用的问题——这时候换一批源最快。

### 订阅源列表

设置页「数据源订阅」可以直接粘贴一个订阅链接，自动拉取里面的源列表并加进自定义源。适合源经常换域名、或者想一次导入几十个源的场景。

支持三种格式，会自动识别：

| 格式 | 样子 |
|---|---|
| LibreTV-SourceList | `{"name":"...","version":2,"sources":[{"name":"...","url":"...","detail":"...","isAdult":false}]}` |
| TVBOX 配置 | `{"sites":[{"key":"...","name":"...","type":1,"api":"..."}],"lives":[...]}` |
| 裸数组 | `[{"name":"...","url":"..."}]` |

几个要注意的地方：

- **TVBOX 配置里只有一部分源能用。** 本应用只支持标准采集接口（`type` 为 1 的 JSON 源）。spider 源（`csp_` 开头、`.jar` / `.js`）、XML 源、以及关掉了关键词搜索的源会被跳过，导入后会告诉你跳过了几条、什么原因。TVBOX 配置里这类源通常占多数，导入后能用的是少数。
- **订阅里的直播源会被忽略**，本应用只支持点播。
- **源地址会被归一化成主机根**：`https://abc.com/api.php/provide/vod` 和 `https://abc.com` 视为同一个源。带子路径或查询串的地址（例如 `https://abc.com/vod/api.php/...`）不支持，会被跳过。
- **刷新周期**可选关闭 / 1 / 3 / 7 / 14 / 30 天。到期后应用启动时会自动同步；连续失败 3 次会暂停，手动「立即同步」或改一次周期即可恢复。应用没有后台常驻，所谓自动刷新是"下次打开应用时"。
- **删除订阅会一并删除它导入的源**：自定义源列表里标着「订阅：xxx」的源会跟着这个订阅一起清掉，删之前会弹窗确认一次。
- **订阅列表多在 GitHub raw 上**，国内直连可能失败，这种情况会按上面的规则暂停并在设置页显示原因。
- **设置页有「推荐订阅」入口**：列出几个第三方维护的源列表，每个都写了用途，按需要挑一个导入，不点不会自动导入。
- **GitHub raw 地址会走镜像兜底**：直连失败时自动改用 `gh-proxy.com` / `jsDelivr` 重试，国内更容易成功。
- **从订阅导入的源会标注来源**（自定义源列表里显示「订阅：xxx」），方便在几十条源里认出是哪个订阅带进来的。

「导出源列表」会把当前所有自定义源导成 LibreTV-SourceList v2 格式（复制到剪贴板），可以分享给别人，或者导入到 TVBOX / LibreXTV 这类同样支持该格式的客户端。

## 问题反馈与诊断信息

遇到黑屏、卡死、播放失败、卡顿、换源失败，先看内置的诊断信息。

### Android TV：拍一张照片

1. 打开电视端「设置 → 遇到问题？→ 打开诊断信息（拍照反馈）」
2. 这一屏已经把排查要用的信息集中显示在一页里：设备 / 系统 / 屏幕 / 界面缩放 / 外观与播放设置 / 数据源数量 / 上次播放（片名、源、线路、集、状态、进度、起播耗时、卡顿、自动换源预算）/ 最近错误（最多 4 条）
3. 用手机把整屏拍下来，连同「什么片、点了哪里」一起发到 [Issues](https://github.com/Vayne-bit/LibreTV-App/issues/new?template=tv_feedback.md)（选「Android TV 问题反馈」模板）

一张照片 = 一份完整现场，不用在电视上打字。

### 手机 / 电脑：复制诊断信息

设置 → 诊断信息 → 「复制诊断信息」→ 贴到 issue 里。

### 反馈时最好带上

- 机型 + 系统版本（诊断页最上面就有）
- 片名、集数、使用的源
- 什么时候开始的、做了什么操作
- 诊断页的照片（或手机 / 电脑复制的文本）

## 开发

前端在 `public/`（原生 HTML / CSS / JavaScript），后端在 `src-tauri/`（Rust，负责网络请求转发、封面图片代理和窗口全屏）；Android TV 客户端在 `tv/`（Kotlin，独立 Gradle 工程）。

**只看界面布局**（不需要 Rust）：

```bash
npm install
npm run serve:public   # 打开 http://localhost:3000
```

浏览器里没有 Rust 后端，搜索结果、豆瓣推荐和封面不会显示，只能用来看布局。

**完整运行桌面版**：先安装 [Rust](https://www.rust-lang.org/tools/install) 和 Visual Studio Build Tools（勾选"使用 C++ 的桌面开发"），然后：

```bash
npm install
npx tauri dev
```

**Android TV 客户端**（需要 JDK 21 和 Android SDK 36）：

```bash
cd tv
./gradlew testDebugUnitTest assembleDebug
```

更多本地构建方式见 [BUILDING.md](BUILDING.md)。

## 投屏（未并入主线）

DLNA / Chromecast / AirPlay 投屏没有合进主线，代码单独放在 [`feature/dlna-cast`](https://github.com/Vayne-bit/LibreTV-App/tree/feature/dlna-cast) 分支，需要时再从该分支继续开发（该分支是完整可编译状态，可直接 `npx tauri build` 验证）。

暂不合并的原因：Rust 侧的 DLNA 实现只在个别设备（三星 Tizen、乐播）上有反馈，未做广泛实机验证；内置流代理转发时不校验目标是否为私网地址；Android 端的多播锁只申请不释放；Chromecast 依赖的 `gstatic.com` sender 脚本在国内基本不可用。详细说明见 [1.3.7 版本说明](docs/RELEASE-v1.3.7.md)。

## 云端打包与发版

打包全部在 GitHub Actions 上完成，本机不需要安卓环境：

- **发正式版**：推送 `v` 开头的标签，例如 `git tag v1.1.1 && git push origin v1.1.1`。`build.yml` 会同时打出安卓 APK、Windows 安装包和 Android TV APK，并自动创建 Release。标签号就是应用版本号，需要是纯数字的 `x.y.z`。
- **临时测试**：在 Actions 页面手动运行 **Build**，到运行详情的 Artifacts 里下载，不会创建 Release。

安卓签名使用仓库 Secrets 里的 `ANDROID_KEYSTORE`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`，可以用 **Generate Android keystore** 工作流生成，详见 [BUILDING.md](BUILDING.md)。签名密钥要另外备份好，丢失后新版本就无法覆盖安装旧版本。

Android TV 由独立的 `tv` job 构建（JDK 21 + SDK 36），产物为 `JikanTV-TV_<版本>_android.apk`，和手机版使用同一套签名配置。

## 项目结构

```
public/                         手机 / 桌面端前端（原生 HTML / CSS / JS）
  index.html                    首页、搜索、历史、设置
  player.html                   播放页
  js/  css/  libs/
src-tauri/                      Tauri / Rust 后端
  src/lib.rs                    网络请求、封面代理、窗口全屏
  android-overrides/            安卓原生改动（全屏、沉浸式、返回键）
tv/                             Android TV 原生客户端（Kotlin）
  app/src/main/java/app/jikan/tv/
    ui/                         页面与控件（首页、搜索、详情、播放、设置、诊断）
    data/                       采集站接口解析、豆瓣接口、拼音首字母
    playback/                   换源健康分与预算（与 Web 同规则）
    storage/                    本地设置、历史、收藏
  app/src/test/                 单元测试
assets/brand/                   品牌素材（logo、TV banner）
scripts/                        构建与自检脚本
docs/                           文档与截图（docs/screenshots）
.github/workflows/
  build.yml                     安卓 + Windows + Android TV 打包并发布
  gen-keystore.yml              生成安卓签名密钥
```

## 致谢

- [LibreSpark/LibreTV](https://github.com/LibreSpark/LibreTV)：原始项目
- [KeyRotate/LibreTV-App](https://github.com/KeyRotate/LibreTV-App)：Tauri 客户端版本
- [7788dev/PandaTv](https://github.com/7788dev/PandaTv)：Android TV 端交互与兼容性调研参考
- [Tauri](https://tauri.app/)、[ArtPlayer](https://github.com/zhw2590582/ArtPlayer)、[hls.js](https://github.com/video-dev/hls.js)、[mpegts.js](https://github.com/xqq/mpegts.js)、[Media3 ExoPlayer](https://github.com/androidx/media)

## 免责声明

本应用仅作为视频搜索工具，不存储、上传或分发任何视频内容。所有视频均来自第三方接口提供的搜索结果，如有侵权内容，请联系相应的内容提供方。

开发者不对使用本应用产生的任何后果负责，使用时请遵守当地法律法规。

### 关于广告

**广告不是本应用加的。** 本应用本身不含任何广告，不插入广告，也不参与任何广告分成。

播放时出现的广告（片头贴片、中插）来自第三方视频源和采集站——是对方把广告分片直接插进了视频流的播放列表里，本应用只是播放对方给的流。换一个源，广告情况可能完全不同。

自带的广告过滤会按播放列表结构尽量把这些分片整块删掉（可在设置里关闭），但过滤不可能 100% 命中：各站的插入方式不统一，识别不出来的只能在播放器里手动跳过——全屏时播放键两侧有「后退 15 秒」「前进 15 秒」按钮，专门用来跳过这类漏网的广告。

### 使用场景

手机版和桌面版面向手机、平板和电脑设计；Android TV 版是独立的原生客户端，面向 Android TV 设备。

**请勿在驾驶机动车或操作其它需要集中注意力的设备时使用本应用。**

## 许可证

[Apache 2.0](LICENSE)
