'use strict';
const E=require('../../lib/engine');

const shopData={shop:false,treasury:null,worn:null,offer:null,nameDraft:''};
const shopMethods={
  shopView(){
    const treasury=E.treasury(this.state);
    const worn=treasury.items.find(item=>item.equipped)||null;
    const offer=this.data.shop?treasury.items.find(item=>item.id===this.tryId)||worn:null;
    const view={treasury,worn,offer};
    // 其他设备改名后，只刷新尚未编辑的输入框。
    if(this.data.shop&&this.data.nameDraft===this.data.treasury.name)view.nameDraft=treasury.name;
    return view;
  },
  editName(e){
    if(this.data.shop&&!this.data.working)this.setData({nameDraft:e.detail.value});
  },
  saveName(){
    if(!this.data.shop||this.purchase)return;
    const name=this.data.nameDraft.trim();
    if(name&&name===this.data.treasury.name)return this.setData({nameDraft:name});
    return this.action({type:'rename',name});
  },
  previewRelic(e){
    if(!this.data.shop||this.data.working)return;
    const id=Number(e.currentTarget.dataset.id);
    const offer=this.data.treasury.items.find(item=>item.id===id);
    if(!offer)return;
    this.purchase=null;
    this.tryId=id;
    this.setData({offer,scene:this.makeScene(this.data.summary,null,this.data.place,this.data.pet,offer)});
  },
  endTrial(){
    if(!this.data.shop||this.data.working)return;
    this.tryId=this.purchase=null;
    this.setData({offer:this.data.worn,scene:this.makeScene(this.data.summary,null)});
  },
  async useRelic(e){
    const {shop,offer,treasury,working,loading}=this.data;
    const id=Number(e.currentTarget.dataset.id);
    // 只执行按钮当时显示的动作，连点购买不能在成功后变成卸下。
    if(!shop||!offer||working||loading||this.purchase||id!==(offer.equipped?0:offer.id))return;
    if(!offer.owned){
      if(offer.cost>treasury.stones)return;
      const before=this.state,request=this.purchase={};
      try{
        const result=await new Promise((resolve,reject)=>wx.showModal({
          title:'购买'+offer.name+'？',confirmText:'购买佩戴',
          content:'花费 '+offer.cost+' 灵石，购买后剩余 '+(treasury.stones-offer.cost)+' 灵石。以后可免费换戴。',
          success:resolve,fail:reject
        }));
        if(!result.confirm||!this.alive||!this.visible||this.purchase!==request||this.state!==before)return;
      }catch(e){
        if(this.alive&&this.purchase===request)wx.showToast({title:'未能确认，灵石未扣除',icon:'none'});
        return;
      }finally{
        if(this.purchase===request)this.purchase=null;
      }
    }
    return this.action({type:'equip',id});
  }
};
module.exports={shopData,shopMethods};
