/**
 * Main Application Controller
 */
(() => {
  const DEFAULT_SAMPLE_TEXT = `Selamat datang di Text-to-Video Studio!
Ketik naskah atau cerita Anda di sini.
---
Setiap bagian yang dipisah dengan "---"
akan otomatis menjadi 1 slide gambar JPEG.
---
Anda bisa melihat Live Preview terlebih dahulu,
lalu klik "Render Semua ke JPEG".
---
Setelah itu, klik "Export to Next" untuk masuk ke Video Editor:
atur durasi, tambah suara, backsound, dan export ke MP4!`;

  let currentSlides = [];
  let previewIndex = 0;
  let renderedJpegs = [];
  let customBgImage = null;
  let isRecording = false;
  let globalTextPos = null; // { x: 0..1, y: 0..1 } applied to all slides
  let isDraggingText = false;

  // DOM Elements
  const stage1 = document.getElementById('stage1');
  const stage2 = document.getElementById('stage2');
  const btnStep1 = document.getElementById('btnStep1');
  const btnStep2 = document.getElementById('btnStep2');

  const textInput = document.getElementById('textInput');
  const splitMode = document.getElementById('splitMode');
  const aspectRatio = document.getElementById('aspectRatio');
  const fontFamily = document.getElementById('fontFamily');
  const fontSize = document.getElementById('fontSize');
  const fontSizeVal = document.getElementById('fontSizeVal');
  const textAlign = document.getElementById('textAlign');
  const textValign = document.getElementById('textValign');
  const bgTheme = document.getElementById('bgTheme');
  const bgColor = document.getElementById('bgColor');
  const textColor = document.getElementById('textColor');
  const showSlideNum = document.getElementById('showSlideNum');
  const textShadow = document.getElementById('textShadow');
  const jpegQuality = document.getElementById('jpegQuality');
  const jpegQualityVal = document.getElementById('jpegQualityVal');
  const bgImageInput = document.getElementById('bgImageInput');
  const btnClearBgImage = document.getElementById('btnClearBgImage');

  const slideCountBadge = document.getElementById('slideCountBadge');
  const previewCanvas = document.getElementById('previewCanvas');
  const previewSlideIndicator = document.getElementById('previewSlideIndicator');
  const btnPrevSlide = document.getElementById('btnPrevSlide');
  const btnNextSlide = document.getElementById('btnNextSlide');
  const btnResetTextPos = document.getElementById('btnResetTextPos');

  const btnRenderJpeg = document.getElementById('btnRenderJpeg');
  const jpegGallery = document.getElementById('jpegGallery');
  const renderedCount = document.getElementById('renderedCount');

  const btnDownloadZipTop = document.getElementById('btnDownloadZipTop');
  const btnDownloadZipGallery = document.getElementById('btnDownloadZipGallery');
  const btnGoNextTop = document.getElementById('btnGoNextTop');
  const btnExportNextGallery = document.getElementById('btnExportNextGallery');
  const btnBackToStage1 = document.getElementById('btnBackToStage1');

  // Stage 2 Elements
  const btnPlayPause = document.getElementById('btnPlayPause');
  const btnStop = document.getElementById('btnStop');
  const playerScrubber = document.getElementById('playerScrubber');
  const transitionSelect = document.getElementById('transitionSelect');
  const timelineZoom = document.getElementById('timelineZoom');

  const selectedClipControls = document.getElementById('selectedClipControls');
  const selSlideNum = document.getElementById('selSlideNum');
  const selSlideDuration = document.getElementById('selSlideDuration');
  const btnMoveSlideLeft = document.getElementById('btnMoveSlideLeft');
  const btnMoveSlideRight = document.getElementById('btnMoveSlideRight');

  // Audio Elements
  const voiceFileInput = document.getElementById('voiceFileInput');
  const voiceStatus = document.getElementById('voiceStatus');
  const btnRecordVoice = document.getElementById('btnRecordVoice');
  const btnClearVoice = document.getElementById('btnClearVoice');
  const recordingBar = document.getElementById('recordingBar');
  const recTimer = document.getElementById('recTimer');
  const recMeter = document.getElementById('recMeter');
  const btnStopRecord = document.getElementById('btnStopRecord');
  const voiceVolume = document.getElementById('voiceVolume');
  const voiceVolVal = document.getElementById('voiceVolVal');

  const bgmFileInput = document.getElementById('bgmFileInput');
  const bgmStatus = document.getElementById('bgmStatus');
  const bgmLoop = document.getElementById('bgmLoop');
  const btnClearBgm = document.getElementById('btnClearBgm');
  const bgmVolume = document.getElementById('bgmVolume');
  const bgmVolVal = document.getElementById('bgmVolVal');

  // Export Elements
  const exportFps = document.getElementById('exportFps');
  const btnExportZipEditor = document.getElementById('btnExportZipEditor');
  const btnExportMp4 = document.getElementById('btnExportMp4');
  const exportProgressWrap = document.getElementById('exportProgressWrap');
  const exportProgressText = document.getElementById('exportProgressText');
  const exportProgressPct = document.getElementById('exportProgressPct');
  const exportProgressBar = document.getElementById('exportProgressBar');

  function getDefaultTextPos() {
    const align = textAlign.value;
    const valign = textValign.value;
    return {
      x: align === 'left' ? 0.09 : align === 'right' ? 0.91 : 0.5,
      y: valign === 'top' ? 0.12 : valign === 'bottom' ? 0.88 : 0.5
    };
  }

  function getRenderOptions() {
    const [w, h] = aspectRatio.value.split('x').map(Number);
    return {
      width: w,
      height: h,
      fontFamily: fontFamily.value,
      fontSize: Number(fontSize.value),
      textAlign: textAlign.value,
      textValign: textValign.value,
      bgTheme: bgTheme.value,
      bgColor: bgColor.value,
      textColor: textColor.value,
      showSlideNum: showSlideNum.checked,
      textShadow: textShadow.checked,
      jpegQuality: Number(jpegQuality.value),
      bgImage: customBgImage,
      textPos: globalTextPos || getDefaultTextPos()
    };
  }

  function updateLivePreview(showGuides = false) {
    currentSlides = window.TextRenderer.parseSlides(textInput.value, splitMode.value);
    if (previewIndex >= currentSlides.length) previewIndex = Math.max(0, currentSlides.length - 1);

    slideCountBadge.textContent = `${currentSlides.length} Slide`;
    previewSlideIndicator.textContent = `Slide ${previewIndex + 1} / ${currentSlides.length}`;

    const opts = getRenderOptions();
    opts.showGuides = showGuides === true;

    window.TextRenderer.drawSlideToCanvas(
      previewCanvas,
      currentSlides[previewIndex],
      previewIndex,
      currentSlides.length,
      opts
    );
  }

  function switchStage(step) {
    if (step === 2) {
      if (renderedJpegs.length === 0) {
        alert('Silakan render teks ke JPEG terlebih dahulu sebelum masuk ke Video Editor.');
        return;
      }
      stage1.classList.remove('active');
      stage2.classList.add('active');
      btnStep1.classList.remove('active');
      btnStep2.classList.add('active');
      window.TimelineEditor.renderTimeline();
      window.TimelineEditor.renderCurrentFrame();
      syncSelectedClipUI();
    } else {
      window.TimelineEditor.pause();
      stage2.classList.remove('active');
      stage1.classList.add('active');
      btnStep2.classList.remove('active');
      btnStep1.classList.add('active');
    }
  }

  function renderGallery() {
    renderedCount.textContent = renderedJpegs.length;
    const hasItems = renderedJpegs.length > 0;

    btnDownloadZipTop.disabled = !hasItems;
    btnDownloadZipGallery.disabled = !hasItems;
    btnGoNextTop.disabled = !hasItems;
    btnExportNextGallery.disabled = !hasItems;

    if (!hasItems) {
      jpegGallery.className = 'jpeg-gallery empty-state';
      jpegGallery.innerHTML = '<p>Belum ada gambar JPEG yang di-render. Klik <strong>"Render Semua ke JPEG"</strong> di sebelah kiri.</p>';
      return;
    }

    jpegGallery.className = 'jpeg-gallery';
    jpegGallery.innerHTML = '';

    renderedJpegs.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'jpeg-card';

      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.name;
      img.title = `Klik untuk preview Slide ${idx + 1}`;
      img.addEventListener('click', () => {
        previewIndex = idx;
        updateLivePreview();
      });

      const foot = document.createElement('div');
      foot.className = 'jpeg-card-foot';
      foot.innerHTML = `<span>#${idx + 1} (${Math.round(item.blob.size / 1024)} KB)</span>`;

      const dl = document.createElement('a');
      dl.href = item.url;
      dl.download = item.name;
      dl.textContent = 'Simpan';
      foot.appendChild(dl);

      card.appendChild(img);
      card.appendChild(foot);
      jpegGallery.appendChild(card);
    });
  }

  async function handleRenderAllJpegs() {
    btnRenderJpeg.disabled = true;
    btnRenderJpeg.textContent = '⏳ Merender JPEG...';
    try {
      // Revoke old URLs
      renderedJpegs.forEach(item => URL.revokeObjectURL(item.url));
      currentSlides = window.TextRenderer.parseSlides(textInput.value, splitMode.value);
      renderedJpegs = await window.TextRenderer.renderAllToJpeg(
        currentSlides,
        getRenderOptions(),
        (done, total) => {
          btnRenderJpeg.textContent = `⏳ Merender ${done}/${total}...`;
        }
      );
      renderGallery();
      window.TimelineEditor.setSlides(renderedJpegs);
    } finally {
      btnRenderJpeg.disabled = false;
      btnRenderJpeg.textContent = '🖼️ Render Semua ke JPEG';
    }
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function handleExportZip() {
    const slides = window.TimelineEditor.getSlides().length > 0
      ? window.TimelineEditor.getSlides()
      : renderedJpegs;
    if (slides.length === 0) return;

    const files = slides.map((s, i) => ({
      name: `slide_${String(i + 1).padStart(3, '0')}.jpg`,
      blob: s.blob
    }));
    const zipBlob = await window.ZipBuilder.createZip(files);
    triggerDownload(zipBlob, `slides_jpeg_${Date.now()}.zip`);
  }

  function syncSelectedClipUI() {
    const slides = window.TimelineEditor.getSlides();
    const sel = window.TimelineEditor.getSelectedSlide();
    if (!sel) {
      selectedClipControls.classList.add('hidden');
      return;
    }
    const idx = slides.indexOf(sel);
    selectedClipControls.classList.remove('hidden');
    selSlideNum.textContent = `#${idx + 1}`;
    selSlideDuration.value = sel.duration.toFixed(1);
  }

  // Event Listeners: Stage 1
  textInput.value = DEFAULT_SAMPLE_TEXT;

  [textInput, splitMode, aspectRatio, fontFamily, textAlign, textValign, bgTheme, bgColor, textColor, showSlideNum, textShadow]
    .forEach(el => el.addEventListener('input', updateLivePreview));

  textValign.addEventListener('change', () => {
    if (globalTextPos) {
      globalTextPos.y = getDefaultTextPos().y;
    }
    updateLivePreview();
  });

  fontSize.addEventListener('input', () => {
    fontSizeVal.textContent = fontSize.value;
    updateLivePreview();
  });

  jpegQuality.addEventListener('input', () => {
    jpegQualityVal.textContent = jpegQuality.value;
  });

  bgTheme.addEventListener('change', () => {
    if (bgTheme.value === 'minimal-light') {
      textColor.value = '#0f172a';
    } else if (textColor.value === '#0f172a') {
      textColor.value = '#ffffff';
    }
    updateLivePreview();
  });

  bgImageInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      customBgImage = img;
      updateLivePreview();
    };
    img.src = url;
  });

  btnClearBgImage.addEventListener('click', () => {
    customBgImage = null;
    bgImageInput.value = '';
    updateLivePreview();
  });

  btnPrevSlide.addEventListener('click', () => {
    if (previewIndex > 0) {
      previewIndex--;
      updateLivePreview();
    }
  });

  btnNextSlide.addEventListener('click', () => {
    if (previewIndex < currentSlides.length - 1) {
      previewIndex++;
      updateLivePreview();
    }
  });

  btnResetTextPos.addEventListener('click', () => {
    globalTextPos = null;
    updateLivePreview();
  });

  // Drag text directly on Live Preview canvas (applies to all slides)
  let dragStartPointer = null;
  let dragStartPos = null;

  function getCanvasNormPoint(e) {
    const rect = previewCanvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height
    };
  }

  previewCanvas.addEventListener('pointerdown', e => {
    isDraggingText = true;
    previewCanvas.classList.add('dragging');
    previewCanvas.setPointerCapture(e.pointerId);
    dragStartPointer = getCanvasNormPoint(e);
    dragStartPos = globalTextPos ? { ...globalTextPos } : getDefaultTextPos();
    updateLivePreview(true);
  });

  previewCanvas.addEventListener('pointermove', e => {
    if (!isDraggingText || !dragStartPointer || !dragStartPos) return;
    const cur = getCanvasNormPoint(e);
    let nx = Math.max(0.05, Math.min(0.95, dragStartPos.x + (cur.x - dragStartPointer.x)));
    let ny = Math.max(0.08, Math.min(0.92, dragStartPos.y + (cur.y - dragStartPointer.y)));

    // Gentle snap to center X / center Y
    if (Math.abs(nx - 0.5) < 0.015) nx = 0.5;
    if (Math.abs(ny - 0.5) < 0.015) ny = 0.5;

    globalTextPos = { x: nx, y: ny };
    updateLivePreview(true);
  });

  function endTextDrag(e) {
    if (!isDraggingText) return;
    isDraggingText = false;
    previewCanvas.classList.remove('dragging');
    try { previewCanvas.releasePointerCapture(e.pointerId); } catch (_) {}
    dragStartPointer = null;
    dragStartPos = null;
    updateLivePreview(false);
  }

  previewCanvas.addEventListener('pointerup', endTextDrag);
  previewCanvas.addEventListener('pointercancel', endTextDrag);

  btnRenderJpeg.addEventListener('click', handleRenderAllJpegs);
  btnDownloadZipTop.addEventListener('click', handleExportZip);
  btnDownloadZipGallery.addEventListener('click', handleExportZip);
  btnExportZipEditor.addEventListener('click', handleExportZip);

  btnGoNextTop.addEventListener('click', () => switchStage(2));
  btnExportNextGallery.addEventListener('click', () => switchStage(2));
  btnStep1.addEventListener('click', () => switchStage(1));
  btnStep2.addEventListener('click', () => switchStage(2));
  btnBackToStage1.addEventListener('click', () => switchStage(1));

  // Event Listeners: Stage 2 Player & Timeline
  window.TimelineEditor.initInteractions(syncSelectedClipUI);

  btnPlayPause.addEventListener('click', () => window.TimelineEditor.togglePlay());
  btnStop.addEventListener('click', () => window.TimelineEditor.stop());

  playerScrubber.addEventListener('input', () => {
    const total = window.TimelineEditor.getTotalDuration();
    window.TimelineEditor.seek((Number(playerScrubber.value) / 1000) * total);
  });

  transitionSelect.addEventListener('change', () => {
    window.TimelineEditor.setTransition(transitionSelect.value);
  });

  timelineZoom.addEventListener('input', () => {
    window.TimelineEditor.setZoom(timelineZoom.value);
  });

  selSlideDuration.addEventListener('change', () => {
    window.TimelineEditor.updateSelectedDuration(selSlideDuration.value);
  });

  btnMoveSlideLeft.addEventListener('click', () => window.TimelineEditor.moveSelectedSlide(-1));
  btnMoveSlideRight.addEventListener('click', () => window.TimelineEditor.moveSelectedSlide(1));

  // Audio: Voiceover Import
  voiceFileInput.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const tr = await window.AudioManager.loadTrack('voice', file);
      voiceStatus.textContent = tr.name;
      voiceStatus.classList.add('loaded');
      btnClearVoice.disabled = false;
      window.TimelineEditor.renderTimeline();
    } catch (err) {
      alert('Gagal membaca file audio: ' + err.message);
    }
  });

  btnClearVoice.addEventListener('click', () => {
    window.AudioManager.clearTrack('voice');
    voiceFileInput.value = '';
    voiceStatus.textContent = 'Kosong';
    voiceStatus.classList.remove('loaded');
    btnClearVoice.disabled = true;
    window.TimelineEditor.renderTimeline();
  });

  voiceVolume.addEventListener('input', () => {
    voiceVolVal.textContent = voiceVolume.value;
    window.AudioManager.setVolume('voice', Number(voiceVolume.value) / 100);
  });

  // Audio: Record Voice
  btnRecordVoice.addEventListener('click', async () => {
    if (isRecording) return;
    try {
      isRecording = true;
      recordingBar.classList.remove('hidden');
      btnRecordVoice.disabled = true;
      await window.AudioManager.startRecording(recMeter, sec => {
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        recTimer.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      });
    } catch (err) {
      isRecording = false;
      recordingBar.classList.add('hidden');
      btnRecordVoice.disabled = false;
      alert('Tidak dapat mengakses mikrofon: ' + err.message);
    }
  });

  btnStopRecord.addEventListener('click', async () => {
    if (!isRecording) return;
    const blob = await window.AudioManager.stopRecording();
    isRecording = false;
    recordingBar.classList.add('hidden');
    btnRecordVoice.disabled = false;

    if (blob) {
      const tr = await window.AudioManager.loadTrackFromBlob('voice', blob, 'Rekaman Suara.webm');
      voiceStatus.textContent = tr.name;
      voiceStatus.classList.add('loaded');
      btnClearVoice.disabled = false;
      window.TimelineEditor.renderTimeline();
    }
  });

  // Audio: Backsound Import
  bgmFileInput.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const tr = await window.AudioManager.loadTrack('bgm', file);
      bgmStatus.textContent = tr.name;
      bgmStatus.classList.add('loaded');
      btnClearBgm.disabled = false;
      window.TimelineEditor.renderTimeline();
    } catch (err) {
      alert('Gagal membaca file backsound: ' + err.message);
    }
  });

  btnClearBgm.addEventListener('click', () => {
    window.AudioManager.clearTrack('bgm');
    bgmFileInput.value = '';
    bgmStatus.textContent = 'Kosong';
    bgmStatus.classList.remove('loaded');
    btnClearBgm.disabled = true;
    window.TimelineEditor.renderTimeline();
  });

  bgmLoop.addEventListener('change', () => {
    window.AudioManager.setLoop('bgm', bgmLoop.checked);
    window.TimelineEditor.renderTimeline();
  });

  bgmVolume.addEventListener('input', () => {
    bgmVolVal.textContent = bgmVolume.value;
    window.AudioManager.setVolume('bgm', Number(bgmVolume.value) / 100);
  });

  // Export MP4
  btnExportMp4.addEventListener('click', async () => {
    window.TimelineEditor.pause();
    btnExportMp4.disabled = true;
    exportProgressWrap.classList.remove('hidden');
    exportProgressBar.style.width = '0%';
    exportProgressPct.textContent = '0%';
    exportProgressText.textContent = 'Memulai export video...';

    try {
      const { blob, ext } = await window.VideoExporter.exportMp4({
        fps: Number(exportFps.value),
        onProgress: (pct, msg) => {
          exportProgressBar.style.width = `${pct}%`;
          exportProgressPct.textContent = `${pct}%`;
          exportProgressText.textContent = msg;
        }
      });
      triggerDownload(blob, `text_video_${Date.now()}.${ext}`);
    } catch (err) {
      alert('Gagal export video: ' + err.message);
    } finally {
      btnExportMp4.disabled = false;
    }
  });

  // Initial Preview
  updateLivePreview();
})();
