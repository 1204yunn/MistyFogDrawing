export default {
  background: '', // 例如 './background.jpg'，留空使用藍綠水面
  blur: 28, // 霧面模糊半徑 px
  fog: 0.62, // 霧氣濃度 0–1
  grain: 14, // 磨砂顆粒強度
  drops: 0.003, // 每平方像素的凝結水珠數量
  size: 18, // 作品最長邊，占螢幕短邊百分比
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
  area: { x: 12, y: 60, width: 76, height: 30 },
  mask: '', // 例如 './mask.png'，縮放至 area，作品中心落在不透明處
  alpha: 128, // 遮罩最低不透明度 1–255
  maximum: 80,
  pollMs: 4000,
};
