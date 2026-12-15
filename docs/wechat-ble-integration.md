# 微信小程序 + ESP32 BLE 联调指南

本文保留 2026-12-12 的首版联调方案及 CF1 协议。实测结果、现用固件和接线排查见 [联调记录](codex-verification-results.md)。当前小程序的换机恢复步骤见 [使用说明](../README.md#日常使用和换机)。

## 1. 安全和边界

- 当前主分支只有三份 Markdown，尚未获得之前通过实机测试的 firmware/main.py、cultivation.py、display_test.py、fish_animation_test.py 的实际源码。本分支提供独立接收和显示演示，不能冒充对旧固件的完整集成。
- 现有最近记录灵鱼 8 点属于 V0.1 测试规则；新小程序从凡鱼 0 点独立档案开始。无自动迁移，未经确认不清空旧档。开发调试建议新建测试档案，不拿真实存档做故障注入。
- 旧单机和新小程序不能同时作为修为写入权威。后续正式整合时在 BLE 模式下禁用 BOOT 的本地直接加修为和突破操作；BOOT 可留作设备操作入口。独立演示不动旧文件。
- 设备秘钥由物理串口首次显式初始化生成 32 字节随机数，保留在设备及用户手中，不提交 Git、不传云、不进入任务日志。手机页面只保留本次会话输入。不要截图或分享密钥。
- HMAC 与挑战提供应用层消息认证、完整性与抗重复使用旧认证包；不提供 BLE 负载保密性，也不是系统 BLE 安全配对/正式账户绑定。不传任务标题等私人信息，只传档案 ID 与灵鱼状态。未做第三方安全审查。临近未经认证的连接可能干扰服务；正式产品仍需评估加密、物理绑定窗口、速率限制、密钥轮换、设备移交及安全存储。
- 云模式和本地模式是独立档案，不能直接换模式后覆写已绑定设备。现有设备缓存以首次认证快照的 8 字节档案 ID 绑定；不同档案或旧版本被拒绝，重绑与迁移必须另行制定并备份。
- 云端 MVP 为一个用户一个文档，保守限制序列化数据 650 KB，前端本地同样保守设限；未实现长期日志分表、分页存储和自动恢复导入。本地可导出完整 JSON，云档可用同一微信账号读取；导出档案保留在私人设备。
- 本地固定时区偏移由初始化时设备提供，避免旅行自动重算历史；尚未支持夏令时、修改时区和自动校时恢复。时间回拨暂停新操作直到校准。云端以服务器时间作奖励结算，显示日期基于手机时间，手机时钟偏差时应校准。临时重大事项可创建当日一次性任务并确认，首版不核实真实性。

## 2. 后续微信联调

1. 导入 `wechat/` 至微信开发者工具。先使用本地模式；替换占位 AppID 为本人项目的真实 AppID（仅在本地私有配置或项目配置更新，不提交密钥）。进入四个页面检查 WXML/WXSS、创建任务和完成记录。
2. 测试一次性、每日、每周重复，时间临界与重复提交；首次突破要达到 8 点并再完成一次新的普通任务。高境界的快速验证在电脑端测试中构造状态，不在实机版提供可随意改真实修为的调试按钮。
3. 手机真机开启蓝牙，允许微信/小程序所需权限。系统不同可能需额外权限，按系统提示处理。连接成功不等于认证成功；输入设备密钥后手动同步并收到认证 ACK 才算通过。
4. 测试在连接持续时完成任务自动同步；测试离开 BLE 范围、关闭小程序后的离线保留，回来后手动连接同步。重试必须无重复增加。
5. 可选云模式：先配置自己的 AppID、已开通的云开发环境；创建集合 `levi_profiles`，设置仅管理端/云函数可读写（禁用客户端直连），部署 `wechat/cloudfunctions/cultivation/` 并安装其 package.json 指定的依赖，配置 `miniprogram/config.js` 的 cloudEnv。不要使用开放 HTTP 触发器，不信任用户传入的 OPENID。真机检查同一微信账号跨手机读取、不同账号隔离及并发版本冲突。未执行云部署。
6. 微信开发文档参考：https://developers.weixin.qq.com/miniprogram/dev/api/device/bluetooth-ble/wx.writeBLECharacteristicValue.html 与 https://docs.cloudbase.net/recipes/add-cloud-function-wechat-miniprogram 。微信官方 BLE 文档本轮未能直接获取完整内容，真机 API 权限/基础库兼容待验。

## 3. 后续 ESP32 联调

当前实测硬件：ESP32-S3-N16R8，MicroPython 1.19.1，2 英寸 ST7789V2 240×320，SPI(2) 10 MHz，GPIO SCL=12、SDA=11、RES=14、DC=9、CS=10，GND 公共地，VCC/BLK=3V3。只按已有实测接线操作，不更换接线。参考 https://docs.micropython.org/en/v1.19.1/library/bluetooth.html 。

1. 先备份板上 main.py、养成模块、显示驱动和真实 /cultivation.txt。保留原厂 Flash 镜像在本地；停止旧 main.py 进入 REPL，不擦除 Flash、不烧录镜像。
2. 通过 REPL 检查 `import bluetooth; b=bluetooth.BLE(); b.active(True); b.active(False)`。厂商自定义镜像可能没有编译 BLE；失败则记录，不能直接认定需更换固件或更换硬件。
3. 将 `firmware/ble_mvp/` 中的 fish_sync_core.py、fish_ble.py、fish_display_demo.py、ble_demo.py 复制至板上根目录（四个新文件，不覆盖同名既有文件）。不要复制 test_core.py 到板上。Windows 上可用现有串口工具或 mpremote；按实际 COM 口，不预设 COM6 仍存在。
4. 首次明确授权后在本地串口执行 `import fish_ble; fish_ble.provision()`。私下保存串口打印的 64 字符密钥；该方法拒绝覆写已有密钥或快照文件。如果密钥遗失需先备份，不能自动删除缓存重绑。
5. 执行 `import ble_demo; ble_demo.run()` 验证串口与 BLE；手机搜索 LEVI 服务后连接、输密钥、同步，应显示 realm、xp、rev。正常结束 Ctrl+C，检查 BLE 关闭；重新运行应恢复缓存。
6. 独立屏幕演示可在核对原显示驱动 MADCTL、反色、坐标偏移与实物方向后执行 `ble_demo.run(display=True)`。它使用实测引脚和时钟，初始化参数是待验默认值，不是已实测的原显示驱动。文字使用 framebuf 英文简化字形，鱼形为程序化概念效果；后续真实中文 UI/完整化龙美术与现行 20 FPS 渲染集成待源码同步。
7. 现行固件集成：取回真实源码，保持原 SPI/方向和动画调度。创建 FishPeripheral 实例；每帧调用 p.poll()，读取 p.state()，仅在 rev 变化时刷新修为与境界区域，依据 realm/practice/tier 改变鱼形。禁止在 IRQ 内写 Flash 或渲染；不每帧写存档；测量保存与 BLE 中断对动画的影响。未同步时显示明确待同步/最近缓存，不伪造新修为。最后才讨论自动启动和旧档迁移。
8. p.store 使用 /ble_fish.a 与 /ble_fish.b 两槽，认证校验后选较新合法版本，重复同步不写 Flash；一槽损坏可恢复另一槽，两槽无效或冲突时报错并保留文件。电脑端通过故障模拟不代表 ESP32 断电原子性，真实文件系统和意外断电必须另测。

## 4. BLE 协议 CF1

服务 UUID F17A0001-AB12-4E80-91C3-37DCE5291001；后缀相同，特征分别 F17A0002（NONCE，读，16 字节）、F17A0003（BODY，write with response，20 字节）、F17A0004（AUTH，write with response，16 字节）、F17A0005（ACK，notify，17 字节）。一次只处理一个手机连接，广播名 LEVI，广播含 128-bit 服务 UUID。

BODY（20 字节）：
- byte 0=1 协议版本，byte 1=3 长期规则版本；
- byte 2：低三位 realm 0–7，bits 3–4 phase=0 修炼/1 瓶颈/2 可突破/3 最高，bits 5–7 为零；
- byte 3：低三位 practice 0–4，bits 3–4 tier 0–3，bits 5–7 为零；
- bytes 4–7 revision（uint32 little-endian）；bytes 8–11 xp（uint32 little-endian）；bytes 12–19 profile id（8 原始字节，不全零）。
- 手机先订阅 ACK，再读 NONCE，顺序写 BODY 与 AUTH。AUTH = HMAC-SHA256(key, ASCII CF1-WRITE || nonce || BODY) 前 16 字节。设备每次处理 AUTH 消耗挑战，无论成功失败，断开后重发新挑战。
- ACK = 状态码一字节 || HMAC-SHA256(key, ASCII CF1-ACK || nonce || BODY || 状态码) 前 16 字节。手机认证 ACK 后才宣告成功。0 已持久化，1 相同版本及内容（无额外写），2 旧版本，3 档案或版本内容冲突，4 非法状态或倒退，5 持久化错误，6 认证失败。异常超时不视为成功，用户重连/重试新挑战。密钥不是固定测试向量里的公开 key。
- 传输完整快照，不发送 +1 / +3 命令；不传现实任务内容。缓存不保存任务历史，设备不能反向重建完整手机档案。固件不验证真实完成事件，云或本地应用负责规则。
- JS/Python 协议一致性使用 wechat/tests/wire-vector.json 中仅供测试的公开向量。所有包最多 20 字节，不依赖大 MTU。

## 5. 统一测试清单

| ID | 测试 | 本次状态 |
| --- | --- | --- |
| T01 | 19 个八境界/任务/配额/挑战规则测试（V8 内同源函数） | PASS（电脑端） |
| T02 | SHA256、RFC HMAC、状态编码、回执篡改等 7 项检查（V8） | PASS（电脑端） |
| T03 | Python 协议向量、错误密钥、回退、重复、重启、双槽故障等 11 项 | PASS（CPython，源与测试 blob 已核对） |
| T04 | 微信开发者工具编译、四页面交互和真实本地存储 | NOT RUN |
| T05 | iOS / Android 扫描连接、断开、真实读写/notify | NOT RUN |
| T06 | 真实 ESP32 MicroPython BLE 导入、广播、认证、ACK | NOT RUN |
| T07 | 同一状态重传、延迟 ACK、断线重试、不同档案拒绝 | NOT RUN（无线） |
| T08 | 手机任务提交→自动同步→屏幕修为/境界改变 | NOT RUN |
| T09 | 实机双槽保存及断电恢复、异常状态不破坏旧档 | NOT RUN |
| T10 | 云端真实部署、微信身份隔离、事务并发、权限配置 | NOT RUN |
| T11 | 现行固件真实源码接入、保持 20 FPS、5 分钟及 24 小时稳定性 | BLOCKED（源码/实机） |
| T12 | 50 mm 棱镜光学及最终外壳 | DEFERRED |
