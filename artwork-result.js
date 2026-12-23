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
    this.dialog = document.querySelector('#artwork-upload-dialog');
    this.uploadTitle = document.querySelector('#artwork-upload-title');
    this.uploadMessage = document.querySelector('#artwork-upload-message');
    this.drops = document.querySelector('#artwork-upload-drops');
    this.closeUpload = document.querySelector('#artwork-upload-close');
    this.note = document.querySelector('#artwork-upload-note');
    this.preview = document.querySelector('#artwork-preview');
    this.thumbnail = document.querySelector('#artwork-thumbnail');
    this.generation = 0;
    this.submit.addEventListener('click', () => this.submitArtwork());
    const dismissUpload = () => {
      this.uploadAttempt?.abort();
      this.dialog.close();
    };
    this.closeUpload.addEventListener('click', dismissUpload);
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      dismissUpload();
    });
    window.addEventListener('pagehide', () => this.uploadAttempt?.abort());
    this.reset();
  }

  reset() {
    this.generation++;
    this.uploadAttempt?.abort();
    this.uploadAttempt = null;
    if (this.dialog.open) this.dialog.close();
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
    const generation = this.generation;
    const tooLarge = this.artworkBlob.size > 2 * 1024 * 1024;

    this.uploadAttempt = new AbortController();
    const { signal } = this.uploadAttempt;
    this.uploadState = 'uploading';
    this.submit.disabled = true;
    this.uploadTitle.textContent = '正在上傳';
    this.uploadMessage.textContent = '正在進行人機驗證…';
    this.closeUpload.textContent = '取消上傳';
    this.drops.classList.remove('is-falling', 'is-waiting');
    this.dialog.showModal();
    // Flush the start state so a retry replays all five drops.
    this.drops.getAnimations({ subtree: true });
    if (!tooLarge) this.drops.classList.add('is-falling', 'is-waiting');
    const dropsFinished = Promise.allSettled(
      this.drops.getAnimations({ subtree: true })
        .filter(animation => animation.animationName === 'artwork-drop-condense')
        .map(animation => animation.finished),
    );
    try {
      if (tooLarge) throw new Error('Artwork exceeds 2 MiB');
      const submissionId = this.submissionId ??= crypto.randomUUID();
      const receipt = await this.upload({
        blob: this.artworkBlob,
        submissionId,
        container: this.turnstileContainer,
        config: document.querySelector('#participation-consent[data-public-gallery=yes]:checked')
          ? { ...this.uploadConfig, endpoint: this.uploadConfig.endpoint + '?gallery=public-v1' }
          : this.uploadConfig,
        signal,
        onVerified: () => {
          if (generation === this.generation && !signal.aborted) this.uploadMessage.textContent = '正在等待雲端儲存確認…';
        },
      });
      if (generation !== this.generation) return;
      if (receipt?.ok !== true || receipt.submissionId !== submissionId ||
          typeof receipt.fileId !== 'string' || !/^[\w-]+$/.test(receipt.fileId)) {
        throw new Error('Invalid Drive receipt');
      }
      await dropsFinished;
      if (generation !== this.generation) return;
      signal.throwIfAborted();
      this.drops.classList.remove('is-waiting');
      this.uploadState = 'complete';
      this.uploadTitle.textContent = '上傳完成';
      this.uploadMessage.textContent = '痕跡已成為展覽的一部分';
      this.closeUpload.textContent = '關閉';
    } catch {
      if (generation !== this.generation) return;
      this.drops.classList.remove('is-waiting');
      this.uploadState = 'ready';
      this.submit.disabled = false;
      if (!signal.aborted) {
        this.uploadTitle.textContent = '上傳未完成';
        this.uploadMessage.textContent = tooLarge
          ? '作品超過 2 MiB 上傳限制。'
          : '作品仍在，關閉視窗後可以再試一次。';
        this.closeUpload.textContent = '關閉';
      }
    } finally {
      if (generation === this.generation) this.uploadAttempt = null;
    }
  }
}
