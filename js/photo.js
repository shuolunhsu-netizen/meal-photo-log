// 照片縮圖。重新繪製成 JPEG 時只保留像素，EXIF（含 GPS）不會帶過去。
function load(file) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('這張照片無法讀取，請換一張，或先用手機相簿另存成 JPEG。')); };
    img.src = url;
  });
}
function draw(img, maxSide, quality) {
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', quality);
  c.width = c.height = 0; // iOS 需要主動釋放畫布記憶體
  if (!url.startsWith('data:image/jpeg')) throw new Error('這張照片無法轉換，請換一張。');
  return url;
}
/** 回傳 { upload: 上傳用 base64（長邊 1024）, thumb: 保存用縮圖 data URL（長邊 480） } */
export async function preparePhoto(file) {
  const img = await load(file);
  return { upload: draw(img, 1024, 0.85).split(',')[1], thumb: draw(img, 480, 0.7) };
}
