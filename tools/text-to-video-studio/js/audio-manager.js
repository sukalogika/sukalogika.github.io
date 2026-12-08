/**
 * Audio Manager: Voiceover Import, Microphone Recording, Backsound Import,
 * Real-time Playback Mixing, and OfflineAudioContext Mixing for MP4 Export.
 */
window.AudioManager = (() => {
  let audioCtx = null;

  function getContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  const tracks = {
    voice: {
      name: '',
      buffer: null,
      volume: 1.0,
      startOffset: 0, // seconds in timeline
      loop: false
    },
    bgm: {
      name: '',
      buffer: null,
      volume: 0.25,
      startOffset: 0,
      loop: true
    }
  };

  let activeNodes = [];

  async function decodeFile(file) {
    const ctx = getContext();
    const arrayBuffer = await file.arrayBuffer();
    return await ctx.decodeAudioData(arrayBuffer);
  }

  async function loadTrack(kind, file) {
    const buffer = await decodeFile(file);
    tracks[kind].name = file.name;
    tracks[kind].buffer = buffer;
    tracks[kind].startOffset = 0;
    return tracks[kind];
  }

  async function loadTrackFromBlob(kind, blob, label) {
    const ctx = getContext();
    const arrayBuffer = await blob.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arrayBuffer);
    tracks[kind].name = label;
    tracks[kind].buffer = buffer;
    tracks[kind].startOffset = 0;
    return tracks[kind];
  }

  function clearTrack(kind) {
    tracks[kind].name = '';
    tracks[kind].buffer = null;
    tracks[kind].startOffset = 0;
  }

  function setVolume(kind, vol) {
    tracks[kind].volume = vol;
    for (const node of activeNodes) {
      if (node.kind === kind && node.gain) {
        node.gain.gain.setTargetAtTime(vol, getContext().currentTime, 0.02);
      }
    }
  }

  function setLoop(kind, loop) {
    tracks[kind].loop = loop;
  }

  function setStartOffset(kind, offsetSec) {
    tracks[kind].startOffset = Math.max(0, offsetSec);
  }

  function stopPlayback() {
    for (const node of activeNodes) {
      try {
        node.source.stop();
        node.source.disconnect();
        node.gain.disconnect();
      } catch (_) {}
    }
    activeNodes = [];
  }

  /**
   * Start playing all loaded audio tracks synced to timeline position `fromTimeSec`.
   */
  function startPlayback(fromTimeSec, totalDurationSec, destinationNode = null) {
    stopPlayback();
    const ctx = getContext();
    const dest = destinationNode || ctx.destination;
    const now = ctx.currentTime;

    ['voice', 'bgm'].forEach(kind => {
      const tr = tracks[kind];
      if (!tr.buffer) return;

      const source = ctx.createBufferSource();
      source.buffer = tr.buffer;
      source.loop = tr.loop;

      const gain = ctx.createGain();
      gain.gain.value = tr.volume;

      source.connect(gain);
      gain.connect(dest);

      const trackStart = tr.startOffset;
      const trackDur = tr.buffer.duration;

      if (fromTimeSec < trackStart) {
        // Starts in the future
        const delay = trackStart - fromTimeSec;
        const maxPlay = Math.max(0, totalDurationSec - trackStart);
        if (maxPlay > 0) {
          source.start(now + delay, 0, tr.loop ? maxPlay : undefined);
        }
      } else {
        // Already inside or past track
        const elapsedInTrack = fromTimeSec - trackStart;
        if (tr.loop) {
          const offsetMod = elapsedInTrack % trackDur;
          const remaining = Math.max(0, totalDurationSec - fromTimeSec);
          if (remaining > 0) {
            source.start(now, offsetMod, remaining);
          }
        } else if (elapsedInTrack < trackDur) {
          source.start(now, elapsedInTrack);
        }
      }

      activeNodes.push({ kind, source, gain });
    });
  }

  /**
   * Render mixed audio into a single stereo AudioBuffer for exact MP4 export.
   */
  async function renderMixedAudioBuffer(totalDurationSec, sampleRate = 48000) {
    const hasAny = tracks.voice.buffer || tracks.bgm.buffer;
    if (!hasAny) return null;

    const length = Math.ceil(totalDurationSec * sampleRate);
    const offline = new OfflineAudioContext(2, length, sampleRate);

    ['voice', 'bgm'].forEach(kind => {
      const tr = tracks[kind];
      if (!tr.buffer) return;

      const source = offline.createBufferSource();
      source.buffer = tr.buffer;
      source.loop = tr.loop;

      const gain = offline.createGain();
      gain.gain.value = tr.volume;

      source.connect(gain);
      gain.connect(offline.destination);

      const startAt = tr.startOffset;
      if (startAt < totalDurationSec) {
        const availableDur = totalDurationSec - startAt;
        if (tr.loop) {
          source.start(startAt, 0, availableDur);
        } else {
          source.start(startAt, 0, Math.min(tr.buffer.duration, availableDur));
        }
      }
    });

    return await offline.startRendering();
  }

  function drawWaveform(canvas, audioBuffer, color = '#93c5fd') {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!audioBuffer) return;
    const data = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / w));
    const amp = h / 2;

    ctx.fillStyle = color;
    for (let x = 0; x < w; x++) {
      let min = 1.0;
      let max = -1.0;
      const start = x * step;
      for (let j = 0; j < step; j++) {
        const val = data[start + j];
        if (val < min) min = val;
        if (val > max) max = val;
      }
      const yTop = (1 + min) * amp;
      const barH = Math.max(1, (max - min) * amp);
      ctx.fillRect(x, yTop, 1, barH);
    }
  }

  // Microphone Recorder
  let mediaRecorder = null;
  let recChunks = [];
  let recStream = null;
  let recRaf = null;

  async function startRecording(meterCanvas, onTick) {
    recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = getContext();
    const source = ctx.createMediaStreamSource(recStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    recChunks = [];
    mediaRecorder = new MediaRecorder(recStream);
    mediaRecorder.ondataavailable = e => {
      if (e.data.size > 0) recChunks.push(e.data);
    };
    mediaRecorder.start();

    const startedAt = Date.now();
    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    function loop() {
      analyser.getByteFrequencyData(dataArray);
      const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
      const norm = Math.min(1, avg / 90);

      if (meterCanvas) {
        const mctx = meterCanvas.getContext('2d');
        mctx.clearRect(0, 0, meterCanvas.width, meterCanvas.height);
        mctx.fillStyle = '#1e293b';
        mctx.fillRect(0, 0, meterCanvas.width, meterCanvas.height);
        mctx.fillStyle = norm > 0.75 ? '#ef4444' : '#10b981';
        mctx.fillRect(0, 0, meterCanvas.width * norm, meterCanvas.height);
      }

      if (onTick) {
        onTick((Date.now() - startedAt) / 1000);
      }
      recRaf = requestAnimationFrame(loop);
    }
    loop();
  }

  function stopRecording() {
    return new Promise(resolve => {
      if (!mediaRecorder) return resolve(null);
      cancelAnimationFrame(recRaf);

      mediaRecorder.onstop = () => {
        const blob = new Blob(recChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
        if (recStream) {
          recStream.getTracks().forEach(t => t.stop());
          recStream = null;
        }
        mediaRecorder = null;
        resolve(blob);
      };
      mediaRecorder.stop();
    });
  }

  return {
    tracks,
    getContext,
    loadTrack,
    loadTrackFromBlob,
    clearTrack,
    setVolume,
    setLoop,
    setStartOffset,
    startPlayback,
    stopPlayback,
    renderMixedAudioBuffer,
    drawWaveform,
    startRecording,
    stopRecording
  };
})();
