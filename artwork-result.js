import { uploadConfig } from './upload-config.js';
import { uploadArtwork } from './artwork-upload.js';
function encodePng(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('瀏覽器無法編碼 PNG。'));
  }, 'image/png'));
}

function drawArtwork(mask, snapshot) {
  const pixels = mask.getContext('2d').getImageData(0, 0, mask.width, mask.height).data;
  if (!pixels.some((value, index) => index % 4 === 3 && value > 0)) return false;
  snapshot.width = mask.width; snapshot.height = mask.height;
  const ctx = snapshot.getContext('2d');
  ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, snapshot.width, snapshot.height);
  return true;
}

export function captureArtwork(mask) {
  const snapshot = document.createElement('canvas');
  return drawArtwork(mask, snapshot) ? encodePng(snapshot) : null;
}

export class ArtworkResult {
  constructor({ mask, upload = uploadArtwork, config = uploadConfig }) {
    this.mask = mask;
    this.upload = upload;
    this.uploadConfig = config;
    this.available = config.uploadEnabled === true && Boolean(config.turnstileSiteKey.trim());
    this.enabled = this.available && location.origin === config.allowedOrigin;
    this.panel = document.querySelector('#artwork-result');
    this.submit = document.querySelector('#artwork-submit');
    this.consentStatus = document.querySelector('#artwork-consent-status');
    this.turnstileContainer = document.querySelector('#artwork-turnstile');
    this.note = document.querySelector('#artwork-upload-note');
    this.preview = document.querySelector('#artwork-preview');
    this.thumbnail = document.querySelector('#artwork-thumbnail');
    this.generation = 0;
    this.submit.addEventListener('click', () => this.submitArtwork());
    window.addEventListener('pagehide', () => this.uploadAttempt?.abort());
    this.reset();
  }

  reset() {
    this.generation++;
    this.uploadAttempt?.abort();
    this.uploadAttempt = null;
    this.submissionId = null;
    this.artworkBlob = null;
    this.uploadState = 'preparing';
    this.submit.disabled = true;
    this.consentStatus.textContent = '';
    this.panel.hidden = true;
    this.preview.hidden = true;
    this.thumbnail.width = 0;
  }

  async show(hasDrawing) {
    const generation = this.generation;
    this.panel.hidden = false;
    this.panel.querySelector('h2').focus({ preventScroll: true });
    this.note.textContent = hasDrawing ? '' : '這次沒有留下可上傳的痕跡。';
    if (!hasDrawing) return;
    try {
      if (!drawArtwork(this.mask, this.thumbnail)) throw new Error('Empty artwork mask');
      this.preview.hidden = false;
      if (!this.enabled) {
        if (!this.available) this.note.textContent = '雲端上傳尚未開放。';
        return;
      }
      this.consentStatus.textContent = '正在準備 PNG…';
      const blob = await encodePng(this.thumbnail);
      if (generation !== this.generation) return;
      this.artworkBlob = blob;
      this.uploadState = 'ready';
      this.consentStatus.textContent = '';
      this.submit.disabled = false;
    } catch (error) {
      if (generation !== this.generation) return;
      console.error('Artwork export:', error);
      this.consentStatus.textContent = '無法輸出作品，請重新體驗。';
    }
  }

  async submitArtwork() {
    if (!this.enabled || !this.artworkBlob || this.uploadState !== 'ready') return;
    if (this.artworkBlob.size > 2 * 1024 * 1024) {
      this.consentStatus.textContent = '作品超過 2 MiB 上傳限制。';
      return;
    }
    const generation = this.generation;

    this.uploadAttempt = new AbortController();
    this.uploadState = 'uploading';
    this.submit.disabled = true;
    this.consentStatus.textContent = '正在進行人機驗證…';
    try {
      const submissionId = this.submissionId ??= crypto.randomUUID();
      const receipt = await this.upload({
        blob: this.artworkBlob,
        submissionId,
        container: this.turnstileContainer,
        config: this.uploadConfig,
        signal: this.uploadAttempt.signal,
        onVerified: () => {
          if (generation === this.generation) this.consentStatus.textContent = '正在等待雲端儲存確認…';
        },
      });
      if (generation !== this.generation) return;
      if (receipt?.ok !== true || receipt.submissionId !== submissionId ||
          typeof receipt.fileId !== 'string' || !/^[\w-]+$/.test(receipt.fileId)) {
        throw new Error('Invalid Drive receipt');
      }
      this.uploadState = 'complete';
      this.consentStatus.textContent = '你的濕痕已經留下';
    } catch {
      if (generation !== this.generation) return;
      this.uploadState = 'ready';
      this.submit.disabled = false;
      this.consentStatus.textContent = '未能確認上傳，作品仍在。請再按一次「上傳我的痕跡」。';
    } finally {
      if (generation === this.generation) this.uploadAttempt = null;
    }
  }
}
