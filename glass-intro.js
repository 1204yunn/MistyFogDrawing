const EXPAND_MS = 3000;
const PANE_ASPECT = 1.9;
export function makeIntroBackdrop() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width, canvas.height);
  const backdrop = ctx.createRadialGradient(.5, .5, 0, .5, .5, .68);
  backdrop.addColorStop(0, '#d9eff8');
  backdrop.addColorStop(.38, '#c5e6f4');
  backdrop.addColorStop(.55, '#e1f5fd');
  backdrop.addColorStop(.65, '#f9fdff');
  backdrop.addColorStop(.79, '#78d4f5');
  backdrop.addColorStop(1, '#00a7de');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, 1, 1);

  return canvas;
}

export function createGlassIntro(reducedMotion) {
  const cover=document.querySelector('#glass-intro');
  const scene=cover.querySelector('#cloud-scene');
  const trim=cover.querySelector('#window-trim');
  let start,finish;
  return {
    expand(){
      start=performance.now();
      return new Promise(resolve=>{finish=resolve;});
    },
    update(now,width,height,paneScale){
      const aspect=width<=600 && height>width ? 2/3 : PANE_ASPECT;
      const full=Math.max(width,height*aspect)*1.38;
      if(!cover.isConnected) {
        paneScale.set(full/width,full/aspect/height);
        return 1;
      }
      const t=start===undefined ? 0 : reducedMotion ? 1 :
        Math.min(1,Math.max(0,(now-start)/EXPAND_MS));
      const progress=t*t*(3-2*t);
      const opening=Math.min(width,height*aspect)*.93;
      const size=opening+(full-opening)*progress;
      paneScale.set(size/width,size/aspect/height);
      if(t>0){
        trim.style.opacity=Math.max(0,1-t*3);
        scene.style.transform='scale('+Math.pow(5.5,progress)+')';
        const fade=Math.max(0,(t-.58)/.42);
        cover.style.opacity=1-fade*fade*(3-2*fade);
      }
      if(t===1){cover.remove();finish();}
      return progress;
    }
  };
}