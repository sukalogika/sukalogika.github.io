/**
 * Text-to-JPEG Renderer & Live Preview Engine
 */
window.TextRenderer = (() => {
  const THEMES = {
    midnight: ['#0f172a', '#1e3a8a'],
    sunset: ['#7c2d12', '#db2777'],
    emerald: ['#064e3b', '#0f766e'],
    royal: ['#2e1065', '#6d28d9'],
    'minimal-light': ['#f8fafc', '#e2e8f0']
  };

  function parseSlides(rawText, splitMode) {
    const text = (rawText || '').replace(/\r\n/g, '\n');
    let chunks = [];

    if (splitMode === 'separator') {
      chunks = text.split(/^\s*---\s*$/m);
    } else if (splitMode === 'blankline') {
      chunks = text.split(/\n\s*\n+/);
    } else {
      chunks = text.split('\n');
    }

    const cleaned = chunks
      .map(s => s.trim())
      .filter(s => s.length > 0);

    return cleaned.length > 0 ? cleaned : ['Tulis teks Anda di sebelah kiri\nuntuk melihat live preview.'];
  }

  function wrapLines(ctx, text, maxWidth) {
    const paragraphs = text.split('\n');
    const lines = [];

    for (const para of paragraphs) {
      if (para.trim() === '') {
        lines.push('');
        continue;
      }
      const words = para.split(/\s+/);
      let currentLine = '';

      for (const word of words) {
        const testLine = currentLine ? `${currentLine} ${word}` : word;
        if (ctx.measureText(testLine).width <= maxWidth) {
          currentLine = testLine;
        } else {
          if (currentLine) lines.push(currentLine);
          // Break very long words if needed
          if (ctx.measureText(word).width > maxWidth) {
            let chunk = '';
            for (const ch of word) {
              if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            currentLine = chunk;
          } else {
            currentLine = word;
          }
        }
      }
      if (currentLine) lines.push(currentLine);
    }
    return lines;
  }

  function drawSlideToCanvas(canvas, slideText, slideIndex, totalSlides, options) {
    const {
      width,
      height,
      fontFamily,
      fontSize,
      textAlign,
      textValign = 'middle',
      bgTheme,
      bgColor,
      textColor,
      showSlideNum,
      textShadow,
      bgImage,
      textPos,
      showGuides
    } = options;

    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const ctx = canvas.getContext('2d');
    ctx.save();

    // 1. Background
    if (bgImage) {
      // Cover fit
      const imgRatio = bgImage.width / bgImage.height;
      const canvasRatio = width / height;
      let dw, dh, dx, dy;
      if (imgRatio > canvasRatio) {
        dh = height;
        dw = height * imgRatio;
        dx = (width - dw) / 2;
        dy = 0;
      } else {
        dw = width;
        dh = width / imgRatio;
        dx = 0;
        dy = (height - dh) / 2;
      }
      ctx.drawImage(bgImage, dx, dy, dw, dh);
      // Dark overlay for text legibility
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.fillRect(0, 0, width, height);
    } else if (bgTheme === 'solid') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, width, height);
    } else {
      const colors = THEMES[bgTheme] || THEMES.midnight;
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, colors[0]);
      grad.addColorStop(1, colors[1]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Subtle decorative accent border
    ctx.strokeStyle = bgTheme === 'minimal-light' ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = Math.max(2, Math.round(width * 0.002));
    const inset = Math.round(Math.min(width, height) * 0.035);
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

    // 2. Text rendering
    const padX = Math.round(width * 0.09);
    const maxWidth = width - padX * 2;
    const scaleFactor = width / 1280;
    const scaledFontSize = Math.round(fontSize * Math.max(0.75, scaleFactor));

    ctx.font = `700 ${scaledFontSize}px ${fontFamily}`;
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = textAlign;

    if (textShadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = Math.round(scaledFontSize * 0.22);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.round(scaledFontSize * 0.07);
    }

    const lines = wrapLines(ctx, slideText, maxWidth);
    const lineHeight = scaledFontSize * 1.32;
    const totalTextHeight = lines.length * lineHeight;

    const defaultX = textAlign === 'left' ? 0.09 : textAlign === 'right' ? 0.91 : 0.5;
    const defaultY = textValign === 'top' ? 0.12 : textValign === 'bottom' ? 0.88 : 0.5;
    const normX = textPos ? textPos.x : defaultX;
    const normY = textPos ? textPos.y : defaultY;

    let startY;
    if (textValign === 'top') {
      startY = normY * height + lineHeight / 2;
    } else if (textValign === 'bottom') {
      startY = normY * height - totalTextHeight + lineHeight / 2;
    } else {
      startY = normY * height - totalTextHeight / 2 + lineHeight / 2;
    }
    const drawX = normX * width;

    // Alignment guides while dragging
    if (showGuides) {
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = Math.max(2, Math.round(width * 0.002));
      if (Math.abs(normX - 0.5) < 0.015) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.beginPath();
        ctx.moveTo(width / 2, 0);
        ctx.lineTo(width / 2, height);
        ctx.stroke();
      }
      if (Math.abs(normY - 0.5) < 0.015) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const line of lines) {
      ctx.fillText(line, drawX, startY);
      startY += lineHeight;
    }

    // 3. Slide number badge
    if (showSlideNum) {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      const badgeFontSize = Math.max(18, Math.round(width * 0.018));
      ctx.font = `600 ${badgeFontSize}px ${fontFamily}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = bgTheme === 'minimal-light' ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.55)';
      ctx.fillText(`${slideIndex + 1} / ${totalSlides}`, width - inset * 1.5, height - inset * 1.3);
    }

    ctx.restore();
  }

  async function renderAllToJpeg(slides, options, onProgress) {
    const offscreen = document.createElement('canvas');
    const quality = (options.jpegQuality || 92) / 100;
    const results = [];

    for (let i = 0; i < slides.length; i++) {
      const slideOptions = {
        ...options,
        showGuides: false
      };
      drawSlideToCanvas(offscreen, slides[i], i, slides.length, slideOptions);
      const blob = await new Promise(resolve => offscreen.toBlob(resolve, 'image/jpeg', quality));
      const dataUrl = URL.createObjectURL(blob);
      const img = await loadImage(dataUrl);

      results.push({
        index: i,
        name: `slide_${String(i + 1).padStart(3, '0')}.jpg`,
        text: slides[i],
        blob,
        url: dataUrl,
        image: img,
        width: options.width,
        height: options.height,
        duration: 3.0 // default 3 seconds per slide in video editor
      });

      if (onProgress) onProgress(i + 1, slides.length);
    }

    return results;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  return {
    parseSlides,
    drawSlideToCanvas,
    renderAllToJpeg
  };
})();
