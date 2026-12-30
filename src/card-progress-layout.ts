import { cardFitsLimits } from "./card-limits.js";
import type { CardCaps, CardProgressState, CardStep } from "./card-render.js";

export function actionLabel(name: string): string {
 const n=String(name).replace(/^openclaw_*:/,"").replace(/^openclaw_*/,"");
 if(/^(gateway_exec|exec|exec_command)$/.test(n))return "运行命令";
 return new Map(Object.entries({read:"读取文件",skills_read:"读取工具说明",sessions_search:"搜索会话",gateway_process:"等待命令完成",write_stdin:"等待命令完成",web_search:"搜索网页",web_fetch:"读取网页",octo_management:"管理 Octo",apply_patch:"修改文件",message:"处理消息",memory_search:"检索记忆",gateway:"管理网关"})).get(n)??"调用工具";
}
export function layoutFrame(data: {title: string; statusLabel: string; state: string; statusTone: string}, caps: CardCaps, state: CardProgressState, started: number) {
 const txt=(text: string, extra: Record<string, unknown>={})=>({type:"TextBlock",text,wrap:true,...extra});
 const col=(width: string, items: Record<string, unknown>[])=>({type:"Column",width,items});
 const fmt=(v: number | undefined)=>v === undefined || !Number.isFinite(v)?"—":v<1000?Math.round(v)+"ms":v<60000?(v/1000).toFixed(1)+"s":Math.floor(v/60000)+"m "+Math.floor(v/1000%60)+"s";
 const tools=state.steps.filter(s=>s.tool!=="__thinking__"&&s.tool!=="__subagent_wait__");
 const sum=(xs: CardStep[])=>xs.length&&xs.every(x=>Number.isFinite(x.durationMs))?xs.reduce((v,x)=>v+(x.durationMs ?? 0),0):undefined;
 const terminal=["completed","stopped","error"].includes(data.state);
 const groups: {label: string; tool: string; status: CardStep["status"]; list: CardStep[]}[]=[];
 for(const s of tools){
  const label=s.uiLabel??actionLabel(s.tool), prev=groups.at(-1);
  if(s.status==="done"&&prev?.status==="done"&&prev.label===label&&prev.tool===s.tool&&!s.resultSummary&&prev.list.every(x=>!x.resultSummary))prev.list.push(s);
  else groups.push({label,tool:s.tool,status:s.status,list:[s]});
 }
 const elapsedMs=state.elapsedMs??Date.now()-started;
 const doneCount=tools.filter(x=>x.status==="done").length;
 const summaryText=tools.length?((terminal?tools.length+" 个步骤":"已完成 "+doneCount+"/"+tools.length+" 个步骤")+" · "+fmt(elapsedMs)):(terminal?"0 个步骤 · "+fmt(elapsedMs):"正在准备");
 const resultLabel=(s: CardStep)=>{const raw=typeof s.resultSummary==="string"?s.resultSummary.trim():"";if(!raw||/^(completed?|done|success|succeeded|exit 0)$/i.test(raw))return "已完成";return raw;};
 const rowSpecs=groups.slice(-20).map(({label,status,list})=>{
  const unconfirmed=status==="running"&&terminal;
  const live=status==="running",err=status==="error";
  let title=label, detail="";
  if(list.length>1){
   const parts=[];
   const dsum=sum(list); if(dsum!==undefined)parts.push("总计 "+fmt(dsum));
   const latest=list[list.length-1]?.summary;
   if(latest)parts.push("最近："+latest);
   title=label+" × "+list.length;
   detail=parts.join(" · ")||"已完成";
  } else {
   const s=list[0];
   const parts=[];
   if(s.summary)parts.push(s.summary);
   if(unconfirmed)parts.push("状态未确认");
   else if(live)parts.push("进行中");
   else if(err)parts.push("失败");
   else parts.push(resultLabel(s));
   if(!live){const dsum=sum(list);if(dsum!==undefined)parts.push(fmt(dsum));}
   detail=parts.join(" · ");
  }
  const glyph=live?"◉":(err||unconfirmed)?"○":"●";
  const tone=unconfirmed?"Warning":live?"Accent":err?"Attention":"Good";
  return {label:title,detail,glyph,tone};
 });

 const rows: Record<string, unknown>[]=rowSpecs.map((r,i,all)=>{
  const items: Record<string, unknown>[]=caps.elements?.has("RichTextBlock")?[{type:"RichTextBlock",inlines:[{type:"TextRun",text:r.label,weight:"Bolder"},{type:"TextRun",text:"  "+r.detail,isSubtle:true,fontType:"Monospace",size:"Small"}]}]:[txt(r.label,{weight:"Bolder"}),txt(r.detail,{isSubtle:true,spacing:"None",size:"Small"})];
  if(i<all.length-1)items.push(txt("\u00a0",{size:"Small",spacing:"None"}));
  return {type:"ColumnSet",spacing:"None",columns:[col("auto",[txt(r.glyph,{color:r.tone})]),{...col("stretch",items),separator:true}]};
 });
 if(!rows.length)rows.push(txt(data.statusLabel));
 const plainText=()=>[([data.title,data.statusLabel,summaryText].filter(Boolean).join(" · ")),...rowSpecs.slice(rowSpecs.length - rows.length).map(r=>r.glyph+" "+r.label+(r.detail?" · "+r.detail:""))].join("\n");
 const expanded = !(terminal && rows.length);
 const summary={type:"Container",id:"collapsed_steps",isVisible:!expanded,items:rows.slice(-1)};
 const toggles=["收起执行详情","展开执行详情"].map((title,i)=>{
   const opening=i===1;
   return {type:"ActionSet",id:"toggle"+i,isVisible:opening?!expanded:expanded,horizontalAlignment:"Right",
    actions:[{type:"Action.ToggleVisibility",title,targetElements:[
      {elementId:"timeline_detail",isVisible:opening},{elementId:"collapsed_steps",isVisible:!opening},
      {elementId:"toggle0",isVisible:opening},{elementId:"toggle1",isVisible:!opening}]}]};
 });
 const card={type:"AdaptiveCard",version:"1.5",body:[
 {type:"Container",style:data.state==="completed"?"good":"emphasis",items:[{type:"ColumnSet",columns:[col("stretch",[txt("处理进度",{size:"Large",weight:"Bolder"}),txt(summaryText,{isSubtle:true,fontType:"Monospace",size:"Small",spacing:"Small"})]),col("auto",[txt(data.statusLabel,{color:data.statusTone,weight:"Bolder"})])]}]},
 {type:"Container",id:"timeline_detail",isVisible:expanded,items:rows},summary,...toggles]};
 while(rows.length>1&&!cardFitsLimits(card,plainText(),caps))rows.shift();
 if(!cardFitsLimits(card,plainText(),caps))throw Error("display card exceeds negotiated limits");
 return {card,plain:plainText(),profile:"octo/v1" as const};
}
