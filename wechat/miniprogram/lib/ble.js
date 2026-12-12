'use strict';
const W=require('./wire');
const call=(name,args={})=>new Promise((resolve,reject)=>{
  if(typeof wx[name]!=='function'){reject(Error(name+' 不可用'));return;}
  const timeout=setTimeout(()=>reject(Error(name+' 超时，请重连')),15000);
  const finish=(fn,v)=>{clearTimeout(timeout);fn(v);};
  try{wx[name]({...args,success:v=>finish(resolve,v),fail:e=>finish(reject,Error(e.errMsg||name+' 失败'))});}catch(e){finish(reject,e);}
});
const norm=s=>String(s||'').toUpperCase();
class FishBLE {
  constructor(onChange){
    this.change=onChange||(()=>{});this.devices=[];this.conn=null;this.pending=null;this.scanning=false;this.busy=false;this.open=false;this.scanText='';
    this.found=e=>{for(const d of e.devices||[]){if(!d.deviceId)continue;const i=this.devices.findIndex(x=>x.deviceId===d.deviceId);const row={deviceId:d.deviceId,name:d.localName||d.name||'LEVI',rssi:d.RSSI};if(i<0)this.devices.push(row);else this.devices[i]=row;}this.emit();};
    this.changed = event => {
      const pending = this.pending;
      const conn = this.conn;
      if (!pending || !conn || event.deviceId !== conn.deviceId ||
          norm(event.serviceId) !== norm(conn.serviceId) ||
          norm(event.characteristicId) !== pending.uuid) return;
      let result;
      try {
        result = pending.decode(new Uint8Array(event.value));
      } catch (error) {
        // A delayed response from a previous attempt cannot authenticate this one.
        pending.invalidResponse = error;
        return;
      }
      clearTimeout(pending.timer);
      this.pending = null;
      pending.resolve(result);
    };
    this.link=e=>{if(this.conn&&e.deviceId===this.conn.deviceId&&!e.connected){this.conn=null;this.cancel('蓝牙已断开');this.emit();}};
    this.adapter=e=>{if(!e.available){this.conn=null;this.scanning=false;clearTimeout(this.scanTimer);this.scanText='手机蓝牙不可用，请开启蓝牙后再搜索';this.cancel('蓝牙不可用');this.emit();}};
    wx.onBluetoothDeviceFound(this.found);wx.onBLECharacteristicValueChange(this.changed);wx.onBLEConnectionStateChange(this.link);wx.onBluetoothAdapterStateChange(this.adapter);
  }
  emit(){this.change({devices:this.devices.slice(),connected:!!this.conn,deviceName:this.conn?this.conn.name:'',scanning:this.scanning,scanText:this.scanText,busy:this.busy});}
  async scan() {
    if (this.busy) throw Error('蓝牙操作进行中');
    this.busy = true;
    try {
      await this.stopScan();
      this.devices = [];
      this.scanText = '正在搜索 LEVI…';
      this.emit();
      await call('openBluetoothAdapter');
      this.open = true;
      await call('startBluetoothDevicesDiscovery', {
        services: [W.SERVICE],
        allowDuplicatesKey: true,
        interval: 500
      });
      this.scanning = true;
      this.scanTimer = setTimeout(() => this.stopScan().catch(() => {}), 15000);
    } catch (error) {
      this.scanText = error.message;
      throw error;
    } finally {
      this.busy = false;
      this.emit();
    }
  }

  async stopScan() {
    clearTimeout(this.scanTimer);
    if (!this.scanning) return;
    this.scanning = false;
    try {
      await call('stopBluetoothDevicesDiscovery');
      this.scanText = this.devices.length
        ? '搜索完成，可以选择设备连接'
        : '未找到 LEVI，请确认 ESP32 已启动蓝牙模式';
    } catch (error) {
      this.scanText = error.message;
      throw error;
    } finally {
      this.emit();
    }
  }
  async connect(deviceId){if(this.busy)throw Error('蓝牙操作进行中');this.busy=true;this.emit();let opened=false;try{await this.stopScan();await this.disconnect();await call('createBLEConnection',{deviceId,timeout:10000});opened=true;const services=await call('getBLEDeviceServices',{deviceId});const service=services.services.find(x=>norm(x.uuid)===W.SERVICE);if(!service)throw Error('未找到灵鱼服务');const serviceId=service.uuid;const c=await call('getBLEDeviceCharacteristics',{deviceId,serviceId});const chars={};for(const x of c.characteristics)chars[norm(x.uuid)]=x;for(const uuid of [W.NONCE,W.BODY,W.AUTH,W.ACK])if(!chars[uuid])throw Error('设备协议不完整');if(!chars[W.NONCE].properties.read||!chars[W.BODY].properties.write||!chars[W.AUTH].properties.write||!chars[W.ACK].properties.notify)throw Error('设备特征权限不匹配');this.conn={deviceId,serviceId,chars,name:(this.devices.find(x=>x.deviceId===deviceId)||{}).name||'LEVI'};await call('notifyBLECharacteristicValueChange',{...this.args(W.ACK),state:true});await new Promise(r=>setTimeout(r,150));}catch(e){this.conn=null;if(opened)await call('closeBLEConnection',{deviceId}).catch(()=>{});throw e;}finally{this.busy=false;this.emit();}}
  args(uuid){const c=this.conn;if(!c)throw Error('请先连接灵鱼');return {deviceId:c.deviceId,serviceId:c.serviceId,characteristicId:c.chars[uuid].uuid};}
  wait(uuid, decode = value => value) {
    if (this.pending) throw Error('蓝牙请求未结束');
    let resolve, reject;
    const promise = new Promise((ok, no) => { resolve = ok; reject = no; });
    promise.catch(() => {});
    const pending = {uuid, decode, resolve, reject};
    pending.timer = setTimeout(() => {
      if (this.pending === pending) {
        this.pending = null;
        reject(pending.invalidResponse || Error('设备响应超时，请重试'));
      }
    }, 7000);
    this.pending = pending;
    return promise;
  }
  cancel(msg){if(this.pending){const p=this.pending;this.pending=null;clearTimeout(p.timer);p.reject(Error(msg));}}
  async write(uuid,value){await call('writeBLECharacteristicValue',{...this.args(uuid),value:value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength)});}
  async sync(summary, secret) {
    if (this.busy) throw Error('蓝牙操作进行中');
    if (!this.conn) throw Error('请先连接灵鱼');
    this.busy = true;
    this.emit();
    try {
      const key = W.keyFromHex(secret);
      const body = W.pack(summary);
      const nonceReply = this.wait(W.NONCE);
      await call('readBLECharacteristicValue', this.args(W.NONCE));
      const nonce = await nonceReply;
      if (nonce.length !== 16) throw Error('挑战数据无效');
      await this.write(W.BODY, body);
      const ack = this.wait(W.ACK, value => W.verifyAck(key, nonce, body, value));
      await this.write(W.AUTH, W.tag(key, nonce, body));
      const status = await ack;
      if (status > 1) {
        const messages = {
          2:'设备已有较新状态，禁止回退',
          3:'相同版本内容冲突或档案不匹配',
          4:'状态格式或境界校验失败',
          5:'设备保存失败',
          6:'设备认证失败'
        };
        throw Error(messages[status] || '设备拒绝同步');
      }
      return {status, rev:summary.rev};
    } finally {
      this.cancel('请求结束');
      this.busy = false;
      this.emit();
    }
  }
  async disconnect(){const c=this.conn;this.conn=null;this.cancel('连接关闭');if(c)await call('closeBLEConnection',{deviceId:c.deviceId}).catch(()=>{});this.emit();}
  async dispose(){await this.stopScan().catch(()=>{});await this.disconnect();for(const [n,f] of [['offBluetoothDeviceFound',this.found],['offBLECharacteristicValueChange',this.changed],['offBLEConnectionStateChange',this.link],['offBluetoothAdapterStateChange',this.adapter]])if(typeof wx[n]==='function')wx[n](f);if(this.open)await call('closeBluetoothAdapter').catch(()=>{});}
}
module.exports={FishBLE};
