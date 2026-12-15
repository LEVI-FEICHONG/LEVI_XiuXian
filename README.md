# LEVI · 灵境 — 微信小程序 + BLE 联网养成原型

本分支基于 `codex/xiuxian-daily-tasks-and-recovery` 的 `9db4610`，新增小程序和 ESP32 的八境进化动画。修为规则、档案格式和 BLE 协议保持不变。之前的手机与设备实测进度见 [联调记录](docs/codex-verification-results.md)。本版动画仍待微信真机和实体屏验证。

## 查看八境进化

1. 在小程序「灵鱼」页点「八境图鉴」，点选凡鱼、灵鱼、玄鱼、丹鱼、金鳞、灵蛟、天蛟或真龙，查看形态、入境修为和挑战要求。预览沿用当前主修与熟练度，不写档、不触发同步。点「返回灵鱼」退出。
2. 在灵鱼主页点选五大功法之一，可切换真实主修和配色。主修熟练度影响环绕星光数量。切换主修会保存档案，已连接并通过认证时沿用原有同步流程。
3. 达到修为门槛后完成对应挑战，点「确认突破」。保存成功后页面回到顶部，播放约 2.2 秒的进化动画。切到其他页面或将小程序切到后台会停止绘制。若 Canvas 不可用，页面仍显示境界，任务和结算可继续使用。

### 更新已有 BLE 联调板上的动画

只体验小程序可以跳过此步。旧显示程序可继续接收原协议的档案。要在实体屏上看到新形态，请先备份板上的 `fish_live.py`，保留 H02 驱动 `display_test.py` 和旧动画 `fish_animation_test.py`。依次把 [fish_evolution.py](firmware/ble_mvp/fish_evolution.py) 和 [fish_live.py](firmware/ble_mvp/fish_live.py) 放到板上根目录，核对后重启。沿用原 `main.py`、设备密钥和存档。回退时恢复备份的 `fish_live.py` 并重启。

实体屏使用 240 × 64 像素的局部刷新。首次同步和开机直接显示现有形态，同一档案同步到更新版本且境界提升时播放 32 帧星芒。动画期间继续处理 BLE。实测时可在 REPL 运行 `import fish_live; fish_live.run(benchmark_ms=300000)` 检查帧间隔和剩余堆内存。

## 日常使用和换机

- 小程序按建档时的时区计算日期。前台跨日或重新打开后，默认任务列表和新建日期会切到今天，手选历史日期及未来计划保留。点首页「开始今日修炼」可直接回到今天。
- 「修炼」页最多同时启用 250 个计划。一次性计划完成后也可以手动停用。停用立即释放名额，已结算的记录、修为和挑战进度保留。历史数据仍占用存储空间。
- 换机前在旧手机的「设备 → 我的档案 → 导出档案」复制本地档案，私下保存完整文本。备份包含任务和历练记录，不含设备密钥。
- 在新手机第一次打开小程序后，先复制备份全文，再点「设备 → 我的档案 → 从剪贴板恢复本地档案」。核对档案 ID、版本、修为和记录数后确认。确认恢复成功后再连接原设备并手动同步。
- 恢复入口只对全新的本地空档开放。请在创建计划、切换功法或同步设备之前恢复。已记录首次设备同步的空档也受保护。恢复不合并两个档案，不修改云端或设备绑定。导出文本无法证明来源，本地和云端的旧导出格式相同，请只用自己的本地备份。云端用户用原账号读取云档。
- 如果设备的存档更新，请从原手机重新导出最新版。若实体屏背光亮但没有画面，按 [白屏和色带检查](docs/lcd-check.md) 单独验证显示。

## 已实现的首版范围

- 微信原生小程序：灵鱼主页、任务列表和创建、一次性/每日/每周计划、截止日期与时间、完成确认、停用计划、历练记录、五大功法、八大境界、突破挑战、导出档案、BLE 设备页。
- 规则：普通 +1 / 重大 +3，每日最多三个获奖实例、其中重大一次；每周重大最多两次。实例唯一 ID 防重复结算，逾期只记日志，无扣分；突破要求在激活后完成挑战，不消耗累计修为。正式长期门槛暂定为 0/8/30/75/150/260/400/600，与早期测试档分离。
- 本地模式：不需要服务器即可创建新的测试档案并完成整个养成流程；使用手机本地时间与初次设置时区偏移（不自动处理夏令时）。不声称能核验现实行为。云端模式：可选微信云函数，通过微信上下文 OPENID 隔离用户档案，服务端时间、事务及版本校验结算，关闭数据库客户端直接读写。
- BLE：手机扫描、连接、服务发现、一次性挑战、认证状态快照、认证回执、重复/旧版本/跨档案拒绝。首次手动确认同步，连接持续且通过认证时自动尝试同步新状态；手机离开或小程序关闭后不会承诺后台同步。
- ESP32 上电后显示 Flash 中的 BLE 档案。开机后按住 BOOT 满 5 秒再松开，开放 60 秒供微信搜索 LEVI。V0.1 入口保存在 `/legacy_main.py`，旧修为仍保存在独立的 `/cultivation.txt`。

## 目录

| 路径 | 用途 |
| --- | --- |
| wechat/project.config.json | 微信开发者工具项目入口 |
| wechat/miniprogram | 前端页面、养成引擎、存储、BLE 客户端 |
| wechat/cloudfunctions/cultivation | 可选云端权威结算函数 |
| wechat/tests | 规则、页面、备份、蓝牙和云函数测试 |
| firmware/ble_mvp | ESP32 BLE 接收、存档、实体显示及诊断 |
| docs/wechat-ble-integration.md | 初版联调方案和 CF1 协议 |
| design/cultivation-v03.json | 原始长期玩法设计数据 |

## 电脑端测试（不接硬件）

在仓库根目录执行：

```sh
node wechat/tests/engine.test.js
node wechat/tests/wire.test.js
node --test wechat/tests/ble-flow.test.js wechat/tests/cloud.test.js wechat/tests/page.test.js wechat/tests/backup.test.js wechat/tests/spirit.test.js wechat/tests/art.test.js
python -m unittest discover -s firmware/ble_mvp -p 'test_*.py' -v
python -m unittest discover -s prototypes -p 'test_*.py' -v
```

联调分支的复测结果、实机步骤和回退方式见 [微信蓝牙联调记录](docs/codex-verification-results.md)。已实测的 V0.1 源码保存在 `firmware/legacy_v01/`，默认 BLE 开机入口为 `firmware/ble_mvp/main.py`，手动显示入口为 `firmware/ble_mvp/fish_live.py`。

## 启动小程序

安装微信开发者工具，导入本仓库的 `wechat/` 目录（不是整个仓库或 miniprogram 子目录）。项目内 AppID 是 touristappid 占位，开发者工具支持的测试方式以实际账号为准；真机预览及云开发须配置真实 AppID 和权限。默认 `wechat/miniprogram/config.js` 的 cloudEnv 为空，本地测试即可使用所有核心养成功能。蓝牙必须用手机微信真机测试，不依赖桌面模拟器成功连接硬件。

仓库不包含实际云环境、AppID 或设备密钥。新板需要 [H02 显示驱动](firmware/legacy_v01/bringup/display_test/display_test.py)、独立初始化的设备密钥和 `firmware/ble_mvp/` 中的 `fish_sync_core.py`、`fish_ble.py`、`fish_hud_glyphs.py`、`fish_evolution.py`、`fish_live.py` 及 `main.py`。保留旧存档的方法见 [联调记录](docs/codex-verification-results.md)。
