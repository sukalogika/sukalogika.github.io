/**
 * Video Exporter (.MP4)
 * Primary Engine: WebCodecs (H.264 + AAC) + Mp4Muxer -> True .MP4 file
 * Fallback Engine: MediaRecorder (video/mp4 or video/webm)
 */
window.VideoExporter = (() => {
  function ensureEven(n) {
    return n % 2 === 0 ? n : n - 1;
  }

  async function exportMp4({ fps = 30, onProgress }) {
    const slides = window.TimelineEditor.getSlides();
    if (!slides || slides.length === 0) {
      throw new Error('Tidak ada gambar untuk di-export.');
    }

    const totalDuration = window.TimelineEditor.getTotalDuration();
    const width = ensureEven(slides[0].width || 1280);
    const height = ensureEven(slides[0].height || 720);

    const canUseWebCodecs =
      typeof VideoEncoder !== 'undefined' &&
      typeof VideoFrame !== 'undefined' &&
      typeof window.Mp4Muxer !== 'undefined';

    if (canUseWebCodecs) {
      try {
        return await exportWithWebCodecs({ width, height, fps, totalDuration, onProgress });
      } catch (err) {
        console.warn('WebCodecs MP4 export failed, falling back to MediaRecorder:', err);
      }
    }

    return await exportWithMediaRecorder({ width, height, fps, totalDuration, onProgress });
  }

  async function exportWithWebCodecs({ width, height, fps, totalDuration, onProgress }) {
    const { Muxer, ArrayBufferTarget } = window.Mp4Muxer;
    const mixedAudio = await window.AudioManager.renderMixedAudioBuffer(totalDuration, 48000);
    const hasAudio = Boolean(mixedAudio) && typeof AudioEncoder !== 'undefined';

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height
      },
      audio: hasAudio
        ? {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate: 48000
          }
        : undefined,
      fastStart: 'in-memory'
    });

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: e => console.error('VideoEncoder error:', e)
    });

    videoEncoder.configure({
      codec: 'avc1.420028',
      width,
      height,
      bitrate: 4_000_000,
      framerate: fps
    });

    let audioEncoder = null;
    if (hasAudio) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: e => console.error('AudioEncoder error:', e)
      });
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 128_000
      });
    }

    // Encode Video Frames
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const totalFrames = Math.ceil(totalDuration * fps);

    for (let f = 0; f < totalFrames; f++) {
      const t = f / fps;
      window.TimelineEditor.drawFrameAtTime(canvas, t);

      const timestampUs = Math.round(t * 1_000_000);
      const durationUs = Math.round(1_000_000 / fps);
      const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
      const keyFrame = f % (fps * 2) === 0;
      videoEncoder.encode(frame, { keyFrame });
      frame.close();

      if (f % 5 === 0) {
        if (onProgress) onProgress(Math.round((f / totalFrames) * 85), `Merender frame ${f + 1}/${totalFrames}...`);
        await new Promise(r => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    videoEncoder.close();

    // Encode Audio
    if (hasAudio && audioEncoder) {
      if (onProgress) onProgress(90, 'Menggabungkan track audio...');
      const ch0 = mixedAudio.getChannelData(0);
      const ch1 = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : ch0;
      const sampleRate = mixedAudio.sampleRate;
      const chunkFrames = 4800; // 100ms chunks

      for (let offset = 0; offset < mixedAudio.length; offset += chunkFrames) {
        const len = Math.min(chunkFrames, mixedAudio.length - offset);
        const planar = new Float32Array(len * 2);
        planar.set(ch0.subarray(offset, offset + len), 0);
        planar.set(ch1.subarray(offset, offset + len), len);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: len,
          numberOfChannels: 2,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }

      await audioEncoder.flush();
      audioEncoder.close();
    }

    if (onProgress) onProgress(98, 'Menyusun file .MP4...');
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    if (onProgress) onProgress(100, 'Selesai!');
    return { blob, ext: 'mp4' };
  }

  async function exportWithMediaRecorder({ width, height, fps, totalDuration, onProgress }) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const videoStream = canvas.captureStream(fps);
    const ctx = window.AudioManager.getContext();
    const dest = ctx.createMediaStreamDestination();

    const tracks = [...videoStream.getVideoTracks()];
    const hasAudio = window.AudioManager.tracks.voice.buffer || window.AudioManager.tracks.bgm.buffer;
    if (hasAudio) {
      tracks.push(...dest.stream.getAudioTracks());
    }
    const combinedStream = new MediaStream(tracks);

    const mimeCandidates = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm'
    ];
    const mimeType = mimeCandidates.find(m => MediaRecorder.isTypeSupported(m)) || '';
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';

    const recorder = new MediaRecorder(combinedStream, mimeType ? { mimeType, videoBitsPerSecond: 4_000_000 } : undefined);
    const chunks = [];
    recorder.ondataavailable = e => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise(resolve => {
      recorder.onstop = () => {
        resolve({ blob: new Blob(chunks, { type: mimeType || 'video/webm' }), ext });
      };
    });

    recorder.start(250);
    if (hasAudio) {
      window.AudioManager.startPlayback(0, totalDuration, dest);
    }

    const startWall = performance.now();
    await new Promise(resolve => {
      function step() {
        const elapsed = (performance.now() - startWall) / 1000;
        window.TimelineEditor.drawFrameAtTime(canvas, Math.min(elapsed, totalDuration));
        const pct = Math.min(99, Math.round((elapsed / totalDuration) * 100));
        if (onProgress) onProgress(pct, `Merekam video real-time (${elapsed.toFixed(1)}s / ${totalDuration.toFixed(1)}s)...`);

        if (elapsed >= totalDuration) {
          resolve();
          return;
        }
        requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });

    window.AudioManager.stopPlayback();
    recorder.stop();
    const result = await donePromise;
    if (onProgress) onProgress(100, 'Selesai!');
    return result;
  }

  return { exportMp4 };
})();
