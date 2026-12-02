import { valid, visitor, fail } from '../lib/dify.js';
import { allowedHost, normalizeImage } from '../lib/images.js';
export async function GET(req) {
  const params = new URL(req.url).searchParams;
  const url = normalizeImage(params.get('url'));
  if (!url || !allowedHost(new URL(url).hostname) || !valid('image:' + visitor(req).id + ':' + url, params.get('sig'))) return fail('图片链接无效。',403);
  try {
    let target = url;
    let response;
    for (let i=0; i<4; i++) {
      response = await fetch(target,{redirect:'manual',signal:req.signal});
      if (![301,302,303,307,308].includes(response.status)) break;
      const location = response.headers.get('location');
      target = location && normalizeImage(new URL(location,target).href);
      if (!target || !allowedHost(new URL(target).hostname)) return fail('图片地址已更改。',502);
    }
    const type = response.headers.get('content-type')?.split(';')[0].toLowerCase();
    const extensions = { 'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/avif':'avif','image/gif':'gif' };
    if (!response.ok || !extensions[type]) return fail('图片链接已过期或暂时无法读取。',502);
    const disposition = params.has('download') ? 'attachment' : 'inline';
    return new Response(response.body,{headers:{'Content-Type':type,'Content-Disposition':disposition + '; filename="stillroom-image.' + extensions[type] + '"','X-Content-Type-Options':'nosniff','Cache-Control':'private, max-age=600'}});
  } catch { return fail('暂时无法读取图片，请重试。',502); }
}
