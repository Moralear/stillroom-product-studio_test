import { call, events, fail, ratios, sameOrigin, scenes, uuid, visitor } from '../lib/dify.js';
import { allowedHost, imageUrls, presentImage } from '../lib/images.js';

export async function POST(req) {
  if (!sameOrigin(req)) return fail('请求来源无效。',403);
  const input = await req.json().catch(() => null);
  if (!input || !uuid.test(input.fileId) || !ratios.includes(input.ratio) || !scenes.includes(input.scene) ||
      !Number.isInteger(input.count) || input.count < 1 || input.count > 4 || typeof input.note !== 'string' ||
      input.note.length > 2000 || (input.conversation && !uuid.test(input.conversation))) return fail('请检查商品图和生成参数。');
  const user = visitor(req);
  if (user.cookie) return fail('上传会话已过期，请重新选择商品图。',401);
  const abort = new AbortController();
  const signal = AbortSignal.any([req.signal,abort.signal,AbortSignal.timeout(285_000)]);
  let response;
  try {
    response = await call('/chat-messages',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({
      user:user.id, inputs:{ product_image:{type:'image',transfer_method:'local_file',upload_file_id:input.fileId},ratio:input.ratio,scene:input.scene,count:input.count },
      query:'请根据上传的商品图生成 ' + input.count + ' 张 ' + input.ratio + ' 的商品场景图。场景类型：' + input.scene + '。' + input.note,
      response_mode:'streaming',auto_generate_name:false,...(input.conversation ? {conversation_id:input.conversation} : {})
    })});
  } catch (error) { return fail(error.message,502); }
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (type,data={}) => controller.enqueue(encoder.encode(JSON.stringify({type,...data})+'\n'));
      let answer = '', conversation = '', finished = false, messageEnd = false, workflowStarted = false;
      const files = new Set(), nodeFiles = new Set();
      const collect = (data,set=files) => imageUrls(data,input.fileId).forEach(url => set.add(url));
      const heartbeat = setInterval(() => { if (!signal.aborted) send('ping'); },10000);
      try {
        send('step',{label:'已连接商品图 Agent'});
        for await (const event of events(response.body)) {
          const data = event.data || {};
          if (event.conversation_id) conversation = event.conversation_id;
          switch (event.event) {
            case 'workflow_started': workflowStarted = true; send('step',{label:'已启动生成流程'}); break;
            case 'node_started': send('step',{label:'正在执行 · ' + (data.title || '工作流节点')}); break;
            case 'node_finished':
              if (data.status === 'failed') send('step',{label:'节点执行失败 · ' + (data.title || '工作流节点')});
              if (['tool','http-request','answer'].includes(data.node_type)) collect(data.outputs,nodeFiles);
              break;
            case 'message': case 'agent_message': answer += event.answer || ''; break;
            case 'message_replace': answer = event.answer || ''; break;
            case 'message_file': collect(event); break;
            case 'message_end': messageEnd = true; collect(event.files); break;
            case 'workflow_finished':
              if (data.status && data.status !== 'succeeded') throw new Error('Dify 工作流未成功完成，请检查应用运行日志后重试。');
              finished = true; collect(data.outputs); break;
            case 'error': throw new Error('Dify 生成失败，请检查应用运行日志后重试。');
          }
        }
        if (!finished && (workflowStarted || !messageEnd)) throw new Error('生成连接提前结束，请在 Dify 运行记录中确认结果。');
        collect(answer);
        const distinct = new Map();
        for (const address of files.size ? files : nodeFiles) {
          const url = new URL(address);
          const key = allowedHost(url.hostname) && url.pathname.startsWith('/files/') ? url.origin + url.pathname : address;
          distinct.set(key, address);
        }
        const images = [...distinct.values()].slice(0,input.count).map(url => presentImage(url,user.id));
        const visible = answer.replace(/<think\b[^>]*>[\s\S]*?(?:<\/think>|$)/gi,'').replace(/<!--[\s\S]*?-->/g,'');
        const reply = images.length ? '' : visible.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/https?:\/\/\S+/g,'').trim().slice(0,1500);
        send('result',{images,conversation,reply});
      } catch (error) {
        if (!abort.signal.aborted) send('error',{message:signal.aborted ? '等待生成超时，请检查 Dify 运行记录。' : error.message});
      } finally {
        clearInterval(heartbeat);
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() { abort.abort(); }
  });
  return new Response(stream,{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'}});
}
