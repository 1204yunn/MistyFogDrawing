# 有點濕濕的 · Misty Water Lab

[開啟正式互動網頁](https://1204yunn.github.io/MistyFogDrawing/)

用滑鼠或單指在玻璃上擦拭以揭開開場說明。開始體驗後，倒數結束即可在霧玻璃上畫出擦拭軌跡。結果頁顯示軌跡與統計，勾選同意後可選擇上傳作品 PNG。

網站使用原生 HTML、CSS 和 JavaScript，並透過 CDN 載入固定版本的 Three.js。以 HTTP 靜態伺服器開啟根目錄即可預覽。本機可以操作及查看結果，正式上傳於 GitHub Pages 網址驗證。

GitHub Pages 從 `main` 分支的根目錄發佈。前端上傳設定由 `upload-config.js` 載入，Cloudflare Worker 和 Google Apps Script 由其服務端另外管理。
