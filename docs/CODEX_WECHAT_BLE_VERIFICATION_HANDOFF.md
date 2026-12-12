# LEVI · 灵境｜Codex 统一联调与验收交接

日期：2026-12-12。接收方：Codex（用户本地工作区及实体硬件联调）。
仓库：https://github.com/LEVI-FEICHONG/LEVI_XiuXian
目标分支：`chatgpt/wechat-ble-mvp`；本文件依据的功能代码基线：`5418d4267c74dab4b45948f0ffb680778ade485a`。
成功 CI：[Actions #48914512042](https://github.com/LEVI-FEICHONG/LEVI_XiuXian/actions/runs/48914512042)。

## 1. 目标与执行约束

用户要求先完整开发，再集中测试；Codex 应先自主完成所有可离线进行的软件检查、模拟验证与缺陷修复，再合并列出需要用户手机/硬件配合的事项，不逐项打断用户。

核心闭环：微信小程序任务管理 → 本地或云端结算 → BLE 认证快照 → ESP32 保存并显示修为与境界 → 重传、掉线、重启后状态一致。先测试本地模式；有真实 AppID 和云环境后再测云端。双修、社交、ESP32 直连互联网和 50 mm 棱镜暂缓。

未经授权不得擦除或烧录 Flash、覆盖原 main.py、重置真实存档、重绑设备、修改接线、部署云端资源或合并主分支。不要公开上传设备密钥、真实任务、存档、原厂 Flash 镜像及私人配置。所有缺少环境的用例标记 BLOCKED/NOT RUN，不能用模拟代替实机通过。

## 2. 同步仓库及找回原固件（P0）

在原工作区先检查 git status、remote、branch，保留所有未提交内容。示例：

```sh
git status --short
git remote -v
git fetch origin
git log -1 origin/chatgpt/wechat-ble-mvp
git worktree add -b codex/wechat-ble-verification ../LEVI_XiuXian-verify origin/chatgpt/wechat-ble-mvp
```

如分支/目录已存在，选择不冲突的名称；如远程已有新提交，审查差异并记录实际测试 SHA。禁止强制切换或清理原工作区。

当前 main 仅有三份历史 Markdown。原实测固件 main.py、cultivation.py、display_test.py、fish_animation_test.py、字库及部署工具尚未同步。请从曾做 V0.1 实测的本地工作区找回；必要时经授权只读备份板上文件。核对真实 API、显示初始化与存档语法后同步允许公开的源码至联调分支。不得根据日志重写并冒称原代码。当前 BLE 固件是独立演示，尚未与原实测动画融合。

## 3. 项目模块和小程序功能

| 路径 | 作用 |
| --- | --- |
| wechat/project.config.json | 微信开发者工具项目入口 |
| wechat/miniprogram/pages/index/ | 灵鱼、修炼、历练、设备四个页面 |
| wechat/miniprogram/lib/engine.js | 任务、修为、八境界、功法、挑战状态机 |
| wechat/miniprogram/lib/store.js | 本地存储及云函数适配 |
| wechat/miniprogram/lib/ble.js | 扫描、连接、特征读写及同步 |
| wechat/miniprogram/lib/wire.js | CF1 状态编码及 HMAC |
| wechat/miniprogram/config.js | cloudEnv 为空则本地模式 |
| wechat/cloudfunctions/cultivation/ | 云端身份隔离、事务及权威结算 |
| firmware/ble_mvp/fish_sync_core.py | 快照校验及双槽存档 |
| firmware/ble_mvp/fish_ble.py | MicroPython GATT 服务端 |
| firmware/ble_mvp/ble_demo.py | REPL 手动启动的独立 BLE 演示 |
| firmware/ble_mvp/fish_display_demo.py | 独立显示演示，非原实测驱动 |
| wechat/tests/、firmware/ble_mvp/test_core.py | 自动化用例及跨语言测试向量 |

四个页面：灵鱼展示境界、修为、瓶颈挑战及五大功法，可切换主修并确认突破；修炼创建一次性/每日/每周任务，设置开始日期、截止时间、完成标准、普通/重大类型和项目，手动完成或停用；历练查看最近 80 条记录并导出完整档案；设备搜索 BLE、连接、输入设备密钥、认证同步、断开与查看状态。首次手动同步成功且连接保持时，后续新状态自动尝试同步；不承诺后台或远程 BLE 同步。

规则：普通 +1、重大 +3；每日最多 3 个有奖励实例，其中重大最多 1 个；每周重大最多 2 个；同一实例不可重复结算，逾期或超配额记录无修为，未完成不扣旧修为。功法独立熟练度，不乘算修为。八境界入境门槛暂定 0/8/30/75/150/260/400/600；达到门槛后还需挑战，突破保留累计修为。新长期档案从凡鱼 0 点开始，历史实机灵鱼 8 点属于旧测试规则，不能自动迁移。

完整设计见 [长期玩法](v0.3-cultivation-design.md)，协议、部署和安全边界见 [联调指南](wechat-ble-integration.md)，历史硬件见 [当前状态](current-status.md) 与 [实测记录](test-results.md)。

## 4. P0 电脑端验证

基线 CI 已通过 Node.js 22、Python 3.12 的语法检查、引擎副本一致性及测试：19 项养成、7 项协议/加密检查、11 项 Python 存档测试，Python 编译检查通过。首次 CI 的页面方法分隔符错误已修复（5418d42）。这些不是微信 WXML 编译或实机验证。

```sh
node --version
python --version
node wechat/tests/engine.test.js
node wechat/tests/wire.test.js
python -m unittest discover -s firmware/ble_mvp -p 'test_*.py' -v
python -m compileall -q firmware/ble_mvp
```

复现 CI 中所有 JS 的 node --check，核对小程序和云函数 engine.js 完全一致（PowerShell Get-FileHash 或 cmp）。建议增补 mock wx 的 BLE 回调、超时、延迟 ACK、自动同步并发、页面退出清理、存储写入失败；mock 云函数的首次建档、事务冲突、身份隔离；mock bluetooth 的 IRQ 顺序、连接切换及溢出。核查重复任务、时间边界、停用历史、任务表单可达性、项目挑战及八境界。缺陷先复现、写回归测试，再修复重跑。未执行的补充用例不得标记 PASS。

## 5. P1 微信端及 BLE 实机统一测试

导入 wechat/ 至微信开发者工具，使用用户真实 AppID 与可用基础库（touristappid 是占位）。先保持 cloudEnv 为空，实际编译 WXML/WXSS，检查四页交互及 iOS/Android 真机权限；没有对应手机标记 BLOCKED。新建专用测试档案；不得修改真实手机时间、真实云档或正式修为以加速测试。

测试普通与重大各一次，专用新档修为为 4；重复完成不得再加。真实首关可第一天 +3/+1/+1=5，次日新重大 +3 达 8，再完成新普通 +1 得 9，确认突破为灵鱼。高境界用独立电脑测试时钟验证；真实跨日未做需标记 NOT RUN。

### ESP32 准备

已确认硬件：ESP32-S3-N16R8，Flash 16 MB、PSRAM 8 MB，MicroPython 1.19.1 厂商镜像；ST7789V2 240×320 2 英寸屏；SPI(2) 10 MHz 模式 0，RGB565。GPIO：SCL12、SDA11、RES14、DC9、CS10，GND 公共地，VCC/BLK 接 3V3。历史 CH343P COM6/115200，实际端口须重新枚举。原动画局部 240×64，历史约 20 FPS、最长间隔 51 ms（不代表新版本性能）。

经授权先备份现有板上文件、真实 /cultivation.txt、已有密钥与缓存（私下保存），记录备份校验及恢复方法。确认实际 REPL 可用后检查：

```python
import bluetooth
b = bluetooth.BLE()
b.active(True)
b.active(False)
```

厂商镜像可能未启用 BLE；失败则记录，不擅自换镜像。确认新文件与原文件不冲突后，经授权复制 fish_sync_core.py、fish_ble.py、fish_display_demo.py、ble_demo.py 到板上根目录（不复制 test_core.py），不改自动启动入口。首次配对经授权在私人串口执行：

```python
import fish_ble
fish_ble.provision()
```

生成的 64 个十六进制字符只由用户私下保存及输入小程序，不记录到 Git、公开日志或截图。已有密钥/快照时禁止删除重绑。启动：

```python
import ble_demo
ble_demo.run()
```

手机进入设备页搜索 LEVI，连接、输入密钥、同步。成功须验证应用层 ACK，不只是蓝牙连接。Ctrl+C 停止后确认 BLE 关闭。核对原驱动 MADCTL/反色/偏移后，可测试 ble_demo.run(display=True)；这是独立英文概念画面，不是原实测动画。

### 协议及验收

CF1：订阅 ACK → 读 16 字节 NONCE → 写 20 字节 BODY → 写 16 字节 AUTH → 验证 17 字节 ACK。每包不超过 20 字节；UUID、字段、HMAC 域及公开测试向量见联调指南。ACK 0=保存成功，1=重复快照（不重写），2=旧版本，3=版本内容冲突/跨档案，4=非法/倒退，5=保存失败，6=认证失败（错误密钥也可能表现为手机回执认证失败）。仅认证通过的 0/1 可报告成功。不得跳过鉴权来排障。日志脱敏，不输出真实密钥或私人任务。

首次手动认证后测试连接中完成任务自动同步；掉线时手机仍保存数据，设备保持最近状态；回连手动同步、重复重传无新增修为。用独立测试数据验证正常重启、双槽恢复与写失败。故障注入先在电脑端，真实断电故障测试必须备份并授权。新文件 /ble_fish.a、/ble_fish.b 与旧 /cultivation.txt 分离。

### 原固件融合

真实旧源码取回后，保留已实测 SPI 与渲染策略；主循环调用 FishPeripheral.poll()，读取 state()，仅 revision 改变时更新状态区，按境界和功法展示变化。BLE 模式禁用旧 BOOT 本地加修为/突破，避免双权威。保持 IRQ 短小，不在 IRQ 里写 Flash 或渲染。验证正常退出、自动启动（后续授权）、5 分钟短测及 24 小时长测；记录实际 FPS、最长帧间隔、内存、复位、发热，参考旧 20 FPS/51 ms，不把旧数据当成新测结果。

## 6. P2 云端验证及未完成限制

有真实 AppID、用户授权及测试云环境后，创建/核对 levi_profiles，禁用客户端直连读写、无开放 HTTP 触发器；部署 cultivation 云函数及实际兼容的依赖，配置 cloudEnv。测试同一微信账号跨手机、不同账号隔离、事务版本冲突/刷新、重复提交与服务端时间。不得信任客户端传入的 OPENID；未开通则标记 BLOCKED。

本地/云档案 ID 不同，禁止用其中一个覆盖已绑定另一个的设备。正式账户绑定、设备转移、密钥轮换、BLE 加密保密、日志分表、导入恢复、时区迁移和完整进化美术仍待后续。当前 HMAC 提供应用层认证和完整性，不提供传输保密性；不能称为已经完成安全审计的量产方案。云环境、微信真机编译、BLE 实机及原固件融合当前未验。

## 7. 验收矩阵与交付

| ID | 验收项 | 当前状态 |
| --- | --- | --- |
| C01 | 主机测试、语法及规则副本一致性 | PASS（5418d42 的 CI；Codex 需复测当前 SHA） |
| C02 | 新增 mock、边界与回归测试 | NOT RUN |
| C03 | 原 V0.1 实测固件与源码同步 | BLOCKED（尚未同步） |
| C04 | 微信工具编译、四页面和真实存储 | NOT RUN |
| C05 | 任务结算、逾期/配额/重复、功法、突破 | 规则 PASS；真机 NOT RUN |
| C06 | ESP32 BLE 导入、广播及服务 | NOT RUN |
| C07 | iOS/Android 读写/认证 ACK | NOT RUN |
| C08 | 手机任务→自动同步→屏幕变化 | NOT RUN |
| C09 | 断线、重传、错误密钥、旧版本及跨档案拒绝 | 纯逻辑部分 PASS；无线 NOT RUN |
| C10 | 双槽写入、复位、恢复及旧档保护 | 主机逻辑 PASS；实机 NOT RUN |
| C11 | 原动画集成、中文状态、BOOT 权威处理 | BLOCKED（原源码/实机） |
| C12 | 云身份、事务、权限、跨设备 | NOT RUN（需真实环境） |
| C13 | 5 分钟与 24 小时新版本稳定性 | NOT RUN |
| C14 | 棱镜与多人玩法 | DEFERRED |

每项记录：测试 ID、日期、代码 SHA、环境及版本、步骤、预期/实际结果、PASS/FAIL/BLOCKED/NOT RUN/DEFERRED、脱敏证据、修复提交、复测结果。建议新增 docs/codex-verification-results.md 并更新 docs/current-status.md；保留原 test-results.md 的历史，不覆盖历史证据。完成后提交联调分支并提供提交链接/差异、剩余阻塞、需要用户一次性配合的清单及回滚方法，不自动合并 main。

## 8. 可直接交给 Codex 的指令

请同步 `chatgpt/wechat-ble-mvp`，读取本交接文档，按 P0→P1→P2 完成自主验证与修复。优先找回并同步原已实测固件，先运行全部电脑端测试、补齐 mock/回归用例，再准备统一微信与 ESP32 联调。保留旧固件、真实修为及密钥；未经授权不执行设备写入、配对、云部署或主分支合并。记录真实证据与所有阻塞，最后汇总需要用户统一操作的事项。
