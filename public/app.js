import {prepare,fitPhoto} from './photos.js';
const $ = id => document.getElementById(id);
const choose=$('choose'), fileInput=$('file'), composer=$('composer'), note=$('note'), notice=$('notice');
const originalUpload=choose.innerHTML;
const styles=[
  {scene:'纯商品展示场景',prompt:'极简棚拍，使用干净的单色背景和几何展台，以柔和侧光突出商品材质。'},
  {scene:'纯商品展示场景',prompt:'自然光影，把商品融入温暖的日常空间，使用窗边光和自然的投影。'},
  {scene:'人机交互场景',prompt:'人物互动，展示真实的手部使用动作，让商品保持清晰可见。'}
];
let attachment=null, busy=false, preparing=false, version=0, lastContext='', conversation='';
function element(tag,cls,text) {
  const node=document.createElement(tag);
  if (cls) node.className=cls;
  if (text !== undefined) node.textContent=text;
  return node;
}
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('aria-hidden','true');
  const use=document.createElementNS(svg.namespaceURI,'use');
  use.setAttribute('href','/icons.svg#'+name);svg.append(use);
  return svg;
}
function lock() {
  for (const control of [choose,$('remove'),note,$('scene'),$('ratio'),$('count'),...document.querySelectorAll('.sample')]) control.disabled=busy;
  $('generate').disabled=busy || preparing;
  $('generate').lastElementChild.textContent=busy?'生成中':'生成';
}
function clearFile() {
  version++; preparing=false;
  if (attachment) URL.revokeObjectURL(attachment.url);
  attachment=null;fileInput.value='';choose.innerHTML=originalUpload;choose.title='';$('remove').hidden=true;notice.textContent='';lock();
}
async function selectFile(file) {
  if (!file || busy) return;
  clearFile();
  const ticket=version;
  preparing=true;lock();notice.textContent='正在浏览器中处理商品照…';
  try {
    const blob=await prepare(file);
    if (ticket!==version) return;
    attachment={blob,name:file.name,url:URL.createObjectURL(blob),id:null};
    const image=element('img');image.src=attachment.url;image.alt='已选商品图';
    choose.replaceChildren(image);choose.title='更换 '+file.name;$('remove').hidden=false;
    const size=blob.size<1e6 ? Math.max(1,Math.round(blob.size/1000))+' KB' : (blob.size/1e6).toFixed(2)+' MB';
    notice.textContent=file.name+' · '+size+' · 已就绪';
  } catch (e) { if(ticket===version) notice.textContent=e.message; }
  finally { if(ticket===version) {preparing=false;lock();} }
}
choose.onclick=()=>fileInput.click();
fileInput.onchange=()=>selectFile(fileInput.files[0]);
$('remove').onclick=clearFile;
for(const type of ['dragover','drop']) composer.addEventListener(type,e=>{
  e.preventDefault();composer.classList.toggle('drag',type==='dragover' && !busy);
  if(type==='drop') selectFile(e.dataTransfer.files[0]);
});
composer.ondragleave=()=>composer.classList.remove('drag');
const samples=[...document.querySelectorAll('.sample')];
function resetStyles(){samples.forEach(s=>s.setAttribute('aria-pressed','false'));}
resetStyles();
samples.forEach((button,i)=>button.onclick=()=>{
  resetStyles();button.setAttribute('aria-pressed','true');
  note.value=styles[i].prompt;$('scene').value=styles[i].scene;sizeScene();note.focus();
});
function sizeScene(){$('scene').style.width=$('scene').selectedIndex ? 'calc(7em + 36px)' : '';}
$('scene').onchange=()=>{resetStyles();sizeScene();};
note.oninput=resetStyles;
$('guide').onclick=()=>$('help-dialog').showModal();
$('close-help').onclick=()=>$('help-dialog').close();
$('help-dialog').onclick=e=>{if(e.target===$('help-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}};
note.onkeydown=e=>{if(e.key==='Enter' && (e.ctrlKey||e.metaKey) && !e.isComposing){e.preventDefault();composer.requestSubmit();}};
function newTurn(options) {
  const turn=element('article','turn'), user=element('div','user'), photo=element('img');
  photo.src=URL.createObjectURL(attachment.blob);photo.alt=attachment.name;
  const content=element('div');content.append(element('p','',options.note || '生成商品场景图'),element('div','metadata',[options.ratio,options.scene,options.count+' 张'].join(' · ')));
  user.append(photo,content);
  const assistant=element('div','assistant'), label=element('div','agent-label'), mark=element('img');mark.src='/mark.svg';mark.alt='';
  label.append(mark,'Stillroom');const status=element('div','status');status.setAttribute('role','status');
  const spin=element('span','spinner'), step=element('span','','正在上传商品照'),clock=element('time','','0:00');
  status.append(spin,step,clock);assistant.append(label,status);turn.append(user,assistant);$('thread').append(turn);document.body.classList.add('chat');
  turn.scrollIntoView({block:'start',behavior:'smooth'});
  return {assistant,status,step,spin,clock};
}
async function checked(response) {
  if (!response.ok) throw new Error((await response.json().catch(()=>({}))).error || '请求失败，请稍后重试。');
  return response;
}
async function showGallery(ui,result,options) {
  const gallery=element('div','gallery');ui.assistant.append(gallery);
  if(!result.images.length) {
    ui.step.textContent='本次未收到生成图片';
    ui.assistant.append(element('p','reply',result.reply || '请检查 Dify 工作流的出图节点后重试。'));return;
  }
  let failed=0;
  for (const [i,item] of result.images.entries()) {
    const card=element('figure','result'), img=element('img'),caption=element('figcaption');
    img.alt='生成的商品场景图 '+(i+1);img.decoding='async';
    const name=element('span','','场景图 '+(i+1)), download=element('a');
    download.append(icon('download'),'下载');card.append(img,caption);caption.append(name,download);gallery.append(card);
    try {
      const media=await checked(await fetch(item.src));
      const output=await fitPhoto(await media.blob(),options.ratio);
      img.src=output.url;download.href=output.url;
      const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'}[output.blob.type] || 'jpg';
      download.download='Stillroom-'+options.ratio.replace(':','x')+'-'+(i+1)+'.'+ext;
      if(output.adjusted) img.title='已保留完整画面并适配 '+options.ratio;
    } catch {
      failed++;img.src=item.src;download.href=item.download;download.target='_blank';download.rel='noopener';download.textContent='打开原图';
    }
  }
  ui.step.textContent='已生成 '+result.images.length+' 张'+(result.images.length!==options.count?'（请求 '+options.count+' 张）':'')+' · '+options.ratio;
  if(failed) ui.assistant.append(element('p','reply','部分图片暂时无法下载处理，可打开原图重试。'));
}
async function* lines(body) {
  let buffer='';
  const reader=body.getReader(), decoder=new TextDecoder();
  try {
    while(true){
      const {done,value}=await reader.read();
      buffer+=done?decoder.decode():decoder.decode(value,{stream:true});
      const parts=buffer.split('\n');buffer=parts.pop();
      for(const line of parts) if(line.trim()) yield JSON.parse(line);
      if(done) break;
    }
    if(buffer.trim()) yield JSON.parse(buffer);
  } finally {reader.releaseLock();}
}
composer.onsubmit=async e=>{
  e.preventDefault();if(busy||preparing)return;
  if(!attachment){notice.textContent='请先上传一张商品照。';choose.focus();return;}
  busy=true;lock();notice.textContent='';
  const options={ratio:$('ratio').value,scene:$('scene').value,count:Number($('count').value),note:note.value.trim()};
  const ui=newTurn(options), start=Date.now();
  const timer=setInterval(()=>{const t=Math.floor((Date.now()-start)/1000);ui.clock.textContent=Math.floor(t/60)+':'+String(t%60).padStart(2,'0');},1000);
  try {
    if(!attachment.id) {
      const res=await checked(await fetch('/api/upload',{method:'POST',headers:{'Content-Type':attachment.blob.type},body:attachment.blob}));
      attachment.id=(await res.json()).id;
    }
    ui.step.textContent='正在连接商品图 Agent';
    const config=JSON.stringify([attachment.id,options.ratio,options.scene,options.count]);
    const res=await checked(await fetch('/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...options,fileId:attachment.id,conversation:config===lastContext?conversation:''})}));
    let completed=false;
    for await(const event of lines(res.body)){
      if(event.type==='step')ui.step.textContent=event.label;
      if(event.type==='error')throw new Error(event.message);
      if(event.type==='result'){
        conversation=event.conversation;lastContext=config;ui.step.textContent='正在整理图片';
        await showGallery(ui,event,options);completed=true;
      }
    }
    if(!completed)throw new Error('生成连接中断，请查看 Dify 运行记录。');
    ui.spin.replaceWith(icon('check'));note.value='';resetStyles();
  } catch(error) {
    ui.spin.remove();ui.step.textContent=error.message==='Failed to fetch'?'网络连接中断，请检查连接后重试。':error.message;
    ui.status.classList.add('error');
  } finally {
    clearInterval(timer);busy=false;lock();
    $('note').placeholder='继续描述想调整的地方，或更换商品照…';
  }
};
