'use strict';
const {drawScene, W, H, BURST_MS} = require('../../lib/art');
const {realms} = require('../../lib/engine');
const INTERVAL = 1000 / 24;

Component({
  properties:{scene:{type:Object, value:null}},
  data:{unavailable:false, realms},
  observers:{
    scene(scene) {
      const prior = this.current;
      this.current = scene && {...scene};
      if (!scene) {
        this.burst = null;
        this.stop();
        return;
      }
      // 只响应本次确认突破，图鉴、读档、云端刷新都不能触发。
      if (!this.mounted || this.hidden || !prior || !scene.id || prior.id !== scene.id || prior.preview || scene.preview) {
        this.burst = null;
      } else if (scene.realm !== prior.realm) {
        this.burst = scene.realm === prior.realm + 1 && scene.burstId > prior.burstId
          ? {from:prior, start:Date.now()} : null;
      }
      if (!prior) this.start();
    }
  },
  lifetimes:{
    ready() {
      this.mounted = true;
      this.current = this.data.scene && {...this.data.scene};
      this.started = Date.now();
      this.start();
    },
    detached() {
      this.mounted = false;
      this.stop();
    }
  },
  pageLifetimes:{
    show() {
      this.hidden = false;
      if (!this.loop) this.start();
    },
    hide() {
      this.hidden = true;
      this.burst = null;
      this.stop();
    },
    resize() { this.start(); }
  },
  methods:{
    stop() {
      const loop = this.loop;
      this.loop = null;
      if (loop && loop.frame != null) loop.node.cancelAnimationFrame(loop.frame);
    },
    fallback() {
      this.stop();
      if (!this.data.unavailable) this.setData({unavailable:true});
    },
    start() {
      if (!this.mounted || this.hidden || !this.current) return;
      this.stop();
      // 每次查询持有自己的循环，旧页面和旧尺寸的迟到回调直接丢弃。
      const loop = this.loop = {};
      try {
        this.createSelectorQuery().select('#spirit').fields({node:true,size:true}).exec(rows => {
          if (this.loop !== loop) return;
          try {
            const {node, width, height} = rows[0];
            if (!node || !(width > 0 && height > 0)) return this.fallback();
            const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
            const ratio = info.pixelRatio || 1;
            node.width = Math.round(width * ratio);
            node.height = Math.round(height * ratio);
            loop.node = node;
            loop.ctx = node.getContext('2d');
            loop.ctx.scale(node.width / W, node.height / H);
            if (this.data.unavailable) this.setData({unavailable:false});
            this.animate(loop);
          } catch (error) { this.fallback(); }
        });
      } catch (error) { this.fallback(); }
    },
    animate(loop) {
      let next = Date.now();
      const tick = () => {
        if (this.loop !== loop) return;
        loop.frame = null;
        try {
          const now = Date.now();
          if (now >= next || next - now > INTERVAL) {
            // 保留小数帧间隔，慢帧之后不追帧。
            next = now < next ? now + INTERVAL : Math.max(next + INTERVAL, now + INTERVAL / 2);
            const progress = this.burst ? (now - this.burst.start) / BURST_MS : -1;
            if (progress < 0 || progress >= 1) this.burst = null;
            const scene = this.burst && progress < 0.35 ? this.burst.from : this.current;
            loop.ctx.save();
            drawScene(loop.ctx, scene, Math.max(0, now - this.started) / 1000, this.burst ? progress : -1);
            loop.ctx.restore();
          }
          loop.frame = loop.node.requestAnimationFrame(tick);
        } catch (error) { this.fallback(); }
      };
      tick();
    }
  }
});
