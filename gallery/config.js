const config = {
  background: './container.png', // 例如 './background.jpg'，留空使用藍綠水面
  visibleBounds: { top: 20, bottom: 2960 }, // 容器上下緣在原始 PNG 的位置
  inlet: { left: 22, right: 79 }, // 遮罩上緣入口的左右範圍，單位為畫布寬度百分比
  blur: 5, // 霧面模糊半徑 px
  fog: 0.62, // 霧氣濃度 0–1
  grain: 14, // 磨砂顆粒強度
  drops: 0.003, // 每平方像素的凝結水珠數量
  size: 19, // 作品最長邊，占螢幕短邊百分比
  seconds: 11, // 飄落秒數，越小越快
  drift: 4, // 水平漂移幅度，占螢幕寬度百分比
  rotation: 7, // 旋轉角度
  tilt: 32, // 初始隨機傾斜角度上限
  gravity: 0.17, // 碰撞後重力
  bounce: 0.23, // 回彈程度
  friction: 0.48, // 摩擦力
  roll: 1.25, // 偏心碰撞後的翻滾強度
  opacity: 1,
  // 以下座標以左上為原點，單位為螢幕寬、高百分比
  entry: { x: 10, y: -8, width: 80 },
  area: { x: 0, y: 0, width: 100, height: 100 },
  mask: './mask.png', // 例如 './mask.png'，以 9:16 畫布對齊底圖
  // 遮罩對齊容器內框，以原始 2250 × 4000 畫布為基準
  maskBox: { x: 47, y: -9, width: 2156, height: 3825 },
  alpha: 128, // 遮罩最低不透明度 1–255
  refogAt: 0.48, // 落點區域已擦開的比例
  rimWidth: 2.2, // 起霧時的白色輪廓寬度 px
  refogSeconds: 12, // 重新起霧時間
  previewSize: 19, // 預覽圖形最長邊，單位 vmin
  traceWidthPx: 5, // CSS pixels on the gallery and preview only
  get traceWidthPercent() {
    const {top,bottom}=this.visibleBounds;
    const vesselWidth=2250*window.innerHeight/(bottom-top);
    const artworkWidth=vesselWidth*this.size/100;
    return 100*this.traceWidthPx/artworkWidth;
  },
  previewInterval: 1450, // 毫秒
  maximum: 80,
  carryOver: 5, // 每輪最後進場的作品依序重新飄落
  carryInterval: 1450, // 每張重新進場的間隔（毫秒）
  pollMs: 2000,
};
// 預覽使用較大的堆疊空間，保留正式展示的落點設定。
if (location.pathname.endsWith('/preview.html')) {
  config.size = config.previewSize;
  if (!config.mask) config.area = {x: 3, y: 12, width: 94, height: 85};
}
export default config;
