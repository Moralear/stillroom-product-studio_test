import { call, fail, sameOrigin, visitor, uuid } from '../lib/dify.js';
const limit = 3_000_000;
const formats = new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp']]);
export async function POST(req) {
  if (!sameOrigin(req)) return fail('请求来源无效。', 403);
  const mime = req.headers.get('content-type')?.split(';')[0];
  if (!formats.has(mime)) return fail('请选择 JPG、PNG 或 WebP 图片。', 415);
  if (Number(req.headers.get('content-length')) > limit) return fail('图片需要小于 3 MB。',413);
  try {
    const user = visitor(req);
    const blob = await req.blob();
    if (!blob.size || blob.size > limit) return fail('图片为空或超过 3 MB。',413);
    const form = new FormData();
    form.append('file', blob, 'product.' + formats.get(mime));
    form.append('user',user.id);
    const output = await (await call('/files/upload', { method:'POST',body:form,signal:req.signal })).json();
    if (!uuid.test(output.id)) throw new Error('Dify 未返回有效的文件编号。');
    return Response.json({ id:output.id },{ headers:{ 'Cache-Control':'no-store', ...(user.cookie ? {'Set-Cookie':user.cookie} : {}) } });
  } catch (error) {
    return fail(error.message,502);
  }
}
