const byteLimit = 3_000_000;
export async function loadImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
function encode(canvas,type,quality) {
  return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('浏览器无法处理这张图片。')),type,quality));
}
export async function prepare(file) {
  const heic = /\.(heic|heif)$/i.test(file.name) || /image\/hei[cf]/i.test(file.type);
  if (!heic && (!file.type.startsWith('image/') || file.type === 'image/svg+xml')) throw new Error('请选择一张商品照片。');
  let url = URL.createObjectURL(file);
  let img;
  try {
    try { img = await loadImage(url); }
    catch {
      if (!heic) throw new Error('无法读取图片，请选择 JPG、PNG、WebP 或 HEIC 照片。');
      const {heicTo} = await import('./vendor/heic-to.js');
      const converted = await heicTo({blob:file,type:'image/jpeg',quality:.94});
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(converted);
      img = await loadImage(url);
    }
    if (file.size <= byteLimit && ['image/jpeg','image/png','image/webp'].includes(file.type)) return file;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,2800 / Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width = Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height = Math.max(1,Math.round(img.naturalHeight*scale));
    while (true) {
      const ctx = canvas.getContext('2d',{alpha:false});
      ctx.fillStyle = 'white'; ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for (const quality of [.9,.78,.64]) {
        const blob = await encode(canvas,'image/jpeg',quality);
        if (blob.size <= byteLimit) return blob;
      }
      if (canvas.width === 1 && canvas.height === 1) throw new Error('图片压缩失败，请重新选择照片。');
      canvas.width = Math.max(1,Math.floor(canvas.width*.75));
      canvas.height = Math.max(1,Math.floor(canvas.height*.75));
    }
  } finally { URL.revokeObjectURL(url); }
}

// Keep every pixel of the subject when the image provider ignores the requested aspect ratio.
export async function fitPhoto(blob,ratio) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const [a,b] = ratio.split(':').map(Number);
    const w = img.naturalWidth, h = img.naturalHeight;
    if (w*b === h*a) return {url,blob,adjusted:false};
    const canvas = document.createElement('canvas');
    const unit = Math.max(1,Math.min(Math.ceil(Math.max(w/a,h/b)),Math.floor(3840/Math.max(a,b))));
    canvas.width=a*unit; canvas.height=b*unit;
    const ctx = canvas.getContext('2d',{alpha:false});
    const cover = Math.max(canvas.width/w,canvas.height/h);
    const padding = Math.ceil(Math.max(canvas.width,canvas.height)*.045);
    const background = document.createElement('canvas');
    background.width = 80; background.height = Math.max(8,Math.round(80*b/a));
    const bg = background.getContext('2d');
    bg.drawImage(img,(canvas.width-w*cover)/2*80/canvas.width,(canvas.height-h*cover)/2*background.height/canvas.height,w*cover*80/canvas.width,h*cover*background.height/canvas.height);
    ctx.save(); ctx.filter='blur('+padding/2+'px)'; ctx.drawImage(background,-padding,-padding,canvas.width+2*padding,canvas.height+2*padding); ctx.restore();
    const scale = Math.min(canvas.width/w,canvas.height/h);
    const dw = Math.round(w*scale), dh=Math.round(h*scale);
    ctx.drawImage(img,Math.floor((canvas.width-dw)/2),Math.floor((canvas.height-dh)/2),dw,dh);
    const output = await encode(canvas,'image/jpeg',.95);
    URL.revokeObjectURL(url);
    return {url:URL.createObjectURL(output),blob:output,adjusted:true};
  } catch (error) { URL.revokeObjectURL(url); throw error; }
}
