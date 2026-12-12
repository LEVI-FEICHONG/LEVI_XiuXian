const config=require('./config');
App({onLaunch(){if(config.cloudEnv){if(!wx.cloud)throw Error('当前基础库不支持云开发');wx.cloud.init({env:config.cloudEnv,traceUser:false});}}});
