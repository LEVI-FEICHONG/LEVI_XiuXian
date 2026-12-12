# LEVI · 灵境 — 微信小程序 + BLE 联网养成原型

当前分支：`chatgpt/wechat-ble-mvp`。开发目标是先完成可联调代码，再统一进行微信与实机验证。
本分支由 V0.3 长期养成设计演进，未改变 main、现有板上固件或用户真实存档。并非已上线微信小程序。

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
| wechat/tests | 规则与协议测试、跨语言测试向量 |
| firmware/ble_mvp | ESP32 BLE 接收、缓存、独立显示演示及测试 |
| docs/wechat-ble-integration.md | 部署、协议与实机验收 |
| design/cultivation-v03.json | 原始长期玩法设计数据 |

## 电脑端测试（不接硬件）

在仓库根目录执行：

```sh
node wechat/tests/engine.test.js
node wechat/tests/wire.test.js
node --test wechat/tests/ble-flow.test.js wechat/tests/cloud.test.js
python -m unittest discover -s firmware/ble_mvp -p 'test_*.py' -v
```

联调分支的复测结果、实机步骤和回退方式见 [微信蓝牙联调记录](docs/codex-verification-results.md)。已实测的 V0.1 源码保存在 `firmware/legacy_v01/`，默认 BLE 开机入口为 `firmware/ble_mvp/main.py`，手动显示入口为 `firmware/ble_mvp/fish_live.py`。

## 启动小程序

安装微信开发者工具，导入本仓库的 `wechat/` 目录（不是整个仓库或 miniprogram 子目录）。项目内 AppID 是 touristappid 占位，开发者工具支持的测试方式以实际账号为准；真机预览及云开发须配置真实 AppID 和权限。默认 `wechat/miniprogram/config.js` 的 cloudEnv 为空，本地测试即可使用所有核心养成功能。蓝牙必须用手机微信真机测试，不依赖桌面模拟器成功连接硬件。

实际云环境、AppID、蓝牙权限及设备密钥均未配置。详细操作见联调文档。
