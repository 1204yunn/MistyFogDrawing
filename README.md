# 有點濕濕的 · Misty Water Lab

[開啟正式互動網頁](https://1204yunn.github.io/MistyFogDrawing/)

開啟網站即可看到說明。手機直式或橫式都可以開始體驗，倒數結束後，可用滑鼠或單指在三秒內擦開霧玻璃。結果頁顯示擦拭軌跡與統計，可選擇上傳作品 PNG 或重新體驗。

網站使用原生 HTML、CSS 和 JavaScript。Three.js 0.170.0 隨網站提供，授權位於 `vendor/three/LICENSE.txt`。以 HTTP 靜態伺服器開啟根目錄即可預覽。本機可以操作及查看結果，正式上傳於 GitHub Pages 網址驗證。

GitHub Pages 從 `main` 分支的根目錄發佈。前端上傳設定由 `upload-config.js` 載入，Cloudflare Worker 和 Google Apps Script 由其服務端另外管理。
