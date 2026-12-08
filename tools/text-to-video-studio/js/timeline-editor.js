/**
 * Interactive Multi-Track Timeline & Video Frame Compositor
 */
window.TimelineEditor = (() => {
  let slides = []; // [{ index, name, image, width, height, duration, url, blob }]
  let pxPerSec = 55;
  let currentTime = 0;
  let selectedIndex = 0;
  let transitionType = 'fade';
  let isPlaying = false;
  let rafId = null;
  let playStartWall = 0;
  let playStartTimeline = 0;

  let onStateChange = null;

  function setSlides(newSlides) {
    slides = newSlides.map(s => ({ ...s }));
    if (selectedIndex >= slides.length) selectedIndex = Math.max(0, slides.length - 1);
    currentTime = 0;
    renderTimeline();
    renderCurrentFrame();
  }

  function getSlides() {
    return slides;
  }

  function getTotalDuration() {
    const videoDur = slides.reduce((acc, s) => acc + s.duration, 0);
    return Math.max(0.5, videoDur);
  }

  function getSlideTiming() {
    let cursor = 0;
    return slides.map((s, idx) => {
      const start = cursor;
      const end = cursor + s.duration;
      cursor = end;
      return { slide: s, idx, start, end };
    });
  }

  function setZoom(newPxPerSec) {
    pxPerSec = Number(newPxPerSec) || 55;
    renderTimeline();
  }

  function setTransition(type) {
    transitionType = type;
    renderCurrentFrame();
  }

  function setSelectedIndex(idx) {
    selectedIndex = Math.max(0, Math.min(slides.length - 1, idx));
    renderTimeline();
    if (onStateChange) onStateChange();
  }

  function getSelectedSlide() {
    return slides[selectedIndex] || null;
  }

  function updateSelectedDuration(sec) {
    if (!slides[selectedIndex]) return;
    slides[selectedIndex].duration = Math.max(0.5, Math.min(120, Number(sec) || 1));
    renderTimeline();
    renderCurrentFrame();
    if (onStateChange) onStateChange();
  }

  function moveSelectedSlide(delta) {
    const target = selectedIndex + delta;
    if (target < 0 || target >= slides.length) return;
    const temp = slides[selectedIndex];
    slides[selectedIndex] = slides[target];
    slides[target] = temp;
    selectedIndex = target;
    renderTimeline();
    renderCurrentFrame();
    if (onStateChange) onStateChange();
  }

  /**
   * Draw exact video frame at `timeSec` onto `canvas` (used by both Live Player & MP4 Exporter).
   */
  function drawFrameAtTime(canvas, timeSec) {
    if (slides.length === 0) return;
    const w = slides[0].width || 1280;
    const h = slides[0].height || 720;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);

    const timings = getSlideTiming();
    let current = timings[timings.length - 1];
    for (const t of timings) {
      if (timeSec >= t.start && timeSec < t.end) {
        current = t;
        break;
      }
    }

    const transDur = Math.min(0.45, current.slide.duration * 0.35);
    const timeIntoSlide = timeSec - current.start;
    const prev = current.idx > 0 ? timings[current.idx - 1] : null;

    if (transitionType !== 'none' && prev && timeIntoSlide < transDur && transDur > 0.05) {
      const p = Math.max(0, Math.min(1, timeIntoSlide / transDur));

      if (transitionType === 'fade') {
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.drawImage(prev.slide.image, 0, 0, w, h);
        ctx.globalAlpha = p;
        ctx.drawImage(current.slide.image, 0, 0, w, h);
        ctx.restore();
        return;
      }

      if (transitionType === 'slide') {
        const offset = w * (1 - p);
        ctx.drawImage(prev.slide.image, offset - w, 0, w, h);
        ctx.drawImage(current.slide.image, offset, 0, w, h);
        return;
      }

      if (transitionType === 'zoom') {
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.drawImage(prev.slide.image, 0, 0, w, h);
        const scale = 1.08 - 0.08 * p;
        const dw = w * scale;
        const dh = h * scale;
        ctx.globalAlpha = p;
        ctx.drawImage(current.slide.image, (w - dw) / 2, (h - dh) / 2, dw, dh);
        ctx.restore();
        return;
      }
    }

    ctx.drawImage(current.slide.image, 0, 0, w, h);
  }

  function renderCurrentFrame() {
    const canvas = document.getElementById('playerCanvas');
    if (canvas) drawFrameAtTime(canvas, currentTime);
    updatePlayheadUI();
  }

  function updatePlayheadUI() {
    const total = getTotalDuration();
    const playhead = document.getElementById('playhead');
    if (playhead) {
      playhead.style.left = `${currentTime * pxPerSec}px`;
    }

    const scrubber = document.getElementById('playerScrubber');
    if (scrubber) {
      scrubber.value = Math.round((currentTime / total) * 1000);
    }

    const display = document.getElementById('playerTimeDisplay');
    if (display) {
      display.textContent = `${formatTime(currentTime)} / ${formatTime(total)}`;
    }
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const d = Math.floor((sec % 1) * 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
  }

  function seek(timeSec) {
    const total = getTotalDuration();
    currentTime = Math.max(0, Math.min(total, timeSec));
    if (isPlaying) {
      window.AudioManager.startPlayback(currentTime, total);
      playStartWall = performance.now();
      playStartTimeline = currentTime;
    }
    renderCurrentFrame();
  }

  function play() {
    if (slides.length === 0) return;
    const total = getTotalDuration();
    if (currentTime >= total - 0.05) currentTime = 0;

    isPlaying = true;
    playStartWall = performance.now();
    playStartTimeline = currentTime;
    window.AudioManager.startPlayback(currentTime, total);

    const btn = document.getElementById('btnPlayPause');
    if (btn) btn.textContent = '⏸ Pause';

    function tick() {
      if (!isPlaying) return;
      const elapsed = (performance.now() - playStartWall) / 1000;
      currentTime = playStartTimeline + elapsed;
      if (currentTime >= total) {
        currentTime = total;
        renderCurrentFrame();
        pause();
        return;
      }
      renderCurrentFrame();
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
  }

  function pause() {
    isPlaying = false;
    cancelAnimationFrame(rafId);
    window.AudioManager.stopPlayback();
    const btn = document.getElementById('btnPlayPause');
    if (btn) btn.textContent = '▶ Play';
  }

  function stop() {
    pause();
    currentTime = 0;
    renderCurrentFrame();
  }

  function togglePlay() {
    if (isPlaying) pause();
    else play();
  }

  function renderTimeline() {
    const total = getTotalDuration();
    const voiceEnd = window.AudioManager.tracks.voice.buffer
      ? window.AudioManager.tracks.voice.startOffset + window.AudioManager.tracks.voice.buffer.duration
      : 0;
    const maxSec = Math.max(total + 2, voiceEnd + 1, 10);
    const totalWidth = Math.ceil(maxSec * pxPerSec);

    const wrap = document.getElementById('timelineTracksWrap');
    if (!wrap) return;
    wrap.style.width = `${totalWidth}px`;

    // 1. Ruler
    const ruler = document.getElementById('timelineRuler');
    ruler.width = totalWidth;
    const rctx = ruler.getContext('2d');
    rctx.clearRect(0, 0, totalWidth, ruler.height);
    rctx.fillStyle = '#1b2333';
    rctx.fillRect(0, 0, totalWidth, ruler.height);

    rctx.strokeStyle = '#475569';
    rctx.fillStyle = '#94a3b8';
    rctx.font = '10px Consolas, monospace';

    const stepSec = pxPerSec < 35 ? 2 : 1;
    for (let s = 0; s <= maxSec; s += stepSec) {
      const x = s * pxPerSec;
      rctx.beginPath();
      rctx.moveTo(x, 16);
      rctx.lineTo(x, 28);
      rctx.stroke();
      rctx.fillText(`${s}s`, x + 3, 12);
    }

    // 2. Video Track
    const videoTrack = document.getElementById('videoTrack');
    videoTrack.innerHTML = '';
    videoTrack.style.backgroundSize = `${pxPerSec}px 100%`;

    const timings = getSlideTiming();
    timings.forEach(({ slide, idx, start }) => {
      const clip = document.createElement('div');
      clip.className = `video-clip ${idx === selectedIndex ? 'selected' : ''}`;
      clip.style.left = `${start * pxPerSec}px`;
      clip.style.width = `${Math.max(24, slide.duration * pxPerSec)}px`;

      const thumb = document.createElement('img');
      thumb.className = 'video-clip-thumb';
      thumb.src = slide.url;

      const info = document.createElement('div');
      info.className = 'video-clip-info';
      info.innerHTML = `<strong>Slide ${idx + 1}</strong><span>${slide.duration.toFixed(1)}s</span>`;

      const handle = document.createElement('div');
      handle.className = 'clip-resize-handle right';
      handle.title = 'Geser kiri/kanan untuk ubah durasi';

      // Resize duration by dragging right handle
      handle.addEventListener('mousedown', e => {
        e.stopPropagation();
        const startX = e.clientX;
        const origDur = slide.duration;
        handle.classList.add('active');
        selectedIndex = idx;

        function onMove(ev) {
          const dx = ev.clientX - startX;
          const newDur = Math.max(0.5, Math.round((origDur + dx / pxPerSec) * 10) / 10);
          slides[idx].duration = newDur;
          renderTimeline();
          renderCurrentFrame();
          if (onStateChange) onStateChange();
        }

        function onUp() {
          handle.classList.remove('active');
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        }

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });

      clip.addEventListener('click', () => {
        setSelectedIndex(idx);
        seek(start);
      });

      clip.appendChild(thumb);
      clip.appendChild(info);
      clip.appendChild(handle);
      videoTrack.appendChild(clip);
    });

    // 3. Audio Tracks
    renderAudioTrack('voiceTrack', 'voice', '#93c5fd', total);
    renderAudioTrack('bgmTrack', 'bgm', '#6ee7b7', total);

    updatePlayheadUI();
  }

  function renderAudioTrack(trackId, kind, waveColor, videoTotalDur) {
    const trackEl = document.getElementById(trackId);
    trackEl.innerHTML = '';
    trackEl.style.backgroundSize = `${pxPerSec}px 100%`;

    const tr = window.AudioManager.tracks[kind];
    if (!tr.buffer) return;

    const dur = kind === 'bgm' && tr.loop ? Math.max(tr.buffer.duration, videoTotalDur) : tr.buffer.duration;
    const widthPx = Math.max(30, dur * pxPerSec);

    const clip = document.createElement('div');
    clip.className = `audio-clip ${kind}`;
    clip.style.left = `${tr.startOffset * pxPerSec}px`;
    clip.style.width = `${widthPx}px`;
    clip.title = `${tr.name} (Geser kiri/kanan untuk atur posisi mulai)`;

    const label = document.createElement('div');
    label.className = 'audio-clip-label';
    label.textContent = `${tr.name} (${tr.buffer.duration.toFixed(1)}s)`;

    const waveCanvas = document.createElement('canvas');
    waveCanvas.width = Math.min(2000, Math.max(100, Math.round(widthPx)));
    waveCanvas.height = 30;
    window.AudioManager.drawWaveform(waveCanvas, tr.buffer, waveColor);

    clip.addEventListener('mousedown', e => {
      const startX = e.clientX;
      const origOffset = tr.startOffset;

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const nextOffset = Math.max(0, Math.round((origOffset + dx / pxPerSec) * 10) / 10);
        window.AudioManager.setStartOffset(kind, nextOffset);
        clip.style.left = `${nextOffset * pxPerSec}px`;
      }

      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      }

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    clip.appendChild(label);
    clip.appendChild(waveCanvas);
    trackEl.appendChild(clip);
  }

  function initInteractions(stateChangeCb) {
    onStateChange = stateChangeCb;

    // Click ruler to seek
    const ruler = document.getElementById('timelineRuler');
    ruler.addEventListener('mousedown', e => {
      const rect = ruler.getBoundingClientRect();
      const x = e.clientX - rect.left;
      seek(x / pxPerSec);
    });

    // Drag playhead knob
    const knob = document.querySelector('.playhead-knob');
    if (knob) {
      knob.addEventListener('mousedown', e => {
        e.stopPropagation();
        const wrap = document.getElementById('timelineTracksWrap');
        function onMove(ev) {
          const rect = wrap.getBoundingClientRect();
          const x = Math.max(0, ev.clientX - rect.left);
          seek(x / pxPerSec);
        }
        function onUp() {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        }
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    }
  }

  return {
    setSlides,
    getSlides,
    getTotalDuration,
    setZoom,
    setTransition,
    setSelectedIndex,
    getSelectedSlide,
    updateSelectedDuration,
    moveSelectedSlide,
    drawFrameAtTime,
    renderTimeline,
    renderCurrentFrame,
    seek,
    play,
    pause,
    stop,
    togglePlay,
    initInteractions
  };
})();
