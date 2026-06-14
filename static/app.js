/* ══════════════════════════════════════════════════════════════
   ClipForge — Application Logic
   ══════════════════════════════════════════════════════════════ */

// ─── State ───
const state = {
  clips: [],
  currentClip: null,
  isProcessing: false,
  trimStart: 0,
  trimEnd: 0,
  textOverlay: { text: '', position: 'top', fontSize: 36, color: '#ffffff' },
  _deleteTarget: null,
  isIgConnected: false,
  challengePollInterval: null,
};

// ─── DOM Cache ───
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const dom = {
  urlInput:          $('#url-input'),
  urlClear:          $('#url-clear'),
  configToggle:      $('#config-toggle'),
  configPanel:       $('#config-panel'),
  thresholdSlider:   $('#threshold-slider'),
  thresholdValue:    $('#threshold-value'),
  minDurSlider:      $('#min-duration-slider'),
  minDurValue:       $('#min-duration-value'),
  targetDurSlider:   $('#target-duration-slider'),
  targetDurValue:    $('#target-duration-value'),
  clipTitleInput:    $('#clip-title-input'),
  losslessToggle:    $('#lossless-toggle'),
  btnProcess:        $('#btn-process'),
  progressSection:   $('#progress-section'),
  progressFill:      $('#progress-fill'),
  progressPercent:   $('#progress-percent'),
  progressMessage:   $('#progress-message'),
  progressSub:       $('#progress-sub'),
  stepDownload:      $('#step-download'),
  stepDetect:        $('#step-detect'),
  stepExport:        $('#step-export'),
  gallerySection:    $('#gallery-section'),
  clipCount:         $('#clip-count'),
  clipsGrid:         $('#clips-grid'),
  editorModal:       $('#editor-modal'),
  editorTitle:       $('#editor-title'),
  editorVideo:       $('#editor-video'),
  textOverlayPreview:$('#text-overlay-preview'),
  modalClose:        $('#modal-close'),
  timelineTrack:     $('#timeline-track'),
  timelineSelection: $('#timeline-selection'),
  handleStart:       $('#handle-start'),
  handleEnd:         $('#handle-end'),
  playhead:          $('#timeline-playhead'),
  trimStartDisplay:  $('#trim-start-display'),
  trimEndDisplay:    $('#trim-end-display'),
  trimDurDisplay:    $('#trim-duration-display'),
  btnApplyTrim:      $('#btn-apply-trim'),
  textInput:         $('#text-input'),
  positionControl:   $('#position-control'),
  fontSizeSlider:    $('#font-size-slider'),
  fontSizeValue:     $('#font-size-value'),
  colorPicker:       $('#text-color-picker'),
  colorHex:          $('#color-hex-display'),
  btnApplyText:      $('#btn-apply-text'),
  deleteModal:       $('#delete-modal'),
  deleteClipName:    $('#delete-clip-name'),
  btnCancelDelete:   $('#btn-cancel-delete'),
  btnConfirmDelete:  $('#btn-confirm-delete'),
  instagramModal:    $('#instagram-modal'),
  igModalClose:      $('#ig-modal-close'),
  igClipName:        $('#ig-clip-name'),
  igCaption:         $('#ig-caption'),
  btnCancelIg:       $('#btn-cancel-ig'),
  btnConfirmIg:      $('#btn-confirm-ig'),
  
  // Global IG Login
  btnIgConnect:      $('#btn-ig-connect'),
  igStatusText:      $('#ig-status-text'),
  igLoginModal:      $('#ig-login-modal'),
  igLoginModalClose: $('#ig-login-modal-close'),
  igLoginUsername:   $('#ig-login-username'),
  igLoginPassword:   $('#ig-login-password'),
  btnCancelIgLogin:  $('#btn-cancel-ig-login'),
  btnConfirmIgLogin: $('#btn-confirm-ig-login'),
  igLogin2faContainer: $('#ig-login-2fa-container'),
  igLogin2fa:          $('#ig-login-2fa'),
  btnIgLoginRetryApproval: $('#btn-ig-login-retry-approval'),
  
  toastContainer:    $('#toast-container'),
};

// ═══════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════

function formatDuration(seconds) {
  if (!seconds || isNaN(seconds)) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const size = (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0);
  return `${size} ${units[i]}`;
}

function isValidYouTubeURL(url) {
  return /(?:youtube\.com|youtu\.be)/.test(url);
}

// ─── Toast Notifications ───
function showNotification(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const iconSvg = type === 'success'
    ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
    : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';

  toast.innerHTML = `<span class="toast-icon">${iconSvg}</span><span>${message}</span>`;
  dom.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-exit');
    toast.addEventListener('animationend', () => toast.remove());
  }, 3500);
}

// ─── Loading State Helpers ───
function showLoading(btn) {
  btn.disabled = true;
  btn._origHTML = btn.innerHTML;
  const label = btn.querySelector('span');
  const text = label ? label.textContent : '';
  btn.innerHTML = `<span class="spinner"></span><span>${text}</span>`;
}

function hideLoading(btn) {
  btn.disabled = false;
  if (btn._origHTML) btn.innerHTML = btn._origHTML;
}

// ═══════════════════════════════════════════════════════════
// PROCESS VIDEO
// ═══════════════════════════════════════════════════════════

async function processVideo() {
  const url = dom.urlInput.value.trim();

  if (!url) {
    showNotification('Por favor, ingresa una URL de YouTube', 'error');
    dom.urlInput.focus();
    return;
  }

  if (!isValidYouTubeURL(url)) {
    showNotification('La URL no parece ser de YouTube', 'error');
    dom.urlInput.focus();
    return;
  }

  if (state.isProcessing) {
    showNotification('Ya hay un video en proceso', 'error');
    return;
  }

  state.isProcessing = true;
  showLoading(dom.btnProcess);

  // Gather config
  const body = {
    url,
    threshold: parseFloat(dom.thresholdSlider.value),
    min_duration: parseFloat(dom.minDurSlider.value),
    target_duration: parseFloat(dom.targetDurSlider.value),
    lossless: dom.losslessToggle.checked,
    clip_title: dom.clipTitleInput.value.trim() || undefined,
  };

  try {
    const res = await fetch('/api/process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Error ${res.status}`);
    }

    // Show progress
    dom.progressSection.classList.add('visible');
    resetProgressSteps();
    connectSSE();
  } catch (err) {
    state.isProcessing = false;
    hideLoading(dom.btnProcess);
    showNotification(err.message || 'Error al iniciar el proceso', 'error');
  }
}

// ─── SSE Connection ───
function connectSSE() {
  const evtSource = new EventSource('/api/status');

  evtSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      
      // If we receive an active status, ensure the UI is visible
      if (['downloading', 'detecting', 'exporting'].includes(data.status)) {
        dom.progressSection.classList.add('visible');
        state.isProcessing = true;
        showLoading(dom.btnProcess);
      }
      
      updateProgress(data);

      if (data.status === 'done' || data.status === 'error' || data.status === 'idle') {
        evtSource.close();
        state.isProcessing = false;
        hideLoading(dom.btnProcess);
        
        // Hide progress section if it was just idle
        if (data.status === 'idle') {
            dom.progressSection.classList.remove('visible');
        }

        if (data.status === 'done') {
          showNotification('¡Clips generados exitosamente!');
          dom.progressSection.classList.remove('visible');
          loadClips();
        } else if (data.status === 'error') {
          showNotification(data.message || 'Error durante el procesamiento', 'error');
        }
      }
    } catch (e) {
      console.error('SSE parse error:', e);
    }
  };

  evtSource.onerror = () => {
    evtSource.close();
    state.isProcessing = false;
    hideLoading(dom.btnProcess);
    showNotification('Se perdió la conexión con el servidor', 'error');
  };
}

function updateProgress(data) {
  // Update bar
  const pct = Math.min(100, Math.max(0, data.progress || 0));
  dom.progressFill.style.width = `${pct}%`;
  dom.progressPercent.textContent = `${Math.round(pct)}%`;

  // Update message
  dom.progressMessage.textContent = data.message || '';

  // Clip count sub-message
  if (data.current_clip && data.total_clips) {
    dom.progressSub.textContent = `Clip ${data.current_clip} de ${data.total_clips}`;
  } else {
    dom.progressSub.textContent = '';
  }

  // Update step indicators
  resetProgressSteps();
  switch (data.status) {
    case 'downloading':
      dom.stepDownload.classList.add('active');
      break;
    case 'detecting':
      dom.stepDownload.classList.add('done');
      dom.stepDetect.classList.add('active');
      break;
    case 'exporting':
      dom.stepDownload.classList.add('done');
      dom.stepDetect.classList.add('done');
      dom.stepExport.classList.add('active');
      break;
    case 'done':
      dom.stepDownload.classList.add('done');
      dom.stepDetect.classList.add('done');
      dom.stepExport.classList.add('done');
      break;
  }
}

function resetProgressSteps() {
  [dom.stepDownload, dom.stepDetect, dom.stepExport].forEach((el) => {
    el.classList.remove('active', 'done');
  });
}

// ═══════════════════════════════════════════════════════════
// CLIPS GALLERY
// ═══════════════════════════════════════════════════════════

async function loadClips() {
  try {
    // Show skeletons
    dom.clipsGrid.innerHTML = Array(4).fill(0).map(() => `
      <div class="skeleton-card">
        <div class="skeleton-video"></div>
        <div class="skeleton-info">
          <div class="skeleton-text"></div>
          <div class="skeleton-actions">
            <div class="skeleton-btn"></div>
            <div class="skeleton-btn"></div>
            <div class="skeleton-btn"></div>
          </div>
        </div>
      </div>
    `).join('');

    dom.gallerySection.classList.add('visible');

    const res = await fetch('/api/clips');
    if (!res.ok) throw new Error('No se pudieron cargar los clips');
    const data = await res.json();

    state.clips = data.clips || [];
    renderClips();
  } catch (err) {
    showNotification(err.message, 'error');
  }
}

function renderClips() {
  const clips = state.clips;
  dom.clipCount.textContent = `${clips.length} clip${clips.length !== 1 ? 's' : ''} generado${clips.length !== 1 ? 's' : ''}`;

  if (clips.length === 0) {
    dom.clipsGrid.innerHTML = '<p style="color:var(--text-tertiary);text-align:center;padding:40px;grid-column:1/-1;">No hay clips disponibles</p>';
    return;
  }

  dom.clipsGrid.innerHTML = clips.map((clip, i) => `
    <div class="clip-card" data-clip="${clip.name}" style="animation-delay: ${i * 60}ms">
      <div class="clip-card-video">
        <video src="/api/clips/${encodeURIComponent(clip.name)}" muted preload="metadata" playsinline></video>
        <div class="play-icon-overlay">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="white" fill-opacity="0.7"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        </div>
        <div class="clip-badges">
          <span class="badge">${formatDuration(clip.duration)}</span>
          <span class="badge">${formatFileSize(clip.size)}</span>
        </div>
      </div>
      <div class="clip-card-info">
        <p class="clip-card-name" title="${clip.name}">${clip.name}</p>
        <div class="clip-card-actions">
          <button class="btn-icon btn-icon-edit" data-action="edit" data-clip="${clip.name}" title="Editar">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button class="btn-icon" data-action="ai-info" data-clip="${clip.name}" title="Generar Info IA">
            ✨
          </button>
          <button class="btn-icon" data-action="instagram" data-clip="${clip.name}" title="Subir a Instagram">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg>
          </button>
          <button class="btn-icon" data-action="download" data-clip="${clip.name}" title="Descargar">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </button>
          <button class="btn-icon btn-icon-danger" data-action="delete" data-clip="${clip.name}" title="Eliminar">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
        <div class="clip-metadata" id="metadata-${clip.name.replace(/[^a-zA-Z0-9_-]/g, '')}">
          ${clip.metadata ? `
            <div class="metadata-content">
              <p class="metadata-desc">${clip.metadata.descripcion}</p>
              <div class="metadata-tags">${clip.metadata.hashtags.map(t => `<span class="tag">${t}</span>`).join('')}</div>
            </div>
          ` : ''}
        </div>
      </div>
    </div>
  `).join('');
}

// ─── Card Event Delegation ───
function handleCardActions(e) {
  const actionBtn = e.target.closest('[data-action]');
  if (!actionBtn) return;

  const action = actionBtn.dataset.action;
  const clipName = actionBtn.dataset.clip;

  switch (action) {
    case 'edit':      openEditor(clipName); break;
    case 'download':  downloadClip(clipName); break;
    case 'delete':    confirmDelete(clipName); break;
    case 'instagram': openInstagramModal(clipName); break;
    case 'ai-info':   generateMetadata(clipName, actionBtn); break;
  }
}

async function generateMetadata(clipName, btn) {
  showLoading(btn);
  try {
    const res = await fetch(`/api/clips/${encodeURIComponent(clipName)}/metadata`, {
      method: 'POST'
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Error al generar metadata');
    }
    
    // Update state and UI
    const clip = state.clips.find(c => c.name === clipName);
    if (clip) clip.metadata = data.metadata;
    
    const container = document.getElementById(`metadata-${clipName.replace(/[^a-zA-Z0-9_-]/g, '')}`);
    if (container) {
      container.innerHTML = `
        <div class="metadata-content">
          <p class="metadata-desc">${data.metadata.descripcion}</p>
          <div class="metadata-tags">${data.metadata.hashtags.map(t => `<span class="tag">${t}</span>`).join('')}</div>
        </div>
      `;
    }
    showNotification('¡Info IA generada exitosamente!');
  } catch (err) {
    showNotification(err.message, 'error');
  } finally {
    hideLoading(btn);
  }
}

// ─── Card Hover Video Preview ───
function handleCardHover(e) {
  const card = e.target.closest('.clip-card');
  if (!card) return;
  const video = card.querySelector('video');
  if (video) video.play().catch(() => {});
}

function handleCardLeave(e) {
  const card = e.target.closest('.clip-card');
  if (!card) return;
  const video = card.querySelector('video');
  if (video) {
    video.pause();
    video.currentTime = 0;
  }
}

// ═══════════════════════════════════════════════════════════
// EDITOR
// ═══════════════════════════════════════════════════════════

function openEditor(clipName) {
  state.currentClip = clipName;
  dom.editorTitle.textContent = clipName;

  // Load video
  dom.editorVideo.src = `/api/clips/${encodeURIComponent(clipName)}`;
  dom.editorVideo.load();

  // Reset text overlay
  state.textOverlay = { text: '', position: 'top', fontSize: 36, color: '#ffffff' };
  dom.textInput.value = '';
  dom.fontSizeSlider.value = 36;
  dom.fontSizeValue.textContent = '36px';
  dom.colorPicker.value = '#ffffff';
  dom.colorHex.textContent = '#ffffff';
  updateTextPreview();

  // Reset position control
  dom.positionControl.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.position === 'top');
  });

  // Show modal
  dom.editorModal.classList.add('open');
  document.body.style.overflow = 'hidden';

  // Init timeline when metadata is ready
  dom.editorVideo.addEventListener('loadedmetadata', initTimeline, { once: true });
}

function closeEditor() {
  dom.editorModal.classList.remove('open');
  document.body.style.overflow = '';
  dom.editorVideo.pause();
  dom.editorVideo.removeAttribute('src');
  dom.editorVideo.load();
  state.currentClip = null;
}

// ─── Timeline ───
function initTimeline() {
  const duration = dom.editorVideo.duration;
  if (!duration || !isFinite(duration)) return;

  state.trimStart = 0;
  state.trimEnd = duration;

  updateTrimDisplays();
  updateTimelineVisuals();
}

function updateTrimDisplays() {
  dom.trimStartDisplay.textContent = formatDuration(state.trimStart);
  dom.trimEndDisplay.textContent = formatDuration(state.trimEnd);
  dom.trimDurDisplay.textContent = formatDuration(state.trimEnd - state.trimStart);
}

function updateTimelineVisuals() {
  const duration = dom.editorVideo.duration;
  if (!duration || !isFinite(duration)) return;

  const startPct = (state.trimStart / duration) * 100;
  const endPct = (state.trimEnd / duration) * 100;

  dom.handleStart.style.left = `${startPct}%`;
  dom.handleEnd.style.left = `${endPct}%`;
  dom.timelineSelection.style.left = `${startPct}%`;
  dom.timelineSelection.style.width = `${endPct - startPct}%`;
}

// ─── Draggable Handles ───
function makeHandleDraggable(handleEl, type) {
  let isDragging = false;

  const onMouseDown = (e) => {
    e.preventDefault();
    isDragging = true;
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('touchmove', onMouseMove, { passive: false });
    document.addEventListener('touchend', onMouseUp);
  };

  const onMouseMove = (e) => {
    if (!isDragging) return;
    e.preventDefault();

    const track = dom.timelineTrack;
    const rect = track.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    let pct = (clientX - rect.left) / rect.width;
    pct = Math.max(0, Math.min(1, pct));

    const duration = dom.editorVideo.duration;
    const time = pct * duration;

    if (type === 'start') {
      state.trimStart = Math.min(time, state.trimEnd - 0.1);
    } else {
      state.trimEnd = Math.max(time, state.trimStart + 0.1);
    }

    // Seek video to handle position
    dom.editorVideo.currentTime = type === 'start' ? state.trimStart : state.trimEnd;

    updateTrimDisplays();
    updateTimelineVisuals();
  };

  const onMouseUp = () => {
    isDragging = false;
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
    document.removeEventListener('touchmove', onMouseMove);
    document.removeEventListener('touchend', onMouseUp);
  };

  handleEl.addEventListener('mousedown', onMouseDown);
  handleEl.addEventListener('touchstart', onMouseDown, { passive: false });
}

// ─── Playhead ───
function updatePlayhead() {
  const duration = dom.editorVideo.duration;
  if (!duration || !isFinite(duration)) return;
  const pct = (dom.editorVideo.currentTime / duration) * 100;
  dom.playhead.style.left = `${pct}%`;
}

// ─── Apply Trim ───
async function applyTrim() {
  if (!state.currentClip) return;

  showLoading(dom.btnApplyTrim);

  try {
    const res = await fetch(`/api/clips/${encodeURIComponent(state.currentClip)}/trim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start: state.trimStart, end: state.trimEnd }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al recortar');
    }

    showNotification('Clip recortado exitosamente');

    // Reload video in editor
    const clipName = state.currentClip;
    dom.editorVideo.src = `/api/clips/${encodeURIComponent(clipName)}?t=${Date.now()}`;
    dom.editorVideo.load();
    dom.editorVideo.addEventListener('loadedmetadata', initTimeline, { once: true });

    // Refresh gallery
    loadClips();
  } catch (err) {
    showNotification(err.message, 'error');
  } finally {
    hideLoading(dom.btnApplyTrim);
  }
}

// ─── Apply Text ───
async function applyText() {
  if (!state.currentClip) return;

  const overlay = state.textOverlay;
  if (!overlay.text.trim()) {
    showNotification('Escribe un texto primero', 'error');
    return;
  }

  showLoading(dom.btnApplyText);

  try {
    const res = await fetch(`/api/clips/${encodeURIComponent(state.currentClip)}/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: overlay.text,
        position: overlay.position,
        fontSize: overlay.fontSize,
        color: overlay.color,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al aplicar texto');
    }

    showNotification('Texto aplicado exitosamente');

    // Reload video
    dom.editorVideo.src = `/api/clips/${encodeURIComponent(state.currentClip)}?t=${Date.now()}`;
    dom.editorVideo.load();

    loadClips();
  } catch (err) {
    showNotification(err.message, 'error');
  } finally {
    hideLoading(dom.btnApplyText);
  }
}

// ─── Text Preview ───
function updateTextPreview() {
  const { text, position, fontSize, color } = state.textOverlay;
  const el = dom.textOverlayPreview;

  el.textContent = text;
  el.style.fontSize = `${fontSize}px`;
  el.style.color = color;

  el.classList.remove('pos-top', 'pos-center', 'pos-bottom');
  el.classList.add(`pos-${position}`);

  el.style.display = text ? 'block' : 'none';
}

// ═══════════════════════════════════════════════════════════
// DELETE
// ═══════════════════════════════════════════════════════════

function confirmDelete(clipName) {
  state._deleteTarget = clipName;
  dom.deleteClipName.textContent = clipName;
  dom.deleteModal.classList.add('open');
}

function closeDeleteModal() {
  dom.deleteModal.classList.remove('open');
  state._deleteTarget = null;
}

async function executeDelete() {
  const clipName = state._deleteTarget;
  if (!clipName) return;

  closeDeleteModal();

  try {
    const res = await fetch(`/api/clips/${encodeURIComponent(clipName)}`, {
      method: 'DELETE',
    });

    if (!res.ok) throw new Error('Error al eliminar');

    // Animate card out
    const card = dom.clipsGrid.querySelector(`[data-clip="${CSS.escape(clipName)}"]`);
    if (card) {
      card.style.transition = 'opacity 0.3s, transform 0.3s';
      card.style.opacity = '0';
      card.style.transform = 'scale(0.9)';
      await new Promise((r) => setTimeout(r, 300));
    }

    showNotification('Clip eliminado');
    state.clips = state.clips.filter((c) => c.name !== clipName);
    renderClips();
  } catch (err) {
    showNotification(err.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// DOWNLOAD & INSTAGRAM
// ═══════════════════════════════════════════════════════════

function downloadClip(clipName) {
  const a = document.createElement('a');
  a.href = `/api/clips/${encodeURIComponent(clipName)}/download`;
  a.download = clipName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

let _igTargetClip = null;

function openInstagramModal(clipName) {
  if (!state.isIgConnected) {
    showNotification('Por favor conecta tu cuenta de Instagram primero.', 'error');
    openIgLoginModal();
    return;
  }
  _igTargetClip = clipName;
  dom.igClipName.textContent = clipName;
  dom.instagramModal.classList.add('open');
}

function closeInstagramModal() {
  dom.instagramModal.classList.remove('open');
  _igTargetClip = null;
}

// ─── Global Instagram Login ───
async function checkInstagramStatus() {
  try {
    const res = await fetch('/api/instagram/status');
    const data = await res.json();
    state.isIgConnected = data.logged_in;
    updateIgButtonState();
  } catch (err) {
    console.error('Error checking IG status', err);
  }
}

function updateIgButtonState() {
  if (state.isIgConnected) {
    dom.igStatusText.textContent = 'Instagram Conectado';
    dom.btnIgConnect.classList.add('connected');
    // Change icon to checkmark optionally
  } else {
    dom.igStatusText.textContent = 'Conectar Instagram';
    dom.btnIgConnect.classList.remove('connected');
  }
}

function openIgLoginModal() {
  if (state.isIgConnected) {
    // Already connected, maybe offer to logout
    if (confirm('¿Quieres cerrar la sesión de Instagram actual?')) {
      logoutInstagram();
    }
    return;
  }
  dom.igLoginModal.classList.add('open');
}

function closeIgLoginModal() {
  dom.igLoginModal.classList.remove('open');
  if (dom.igLogin2faContainer) dom.igLogin2faContainer.style.display = 'none';
  if (dom.igLogin2fa) dom.igLogin2fa.value = '';
  if (dom.btnConfirmIgLogin) {
    const span = dom.btnConfirmIgLogin.querySelector('span');
    if (span) span.textContent = 'Conectar';
  }
  state.isChallengePending = false;
  if (state.challengePollInterval) {
    clearInterval(state.challengePollInterval);
    state.challengePollInterval = null;
  }
}

async function submitChallengeCode() {
  const username = dom.igLoginUsername.value.trim();
  const code = dom.igLogin2fa.value.trim();

  if (!code) {
    showNotification('Por favor ingresa el código de verificación', 'error');
    return;
  }

  showLoading(dom.btnConfirmIgLogin);
  try {
    const res = await fetch('/api/instagram/challenge-submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, code })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Error al enviar código de desafío');

    showNotification('Código enviado. Completando inicio de sesión...');
    state.isChallengePending = false;
  } catch (err) {
    showNotification(err.message, 'error');
    hideLoading(dom.btnConfirmIgLogin);
  }
}

async function executeIgLogin() {
  if (state.isChallengePending) {
    submitChallengeCode();
    return;
  }

  const username = dom.igLoginUsername.value.trim();
  const password = dom.igLoginPassword.value;
  const verificationCode = dom.igLogin2fa.value.trim();

  if (!username || !password) {
    showNotification('Por favor ingresa usuario y contraseña de Instagram', 'error');
    return;
  }

  showLoading(dom.btnConfirmIgLogin);

  if (state.challengePollInterval) {
    clearInterval(state.challengePollInterval);
    state.challengePollInterval = null;
  }

  let isRequestActive = true;

  state.challengePollInterval = setInterval(async () => {
    if (!isRequestActive) {
      clearInterval(state.challengePollInterval);
      state.challengePollInterval = null;
      return;
    }
    try {
      const checkRes = await fetch(`/api/instagram/challenge-status/${encodeURIComponent(username)}`);
      if (checkRes.ok) {
        const checkData = await checkRes.json();
        if (checkData.pending) {
          state.isChallengePending = true;
          clearInterval(state.challengePollInterval);
          state.challengePollInterval = null;

          dom.igLogin2faContainer.style.display = 'block';
          dom.igLogin2fa.placeholder = `Código (${checkData.choice})`;
          dom.igLogin2fa.focus();

          hideLoading(dom.btnConfirmIgLogin);
          dom.btnConfirmIgLogin.querySelector('span').textContent = 'Confirmar Código';
          showNotification(`Se requiere verificación de seguridad por ${checkData.choice}. Ingresa el código recibido.`, 'info');
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, 2000);

  try {
    const payload = { username, password };
    if (verificationCode) {
      payload.verification_code = verificationCode;
    }

    const res = await fetch('/api/instagram/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    isRequestActive = false;
    if (state.challengePollInterval) {
      clearInterval(state.challengePollInterval);
      state.challengePollInterval = null;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Error al iniciar sesión');

    if (data.requires_2fa) {
      dom.igLogin2faContainer.style.display = 'block';
      dom.igLogin2fa.placeholder = 'Código 2FA de 6 dígitos';
      dom.igLogin2fa.focus();

      hideLoading(dom.btnConfirmIgLogin);
      dom.btnConfirmIgLogin.querySelector('span').textContent = 'Confirmar Código';
      showNotification('Se requiere autenticación de dos factores (2FA). Ingresa el código de tu app autenticadora o SMS.', 'info');
      return;
    }

    showNotification('¡Sesión iniciada exitosamente!');
    state.isIgConnected = true;
    updateIgButtonState();
    closeIgLoginModal();
  } catch (err) {
    showNotification(err.message, 'error');
    hideLoading(dom.btnConfirmIgLogin);
  } finally {
    isRequestActive = false;
    if (state.challengePollInterval) {
      clearInterval(state.challengePollInterval);
      state.challengePollInterval = null;
    }
  }
}

async function logoutInstagram() {
  try {
    const res = await fetch('/api/instagram/logout', { method: 'POST' });
    if (res.ok) {
      state.isIgConnected = false;
      updateIgButtonState();
      showNotification('Sesión cerrada.');
    }
  } catch (err) {
    console.error(err);
  }
}

async function executeInstagramUpload() {
  if (!_igTargetClip) return;
  const caption = dom.igCaption.value.trim();

  showLoading(dom.btnConfirmIg);

  try {
    const res = await fetch(`/api/clips/${encodeURIComponent(_igTargetClip)}/instagram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caption }),
    });

    const data = await res.json().catch(() => ({}));
    
    if (res.status === 401) {
       showNotification('La sesión expiró. Vuelve a iniciar sesión.', 'error');
       state.isIgConnected = false;
       updateIgButtonState();
       closeInstagramModal();
       openIgLoginModal();
       return;
    }
    
    if (!res.ok) throw new Error(data.message || 'Error al subir a Instagram');

    showNotification('Clip publicado en Instagram exitosamente!');
    closeInstagramModal();
  } catch (err) {
    showNotification(err.message, 'error');
  } finally {
    hideLoading(dom.btnConfirmIg);
  }
}

// ═══════════════════════════════════════════════════════════
// EVENT LISTENERS
// ═══════════════════════════════════════════════════════════

function init() {
  // ── Process Button ──
  dom.btnProcess.addEventListener('click', processVideo);

  // ── URL Input ──
  dom.urlInput.addEventListener('input', () => {
    dom.urlClear.classList.toggle('visible', dom.urlInput.value.length > 0);
  });

  dom.urlClear.addEventListener('click', () => {
    dom.urlInput.value = '';
    dom.urlClear.classList.remove('visible');
    dom.urlInput.focus();
  });

  // Allow Enter to submit
  dom.urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') processVideo();
  });

  // ── Config Toggle ──
  dom.configToggle.addEventListener('click', () => {
    dom.configToggle.classList.toggle('active');
    dom.configPanel.classList.toggle('open');
  });

  // ── Slider Displays ──
  dom.thresholdSlider.addEventListener('input', () => {
    dom.thresholdValue.textContent = dom.thresholdSlider.value;
  });

  dom.minDurSlider.addEventListener('input', () => {
    dom.minDurValue.textContent = parseFloat(dom.minDurSlider.value).toFixed(1);
  });

  dom.targetDurSlider.addEventListener('input', () => {
    const val = parseInt(dom.targetDurSlider.value);
    dom.targetDurValue.textContent = val === 0 ? 'Individual' : val;
  });

  // ── Gallery Event Delegation ──
  dom.clipsGrid.addEventListener('click', handleCardActions);
  dom.clipsGrid.addEventListener('mouseenter', handleCardHover, true);
  dom.clipsGrid.addEventListener('mouseleave', handleCardLeave, true);

  // ── Editor Modal ──
  dom.modalClose.addEventListener('click', closeEditor);

  dom.editorModal.addEventListener('click', (e) => {
    if (e.target === dom.editorModal) closeEditor();
  });

  // ── Timeline Handles ──
  makeHandleDraggable(dom.handleStart, 'start');
  makeHandleDraggable(dom.handleEnd, 'end');

  // ── Video Playhead ──
  dom.editorVideo.addEventListener('timeupdate', updatePlayhead);

  // ── Trim / Text Buttons ──
  dom.btnApplyTrim.addEventListener('click', applyTrim);
  dom.btnApplyText.addEventListener('click', applyText);

  // ── Text Controls ──
  dom.textInput.addEventListener('input', () => {
    state.textOverlay.text = dom.textInput.value;
    updateTextPreview();
  });

  dom.positionControl.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    dom.positionControl.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.textOverlay.position = btn.dataset.position;
    updateTextPreview();
  });

  dom.fontSizeSlider.addEventListener('input', () => {
    const val = parseInt(dom.fontSizeSlider.value);
    state.textOverlay.fontSize = val;
    dom.fontSizeValue.textContent = `${val}px`;
    updateTextPreview();
  });

  dom.colorPicker.addEventListener('input', () => {
    state.textOverlay.color = dom.colorPicker.value;
    dom.colorHex.textContent = dom.colorPicker.value;
    updateTextPreview();
  });

  // ── Delete Modal ──
  dom.btnCancelDelete.addEventListener('click', closeDeleteModal);
  dom.btnConfirmDelete.addEventListener('click', executeDelete);

  dom.deleteModal.addEventListener('click', (e) => {
    if (e.target === dom.deleteModal) closeDeleteModal();
  });

  // ── Global Instagram Login Modal ──
  dom.btnIgConnect.addEventListener('click', openIgLoginModal);
  dom.btnCancelIgLogin.addEventListener('click', closeIgLoginModal);
  dom.igLoginModalClose.addEventListener('click', closeIgLoginModal);
  dom.btnConfirmIgLogin.addEventListener('click', executeIgLogin);
  dom.btnIgLoginRetryApproval.addEventListener('click', (e) => {
    e.preventDefault();
    if (dom.igLogin2faContainer) dom.igLogin2faContainer.style.display = 'none';
    if (dom.igLogin2fa) dom.igLogin2fa.value = '';
    state.isChallengePending = false;
    if (state.challengePollInterval) {
      clearInterval(state.challengePollInterval);
      state.challengePollInterval = null;
    }
    executeIgLogin();
  });

  dom.igLoginModal.addEventListener('click', (e) => {
    if (e.target === dom.igLoginModal) closeIgLoginModal();
  });

  // ── Instagram Upload Modal ──
  dom.btnCancelIg.addEventListener('click', closeInstagramModal);
  dom.igModalClose.addEventListener('click', closeInstagramModal);
  dom.btnConfirmIg.addEventListener('click', executeInstagramUpload);
  
  dom.instagramModal.addEventListener('click', (e) => {
    if (e.target === dom.instagramModal) closeInstagramModal();
  });

  // ── Keyboard Shortcuts ──
  document.addEventListener('keydown', (e) => {
    // Escape closes modals
    if (e.key === 'Escape') {
      if (dom.deleteModal.classList.contains('open')) {
        closeDeleteModal();
      } else if (dom.igLoginModal.classList.contains('open')) {
        closeIgLoginModal();
      } else if (dom.instagramModal.classList.contains('open')) {
        closeInstagramModal();
      } else if (dom.editorModal.classList.contains('open')) {
        closeEditor();
      }
    }

    // Space toggles play/pause in editor (when not typing)
    if (e.key === ' ' && dom.editorModal.classList.contains('open')) {
      const tag = document.activeElement.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
        e.preventDefault();
        if (dom.editorVideo.paused) {
          dom.editorVideo.play();
        } else {
          dom.editorVideo.pause();
        }
      }
    }
  });
}

// ─── Initialize ───
document.addEventListener('DOMContentLoaded', () => {
  init();
  
  // Connect to SSE on load. If there's an active process, 
  // it will automatically resume updating the UI.
  connectSSE();
  
  // Check Instagram status
  checkInstagramStatus();
  
  // Load existing clips right away
  loadClips();
});
