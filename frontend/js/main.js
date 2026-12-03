(function(){
  // ---------- Theme (dark / light) ----------
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const themeIconMoon = document.getElementById('themeIconMoon');
  const themeIconSun = document.getElementById('themeIconSun');
  function applyTheme(theme){
    if(theme === 'light'){
      document.documentElement.setAttribute('data-theme', 'light');
      themeIconSun.style.display = 'none';
      themeIconMoon.style.display = '';
      themeToggleBtn.title = 'Switch to night mode';
    } else {
      document.documentElement.removeAttribute('data-theme');
      themeIconSun.style.display = '';
      themeIconMoon.style.display = 'none';
      themeToggleBtn.title = 'Switch to day mode';
    }
  }
  let savedTheme = 'dark';
  try { savedTheme = localStorage.getItem('vid-theme') || 'dark'; } catch(e){}
  applyTheme(savedTheme);
  themeToggleBtn.addEventListener('click', ()=>{
    const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(next);
    try { localStorage.setItem('vid-theme', next); } catch(e){}
  });

  const video = document.getElementById('video');
  const colorFillEl = document.getElementById('colorFillEl');
  const videoInput = document.getElementById('videoInput');
  const uploadZone = document.getElementById('uploadZone');
  const canvasWrap = document.getElementById('canvasWrap');
  const emptyState = document.getElementById('emptyState');
  const exportBtn = document.getElementById('exportBtn');
  const resetBtn = document.getElementById('resetBtn');
  const undoBtn = document.getElementById('undoBtn');
  const redoBtn = document.getElementById('redoBtn');
  const timelineBar = document.getElementById('timelineBar');
  const videoLane = document.getElementById('videoLane');
  const overlayLane = document.getElementById('overlayLane');
  const trimRuler = document.getElementById('trimRuler');
  const playhead = document.getElementById('playhead');
  const ioInHandle = document.getElementById('ioInHandle');
  const ioOutHandle = document.getElementById('ioOutHandle');
  const ioInTime = document.getElementById('ioInTime');
  const ioOutTime = document.getElementById('ioOutTime');
  const ioShadeLeft = document.getElementById('ioShadeLeft');
  const ioShadeRight = document.getElementById('ioShadeRight');
  const ioWorkbar = document.getElementById('ioWorkbar');
  const playheadTime = document.getElementById('playheadTime');
  const playheadLabel = document.getElementById('playheadLabel');
  const totalDurLabel = document.getElementById('totalDurLabel');
  const playBtn = document.getElementById('playBtn');
  const splitBtn = document.getElementById('splitBtn');
  const logoInput = document.getElementById('logoInput');
  const toast = document.getElementById('toast');
  const progressOverlay = document.getElementById('progressOverlay');
  const progressFill = document.getElementById('progressFill');
  const progressLabel = document.getElementById('progressLabel');
  const apiBaseInput = document.getElementById('apiBaseInput');
  const connEmail = document.getElementById('connEmail');
  const connPass = document.getElementById('connPass');
  const connectBtn = document.getElementById('connectBtn');
  const connDot = document.getElementById('connDot');
  const googleClientId = document.getElementById('googleClientId');
  const googleBtn = document.getElementById('googleBtn');
  const projectTitle = document.getElementById('projectTitle');

  const MAX_SOURCE_SECONDS = 60;
  const MAX_PROJECT_SECONDS = 300; // 5 min export cap
  const SAFE_INSET = 11; // % — matches .safe-zone-inner, used for align anchors too
  const DEFAULT_OVERLAY_LEN = 2; // seconds

  let authToken = null;
  let duration = 0;              // source video duration
  let segments = [];             // [{id, start, end}] source-time ranges, in output order
  let scrubTime = 0;             // current position on the OUTPUT timeline
  let clipLabelCounter = 0;      // assigns stable "Clip N" labels that never change when segments are reordered
  let projectDuration = 30;      // fixed target length of the timeline — set once on upload, editable anytime; overlay/track positions are always computed against this, not against segments' actual combined length, so trimming clips later never shifts overlay timing
  let inPoint = 0;               // export range start, seconds, within [0, projectDuration]
  let outPoint = 30;             // export range end, seconds, within [0, projectDuration]
  let currentRatio = '16/9';
  let currentVideoFile = null;
  let hasVideo = false;
  let highlightWindows = null;
  let overlays = [];             // {id, kind, type, el, timeStart, timeEnd, data:{...}}
  let selectedOverlay = null;
  let selectedSegment = null;
  let selectedAudioClip = null;
  const multiSelectedOverlays = new Set();
  const multiSelectedSegments = new Set();
  const multiSelectedAudioClips = new Set();
  let dragCtx = null;

  function showToast(msg){
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(()=>toast.classList.remove('show'), 2600);
  }
  function fmtTime(s){
    if(!isFinite(s)) return '00:00.0';
    const m = Math.floor(s/60);
    const sec = s%60;
    return String(m).padStart(2,'0')+':'+sec.toFixed(1).padStart(4,'0');
  }
  const FPS = 30;
  function fmtTimecode(s){
    if(!isFinite(s) || s<0) s = 0;
    const m = Math.floor(s/60);
    const sec = Math.floor(s%60);
    const f = Math.round((s-Math.floor(s))*FPS);
    return String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')+':'+String(f).padStart(2,'0');
  }
  function apiBase(){ return apiBaseInput.value.replace(/\/$/, ''); }
  function downloadBlob(blob, filename){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }
  // The fixed timeline length overlays/tracks are positioned against — set on upload,
  // editable anytime, deliberately independent of segment edits so trimming clips
  // later never shifts overlay timing on the timeline.
  function outputDuration(){
    return projectDuration;
  }
  // Actual combined duration of the uploaded/trimmed video segments (used for
  // source-time mapping and export/progress — NOT for timeline/overlay layout).
  function segmentsDuration(){
    if(segments.length === 0) return 0;
    return segments.reduce((sum,s)=>sum+(s.end-s.start), 0);
  }
  // Map a position on the OUTPUT timeline to {segment, sourceTime}
  function outputTimeToSource(t){
    let acc = 0;
    for(const seg of segments){
      const len = seg.end-seg.start;
      if(t <= acc+len || seg === segments[segments.length-1]){
        const local = Math.max(0, Math.min(len, t-acc));
        return { segment: seg, sourceTime: seg.start+local };
      }
      acc += len;
    }
    return { segment: segments[0], sourceTime: segments[0] ? segments[0].start : 0 };
  }
  // Cumulative output-time at the start of a given segment
  function segmentOutputStart(seg){
    let acc = 0;
    for(const s of segments){
      if(s === seg) return acc;
      acc += (s.end-s.start);
    }
    return 0;
  }

  // ---------- Project title (click to edit) ----------
  projectTitle.addEventListener('click', ()=>{
    projectTitle.contentEditable = 'true';
    projectTitle.focus();
    document.execCommand('selectAll', false, null);
  });
  projectTitle.addEventListener('blur', ()=>{
    projectTitle.contentEditable = 'false';
    projectTitle.textContent = projectTitle.textContent.trim() || 'Untitled';
  });
  projectTitle.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); projectTitle.blur(); } });

  // ---------- Undo / Redo (overlays + segments) ----------
  let history = [{overlays:[], segments:[]}];
  let historyIndex = 0;
  let restoringHistory = false;

  function snapshot(){
    return {
      overlays: overlays.map(o=>({ kind:o.kind, type:o.type, timeStart:o.timeStart, timeEnd:o.timeEnd, data: JSON.parse(JSON.stringify(o.data)) })),
      segments: JSON.parse(JSON.stringify(segments))
    };
  }
  function pushHistory(){
    if(restoringHistory) return;
    history = history.slice(0, historyIndex+1);
    history.push(snapshot());
    historyIndex = history.length-1;
    updateHistoryButtons();
  }
  function updateHistoryButtons(){
    undoBtn.disabled = historyIndex <= 0;
    redoBtn.disabled = historyIndex >= history.length-1;
  }
  function restoreSnapshot(snap){
    restoringHistory = true;
    overlays.forEach(o=>o.el.remove());
    overlays = [];
    selectedOverlay = null;
    elementControls.classList.remove('show');
    segments = JSON.parse(JSON.stringify(snap.segments));
    snap.overlays.forEach(item=>addOverlay(Object.assign({}, item.data, {kind:item.kind, type:item.type, timeStart:item.timeStart, timeEnd:item.timeEnd})));
    restoringHistory = false;
    updateHistoryButtons();
    renderVideoLane();
    renderOverlayLane();
  }
  undoBtn.addEventListener('click', ()=>{ if(historyIndex<=0) return; historyIndex--; restoreSnapshot(history[historyIndex]); });
  redoBtn.addEventListener('click', ()=>{ if(historyIndex>=history.length-1) return; historyIndex++; restoreSnapshot(history[historyIndex]); });

  // ---------- Login ----------
  async function connectAccount(){
    const email = connEmail.value.trim();
    const password = connPass.value;
    loginError.textContent = '';
    if(!email || !password){ loginError.textContent = 'Enter an email and password'; return; }
    connectBtn.disabled = true; connectBtn.textContent = 'Logging in…';
    try{
      const res = await fetch(apiBase()+'/api/auth/login', {
        method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({email, password})
      });
      const data = await res.json();
      if(!res.ok) throw new Error(data.error || 'Login failed');
      setConnected(data.user, data.token);
    }catch(err){
      loginError.textContent = err.message + ' — no account? Try the 7-day free trial instead.';
    }finally{
      connectBtn.disabled = false; connectBtn.textContent = 'Log in';
    }
  }
  connectBtn.addEventListener('click', connectAccount);

  function setConnected(user, token){
    authToken = token;
    accountLabel.textContent = user.email;
    loginWrap.style.display = 'none';
    trialWrap.style.display = 'none';
    connectedWrap.style.display = '';
    loginPopover.classList.remove('show');
    trialPopover.classList.remove('show');
    showToast('Connected to VID server');
  }

  const loginWrap = document.getElementById('loginWrap');
  const loginBtn = document.getElementById('loginBtn');
  const loginPopover = document.getElementById('loginPopover');
  const loginError = document.getElementById('loginError');
  const trialWrap = document.getElementById('trialWrap');
  const trialBtn = document.getElementById('trialBtn');
  const trialPopover = document.getElementById('trialPopover');
  const connectedWrap = document.getElementById('connectedWrap');
  const accountLabel = document.getElementById('accountLabel');

  loginBtn.addEventListener('click', e=>{ e.stopPropagation(); trialPopover.classList.remove('show'); loginPopover.classList.toggle('show'); });
  trialBtn.addEventListener('click', e=>{ e.stopPropagation(); loginPopover.classList.remove('show'); trialPopover.classList.toggle('show'); });
  document.addEventListener('click', e=>{
    if(!loginPopover.contains(e.target) && e.target!==loginBtn) loginPopover.classList.remove('show');
    if(!trialPopover.contains(e.target) && e.target!==trialBtn) trialPopover.classList.remove('show');
  });
  loginPopover.addEventListener('click', e=>e.stopPropagation());
  trialPopover.addEventListener('click', e=>e.stopPropagation());

  const trialStepEmail = document.getElementById('trialStepEmail');
  const trialStepCode = document.getElementById('trialStepCode');
  const trialEmail = document.getElementById('trialEmail');
  const trialCode = document.getElementById('trialCode');
  const trialCodeHint = document.getElementById('trialCodeHint');
  const trialSendBtn = document.getElementById('trialSendBtn');
  const trialVerifyBtn = document.getElementById('trialVerifyBtn');
  const trialError = document.getElementById('trialError');

  trialSendBtn.addEventListener('click', async ()=>{
    const email = trialEmail.value.trim();
    trialError.textContent = '';
    if(!email){ trialError.textContent = 'Enter your work email'; return; }
    trialSendBtn.disabled = true; trialSendBtn.textContent = 'Sending…';
    try{
      const res = await fetch(apiBase()+'/api/auth/trial/start', {
        method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({email})
      });
      const data = await res.json();
      if(!res.ok) throw new Error(data.error || 'Could not send the code');
      trialStepEmail.style.display = 'none';
      trialStepCode.style.display = 'block';
      trialCodeHint.textContent = data.devCode ? 'Dev mode (no SMTP configured) — code: '+data.devCode : 'Check '+email+' for your 6-digit code.';
    }catch(err){ trialError.textContent = err.message; }
    finally{ trialSendBtn.disabled = false; trialSendBtn.textContent = 'Send verification code'; }
  });
  trialVerifyBtn.addEventListener('click', async ()=>{
    const email = trialEmail.value.trim();
    const code = trialCode.value.trim();
    trialError.textContent = '';
    if(!code){ trialError.textContent = 'Enter the code from your email'; return; }
    trialVerifyBtn.disabled = true; trialVerifyBtn.textContent = 'Verifying…';
    try{
      const res = await fetch(apiBase()+'/api/auth/trial/verify', {
        method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({email, code})
      });
      const data = await res.json();
      if(!res.ok) throw new Error(data.error || 'Verification failed');
      setConnected(data.user, data.token);
    }catch(err){ trialError.textContent = err.message; }
    finally{ trialVerifyBtn.disabled = false; trialVerifyBtn.textContent = 'Verify & create account'; }
  });

  googleBtn.addEventListener('click', ()=>{
    const clientId = googleClientId.value.trim();
    if(!clientId){ showToast('Enter your deployment\'s Google Client ID'); return; }
    function launch(){
      google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          try{
            const res = await fetch(apiBase()+'/api/auth/google', {
              method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({credential: response.credential})
            });
            const data = await res.json();
            if(!res.ok) throw new Error(data.error || 'Google sign-in rejected by server');
            setConnected(data.user, data.token);
          }catch(err){ showToast('Google error: '+err.message); }
        }
      });
      google.accounts.id.prompt();
    }
    if(window.google && window.google.accounts) launch();
    else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = launch;
      script.onerror = ()=>showToast('Could not load the Google script (internet connection required)');
      document.head.appendChild(script);
    }
  });

  // ---------- Video upload (multiple files supported) ----------
  const uploadZoneText = document.getElementById('uploadZoneText');
  const uploadedFilesList = document.getElementById('uploadedFilesList');
  let videoFiles = {};   // fileId -> {file, url, duration, name}
  let activeFileId = null;

  uploadZone.addEventListener('click', ()=>videoInput.click());
  uploadZone.addEventListener('dragover', e=>{e.preventDefault(); uploadZone.style.borderColor='var(--accent)';});
  uploadZone.addEventListener('dragleave', ()=>{uploadZone.style.borderColor='var(--border)';});
  uploadZone.addEventListener('drop', e=>{
    e.preventDefault(); uploadZone.style.borderColor='var(--border)';
    if(e.dataTransfer.files.length) addVideoFiles(e.dataTransfer.files);
  });
  videoInput.addEventListener('change', e=>{
    if(e.target.files.length) addVideoFiles(e.target.files);
    videoInput.value = '';
  });

  function probeDuration(url){
    return new Promise(resolve=>{
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.onloadedmetadata = ()=>resolve(probe.duration);
      probe.onerror = ()=>resolve(null);
      probe.src = url;
    });
  }

  function renderFileList(){
    uploadedFilesList.innerHTML = '';
    Object.entries(videoFiles).forEach(([fileId, vf])=>{
      const chip = document.createElement('div');
      chip.className = 'file-chip';
      const name = document.createElement('span');
      name.className = 'file-name';
      name.textContent = vf.name;
      const remove = document.createElement('span');
      remove.className = 'file-remove';
      remove.textContent = '×';
      remove.addEventListener('click', ()=>removeVideoFile(fileId));
      chip.appendChild(name); chip.appendChild(remove);
      uploadedFilesList.appendChild(chip);
    });
  }

  function removeVideoFile(fileId){
    segments = segments.filter(s=>s.fileId!==fileId);
    delete videoFiles[fileId];
    renderFileList();
    if(Object.keys(videoFiles).length===0){
      hasVideo = false; emptyState.style.display = 'flex'; canvasWrap.classList.remove('has-video');
      exportBtn.disabled = true; uploadZone.classList.remove('compact');
      uploadZoneText.innerHTML = 'Any video format, max 60s each. Multiple files allowed.';
      activeFileId = null;
    }
    scrubTime = Math.min(scrubTime, outputDuration());
    buildRuler(); renderVideoLane(); renderOverlayLane(); updatePlayheadUI();
    pushHistory();
  }

  async function addVideoFiles(fileList){
    const files = Array.from(fileList);
    let addedAny = false;
    const wasFirstUpload = !hasVideo;
    let newDursSum = 0;
    for(const file of files){
      const url = URL.createObjectURL(file);
      const dur = await probeDuration(url);
      if(dur === null){ showToast('Could not read '+file.name); continue; }
      if(dur > MAX_SOURCE_SECONDS + 0.5){
        showToast(file.name+' is too long ('+dur.toFixed(1)+'s) — 60s max. Skipped.');
        continue;
      }
      const fileId = 'file'+Math.random().toString(36).slice(2,9);
      videoFiles[fileId] = {file, url, duration:dur, name:file.name};
      segments.push({id:'seg'+Math.random().toString(36).slice(2,7), fileId, start:0, end:dur, panX:0, panY:0, zoom:1, volume:100, label:'Clip '+(++clipLabelCounter)});
      addedAny = true;
      newDursSum += dur;
    }
    if(!addedAny) return;
    highlightWindows = null;
    renderFileList();
    hasVideo = true; emptyState.style.display = 'none'; canvasWrap.classList.add('has-video');
    exportBtn.disabled = false;
    uploadZone.classList.add('compact');
    uploadZoneText.innerHTML = 'Add more videos';
    if(wasFirstUpload){
      openLengthConfirmModal(Math.min(MAX_PROJECT_SECONDS, Math.max(5, Math.round(newDursSum))));
    }
    buildRuler(); renderVideoLane(); renderOverlayLane();
    await updatePlayheadUI();
    pushHistory();
  }

  // ---------- Audio upload (standalone clips placed on the Audio track) ----------
  const audioUploadZone = document.getElementById('audioUploadZone');
  const audioInput = document.getElementById('audioInput');
  const uploadedAudioList = document.getElementById('uploadedAudioList');
  let audioClips = []; // {id, url, name, duration, timeStart, timeEnd}

  audioUploadZone.addEventListener('click', ()=>audioInput.click());
  audioInput.addEventListener('change', e=>{
    if(e.target.files.length) addAudioFiles(e.target.files);
    audioInput.value = '';
  });

  function probeAudioDuration(url){
    return new Promise(resolve=>{
      const a = document.createElement('audio');
      a.preload = 'metadata';
      a.onloadedmetadata = ()=>resolve(a.duration);
      a.onerror = ()=>resolve(null);
      a.src = url;
    });
  }

  async function addAudioFiles(fileList){
    if(!hasVideo){ showToast('Upload a video first — audio clips are placed on its timeline'); return; }
    const files = Array.from(fileList);
    for(const file of files){
      const url = URL.createObjectURL(file);
      const dur = await probeAudioDuration(url);
      if(dur === null){ showToast('Could not read '+file.name); continue; }
      const total = outputDuration();
      const clipLen = Math.min(dur, total);
      audioClips.push({
        id:'aud'+Math.random().toString(36).slice(2,9), url, name:file.name, duration:dur,
        timeStart: Math.min(scrubTime, Math.max(0,total-clipLen)),
        timeEnd: Math.min(total, scrubTime+clipLen),
        volume:100
      });
    }
    renderAudioFileList();
    renderAudioLane();
    pushHistory();
  }

  // Adds a remote audio track (e.g. a suggested Jamendo preview) as if it had been uploaded.
  async function addAudioFromUrl(url, name){
    try{
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const dur = await probeAudioDuration(blobUrl);
      if(!dur) return null;
      const total = outputDuration() || dur;
      audioClips.push({
        id:'aud'+Math.random().toString(36).slice(2,9), url:blobUrl, name, duration:dur,
        timeStart: 0, timeEnd: Math.min(total, dur), volume:100
      });
      renderAudioFileList();
      renderAudioLane();
      return dur;
    }catch(err){ return null; }
  }

  function renderAudioFileList(){
    uploadedAudioList.innerHTML = '';
    audioClips.forEach(clip=>{
      const chip = document.createElement('div');
      chip.className = 'file-chip';
      const name = document.createElement('span');
      name.className = 'file-name';
      name.textContent = clip.name;
      const remove = document.createElement('span');
      remove.className = 'file-remove';
      remove.textContent = '×';
      remove.addEventListener('click', ()=>{
        audioClips = audioClips.filter(c=>c!==clip);
        renderAudioFileList();
        renderAudioLane();
        pushHistory();
      });
      chip.appendChild(name); chip.appendChild(remove);
      uploadedAudioList.appendChild(chip);
    });
  }

  const audioClipPlayer = document.getElementById('audioClipPlayer');
  let activeAudioClipId = null;
  function applyAudioClipPlayback(){
    const active = audioClips.find(c => scrubTime >= c.timeStart && scrubTime <= c.timeEnd);
    if(!active){
      if(activeAudioClipId){ audioClipPlayer.pause(); activeAudioClipId = null; }
      return;
    }
    const localTime = scrubTime - active.timeStart;
    if(activeAudioClipId !== active.id){
      activeAudioClipId = active.id;
      audioClipPlayer.src = active.url;
      audioClipPlayer.currentTime = localTime;
    } else if(Math.abs(audioClipPlayer.currentTime - localTime) > 0.35){
      audioClipPlayer.currentTime = localTime;
    }
    audioClipPlayer.volume = (active.volume!==undefined ? active.volume : 100)/100;
    if(isPlayingPreview) audioClipPlayer.play().catch(()=>{});
    else audioClipPlayer.pause();
  }

  async function ensureFileLoaded(fileId){
    if(!fileId || activeFileId === fileId) return;
    activeFileId = fileId;
    video.src = videoFiles[fileId].url;
    await new Promise(res=>{ video.onloadedmetadata = res; });
  }

  video.addEventListener('error', ()=>{
    showToast('This video can\'t be played by the browser (unsupported codec, e.g. HEVC/H.265). Try exporting as H.264.');
  });

  // ---------- Export format ----------
  const safeZoneToggle = document.getElementById('safeZoneToggle');
  const safeZoneGuide = document.getElementById('safeZoneGuide');
  const safeZoneInner = document.getElementById('safeZoneInner');
  const safeTicks = [document.getElementById('tickTop'), document.getElementById('tickBottom'), document.getElementById('tickLeft'), document.getElementById('tickRight')];
  safeZoneToggle.addEventListener('change', ()=>{
    const on = safeZoneToggle.checked;
    safeZoneGuide.classList.toggle('show', on);
    safeZoneInner.classList.toggle('show', on);
    safeTicks.forEach(t=>t.classList.toggle('show', on));
  });

  document.querySelectorAll('.ratio-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      document.querySelectorAll('.ratio-btn').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      currentRatio = btn.dataset.ratio;
      canvasWrap.style.aspectRatio = currentRatio;
      emptyState.innerHTML = 'Load a video to get started.<br><b>Current target format: '+currentRatio.replace('/',':')+'</b>';
      applyVideoFraming();
    });
  });

  // ---------- Video editing mode: Manual / Automatic ----------
  const modeManualBtn = document.getElementById('modeManualBtn');
  const modeAutoBtn = document.getElementById('modeAutoBtn');
  const manualModePanel = document.getElementById('manualModePanel');
  const autoModePanel = document.getElementById('autoModePanel');
  const autoModeStatus = document.getElementById('autoModeStatus');
  function setMontageMode(mode){
    modeManualBtn.classList.toggle('active', mode==='manual');
    modeAutoBtn.classList.toggle('active', mode==='auto');
    manualModePanel.style.display = mode==='manual' ? 'block' : 'none';
    autoModePanel.style.display = mode==='auto' ? 'block' : 'none';
  }
  modeManualBtn.addEventListener('click', ()=>setMontageMode('manual'));
  modeAutoBtn.addEventListener('click', ()=>setMontageMode('auto'));

  // ---------- Automatic assembly: local audio-energy + motion analysis, no AI/backend ----------
  const autoConfigureBtn = document.getElementById('autoConfigureBtn');
  const autoAssembleModal = document.getElementById('autoAssembleModal');
  const autoAssembleCloseBtn = document.getElementById('autoAssembleCloseBtn');
  const autoStepConfig = document.getElementById('autoStepConfig');
  const autoStepMusicAsk = document.getElementById('autoStepMusicAsk');
  const autoStepMusicPick = document.getElementById('autoStepMusicPick');
  const autoStepProgress = document.getElementById('autoStepProgress');
  const autoProgressText = document.getElementById('autoProgressText');
  const autoLenSlider = document.getElementById('autoLenSlider');
  const autoLenLabel = document.getElementById('autoLenLabel');
  const autoMusicNote = document.getElementById('autoMusicNote');
  const autoGenerateBtn = document.getElementById('autoGenerateBtn');
  const autoMusicNoBtn = document.getElementById('autoMusicNoBtn');
  const autoMusicYesBtn = document.getElementById('autoMusicYesBtn');
  const autoMusicSkipBtn = document.getElementById('autoMusicSkipBtn');
  const autoMusicList = document.getElementById('autoMusicList');
  const autoMusicLicenseNote = document.getElementById('autoMusicLicenseNote');
  let autoEnergyLevel = 'medium';

  function autoShowStep(step){
    autoStepConfig.style.display = step==='config' ? 'block' : 'none';
    autoStepMusicAsk.style.display = step==='musicAsk' ? 'block' : 'none';
    autoStepMusicPick.style.display = step==='musicPick' ? 'block' : 'none';
    autoStepProgress.style.display = step==='progress' ? 'block' : 'none';
  }

  autoConfigureBtn.addEventListener('click', ()=>{
    if(Object.keys(videoFiles).length===0){ showToast('Load a video first'); return; }
    autoLenSlider.value = 10;
    autoLenLabel.textContent = '10s';
    document.querySelectorAll('.energy-btn').forEach(b=>b.classList.toggle('active', b.dataset.energy==='medium'));
    autoEnergyLevel = 'medium';
    autoMusicNote.textContent = audioClips.length>0
      ? 'A music track is already on your Audio lane — cuts will be aligned to its beat.'
      : "No music track yet — we'll ask about that after you click Generate.";
    autoShowStep('config');
    autoAssembleModal.classList.add('show');
  });
  autoAssembleCloseBtn.addEventListener('click', ()=>autoAssembleModal.classList.remove('show'));
  autoAssembleModal.addEventListener('click', e=>{ if(e.target===autoAssembleModal) autoAssembleModal.classList.remove('show'); });
  autoLenSlider.addEventListener('input', ()=>{ autoLenLabel.textContent = autoLenSlider.value+'s'; });
  document.querySelectorAll('.energy-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      document.querySelectorAll('.energy-btn').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      autoEnergyLevel = btn.dataset.energy;
    });
  });

  // ---- Signal analysis: audio RMS energy + frame-difference motion, sampled every ~0.5s ----
  async function analyzeFileEnergy(fileId, onProgress){
    const vf = videoFiles[fileId];
    const step = 0.5;
    const n = Math.max(1, Math.floor(vf.duration/step));
    const windows = [];

    // Audio RMS via decodeAudioData (fast, no playback needed)
    let audioLevels = null;
    try{
      const buf = await vf.file.arrayBuffer();
      const actx = new (window.AudioContext||window.webkitAudioContext)();
      const audioBuf = await actx.decodeAudioData(buf.slice(0));
      const data = audioBuf.getChannelData(0);
      const sr = audioBuf.sampleRate;
      audioLevels = [];
      for(let i=0;i<n;i++){
        const s = Math.floor(i*step*sr), e = Math.min(data.length, Math.floor((i+1)*step*sr));
        let sum=0; for(let j=s;j<e;j+=4){ sum += data[j]*data[j]; }
        audioLevels.push(Math.sqrt(sum/Math.max(1,(e-s)/4)));
      }
      actx.close();
    }catch(err){ audioLevels = new Array(n).fill(0); }

    // Motion via low-res frame sampling + pixel diff
    const probe = document.createElement('video');
    probe.muted = true; probe.src = vf.url;
    await new Promise(res=>{ probe.onloadedmetadata = res; });
    const c = document.createElement('canvas');
    c.width = 32; c.height = 18;
    const cx = c.getContext('2d', {willReadFrequently:true});
    let prevFrame = null;
    const motionLevels = [];
    for(let i=0;i<n;i++){
      const t = Math.min(vf.duration-0.05, i*step);
      probe.currentTime = t;
      await new Promise(res=>{ probe.onseeked = res; });
      cx.drawImage(probe, 0, 0, 32, 18);
      const frame = cx.getImageData(0,0,32,18).data;
      if(prevFrame){
        let diff=0;
        for(let p=0;p<frame.length;p+=4){ diff += Math.abs(frame[p]-prevFrame[p]); }
        motionLevels.push(diff/(32*18*255));
      } else motionLevels.push(0);
      prevFrame = frame;
      if(onProgress) onProgress();
    }

    const maxA = Math.max(0.001, ...audioLevels), maxM = Math.max(0.001, ...motionLevels);
    for(let i=0;i<n;i++){
      const a = audioLevels[i]/maxA, m = motionLevels[i]/maxM;
      windows.push({ fileId, t: i*step, len: step, score: a*0.5 + m*0.5 });
    }
    return windows;
  }

  // Picks non-overlapping windows to fill targetDuration, biased by energy level.
  function pickSegmentsByScore(allWindows, targetDuration, energyLevel){
    const sorted = [...allWindows].sort((a,b)=>b.score-a.score);
    const chunkLen = energyLevel==='high' ? 1.0 : energyLevel==='low' ? 3.0 : 1.75;
    const used = []; // {fileId, start, end}
    let total = 0;
    for(const w of sorted){
      if(total >= targetDuration) break;
      const start = w.t, end = Math.min(w.t+chunkLen, videoFiles[w.fileId].duration);
      if(end-start < 0.3) continue;
      const overlaps = used.some(u=>u.fileId===w.fileId && start < u.end+0.15 && end > u.start-0.15);
      if(overlaps) continue;
      used.push({fileId:w.fileId, start, end});
      total += (end-start);
    }
    used.sort((a,b)=> (a.fileId===b.fileId ? a.start-b.start : 0));
    // trim the last piece so total matches the requested length closely
    let acc = 0;
    const final = [];
    for(const u of used){
      const remaining = targetDuration - acc;
      if(remaining <= 0) break;
      const len = Math.min(u.end-u.start, remaining);
      final.push({fileId:u.fileId, start:u.start, end:u.start+len});
      acc += len;
    }
    return final;
  }

  // ---- Beat detection: simple energy-onset peak-picking (DSP, not ML) ----
  async function detectBeats(audioClip){
    try{
      const res = await fetch(audioClip.url);
      const buf = await res.arrayBuffer();
      const actx = new (window.AudioContext||window.webkitAudioContext)();
      const audioBuf = await actx.decodeAudioData(buf);
      const data = audioBuf.getChannelData(0);
      const sr = audioBuf.sampleRate;
      const hop = Math.floor(sr*0.02); // 20ms hops
      const energy = [];
      for(let i=0;i<data.length;i+=hop){
        let sum=0; const end=Math.min(data.length,i+hop);
        for(let j=i;j<end;j++) sum += data[j]*data[j];
        energy.push(Math.sqrt(sum/(end-i)));
      }
      const windowSize = 43; // ~0.86s rolling average
      const beats = [];
      for(let i=windowSize;i<energy.length-1;i++){
        let avg=0; for(let j=i-windowSize;j<i;j++) avg += energy[j];
        avg /= windowSize;
        if(energy[i] > avg*1.3 && energy[i] > energy[i-1] && energy[i] >= energy[i+1]){
          const t = (i*hop)/sr;
          if(beats.length===0 || t-beats[beats.length-1] > 0.25) beats.push(t);
        }
      }
      actx.close();
      return beats;
    }catch(err){ return []; }
  }
  function snapToNearestBeat(t, beats){
    if(!beats || beats.length===0) return t;
    let best = beats[0], bestDiff = Math.abs(t-best);
    for(const b of beats){ const d=Math.abs(t-b); if(d<bestDiff){ best=b; bestDiff=d; } }
    return bestDiff < 0.35 ? best : t;
  }

  async function runAutoAssemble(){
    autoShowStep('progress');
    const fileIds = Object.keys(videoFiles);
    const targetDuration = parseInt(autoLenSlider.value,10);

    let allWindows = [];
    let done = 0;
    const totalWindows = fileIds.reduce((s,id)=>s+Math.max(1,Math.floor(videoFiles[id].duration/0.5)),0);
    for(const fileId of fileIds){
      const ws = await analyzeFileEnergy(fileId, ()=>{ done++; autoProgressText.textContent = 'Analyzing clips… '+Math.round(done/totalWindows*100)+'%'; });
      allWindows = allWindows.concat(ws);
    }

    autoProgressText.textContent = 'Selecting the best moments…';
    let picks = pickSegmentsByScore(allWindows, targetDuration, autoEnergyLevel);

    if(audioClips.length>0){
      autoProgressText.textContent = 'Syncing cuts to your music…';
      const beats = await detectBeats(audioClips[0]);
      let cursor = 0;
      for(const p of picks){
        const len = p.end-p.start;
        cursor += len;
      }
      // Snap cumulative cut points (in the OUTPUT timeline) to the nearest beat
      let outT = 0;
      for(let i=0;i<picks.length;i++){
        const len = picks[i].end - picks[i].start;
        const snappedEnd = snapToNearestBeat(outT+len, beats);
        const newLen = Math.max(0.3, snappedEnd - outT);
        picks[i].end = picks[i].start + Math.min(newLen, videoFiles[picks[i].fileId].duration-picks[i].start);
        outT += (picks[i].end - picks[i].start);
      }
    }

    if(picks.length===0){ autoProgressText.textContent = 'Could not find enough usable footage.'; setTimeout(()=>autoShowStep('config'),1500); return; }

    segments = picks.map(p=>({id:'seg'+Math.random().toString(36).slice(2,7), fileId:p.fileId, start:p.start, end:p.end, panX:0, panY:0, zoom:1, volume:100, label:'Clip '+(++clipLabelCounter)}));
    const newTotal = segments.reduce((s,x)=>s+(x.end-x.start),0);
    projectDuration = Math.min(MAX_PROJECT_SECONDS, Math.max(1, Math.round(newTotal)));
    inPoint = 0; outPoint = projectDuration;
    scrubTime = 0;
    buildRuler(); renderVideoLane(); renderOverlayLane(); await updatePlayheadUI(); pushHistory();
    autoAssembleModal.classList.remove('show');
    showToast('Assembled '+segments.length+' clip(s) into '+fmtMMSS(newTotal));
  }

  autoGenerateBtn.addEventListener('click', ()=>{
    if(audioClips.length>0){ runAutoAssemble(); return; }
    autoShowStep('musicAsk');
  });
  autoMusicNoBtn.addEventListener('click', ()=>runAutoAssemble());
  autoMusicYesBtn.addEventListener('click', async ()=>{
    autoMusicLicenseNote.textContent = 'Preview only — royalty-free licensing available via Jamendo Licensing (paid) for commercial use.';
    autoMusicList.innerHTML = '<div class="hint">Loading suggestions…</div>';
    autoShowStep('musicPick');
    try{
      const res = await fetch(apiBase()+'/api/jamendo/search?mood=corporate');
      const data = await res.json();
      if(!res.ok || !data.tracks || data.tracks.length===0){
        autoMusicList.innerHTML = '<div class="hint">No suggestions available right now (server-side Jamendo key may not be configured). You can skip and add your own track instead.</div>';
        return;
      }
      autoMusicList.innerHTML = '';
      data.tracks.forEach(track=>{
        const item = document.createElement('div');
        item.className = 'workspace-item';
        item.innerHTML = '<div><div class="workspace-item-name">'+track.name+'</div><div class="workspace-item-meta">'+track.artist+'</div></div>'+
          '<button class="btn" data-id="'+track.id+'">Use this</button>';
        item.querySelector('button').addEventListener('click', async ()=>{
          autoProgressText.textContent = 'Adding track…';
          const dur = await addAudioFromUrl(track.previewUrl, track.name);
          if(dur) runAutoAssemble();
        });
        autoMusicList.appendChild(item);
      });
    }catch(err){
      autoMusicList.innerHTML = '<div class="hint">Could not reach the music suggestion service.</div>';
    }
  });
  autoMusicSkipBtn.addEventListener('click', ()=>runAutoAssemble());

  // ---------- Auto captions (Whisper, fully local via Transformers.js — no server, no per-use cost) ----------
  const autoCaptionsBtn = document.getElementById('autoCaptionsBtn');
  const autoCaptionsModal = document.getElementById('autoCaptionsModal');
  const autoCaptionsCloseBtn = document.getElementById('autoCaptionsCloseBtn');
  const acStepConfig = document.getElementById('acStepConfig');
  const acStepProgress = document.getElementById('acStepProgress');
  const acStepError = document.getElementById('acStepError');
  const acProgressText = document.getElementById('acProgressText');
  const acErrorText = document.getElementById('acErrorText');
  const acLangSelect = document.getElementById('acLangSelect');
  const acGenerateBtn = document.getElementById('acGenerateBtn');
  const acRetryBtn = document.getElementById('acRetryBtn');
  let whisperPipelinePromise = null;

  function acShowStep(step){
    acStepConfig.style.display = step==='config' ? 'block' : 'none';
    acStepProgress.style.display = step==='progress' ? 'block' : 'none';
    acStepError.style.display = step==='error' ? 'block' : 'none';
  }
  autoCaptionsBtn.addEventListener('click', ()=>{
    if(!hasVideo){ showToast('Load a video first'); return; }
    acShowStep('config');
    autoCaptionsModal.classList.add('show');
  });
  autoCaptionsCloseBtn.addEventListener('click', ()=>autoCaptionsModal.classList.remove('show'));
  autoCaptionsModal.addEventListener('click', e=>{ if(e.target===autoCaptionsModal) autoCaptionsModal.classList.remove('show'); });
  acRetryBtn.addEventListener('click', ()=>acShowStep('config'));

  // Decodes a video file's audio and returns a 16kHz mono Float32Array for the
  // [startSec, endSec) window — the input format Whisper/Transformers.js expects.
  async function extractAudio16k(file, startSec, endSec){
    const arrBuf = await file.arrayBuffer();
    const decodeCtx = new (window.AudioContext||window.webkitAudioContext)();
    const decoded = await decodeCtx.decodeAudioData(arrBuf.slice(0));
    decodeCtx.close();
    const sr = decoded.sampleRate;
    const s = Math.max(0, Math.floor(startSec*sr));
    const e = Math.min(decoded.length, Math.floor(endSec*sr));
    const len = Math.max(1, e-s);

    const offline = new OfflineAudioContext(1, Math.ceil(len*16000/sr), 16000);
    const buf = offline.createBuffer(1, len, sr);
    const channel = decoded.numberOfChannels>1
      ? averageChannels(decoded, s, e)
      : decoded.getChannelData(0).slice(s, e);
    buf.copyToChannel(channel, 0);
    const src = offline.createBufferSource();
    src.buffer = buf;
    src.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  }
  function averageChannels(decoded, s, e){
    const n = e-s;
    const out = new Float32Array(n);
    const chans = [];
    for(let c=0;c<decoded.numberOfChannels;c++) chans.push(decoded.getChannelData(c));
    for(let i=0;i<n;i++){
      let sum=0; for(const ch of chans) sum += ch[s+i];
      out[i] = sum/chans.length;
    }
    return out;
  }

  async function getWhisperPipeline(onProgress){
    if(whisperPipelinePromise) return whisperPipelinePromise;
    whisperPipelinePromise = (async ()=>{
      const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.0');
      return pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        progress_callback: (p)=>{
          if(onProgress && p.status==='progress') onProgress(Math.round(p.progress||0));
        }
      });
    })();
    return whisperPipelinePromise;
  }

  acGenerateBtn.addEventListener('click', async ()=>{
    acShowStep('progress');
    acProgressText.textContent = 'Loading speech model (first time only, ~75MB)…';
    let transcriber;
    try{
      transcriber = await getWhisperPipeline(pct=>{ acProgressText.textContent = 'Loading speech model… '+pct+'%'; });
    }catch(err){
      acErrorText.textContent = 'Could not load the speech model: '+err.message+'. Check your internet connection.';
      acShowStep('error');
      return;
    }

    const lang = acLangSelect.value;
    const videoSegs = segments.filter(s=>s.type!=='color');
    let createdAny = false;
    for(let i=0;i<videoSegs.length;i++){
      const seg = videoSegs[i];
      const vf = videoFiles[seg.fileId];
      if(!vf || !vf.file) continue; // skip clips without an original File (e.g. remote Pixabay/Jamendo sources without a File handle)
      acProgressText.textContent = 'Transcribing clip '+(i+1)+' of '+videoSegs.length+'…';
      try{
        const audio = await extractAudio16k(vf.file, seg.start, seg.end);
        const opts = { return_timestamps:true, chunk_length_s:30 };
        if(lang!=='auto') opts.language = lang;
        const result = await transcriber(audio, opts);
        const chunks = (result.chunks && result.chunks.length) ? result.chunks : (result.text ? [{text:result.text, timestamp:[0, seg.end-seg.start]}] : []);
        const outBase = segmentOutputStart(seg);
        for(const chunk of chunks){
          const text = (chunk.text||'').trim();
          if(!text) continue;
          const [cs, ce] = chunk.timestamp || [0, seg.end-seg.start];
          const timeStart = outBase + Math.max(0, cs);
          const timeEnd = outBase + Math.min(seg.end-seg.start, ce!=null ? ce : (seg.end-seg.start));
          if(timeEnd <= timeStart) continue;
          addOverlay({type:'text', kind:'subtitle', content:text, xPct:50, yPct:88, size:18, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:true, motion:'fadeIn', timeStart, timeEnd});
          createdAny = true;
        }
      }catch(err){
        console.error('[auto-captions] clip failed', err);
      }
    }

    if(!createdAny){
      acErrorText.textContent = 'No speech was detected, or the clips could not be processed.';
      acShowStep('error');
      return;
    }
    renderOverlayLane();
    pushHistory();
    autoCaptionsModal.classList.remove('show');
    showToast('Captions added');
  });

  // ---------- Templates ----------
  const TEMPLATE_CATEGORIES = {
    simple: [
      {name:'Centered title', desc:'Single line, mid-lower third', items:[
        {kind:'title', content:'Your headline', xPct:50, yPct:80, size:28, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'fadeIn'}
      ]},
      {name:'Title + subtitle', desc:'Two lines, centered', items:[
        {kind:'title', content:'Your headline', xPct:50, yPct:76, size:26, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'fadeIn'},
        {kind:'subtitle', content:'Supporting line', xPct:50, yPct:86, size:15, color:'#8b7bff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'fadeIn'}
      ]},
      {name:'Top label', desc:'Small tag, top of frame', items:[
        {kind:'textblock', content:'NEW', xPct:18, yPct:14, size:16, color:'#8b7bff', font:"-apple-system,Arial,sans-serif", bg:true, motion:'fadeIn'}
      ]},
      {name:'Minimal caption', desc:'Bottom-left, no background', items:[
        {kind:'subtitle', content:'Caption text', xPct:22, yPct:88, size:16, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'fadeIn'}
      ]}
    ],
    classic: [
      {name:'Interview lower-third', desc:'Name + title banner', items:[
        {kind:'title', content:'First Last Name', xPct:50, yPct:78, size:26, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'slideUp'},
        {kind:'subtitle', content:'Role — Company', xPct:50, yPct:88, size:16, color:'#8b7bff', font:"-apple-system,Arial,sans-serif", bg:true, motion:'slideUp'}
      ]},
      {name:'Event banner', desc:'Title + date, top', items:[
        {kind:'title', content:'EVENT NAME', xPct:50, yPct:15, size:30, color:'#ffffff', font:"Georgia,serif", bg:false, motion:'slideUp'},
        {kind:'subtitle', content:'Sept 12–14, 2026', xPct:50, yPct:24, size:16, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'slideUp'}
      ]},
      {name:'Tutorial step', desc:'Step tag + title', items:[
        {kind:'textblock', content:'Step 1', xPct:50, yPct:15, size:20, color:'#8b7bff', font:"'Courier New',monospace", bg:false, motion:'slideUp'},
        {kind:'title', content:'Tutorial title', xPct:50, yPct:22, size:28, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'slideUp'}
      ]},
      {name:'Boxed quote', desc:'Centered text on a bar', items:[
        {kind:'title', content:'"Quote goes here"', xPct:50, yPct:50, size:24, color:'#ffffff', font:"Georgia,serif", bg:true, motion:'slideUp'}
      ]},
      {name:'Name plate', desc:'Bottom-left banner', items:[
        {kind:'title', content:'Name', xPct:22, yPct:84, size:22, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:true, motion:'slideUp'},
        {kind:'subtitle', content:'Title', xPct:22, yPct:91, size:13, color:'#8b7bff', font:"-apple-system,Arial,sans-serif", bg:true, motion:'slideUp'}
      ]}
    ],
    creative: [
      {name:'Diagonal accent', desc:'Offset title, bold color', items:[
        {kind:'title', content:'Big Statement', xPct:30, yPct:30, size:32, color:'#8b7bff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'slideLeft'}
      ]},
      {name:'Sticker tag', desc:'Playful corner label', items:[
        {kind:'textblock', content:'★ FEATURED', xPct:78, yPct:16, size:14, color:'#0a0a0a', font:"-apple-system,Arial,sans-serif", bg:true, motion:'slideLeft'}
      ]},
      {name:'Mono headline', desc:'Typewriter-style title', items:[
        {kind:'title', content:'code. create. ship.', xPct:50, yPct:50, size:24, color:'#8b7bff', font:"'Courier New',monospace", bg:false, motion:'slideLeft'}
      ]},
      {name:'Split caption', desc:'Two-tone stacked text', items:[
        {kind:'title', content:'PART ONE', xPct:50, yPct:70, size:22, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'slideLeft'},
        {kind:'subtitle', content:'the beginning', xPct:50, yPct:79, size:14, color:'#8b7bff', font:"'Courier New',monospace", bg:false, motion:'slideLeft'}
      ]},
      {name:'Color block caption', desc:'High-contrast bottom bar', items:[
        {kind:'subtitle', content:'Limited time only', xPct:50, yPct:90, size:16, color:'#0a0a0a', font:"-apple-system,Arial,sans-serif", bg:true, motion:'slideLeft'}
      ]},
      {name:'Asymmetric duo', desc:'Title left, tag right', items:[
        {kind:'title', content:'New drop', xPct:28, yPct:82, size:24, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'slideLeft'},
        {kind:'textblock', content:'2026', xPct:80, yPct:82, size:16, color:'#8b7bff', font:"'Courier New',monospace", bg:false, motion:'slideLeft'}
      ]}
    ],
    playful: [
      {name:'Bouncy badge', desc:'Small round tag, top-left', items:[
        {kind:'textblock', content:'✨ New!', xPct:18, yPct:15, size:16, color:'#0a0a0a', font:"-apple-system,Arial,sans-serif", bg:true, motion:'scaleIn'}
      ]},
      {name:'Wiggle title', desc:'Big fun centered title', items:[
        {kind:'title', content:'Say hello! 👋', xPct:50, yPct:50, size:34, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'scaleIn'}
      ]},
      {name:'Celebration caption', desc:'Bottom banner with emoji', items:[
        {kind:'subtitle', content:'🎉 You made it!', xPct:50, yPct:88, size:18, color:'#0a0a0a', font:"-apple-system,Arial,sans-serif", bg:true, motion:'scaleIn'}
      ]},
      {name:'Duo pop', desc:'Title + playful tag together', items:[
        {kind:'title', content:'Fun stuff ahead', xPct:50, yPct:74, size:26, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'scaleIn'},
        {kind:'textblock', content:'swipe up', xPct:50, yPct:86, size:13, color:'#0a0a0a', font:"-apple-system,Arial,sans-serif", bg:true, motion:'scaleIn'}
      ]}
    ],
    bold: [
      {name:'Massive headline', desc:'Oversized centered statement', items:[
        {kind:'title', content:'HUGE NEWS', xPct:50, yPct:50, size:52, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'popBold'}
      ]},
      {name:'Shout corner', desc:'All-caps, high impact', items:[
        {kind:'title', content:'DON\u2019T MISS OUT', xPct:50, yPct:20, size:30, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:true, motion:'popBold'}
      ]},
      {name:'Block statement', desc:'Full-width bar, bold weight', items:[
        {kind:'title', content:'THE DROP IS HERE', xPct:50, yPct:50, size:26, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:true, motion:'popBold'}
      ]},
      {name:'Impact number', desc:'Giant stat, centered', items:[
        {kind:'title', content:'100%', xPct:50, yPct:42, size:56, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'popBold'},
        {kind:'subtitle', content:'guaranteed', xPct:50, yPct:62, size:16, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'popBold'}
      ]}
    ],
    modern: [
      {name:'Executive title', desc:'Serif, centered, formal', items:[
        {kind:'title', content:'Name Surname', xPct:50, yPct:80, size:24, color:'#ffffff', font:"Georgia,serif", bg:false, motion:'slideDown'},
        {kind:'subtitle', content:'Chief Officer, Company', xPct:50, yPct:88, size:14, color:'#ffffff', font:"Georgia,serif", bg:false, motion:'slideDown'}
      ]},
      {name:'Report header', desc:'Title + date, top-left', items:[
        {kind:'title', content:'Quarterly Review', xPct:22, yPct:14, size:24, color:'#ffffff', font:"Georgia,serif", bg:false, motion:'slideDown'},
        {kind:'subtitle', content:'Q3 2026', xPct:22, yPct:22, size:14, color:'#8b7bff', font:"-apple-system,Arial,sans-serif", bg:false, motion:'slideDown'}
      ]},
      {name:'Statement bar', desc:'Muted background banner', items:[
        {kind:'title', content:'Company statement', xPct:50, yPct:50, size:22, color:'#ffffff', font:"Georgia,serif", bg:true, motion:'slideDown'}
      ]},
      {name:'Logo-ready corner', desc:'Text reserved beside logo space', items:[
        {kind:'subtitle', content:'Company Name', xPct:22, yPct:90, size:14, color:'#ffffff', font:"Georgia,serif", bg:false, motion:'slideDown'}
      ]}
    ]
  };

  const templatePanel = document.getElementById('templatePanel');
  const templatePanelTitle = document.getElementById('templatePanelTitle');
  const templatePanelCloseBtn = document.getElementById('templatePanelCloseBtn');
  const templateLayoutList = document.getElementById('templateLayoutList');
  const CAT_LABELS = {simple:'Simple', classic:'Classic', creative:'Creative', playful:'Playful', bold:'Bold', modern:'Modern'};

  document.querySelectorAll('.template-cat').forEach(tag=>{
    tag.addEventListener('click', ()=>{
      document.querySelectorAll('.template-cat').forEach(t=>t.classList.remove('active'));
      tag.classList.add('active');
      const cat = tag.dataset.cat;
      templatePanelTitle.textContent = CAT_LABELS[cat];
      templateLayoutList.innerHTML = '';
      TEMPLATE_CATEGORIES[cat].forEach(layout=>{
        const item = document.createElement('div');
        item.className = 'template-layout-item';
        item.innerHTML = '<div class="name">'+layout.name+'</div><div class="desc">'+layout.desc+'</div>';
        item.addEventListener('click', ()=>{
          if(!hasVideo){ showToast('Load a video first'); return; }
          layout.items.forEach(t=>{
            addOverlay(Object.assign({type:'text'}, t, {timeStart: scrubTime, timeEnd: Math.min(outputDuration(), scrubTime+DEFAULT_OVERLAY_LEN)}));
          });
          showToast('Layout "'+layout.name+'" added');
        });
        templateLayoutList.appendChild(item);
      });
      elementControls.classList.remove('show');
      templatePanel.classList.add('show');
    });
  });
  templatePanelCloseBtn.addEventListener('click', ()=>{
    templatePanel.classList.remove('show');
    document.querySelectorAll('.template-cat').forEach(t=>t.classList.remove('active'));
  });


  // ---------- Overlays: Title / Subtitle / Text block / Shape / Logo ----------
  const addTitleBtn = document.getElementById('addTitleBtn');
  const addSubtitleBtn = document.getElementById('addSubtitleBtn');
  const addTextBlockBtn = document.getElementById('addTextBlockBtn');
  const addBackgroundBtn = document.getElementById('addBackgroundBtn');
  const addLogoBtn = document.getElementById('addLogoBtn');
  const addImageBtn = document.getElementById('addImageBtn');
  const elementControls = document.getElementById('elementControls');
  const elementPanelTitle = document.getElementById('elementPanelTitle');
  const elementPanelCloseBtn = document.getElementById('elementPanelCloseBtn');
  const textFields = document.getElementById('textFields');
  const textContent = document.getElementById('textContent');
  const textColor = document.getElementById('textColor');
  const textFont = document.getElementById('textFont');
  const textSize = document.getElementById('textSize');
  const shapeFields = document.getElementById('shapeFields');
  const shapeType = document.getElementById('shapeType');
  const shapeColor = document.getElementById('shapeColor');
  const shapeSize = document.getElementById('shapeSize');
  const bgFields = document.getElementById('bgFields');
  const alignField = document.getElementById('alignField');
  const bgEditColor = document.getElementById('bgEditColor');
  const bgEditColorHex = document.getElementById('bgEditColorHex');
  const bgEditOpacity = document.getElementById('bgEditOpacity');
  const bgEditOpacityLabel = document.getElementById('bgEditOpacityLabel');
  const bgEditDuration = document.getElementById('bgEditDuration');
  const deleteSelectedBtn = document.getElementById('deleteSelectedBtn');
  const alignGrid = document.getElementById('alignGrid');

  elementPanelCloseBtn.addEventListener('click', ()=>{
    overlays.forEach(o=>o.el.classList.remove('selected'));
    canvasWrap.classList.remove('has-selection');
    overlayLane.classList.remove('has-selection');
    selectedOverlay = null;
    selectedSegment = null;
    videoLane.classList.remove('has-selection');
    elementControls.classList.remove('show');
    renderOverlayLane();
    renderVideoLane();
  });

  function newOverlayTimeRange(){
    const start = scrubTime;
    const end = Math.min(outputDuration(), start+DEFAULT_OVERLAY_LEN);
    return { timeStart: Math.min(start, Math.max(0,end-0.2)), timeEnd: end };
  }

  addTitleBtn.addEventListener('click', ()=>{
    if(!hasVideo){ showToast('Load a video first'); return; }
    const tr = newOverlayTimeRange();
    addOverlay(Object.assign({type:'text', kind:'title', content:'Title', xPct:50, yPct:15, size:32, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false}, tr));
  });
  addSubtitleBtn.addEventListener('click', ()=>{
    if(!hasVideo){ showToast('Load a video first'); return; }
    const tr = newOverlayTimeRange();
    addOverlay(Object.assign({type:'text', kind:'subtitle', content:'Subtitle', xPct:50, yPct:100-SAFE_INSET-4, size:18, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:true}, tr));
  });
  addTextBlockBtn.addEventListener('click', ()=>{
    if(!hasVideo){ showToast('Load a video first'); return; }
    const tr = newOverlayTimeRange();
    addOverlay(Object.assign({type:'text', kind:'textblock', content:'Text block', xPct:50, yPct:50, size:24, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:false}, tr));
  });
  addBackgroundBtn.addEventListener('click', ()=>{
    if(!hasVideo){ showToast('Load a video first'); return; }
    openBackgroundModal();
  });
  shapeType.addEventListener('input', ()=>{
    if(!selectedOverlay || selectedOverlay.type!=='shape') return;
    selectedOverlay.data.shape = shapeType.value;
    redrawShapeEl(selectedOverlay);
  });
  shapeColor.addEventListener('input', ()=>{
    if(!selectedOverlay || selectedOverlay.type!=='shape') return;
    selectedOverlay.data.color = shapeColor.value;
    redrawShapeEl(selectedOverlay);
  });
  shapeSize.addEventListener('input', ()=>{
    if(!selectedOverlay || selectedOverlay.type!=='shape') return;
    selectedOverlay.data.size = parseInt(shapeSize.value,10);
    redrawShapeEl(selectedOverlay);
  });
  [shapeType, shapeColor, shapeSize].forEach(input=>input.addEventListener('change', ()=>{ pushHistory(); renderOverlayLane(); }));

  bgEditColor.addEventListener('input', ()=>{
    if(selectedOverlay && selectedOverlay.type==='bg'){
      selectedOverlay.data.color = bgEditColor.value;
      selectedOverlay.el.style.background = bgEditColor.value;
    } else if(selectedSegment && selectedSegment.type==='color'){
      selectedSegment.color = bgEditColor.value;
      renderVideoLane();
      if(outputTimeToSource(scrubTime).segment===selectedSegment) updatePlayheadUI();
    }
  });
  bgEditColor.addEventListener('change', ()=>pushHistory());
  bgEditOpacity.addEventListener('input', ()=>{
    const v = parseInt(bgEditOpacity.value,10)/100;
    bgEditOpacityLabel.textContent = bgEditOpacity.value+'%';
    if(selectedOverlay && selectedOverlay.type==='bg'){
      selectedOverlay.data.opacity = v;
      selectedOverlay.el.style.opacity = v;
    } else if(selectedSegment && selectedSegment.type==='color'){
      selectedSegment.opacity = v;
      if(outputTimeToSource(scrubTime).segment===selectedSegment) updatePlayheadUI();
    }
  });
  bgEditOpacity.addEventListener('change', ()=>pushHistory());
  bgEditDuration.addEventListener('change', ()=>{
    let secs = parseFloat(bgEditDuration.value);
    if(!isFinite(secs) || secs<0.5) secs = 0.5;
    if(selectedOverlay && selectedOverlay.type==='bg'){
      const total = outputDuration();
      selectedOverlay.timeEnd = Math.min(total, selectedOverlay.timeStart + secs);
      bgEditDuration.value = (selectedOverlay.timeEnd - selectedOverlay.timeStart).toFixed(1);
      renderOverlayLane();
      applyOverlayVisibility();
    } else if(selectedSegment && selectedSegment.type==='color'){
      selectedSegment.end = selectedSegment.start + secs;
      bgEditDuration.value = (selectedSegment.end - selectedSegment.start).toFixed(1);
      const newTotal = segments.reduce((sum,s)=>sum+(s.end-s.start),0);
      if(newTotal > projectDuration){ projectDuration = Math.min(MAX_PROJECT_SECONDS, newTotal); outPoint = projectDuration; }
      renderVideoLane(); renderOverlayLane(); buildRuler(); updatePlayheadUI();
    }
    pushHistory();
  });

  // ---------- Hex color inputs (kept in sync with the native color swatches) ----------
  function linkColorHex(colorInput, hexInput){
    hexInput.value = colorInput.value.toUpperCase();
    colorInput.addEventListener('input', ()=>{ hexInput.value = colorInput.value.toUpperCase(); });
    hexInput.addEventListener('input', ()=>{
      let v = hexInput.value.trim();
      if(v && v[0] !== '#') v = '#'+v;
      if(/^#[0-9A-Fa-f]{6}$/.test(v)){
        colorInput.value = v;
        colorInput.dispatchEvent(new Event('input', {bubbles:true}));
      }
    });
    hexInput.addEventListener('change', ()=>{
      hexInput.value = colorInput.value.toUpperCase();
      colorInput.dispatchEvent(new Event('change', {bubbles:true}));
    });
  }
  linkColorHex(textColor, document.getElementById('textColorHex'));
  linkColorHex(shapeColor, document.getElementById('shapeColorHex'));
  linkColorHex(bgEditColor, bgEditColorHex);

  addLogoBtn.addEventListener('click', ()=>{
    if(!hasVideo){ showToast('Load a video first'); return; }
    logoInput.click();
  });
  logoInput.addEventListener('change', e=>{
    const file = e.target.files[0];
    if(!file) return;
    if(/\.ai$/i.test(file.name) || file.type==='application/postscript' || file.type==='application/illustrator'){
      showToast('Illustrator (.ai) files can\'t be displayed by a browser — export as SVG or PNG from Illustrator first.');
      logoInput.value = ''; return;
    }
    const tr = newOverlayTimeRange();
    const url = URL.createObjectURL(file);
    addOverlay(Object.assign({type:'logo', kind:'logo', src:url, origSrc:url, width:120, xPct:80, yPct:SAFE_INSET+8}, tr));
  });

  const imageInput = document.getElementById('imageInput');
  addImageBtn.addEventListener('click', ()=>{
    if(!hasVideo){ showToast('Load a video first'); return; }
    imageInput.click();
  });
  imageInput.addEventListener('change', e=>{
    const file = e.target.files[0];
    if(!file) return;
    const tr = newOverlayTimeRange();
    const url = URL.createObjectURL(file);
    addOverlay(Object.assign({type:'logo', kind:'image', src:url, origSrc:url, width:180, xPct:50, yPct:50}, tr));
    imageInput.value = '';
  });

  function overlayLabel(o){
    if(o.type==='text') return (o.kind.charAt(0).toUpperCase()+o.kind.slice(1))+': '+o.data.content;
    if(o.type==='shape') return 'Shape: '+o.data.shape;
    if(o.type==='bg') return 'Background';
    return o.kind==='image' ? 'Image' : 'Logo';
  }

  function redrawShapeEl(entry){
    const el = entry.el;
    const d = entry.data;
    el.style.width = d.size+'px';
    el.style.height = d.size+'px';
    el.style.background = d.shape==='triangle' ? 'transparent' : d.color;
    el.style.borderRadius = d.shape==='circle' ? '50%' : (d.shape==='triangle' ? '0' : '4px');
    el.style.clipPath = d.shape==='triangle' ? 'polygon(50% 0%, 0% 100%, 100% 100%)' : 'none';
    if(d.shape==='triangle'){
      el.style.background = 'transparent';
      el.style.setProperty('--tri-color', d.color);
      el.style.boxShadow = 'none';
      el.style.backgroundColor = d.color;
    }
  }

  function addOverlay(data){
    const id = 'ov'+Math.random().toString(36).slice(2,9);
    const el = document.createElement('div');
    el.className = 'overlay-el' + (data.type==='logo' ? ' logo-el' : '') + (data.type==='shape' ? ' shape-el' : '');
    el.style.left = data.xPct+'%';
    el.style.top = data.yPct+'%';

    if(data.type === 'text'){
      el.textContent = data.content;
      el.style.color = data.color;
      el.style.fontFamily = data.font;
      el.style.fontSize = data.size+'px';
      el.style.fontWeight = '700';
      el.style.background = data.bg ? 'rgba(0,0,0,0.55)' : 'transparent';
      el.style.borderRadius = data.bg ? '4px' : '0';
      el.dataset.motion = data.motion || 'none';
    } else if(data.type === 'shape'){
      // sizing/coloring applied below via redrawShapeEl once entry exists
    } else {
      const img = document.createElement('img');
      img.src = data.src;
      img.style.width = data.width+'px';
      el.appendChild(img);
    }
    const handle = document.createElement('div');
    handle.className = 'resize-handle';
    el.appendChild(handle);

    el.addEventListener('mousedown', e=>{ if(e.target!==handle) startDrag(e, entry); });
    el.addEventListener('click', e=>{ e.stopPropagation(); selectOverlay(entry); });
    handle.addEventListener('mousedown', e=>startResize(e, entry));
    canvasWrap.appendChild(el);

    const entry = { id, kind:data.kind, type:data.type, el, timeStart:data.timeStart, timeEnd:data.timeEnd,
      data: data.type==='text'
        ? {content:data.content, color:data.color, font:data.font, size:data.size, bg:data.bg, xPct:data.xPct, yPct:data.yPct, motion:data.motion||'none'}
        : data.type==='shape'
        ? {shape:data.shape, color:data.color, size:data.size, xPct:data.xPct, yPct:data.yPct}
        : {src:data.src, origSrc:data.origSrc||data.src, width:data.width, xPct:data.xPct, yPct:data.yPct} };
    if(data.type === 'shape') redrawShapeEl(entry);
    overlays.push(entry);
    selectOverlay(entry);
    applyOverlayVisibility();
    if(!restoringHistory) pushHistory();
    renderOverlayLane();
    return entry;
  }

  function selectOverlay(entry){
    overlays.forEach(o=>o.el.classList.remove('selected'));
    selectedOverlay = entry;
    entry.el.classList.add('selected');
    canvasWrap.classList.add('has-selection');
    overlayLane.classList.add('has-selection');
    renderOverlayLane();
    templatePanel.classList.remove('show');
    document.querySelectorAll('.template-cat').forEach(t=>t.classList.remove('active'));
    elementControls.classList.add('show');
    elementPanelTitle.textContent = entry.kind.charAt(0).toUpperCase()+entry.kind.slice(1);
    if(entry.type === 'text'){
      textFields.style.display = 'block';
      shapeFields.style.display = 'none';
      bgFields.style.display = 'none';
      alignField.style.display = '';
      textContent.value = entry.data.content;
      textColor.value = entry.data.color;
      document.getElementById('textColorHex').value = entry.data.color.toUpperCase();
      textFont.value = entry.data.font;
      textSize.value = entry.data.size;
    } else if(entry.type === 'shape'){
      textFields.style.display = 'none';
      shapeFields.style.display = 'block';
      bgFields.style.display = 'none';
      alignField.style.display = '';
      shapeType.value = entry.data.shape;
      shapeColor.value = entry.data.color;
      document.getElementById('shapeColorHex').value = entry.data.color.toUpperCase();
      shapeSize.value = entry.data.size;
    } else if(entry.type === 'bg'){
      textFields.style.display = 'none';
      shapeFields.style.display = 'none';
      bgFields.style.display = 'block';
      alignField.style.display = 'none';
      bgEditColor.value = entry.data.color;
      bgEditColorHex.value = entry.data.color.toUpperCase();
      const pct = Math.round((entry.data.opacity!==undefined ? entry.data.opacity : 1)*100);
      bgEditOpacity.value = pct;
      bgEditOpacityLabel.textContent = pct+'%';
    } else {
      textFields.style.display = 'none';
      shapeFields.style.display = 'none';
      bgFields.style.display = 'none';
      alignField.style.display = '';
    }
  }
  canvasWrap.addEventListener('click', ()=>{
    deselectAll();
  });

  [textContent, textColor, textFont, textSize].forEach(input=>{
    input.addEventListener('input', ()=>{
      if(!selectedOverlay || selectedOverlay.type!=='text') return;
      const d = selectedOverlay.data;
      d.content = textContent.value; d.color = textColor.value; d.font = textFont.value; d.size = parseInt(textSize.value,10);
      const el = selectedOverlay.el;
      el.childNodes[0] ? (el.firstChild.textContent = d.content) : null;
      el.style.color = d.color; el.style.fontFamily = d.font; el.style.fontSize = d.size+'px';
      renderOverlayLane();
    });
    input.addEventListener('change', ()=>pushHistory());
  });

  // Align grid: move selected overlay's center to one of 9 anchor points within the safe zone
  alignGrid.querySelectorAll('.align-cell').forEach(cell=>{
    cell.addEventListener('click', ()=>{
      if(!selectedOverlay) return;
      const h = cell.dataset.h, v = cell.dataset.v;
      const xMap = {left:SAFE_INSET, center:50, right:100-SAFE_INSET};
      const yMap = {top:SAFE_INSET, middle:50, bottom:100-SAFE_INSET};
      selectedOverlay.data.xPct = xMap[h];
      selectedOverlay.data.yPct = yMap[v];
      selectedOverlay.el.style.left = xMap[h]+'%';
      selectedOverlay.el.style.top = yMap[v]+'%';
      pushHistory();
    });
  });

  function deleteSelectedOverlay(){
    if(!selectedOverlay) return;
    selectedOverlay.el.remove();
    overlays = overlays.filter(o=>o!==selectedOverlay);
    selectedOverlay = null;
    canvasWrap.classList.remove('has-selection');
    overlayLane.classList.remove('has-selection');
    elementControls.classList.remove('show');
    pushHistory();
    renderOverlayLane();
  }
  deleteSelectedBtn.addEventListener('click', ()=>{
    if(selectedSegment && selectedSegment.type==='color'){
      if(segments.length<=1){ showToast('At least one clip is required'); return; }
      deleteSelectedSegment();
      elementControls.classList.remove('show');
    } else {
      deleteSelectedOverlay();
    }
  });

  function startDrag(e, entry){
    e.preventDefault(); e.stopPropagation();
    selectOverlay(entry);
    const wrapRect = canvasWrap.getBoundingClientRect();
    dragCtx = {mode:'move', entry, wrapRect, startX:e.clientX, startY:e.clientY, origXPct:entry.data.xPct, origYPct:entry.data.yPct};
    document.addEventListener('mousemove', onOverlayPointerMove);
    document.addEventListener('mouseup', onOverlayPointerUp);
  }
  function startResize(e, entry){
    e.preventDefault(); e.stopPropagation();
    selectOverlay(entry);
    const wrapRect = canvasWrap.getBoundingClientRect();
    const centerX = wrapRect.left + (entry.data.xPct/100)*wrapRect.width;
    const centerY = wrapRect.top + (entry.data.yPct/100)*wrapRect.height;
    const startDist = Math.hypot(e.clientX-centerX, e.clientY-centerY) || 1;
    const baseValue = entry.type==='text' ? entry.data.size : (entry.type==='shape' ? entry.data.size : entry.data.width);
    dragCtx = {mode:'resize', entry, centerX, centerY, startDist, baseValue};
    document.addEventListener('mousemove', onOverlayPointerMove);
    document.addEventListener('mouseup', onOverlayPointerUp);
  }
  function onOverlayPointerMove(e){
    if(!dragCtx) return;
    if(dragCtx.mode === 'move'){
      const dx = e.clientX-dragCtx.startX, dy = e.clientY-dragCtx.startY;
      const xPct = dragCtx.origXPct + (dx/dragCtx.wrapRect.width)*100;
      const yPct = dragCtx.origYPct + (dy/dragCtx.wrapRect.height)*100;
      dragCtx.entry.data.xPct = Math.max(0, Math.min(100, xPct));
      dragCtx.entry.data.yPct = Math.max(0, Math.min(100, yPct));
      dragCtx.entry.el.style.left = dragCtx.entry.data.xPct+'%';
      dragCtx.entry.el.style.top = dragCtx.entry.data.yPct+'%';
    } else {
      const dist = Math.hypot(e.clientX-dragCtx.centerX, e.clientY-dragCtx.centerY) || 1;
      const ratio = Math.max(0.3, Math.min(4, dist/dragCtx.startDist));
      const entry = dragCtx.entry;
      if(entry.type === 'text'){
        entry.data.size = Math.round(dragCtx.baseValue*ratio);
        entry.el.style.fontSize = entry.data.size+'px';
        if(entry===selectedOverlay) textSize.value = entry.data.size;
      } else if(entry.type === 'shape'){
        entry.data.size = Math.round(dragCtx.baseValue*ratio);
        redrawShapeEl(entry);
        if(entry===selectedOverlay) shapeSize.value = entry.data.size;
      } else {
        entry.data.width = Math.round(dragCtx.baseValue*ratio);
        entry.el.querySelector('img').style.width = entry.data.width+'px';
      }
    }
  }
  function onOverlayPointerUp(){
    if(dragCtx) pushHistory();
    dragCtx = null;
    document.removeEventListener('mousemove', onOverlayPointerMove);
    document.removeEventListener('mouseup', onOverlayPointerUp);
  }

  // ---------- Ruler ----------
  function pickTickInterval(total){
    const candidates = [0.5,1,2,5,10,15,20,30,60];
    for(const c of candidates){ if(total/c <= 10) return c; }
    return 60;
  }
  function buildRuler(){
    trimRuler.innerHTML = '';
    const total = outputDuration();
    if(!total) return;
    const interval = pickTickInterval(total);
    for(let t=0; t<=total+0.001; t+=interval){
      const pct = (t/total)*100;
      const major = document.createElement('span');
      major.className = 'tick-major';
      major.style.left = pct+'%';
      major.textContent = fmtTimecode(t);
      trimRuler.appendChild(major);
      if(t+interval/2 <= total){
        const minor = document.createElement('span');
        minor.className = 'tick-minor';
        minor.style.left = ((t+interval/2)/total*100)+'%';
        trimRuler.appendChild(minor);
      }
    }
    renderIOPoints();
  }

  function ioPixelLeft(t){
    const total = outputDuration() || 1;
    const laneWidth = trackStack.getBoundingClientRect().width - 72;
    return 72 + (t/total)*laneWidth;
  }
  function renderIOPoints(){
    const inPx = ioPixelLeft(inPoint);
    const outPx = ioPixelLeft(outPoint);
    ioInHandle.style.left = inPx + 'px';
    ioOutHandle.style.left = outPx + 'px';
    ioInTime.textContent = fmtMMSS(inPoint);
    ioOutTime.textContent = fmtMMSS(outPoint);
    ioWorkbar.style.left = inPx + 'px';
    ioWorkbar.style.width = Math.max(0, outPx-inPx) + 'px';
    ioShadeLeft.style.left = '72px';
    ioShadeLeft.style.width = Math.max(0, inPx-72) + 'px';
    ioShadeRight.style.left = outPx + 'px';
    const rect = trackStack.getBoundingClientRect();
    ioShadeRight.style.width = Math.max(0, (rect.width) - outPx) + 'px';
  }
  function startIOHandleDrag(e, which){
    e.preventDefault();
    const handle = which==='in' ? ioInHandle : ioOutHandle;
    handle.classList.add('dragging');
    function move(ev){
      const total = outputDuration() || 1;
      const laneWidth = trackStack.getBoundingClientRect().width - 72;
      const rect = trackStack.getBoundingClientRect();
      let t = ((ev.clientX - rect.left - 72) / laneWidth) * total;
      t = Math.max(0, Math.min(total, t));
      if(which==='in'){ inPoint = Math.min(t, outPoint-0.2); if(inPoint<0) inPoint=0; }
      else { outPoint = Math.max(t, inPoint+0.2); if(outPoint>total) outPoint=total; }
      renderIOPoints();
    }
    function up(){
      handle.classList.remove('dragging');
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      pushHistory();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }
  ioInHandle.addEventListener('mousedown', e=>startIOHandleDrag(e,'in'));
  ioOutHandle.addEventListener('mousedown', e=>startIOHandleDrag(e,'out'));
  window.addEventListener('resize', renderIOPoints);

  // ---------- Video track: segments (split / reorder / delete) ----------
  function selectSegment(seg){
    selectedSegment = seg;
    videoLane.classList.add('has-selection');
    videoLane.querySelectorAll('.segment-block').forEach(b=>b.classList.toggle('selected', parseInt(b.dataset.index,10)===segments.indexOf(seg)));
    if(seg.type==='color'){
      canvasWrap.classList.remove('framing-active');
      overlays.forEach(o=>o.el.classList.remove('selected'));
      selectedOverlay = null;
      templatePanel.classList.remove('show');
      document.querySelectorAll('.template-cat').forEach(t=>t.classList.remove('active'));
      textFields.style.display = 'none';
      shapeFields.style.display = 'none';
      bgFields.style.display = 'block';
      alignField.style.display = 'none';
      elementControls.classList.add('show');
      elementPanelTitle.textContent = 'Background';
      bgEditColor.value = seg.color;
      bgEditColorHex.value = seg.color.toUpperCase();
      const pct = Math.round((seg.opacity!==undefined ? seg.opacity : 1)*100);
      bgEditOpacity.value = pct;
      bgEditOpacityLabel.textContent = pct+'%';
      bgEditDuration.value = (seg.end - seg.start).toFixed(1);
      return;
    }
    elementControls.classList.remove('show');
    canvasWrap.classList.add('framing-active');
    applyVideoFraming();
  }
  function deleteSelectedSegment(){
    if(!selectedSegment || segments.length<=1) return;
    const idx = segments.indexOf(selectedSegment);
    if(idx===-1) return;
    segments.splice(idx,1);
    selectedSegment = null;
    videoLane.classList.remove('has-selection');
    canvasWrap.classList.remove('framing-active');
    renderVideoLane(); renderOverlayLane(); buildRuler(); updatePlayheadUI();
    pushHistory();
  }

  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomOutBtn = document.getElementById('zoomOutBtn');

  // Computes the video's natural "cover" render size for the current frame
  // (same crop the export uses), so panning has real room to move whenever
  // the source aspect differs from the target — no zoom required first.
  function baseRenderSize(){
    const rect = canvasWrap.getBoundingClientRect();
    const vw = video.videoWidth, vh = video.videoHeight;
    if(!vw || !vh) return {baseW:rect.width, baseH:rect.height, rect};
    const srcRatio = vw/vh, dstRatio = rect.width/rect.height;
    let baseW, baseH;
    if(srcRatio > dstRatio){ baseH = rect.height; baseW = rect.height*srcRatio; }
    else { baseW = rect.width; baseH = rect.width/srcRatio; }
    return {baseW, baseH, rect};
  }

  function clampSegmentPan(seg){
    const {baseW, baseH, rect} = baseRenderSize();
    const z = seg.zoom||1;
    const renderW = baseW*z, renderH = baseH*z;
    const maxPanX = Math.max(0, (renderW-rect.width)/2);
    const maxPanY = Math.max(0, (renderH-rect.height)/2);
    seg.panX = Math.max(-maxPanX, Math.min(maxPanX, seg.panX||0));
    seg.panY = Math.max(-maxPanY, Math.min(maxPanY, seg.panY||0));
    return {renderW, renderH};
  }

  function applyVideoFraming(){
    const found = outputTimeToSource(scrubTime);
    if(!found.segment) return;
    const seg = found.segment;
    const {renderW, renderH} = clampSegmentPan(seg);
    video.style.width = renderW+'px';
    video.style.height = renderH+'px';
    video.style.transform = 'translate(calc(-50% + '+(seg.panX||0)+'px), calc(-50% + '+(seg.panY||0)+'px))';
  }

  function changeZoom(delta){
    if(!selectedSegment){
      const found = outputTimeToSource(scrubTime);
      if(!found.segment) return;
      selectSegment(found.segment);
    }
    selectedSegment.zoom = Math.max(1, Math.min(4, (selectedSegment.zoom||1)+delta));
    applyVideoFraming();
    pushHistory();
  }
  zoomInBtn.addEventListener('click', ()=>changeZoom(0.25));
  zoomOutBtn.addEventListener('click', ()=>changeZoom(-0.25));

  // One fluid gesture: mousedown on the video auto-selects the active clip for
  // framing (if not already) and immediately starts a drag-to-reposition.
  let videoDragCtx = null;
  video.addEventListener('mousedown', e=>{
    e.preventDefault(); e.stopPropagation();
    const found = outputTimeToSource(scrubTime);
    if(!found.segment) return;
    if(selectedSegment !== found.segment) selectSegment(found.segment);
    videoDragCtx = {startX:e.clientX, startY:e.clientY, origX:selectedSegment.panX||0, origY:selectedSegment.panY||0, moved:false};
    function move(ev){
      if(!videoDragCtx) return;
      videoDragCtx.moved = true;
      selectedSegment.panX = videoDragCtx.origX + (ev.clientX-videoDragCtx.startX);
      selectedSegment.panY = videoDragCtx.origY + (ev.clientY-videoDragCtx.startY);
      applyVideoFraming();
    }
    function up(){
      const didMove = videoDragCtx && videoDragCtx.moved;
      videoDragCtx = null;
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      if(didMove) pushHistory();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });

  function renderVideoLane(){
    videoLane.querySelectorAll('.segment-block').forEach(b=>b.remove());
    const total = outputDuration() || 1;
    let acc = 0;
    segments.forEach((seg, i)=>{
      const len = seg.end-seg.start;
      const block = document.createElement('div');
      block._entry = seg;
      block.className = 'segment-block'+(seg===selectedSegment ? ' selected' : '')+(multiSelectedSegments.has(seg) ? ' multi-selected' : '');
      block.style.left = ((acc/total)*100)+'%';
      block.style.width = ((len/total)*100)+'%';
      block.textContent = seg.type==='color' ? 'Background' : (seg.label || ('Clip '+(i+1)));
      block.dataset.index = i;
      if(seg.type==='color'){
        block.style.background = seg.color;
        block.style.color = '#fff';
        block.style.textShadow = '0 1px 2px rgba(0,0,0,0.6)';
      }
      block.addEventListener('mousedown', e=>{
        if(e.target.classList.contains('seg-del') || e.target.classList.contains('seg-mute')) return;
        e.stopPropagation();
        if(e.shiftKey){
          e.preventDefault();
          selectedOverlay = null; selectedSegment = null; selectedAudioClip = null;
          canvasWrap.classList.remove('has-selection','framing-active');
          elementControls.classList.remove('show');
          multiSelectedOverlays.clear(); multiSelectedAudioClips.clear();
          if(multiSelectedSegments.has(seg)) multiSelectedSegments.delete(seg); else multiSelectedSegments.add(seg);
          renderVideoLane();
          return;
        }
        clearMultiSelections();
        selectSegment(seg);
        startSegmentDrag(e, i);
      });
      if(segments.length > 1){
        const del = document.createElement('div');
        del.className = 'seg-del';
        del.textContent = '×';
        del.addEventListener('click', e=>{
          e.stopPropagation();
          segments.splice(i,1);
          if(selectedSegment===seg) selectedSegment = null;
          renderVideoLane(); renderOverlayLane(); buildRuler(); updatePlayheadUI();
          pushHistory();
        });
        block.appendChild(del);
      }
      if(seg.type!=='color'){
      const muteBtn = document.createElement('div');
      muteBtn.className = 'seg-mute';
      muteBtn.innerHTML = seg.muted
        ? '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
        : '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.08"/></svg>';
      muteBtn.title = seg.muted ? 'Unmute clip' : 'Mute clip';
      muteBtn.addEventListener('click', e=>{
        e.stopPropagation();
        seg.muted = !seg.muted;
        renderVideoLane();
        pushHistory();
      });
      block.appendChild(muteBtn);
      }
      videoLane.appendChild(block);
      acc += len;
    });
    videoLane.classList.toggle('multi-active', multiSelectedSegments.size>0);
    renderAudioLane();
  }

  const audioLane = document.getElementById('audioLane');
  function renderAudioLane(){
    audioLane.innerHTML = '';
    const total = outputDuration() || 1;
    let acc = 0;
    segments.forEach((seg)=>{
      const len = seg.end-seg.start;
      const block = document.createElement('div');
      block.className = 'segment-block audio-block';
      block.style.top = '2px';
      block.style.left = ((acc/total)*100)+'%';
      block.style.width = ((len/total)*100)+'%';
      block.textContent = videoFiles[seg.fileId] ? videoFiles[seg.fileId].name : 'Audio';
      audioLane.appendChild(block);
      acc += len;
    });
    audioClips.forEach(clip=>{
      const block = document.createElement('div');
      block._entry = clip;
      block.className = 'segment-block audio-block audio-clip-block'
        + (clip===selectedAudioClip ? ' selected' : '')
        + (multiSelectedAudioClips.has(clip) ? ' multi-selected' : '');
      block.style.top = '30px';
      block.style.left = (clip.timeStart/total*100)+'%';
      block.style.width = ((clip.timeEnd-clip.timeStart)/total*100)+'%';
      block.textContent = clip.name;
      block.addEventListener('mousedown', e=>{
        e.stopPropagation();
        if(e.shiftKey){
          e.preventDefault();
          selectedOverlay = null; selectedSegment = null; selectedAudioClip = null;
          canvasWrap.classList.remove('has-selection','framing-active');
          elementControls.classList.remove('show');
          multiSelectedOverlays.clear(); multiSelectedSegments.clear();
          if(multiSelectedAudioClips.has(clip)) multiSelectedAudioClips.delete(clip); else multiSelectedAudioClips.add(clip);
          renderAudioLane();
          return;
        }
        clearMultiSelections();
        selectAudioClip(clip);
        startAudioClipDrag(e, clip);
      });
      audioLane.appendChild(block);
    });
    audioLane.style.height = audioClips.length ? '60px' : '32px';
    audioLane.classList.toggle('multi-active', multiSelectedAudioClips.size>0);
  }

  function selectAudioClip(clip){
    selectedAudioClip = clip;
    renderAudioLane();
  }

  function startAudioClipDrag(e, clip){
    e.preventDefault();
    const rect = audioLane.getBoundingClientRect();
    const total = outputDuration();
    const startX = e.clientX;
    const len = clip.timeEnd-clip.timeStart;
    const origStart = clip.timeStart;
    function move(ev){
      const dt = ((ev.clientX-startX)/rect.width)*total;
      let ns = origStart+dt;
      ns = Math.max(0, Math.min(total-len, ns));
      clip.timeStart = ns; clip.timeEnd = ns+len;
      renderAudioLane();
    }
    function up(){
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      pushHistory();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  function startSegmentDrag(e, index){
    e.preventDefault();
    const rect = videoLane.getBoundingClientRect();
    const blocks = Array.from(videoLane.querySelectorAll('.segment-block'));
    blocks[index].classList.add('dragging');
    function move(ev){
      const pct = Math.max(0, Math.min(1, (ev.clientX-rect.left)/rect.width));
      const total = outputDuration() || 1;
      const targetTime = pct*total;
      let acc = 0, targetIndex = segments.length-1;
      for(let i=0;i<segments.length;i++){
        const len = segments[i].end-segments[i].start;
        if(targetTime < acc+len/2){ targetIndex = i; break; }
        acc += len;
      }
      if(targetIndex !== index){
        const [moved] = segments.splice(index,1);
        segments.splice(targetIndex,0,moved);
        index = targetIndex;
        renderVideoLane(); buildRuler(); renderOverlayLane();
        const newBlocks = Array.from(videoLane.querySelectorAll('.segment-block'));
        newBlocks[index] && newBlocks[index].classList.add('dragging');
      }
    }
    function up(){
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      videoLane.querySelectorAll('.segment-block').forEach(b=>b.classList.remove('dragging'));
      updatePlayheadUI();
      pushHistory();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  splitBtn.addEventListener('click', ()=>{
    if(segments.length===0) return;
    const found = outputTimeToSource(scrubTime);
    const segment = found.segment, sourceTime = found.sourceTime;
    if(sourceTime-segment.start < 0.3 || segment.end-sourceTime < 0.3){
      showToast('Move the playhead further from the clip edge to split');
      return;
    }
    const idx = segments.indexOf(segment);
    const newSeg = {id:'seg'+Math.random().toString(36).slice(2,7), fileId:segment.fileId, start:sourceTime, end:segment.end, panX:segment.panX, panY:segment.panY, zoom:segment.zoom, muted:segment.muted, volume:segment.volume!==undefined?segment.volume:100, label:segment.label};
    segment.end = sourceTime;
    segments.splice(idx+1, 0, newSeg);
    renderVideoLane(); renderOverlayLane(); buildRuler(); updatePlayheadUI();
    pushHistory();
    showToast('Clip split into '+segments.length+' pieces');
  });

  function scrubFromEvent(e, rect){
    const pct = Math.max(0, Math.min(1, (e.clientX-rect.left)/rect.width));
    scrubTime = pct*outputDuration();
    updatePlayheadUI();
  }
  function attachScrub(el){
    el.addEventListener('mousedown', e=>{
      if(e.target.classList.contains('segment-block') || e.target.closest('.segment-block')) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      scrubFromEvent(e, rect);
      function move(ev){ scrubFromEvent(ev, rect); }
      function up(){ document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); }
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
  }
  attachScrub(videoLane);
  attachScrub(trimRuler);

  const trackStack = document.getElementById('trackStack');
  function setPlayheadPosition(){
    const total = outputDuration() || 1;
    const pct = scrubTime/total;
    const laneWidth = trackStack.getBoundingClientRect().width - 72;
    playhead.style.left = (72 + pct*laneWidth) + 'px';
  }

  async function updatePlayheadUI(){
    const total = outputDuration() || 1;
    const pct = (scrubTime/total)*100;
    setPlayheadPosition();
    playheadTime.textContent = fmtTime(scrubTime).slice(0,5);
    playheadLabel.textContent = fmtTimecode(scrubTime);
    if(document.activeElement !== totalDurLabel) totalDurLabel.textContent = fmtMMSS(projectDuration);
    const found = outputTimeToSource(scrubTime);
    if(!found.segment) return;
    if(found.segment.type==='color'){
      video.pause();
      colorFillEl.style.display = 'block';
      colorFillEl.style.background = found.segment.color;
      colorFillEl.style.opacity = found.segment.opacity!==undefined ? found.segment.opacity : 1;
      applyOverlayVisibility();
      applyAudioClipPlayback();
      return;
    }
    colorFillEl.style.display = 'none';
    await ensureFileLoaded(found.segment.fileId);
    video.currentTime = found.sourceTime;
    video.muted = !!found.segment.muted;
    video.volume = (found.segment.volume!==undefined ? found.segment.volume : 100)/100;
    applyVideoFraming();
    applyOverlayVisibility();
    applyAudioClipPlayback();
  }

  function applyOverlayVisibility(){
    overlays.forEach(o=>{
      const visible = scrubTime >= o.timeStart && scrubTime <= o.timeEnd;
      const wasVisible = o._wasVisible;
      o.el.style.display = visible ? '' : 'none';
      if(visible && !wasVisible && o.data.motion && o.data.motion !== 'none'){
        o.el.classList.remove('anim-play');
        void o.el.offsetWidth;
        o.el.classList.add('anim-play');
      }
      o._wasVisible = visible;
    });
  }

  // ---------- Overlays track ----------
  function renderOverlayLane(){
    overlayLane.innerHTML = '';
    const total = outputDuration();
    if(!total || overlays.length===0){ overlayLane.style.height='32px'; return; }
    const kinds = [];
    overlays.forEach(o=>{ if(kinds.indexOf(o.kind)===-1) kinds.push(o.kind); });
    overlays.forEach(o=>{
      const row = kinds.indexOf(o.kind);
      const block = document.createElement('div');
      block._entry = o;
      block.className = 'overlay-block type-'+o.type
        + (o===selectedOverlay ? ' selected' : '')
        + (multiSelectedOverlays.has(o) ? ' multi-selected' : '');
      block.style.left = (o.timeStart/total*100)+'%';
      block.style.width = ((o.timeEnd-o.timeStart)/total*100)+'%';
      block.style.top = (2+row*22)+'px';
      block.textContent = overlayLabel(o);
      block.addEventListener('mousedown', e=>{
        if(e.target.classList.contains('edge-handle')) return;
        e.stopPropagation();
        if(e.shiftKey){
          e.preventDefault();
          selectedOverlay = null; selectedSegment = null; selectedAudioClip = null;
          canvasWrap.classList.remove('has-selection','framing-active');
          elementControls.classList.remove('show');
          multiSelectedSegments.clear(); multiSelectedAudioClips.clear();
          if(multiSelectedOverlays.has(o)) multiSelectedOverlays.delete(o); else multiSelectedOverlays.add(o);
          renderOverlayLane();
          return;
        }
        clearMultiSelections();
        selectOverlay(o);
        startOverlayBlockDrag(e, o, 'move');
      });
      const leftH = document.createElement('div'); leftH.className='edge-handle left';
      leftH.addEventListener('mousedown', e=>{ e.stopPropagation(); startOverlayBlockDrag(e, o, 'left'); });
      const rightH = document.createElement('div'); rightH.className='edge-handle right';
      rightH.addEventListener('mousedown', e=>{ e.stopPropagation(); startOverlayBlockDrag(e, o, 'right'); });
      block.appendChild(leftH); block.appendChild(rightH);
      overlayLane.appendChild(block);
    });
    overlayLane.style.height = Math.min(68, Math.max(32, kinds.length*22+4))+'px';
    overlayLane.classList.toggle('multi-active', multiSelectedOverlays.size>0);
  }

  function startOverlayBlockDrag(e, o, mode){
    e.preventDefault();
    const rect = overlayLane.getBoundingClientRect();
    const total = outputDuration();
    const startX = e.clientX;
    const origStart = o.timeStart, origEnd = o.timeEnd;
    function move(ev){
      const dt = ((ev.clientX-startX)/rect.width)*total;
      if(mode==='move'){
        let ns = origStart+dt, ne = origEnd+dt;
        const len = origEnd-origStart;
        if(ns<0){ ns=0; ne=len; }
        if(ne>total){ ne=total; ns=total-len; }
        o.timeStart = ns; o.timeEnd = ne;
      } else if(mode==='left'){
        o.timeStart = Math.max(0, Math.min(origEnd-0.3, origStart+dt));
      } else {
        o.timeEnd = Math.min(total, Math.max(origStart+0.3, origEnd+dt));
      }
      renderOverlayLane();
      applyOverlayVisibility();
    }
    function up(){
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      pushHistory();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  // ---------- Preview playback across segments ----------
  let isPlayingPreview = false;
  playBtn.addEventListener('click', ()=>{
    if(!isPlayingPreview){
      isPlayingPreview = true;
      playBtn.innerHTML = '&#10074;&#10074; Pause';
      playPreviewLoop();
    } else {
      isPlayingPreview = false;
      video.pause();
      if(audioClipPlayer) audioClipPlayer.pause();
      playBtn.innerHTML = '&#9654; Play';
    }
  });
  async function playPreviewLoop(){
    let colorSegSince = null; // performance.now() timestamp when a color segment playback started

    async function startPlaybackAt(t){
      const found = outputTimeToSource(t);
      if(!found.segment) return false;
      if(found.segment.type==='color'){
        video.pause();
        colorFillEl.style.display = 'block';
        colorFillEl.style.background = found.segment.color;
        colorFillEl.style.opacity = found.segment.opacity!==undefined ? found.segment.opacity : 1;
        colorSegSince = performance.now() - (found.sourceTime*1000);
      } else {
        colorFillEl.style.display = 'none';
        await ensureFileLoaded(found.segment.fileId);
        if(Math.abs(video.currentTime - found.sourceTime) > 0.05){
          video.currentTime = found.sourceTime;
          await new Promise(res=>{ video.onseeked = res; });
        }
        video.muted = !!found.segment.muted;
        video.volume = (found.segment.volume!==undefined ? found.segment.volume : 100)/100;
        video.play();
      }
      return true;
    }

    if(!(await startPlaybackAt(scrubTime))){ isPlayingPreview=false; return; }
    applyAudioClipPlayback();
    async function step(){
      if(!isPlayingPreview) return;
      const found = outputTimeToSource(scrubTime);
      const segment = found.segment;
      const segOutStart = segmentOutputStart(segment);
      let localOffset, atSegEnd;
      if(segment.type==='color'){
        localOffset = (performance.now() - colorSegSince)/1000;
        atSegEnd = localOffset >= (segment.end - segment.start);
      } else {
        localOffset = video.currentTime - segment.start;
        atSegEnd = video.currentTime >= segment.end;
      }
      scrubTime = segOutStart + Math.min(localOffset, segment.end-segment.start);

      if(scrubTime >= outPoint){
        // Loop back to the In point and keep playing continuously.
        scrubTime = inPoint;
        await startPlaybackAt(scrubTime);
      } else if(atSegEnd){
        const idx = segments.indexOf(segment);
        if(idx < segments.length-1){
          const next = segments[idx+1];
          scrubTime = segmentOutputStart(next) + 0.001;
          if(next.type==='color'){
            video.pause();
            colorFillEl.style.display = 'block';
            colorFillEl.style.background = next.color;
            colorFillEl.style.opacity = next.opacity!==undefined ? next.opacity : 1;
            colorSegSince = performance.now();
          } else {
            colorFillEl.style.display = 'none';
            await ensureFileLoaded(next.fileId);
            if(Math.abs(video.currentTime - next.start) > 0.05){
              video.currentTime = next.start;
              await new Promise(res=>{ video.onseeked = res; });
            }
            video.muted = !!next.muted;
            video.volume = (next.volume!==undefined ? next.volume : 100)/100;
            video.play();
          }
        } else {
          // End of all segments reached — loop back to the In point.
          scrubTime = inPoint;
          await startPlaybackAt(scrubTime);
        }
      }
      setPlayheadPosition();
      playheadTime.textContent = fmtTime(scrubTime).slice(0,5);
      playheadLabel.textContent = fmtTimecode(scrubTime);
      applyVideoFraming();
      applyOverlayVisibility();
      applyAudioClipPlayback();
      if(isPlayingPreview) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // ---------- Reset ----------
  resetBtn.addEventListener('click', ()=>location.reload());

  // ---------- Export ----------
  exportBtn.addEventListener('click', async ()=>{
    if(!video.src){ showToast('Load a video first'); return; }
    exportBtn.disabled = true;
    progressOverlay.classList.add('show');
    progressFill.style.width = '0%';

    const ratioMap = {'9/16':[608,1080], '16/9':[1080,608], '4/5':[864,1080], '1/1':[1080,1080]};
    const dims = ratioMap[currentRatio];
    const tw = dims[0], th = dims[1];
    const offCanvas = document.createElement('canvas');
    offCanvas.width = tw; offCanvas.height = th;
    const ctx = offCanvas.getContext('2d');
    const wrapRect = canvasWrap.getBoundingClientRect();

    const logoImgs = {};
    for(const o of overlays){
      if(o.type === 'logo'){
        const img = new Image(); img.src = o.data.src;
        await new Promise(res=>{ img.onload=res; if(img.complete) res(); });
        logoImgs[o.id] = img;
      }
    }

    const totalOut = Math.max(0.1, outPoint - inPoint);
    const startFound = outputTimeToSource(inPoint);
    let segIdx = segments.indexOf(startFound.segment);
    if(segIdx < 0) segIdx = 0;
    let colorSegStart = null; // wall-clock ms when the current color segment began, minus its already-elapsed offset
    if(segments[segIdx].type==='color'){
      colorSegStart = performance.now() - (startFound.sourceTime*1000);
    } else {
      await ensureFileLoaded(segments[segIdx].fileId);
      video.currentTime = startFound.sourceTime;
      await new Promise(res=>{ video.onseeked = res; });
    }

    const stream = offCanvas.captureStream(30);
    let mimeType = 'video/webm;codecs=vp9';
    if(!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/webm';
    const recorder = new MediaRecorder(stream, {mimeType});
    const chunks = [];
    recorder.ondataavailable = e=>{ if(e.data.size>0) chunks.push(e.data); };
    const finished = new Promise(res=>{ recorder.onstop = res; });

    recorder.start();
    const wasMuted = video.muted;
    video.muted = true;
    if(segments[segIdx].type!=='color') video.play();

    function drawFrame(){
      const seg = segments[segIdx];
      const isColor = seg.type==='color';
      const segElapsed = isColor ? (performance.now()-colorSegStart)/1000 : (video.currentTime-seg.start);
      const outElapsed = segmentOutputStart(seg) + segElapsed;

      if(isColor){
        ctx.fillStyle = seg.color;
        ctx.globalAlpha = seg.opacity!==undefined ? seg.opacity : 1;
        ctx.fillRect(0, 0, tw, th);
        ctx.globalAlpha = 1;
      } else {
        const vw = video.videoWidth, vh = video.videoHeight;
        const srcRatio = vw/vh, dstRatio = tw/th;
        let sx,sy,sw,sh;
        if(srcRatio > dstRatio){ sh=vh; sw=vh*dstRatio; sx=(vw-sw)/2; sy=0; }
        else { sw=vw; sh=vw/dstRatio; sx=0; sy=(vh-sh)/2; }
        const zoom = seg.zoom||1;
        sw /= zoom; sh /= zoom;
        sx = (vw-sw)/2; sy = (vh-sh)/2;
        const panScale = sw/wrapRect.width;
        sx -= (seg.panX||0)*panScale;
        sy -= (seg.panY||0)*panScale;
        sx = Math.max(0, Math.min(vw-sw, sx));
        sy = Math.max(0, Math.min(vh-sh, sy));
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, tw, th);
      }

      const scale = tw/wrapRect.width;
      overlays.forEach(o=>{
        if(outElapsed < o.timeStart || outElapsed > o.timeEnd) return;
        if(o.type === 'bg'){
          ctx.fillStyle = o.data.color;
          ctx.globalAlpha = o.data.opacity!==undefined ? o.data.opacity : 1;
          ctx.fillRect(0, 0, tw, th);
          ctx.globalAlpha = 1;
          return;
        }
        const x = (o.data.xPct/100)*tw, y = (o.data.yPct/100)*th;
        if(o.type === 'text'){
          ctx.font = '700 '+(o.data.size*scale)+'px '+o.data.font;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          if(o.data.bg){
            const metrics = ctx.measureText(o.data.content);
            const pad = 6*scale;
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.fillRect(x-metrics.width/2-pad, y-(o.data.size*scale)/2-pad, metrics.width+pad*2, o.data.size*scale+pad*2);
          }
          ctx.fillStyle = o.data.color;
          ctx.fillText(o.data.content, x, y);
        } else if(o.type === 'shape'){
          const s = o.data.size*scale;
          ctx.fillStyle = o.data.color;
          if(o.data.shape === 'circle'){
            ctx.beginPath(); ctx.arc(x, y, s/2, 0, Math.PI*2); ctx.fill();
          } else if(o.data.shape === 'triangle'){
            ctx.beginPath();
            ctx.moveTo(x, y-s/2); ctx.lineTo(x-s/2, y+s/2); ctx.lineTo(x+s/2, y+s/2);
            ctx.closePath(); ctx.fill();
          } else {
            ctx.fillRect(x-s/2, y-s/2, s, s);
          }
        } else {
          const img = logoImgs[o.id];
          if(img){
            const w = o.data.width*scale, h = w*(img.naturalHeight/img.naturalWidth);
            ctx.drawImage(img, x-w/2, y-h/2, w, h);
          }
        }
      });

      progressFill.style.width = Math.min(100, Math.max(0,((outElapsed-inPoint)/totalOut)*100))+'%';

      const segDone = isColor ? (segElapsed >= (seg.end-seg.start)) : (video.currentTime >= seg.end);
      if(outElapsed >= outPoint){
        recorder.stop();
        video.pause();
      } else if(!segDone && (isColor || !video.paused)){
        requestAnimationFrame(drawFrame);
      } else if(segIdx < segments.length-1){
        segIdx++;
        const nextSeg = segments[segIdx];
        video.pause();
        if(nextSeg.type==='color'){
          colorSegStart = performance.now();
          requestAnimationFrame(drawFrame);
        } else {
          (async ()=>{
            await ensureFileLoaded(nextSeg.fileId);
            if(Math.abs(video.currentTime - nextSeg.start) > 0.05){
              video.currentTime = nextSeg.start;
              await new Promise(res=>{ video.onseeked = res; });
            }
            video.play();
            requestAnimationFrame(drawFrame);
          })();
        }
      } else {
        recorder.stop();
        video.pause();
      }
    }
    requestAnimationFrame(drawFrame);

    await finished;
    video.muted = wasMuted;
    const blob = new Blob(chunks, {type:'video/webm'});
    if(authToken){ await exportViaServer(blob); }
    else {
      downloadBlob(blob, (projectTitle.textContent||'vid-export')+'-'+currentRatio.replace('/','x')+'.webm');
      showToast('Local export complete (.webm) — sign in to get a real MP4');
    }
    progressOverlay.classList.remove('show');
    exportBtn.disabled = false;
  });

  async function exportViaServer(blob){
    progressLabel.textContent = 'Uploading video to server…';
    progressFill.style.width = '0%';
    try{
      const form = new FormData();
      form.append('file', blob, 'export.webm');
      form.append('aspectRatio', currentRatio);
      const res = await fetch(apiBase()+'/api/exports', { method:'POST', headers:{'Authorization':'Bearer '+authToken}, body: form });
      const data = await res.json();
      if(!res.ok) throw new Error(data.error || 'Upload failed');
      progressLabel.textContent = 'Converting to MP4 on the server…';
      const finalJob = await pollExportJob(data.job.id);
      if(finalJob.status !== 'done') throw new Error(finalJob.error_message || 'Conversion failed');
      progressLabel.textContent = 'Downloading MP4…';
      const dlRes = await fetch(apiBase()+'/api/exports/'+finalJob.id+'/download', { headers:{'Authorization':'Bearer '+authToken} });
      if(!dlRes.ok) throw new Error('Download failed');
      const mp4Blob = await dlRes.blob();
      downloadBlob(mp4Blob, (projectTitle.textContent||'vid-export')+'-'+currentRatio.replace('/','x')+'.mp4');
      showToast('Export complete — .mp4 file downloaded');
    }catch(err){ showToast('Error: '+err.message); }
  }
  async function pollExportJob(jobId){
    while(true){
      const res = await fetch(apiBase()+'/api/exports/'+jobId, { headers:{'Authorization':'Bearer '+authToken} });
      const data = await res.json();
      const job = data.job;
      progressFill.style.width = job.progress+'%';
      if(job.status==='done' || job.status==='failed') return job;
      await new Promise(r=>setTimeout(r, 1000));
    }
  }

  // ---------- Selection: click empty space to deselect, drag to multi-select ----------
  function clearMultiSelections(){
    multiSelectedOverlays.clear();
    multiSelectedSegments.clear();
    multiSelectedAudioClips.clear();
  }
  function deselectAll(){
    overlays.forEach(o=>o.el.classList.remove('selected'));
    canvasWrap.classList.remove('has-selection');
    canvasWrap.classList.remove('framing-active');
    elementControls.classList.remove('show');
    selectedOverlay = null;
    selectedSegment = null;
    selectedAudioClip = null;
    clearMultiSelections();
    renderOverlayLane();
    renderVideoLane();
  }

  function setupLaneMarquee(laneEl, multiSet, getBlockEntries, onFinalize){
    laneEl.addEventListener('mousedown', e=>{
      if(e.target !== laneEl) return; // a block handles its own selection
      e.preventDefault();
      const rect = laneEl.getBoundingClientRect();
      const startX = e.clientX;
      let dragging = false;
      let marqueeEl = null;
      function move(ev){
        const dx = ev.clientX-startX;
        if(!dragging && Math.abs(dx) > 3){
          dragging = true;
          marqueeEl = document.createElement('div');
          marqueeEl.className = 'lane-marquee';
          laneEl.appendChild(marqueeEl);
        }
        if(dragging){
          const x1 = Math.min(startX, ev.clientX), x2 = Math.max(startX, ev.clientX);
          marqueeEl.style.left = (x1-rect.left)+'px';
          marqueeEl.style.width = (x2-x1)+'px';
        }
      }
      function up(ev){
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        if(dragging){
          const x1 = Math.min(startX, ev.clientX), x2 = Math.max(startX, ev.clientX);
          overlays.forEach(o=>o.el.classList.remove('selected'));
          canvasWrap.classList.remove('has-selection','framing-active');
          elementControls.classList.remove('show');
          selectedOverlay = null; selectedSegment = null; selectedAudioClip = null;
          clearMultiSelections();
          getBlockEntries().forEach(({block, entry})=>{
            const br = block.getBoundingClientRect();
            if(br.right >= x1 && br.left <= x2) multiSet.add(entry);
          });
          if(marqueeEl) marqueeEl.remove();
          onFinalize();
        } else {
          deselectAll();
        }
      }
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
  }
  setupLaneMarquee(overlayLane, multiSelectedOverlays,
    ()=>Array.from(overlayLane.querySelectorAll('.overlay-block')).map(b=>({block:b, entry:b._entry})),
    ()=>renderOverlayLane());
  setupLaneMarquee(videoLane, multiSelectedSegments,
    ()=>Array.from(videoLane.querySelectorAll('.segment-block')).map(b=>({block:b, entry:b._entry})),
    ()=>renderVideoLane());
  setupLaneMarquee(audioLane, multiSelectedAudioClips,
    ()=>Array.from(audioLane.querySelectorAll('.audio-clip-block')).map(b=>({block:b, entry:b._entry})),
    ()=>renderAudioLane());

  document.addEventListener('keydown', e=>{
    const tag = document.activeElement.tagName;
    const typing = tag==='INPUT' || tag==='TEXTAREA' || document.activeElement.isContentEditable;
    if(e.key === ' ' && !typing){
      e.preventDefault();
      if(hasVideo) playBtn.click();
      return;
    }
    if(e.key !== 'Delete' && e.key !== 'Backspace') return;
    if(typing) return;
    if(multiSelectedOverlays.size){
      e.preventDefault();
      multiSelectedOverlays.forEach(o=>o.el.remove());
      overlays = overlays.filter(o=>!multiSelectedOverlays.has(o));
      multiSelectedOverlays.clear();
      renderOverlayLane();
      pushHistory();
    } else if(multiSelectedSegments.size){
      e.preventDefault();
      if(segments.length - multiSelectedSegments.size < 1){ showToast('At least one clip is required'); }
      else {
        segments = segments.filter(s=>!multiSelectedSegments.has(s));
        multiSelectedSegments.clear();
        renderVideoLane(); renderOverlayLane(); buildRuler(); updatePlayheadUI();
        pushHistory();
      }
    } else if(multiSelectedAudioClips.size){
      e.preventDefault();
      audioClips = audioClips.filter(c=>!multiSelectedAudioClips.has(c));
      multiSelectedAudioClips.clear();
      renderAudioFileList();
      renderAudioLane();
      pushHistory();
    } else if(selectedOverlay){ e.preventDefault(); deleteSelectedOverlay(); }
    else if(selectedSegment){ e.preventDefault(); deleteSelectedSegment(); }
  });

  // ---------- Right-click context menu (Crop / Volume / Delete) ----------
  const contextMenu = document.getElementById('contextMenu');
  const contextMenuDelete = document.getElementById('contextMenuDelete');
  const contextMenuCrop = document.getElementById('contextMenuCrop');
  const contextMenuVolume = document.getElementById('contextMenuVolume');
  let contextTarget = null; // {type:'overlay'|'segment'|'audioClip', ref}

  function openContextMenu(x, y, target){
    contextTarget = target;
    const isImageOverlay = target.type==='overlay' && target.ref.type==='logo';
    contextMenuCrop.style.display = isImageOverlay ? 'block' : 'none';
    contextMenuVolume.style.display = ((target.type==='segment' && target.ref.type!=='color') || target.type==='audioClip') ? 'block' : 'none';
    contextMenu.style.left = x+'px';
    contextMenu.style.top = y+'px';
    contextMenu.classList.add('show');
  }
  function closeContextMenu(){
    contextMenu.classList.remove('show');
    contextTarget = null;
  }
  document.addEventListener('click', e=>{ if(!contextMenu.contains(e.target)) closeContextMenu(); });
  document.addEventListener('contextmenu', e=>{
    if(!contextMenu.contains(e.target)) closeContextMenu();
  });

  contextMenuCrop.addEventListener('click', ()=>{
    if(!contextTarget || contextTarget.type!=='overlay') return;
    openCropModal(contextTarget.ref);
    closeContextMenu();
  });

  contextMenuVolume.addEventListener('click', ()=>{
    if(!contextTarget || (contextTarget.type!=='segment' && contextTarget.type!=='audioClip')) return;
    openVolumeModal(contextTarget.ref, contextTarget.type);
    closeContextMenu();
  });

  contextMenuDelete.addEventListener('click', ()=>{
    if(!contextTarget) return;
    if(contextTarget.type === 'overlay'){
      selectOverlay(contextTarget.ref);
      deleteSelectedOverlay();
    } else if(contextTarget.type === 'segment'){
      if(segments.length<=1){ showToast('At least one clip is required'); }
      else { selectSegment(contextTarget.ref); deleteSelectedSegment(); }
    } else if(contextTarget.type === 'audioClip'){
      audioClips = audioClips.filter(c=>c!==contextTarget.ref);
      renderAudioFileList();
      renderAudioLane();
      pushHistory();
    }
    closeContextMenu();
  });

  // ---------- Crop modal ----------
  const cropModal = document.getElementById('cropModal');
  const cropCloseBtn = document.getElementById('cropCloseBtn');
  const cropPreviewImg = document.getElementById('cropPreviewImg');
  let cropTargetEntry = null;

  function openCropModal(entry){
    cropTargetEntry = entry;
    cropPreviewImg.src = entry.data.origSrc || entry.data.src;
    cropModal.classList.add('show');
  }
  cropCloseBtn.addEventListener('click', ()=>cropModal.classList.remove('show'));
  cropModal.addEventListener('click', e=>{ if(e.target===cropModal) cropModal.classList.remove('show'); });

  document.querySelectorAll('#cropModal [data-ratio]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      if(!cropTargetEntry) return;
      const ratioAttr = btn.dataset.ratio;
      if(ratioAttr === 'reset'){
        cropTargetEntry.data.src = cropTargetEntry.data.origSrc;
        cropPreviewImg.src = cropTargetEntry.data.origSrc;
        const imgEl = cropTargetEntry.el.querySelector('img');
        if(imgEl) imgEl.src = cropTargetEntry.data.origSrc;
        pushHistory();
        return;
      }
      const ratio = parseFloat(ratioAttr);
      const img = new Image();
      img.onload = ()=>{
        const srcW = img.naturalWidth, srcH = img.naturalHeight;
        const srcRatio = srcW/srcH;
        let cw, ch;
        if(srcRatio > ratio){ ch = srcH; cw = srcH*ratio; } else { cw = srcW; ch = srcW/ratio; }
        const cx = (srcW-cw)/2, cy = (srcH-ch)/2;
        const canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch);
        const dataUrl = canvas.toDataURL('image/png');
        cropTargetEntry.data.src = dataUrl;
        cropPreviewImg.src = dataUrl;
        const imgEl = cropTargetEntry.el.querySelector('img');
        if(imgEl) imgEl.src = dataUrl;
        pushHistory();
      };
      img.src = cropTargetEntry.data.origSrc || cropTargetEntry.data.src;
    });
  });

  // ---------- Volume modal ----------
  const volumeModal = document.getElementById('volumeModal');
  const volumeCloseBtn = document.getElementById('volumeCloseBtn');
  const volumeSlider = document.getElementById('volumeSlider');
  const volumeValueLabel = document.getElementById('volumeValueLabel');
  let volumeTargetEntry = null;
  let volumeTargetType = null;

  function openVolumeModal(entry, type){
    volumeTargetEntry = entry;
    volumeTargetType = type;
    const v = entry.volume!==undefined ? entry.volume : 100;
    volumeSlider.value = v;
    volumeValueLabel.textContent = v+'%';
    volumeModal.classList.add('show');
  }
  volumeCloseBtn.addEventListener('click', ()=>{ volumeModal.classList.remove('show'); pushHistory(); });
  volumeModal.addEventListener('click', e=>{ if(e.target===volumeModal){ volumeModal.classList.remove('show'); pushHistory(); } });
  volumeSlider.addEventListener('input', ()=>{
    if(!volumeTargetEntry) return;
    const v = parseInt(volumeSlider.value, 10);
    volumeValueLabel.textContent = v+'%';
    volumeTargetEntry.volume = v;
    if(volumeTargetType==='segment') updatePlayheadUI();
    else applyAudioClipPlayback();
  });

  // ---------- Project duration (fixed timeline length, independent of segment edits) ----------
  function parseMMSS(str){
    const m = String(str).trim().match(/^(\d{1,2}):([0-5]?\d)$/);
    if(!m) return null;
    const secs = parseInt(m[1],10)*60 + parseInt(m[2],10);
    if(secs <= 0) return null;
    return secs;
  }
  function fmtMMSS(s){
    s = Math.round(Math.max(0,s));
    const m = Math.floor(s/60), sec = s%60;
    return String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0');
  }
  function setProjectDuration(newDur){
    newDur = Math.max(1, Math.min(MAX_PROJECT_SECONDS, Math.round(newDur)));
    projectDuration = newDur;
    outPoint = Math.min(outPoint, newDur);
    if(outPoint <= inPoint){ inPoint = 0; outPoint = newDur; }
    scrubTime = Math.min(scrubTime, newDur);
    buildRuler(); renderVideoLane(); renderOverlayLane();
    updatePlayheadUI();
    pushHistory();
  }

  // ---------- Script to Video (Pixabay) ----------
  const scriptToVideoBtn = document.getElementById('scriptToVideoBtn');
  const scriptToVideoModal = document.getElementById('scriptToVideoModal');
  const scriptToVideoCloseBtn = document.getElementById('scriptToVideoCloseBtn');
  const s2vInputStep = document.getElementById('s2vInputStep');
  const s2vLoadingStep = document.getElementById('s2vLoadingStep');
  const s2vErrorStep = document.getElementById('s2vErrorStep');
  const s2vErrorText = document.getElementById('s2vErrorText');
  const s2vScriptInput = document.getElementById('s2vScriptInput');
  const s2vGenerateBtn = document.getElementById('s2vGenerateBtn');
  const s2vRetryBtn = document.getElementById('s2vRetryBtn');

  function s2vShowStep(step){
    s2vInputStep.style.display = step==='input' ? 'block' : 'none';
    s2vLoadingStep.style.display = step==='loading' ? 'block' : 'none';
    s2vErrorStep.style.display = step==='error' ? 'block' : 'none';
  }
  scriptToVideoBtn.addEventListener('click', ()=>{
    s2vShowStep('input');
    scriptToVideoModal.classList.add('show');
  });
  scriptToVideoCloseBtn.addEventListener('click', ()=>scriptToVideoModal.classList.remove('show'));
  scriptToVideoModal.addEventListener('click', e=>{ if(e.target===scriptToVideoModal) scriptToVideoModal.classList.remove('show'); });
  s2vRetryBtn.addEventListener('click', ()=>s2vShowStep('input'));

  s2vGenerateBtn.addEventListener('click', async ()=>{
    const script = s2vScriptInput.value.trim();
    if(!script){ showToast('Write a script first'); return; }
    s2vShowStep('loading');
    let data;
    try{
      const res = await fetch(apiBase()+'/api/pixabay/generate-from-script', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ script })
      });
      data = await res.json();
      if(!res.ok) throw new Error(data.error || 'Server error');
    }catch(err){
      s2vErrorText.textContent = 'Could not reach Pixabay: '+err.message;
      s2vShowStep('error');
      return;
    }
    if(!data.clips || data.clips.length===0){
      s2vErrorText.textContent = 'No matching clips were found for this script. Try a different wording.';
      s2vShowStep('error');
      return;
    }

    let cursor = 0;
    let addedAny = false;
    for(const clip of data.clips){
      try{
        const blobRes = await fetch(apiBase()+clip.videoUrl);
        const blob = await blobRes.blob();
        const url = URL.createObjectURL(blob);
        const actualDur = await probeDuration(url);
        if(!actualDur){ continue; }
        const segDur = Math.max(1, Math.min(clip.estDuration || 3, actualDur));
        const fileId = 'file'+Math.random().toString(36).slice(2,9);
        videoFiles[fileId] = {file:null, url, duration:actualDur, name:clip.keyword};
        segments.push({id:'seg'+Math.random().toString(36).slice(2,7), fileId, start:0, end:segDur, panX:0, panY:0, zoom:1, volume:100, label:'Clip '+(++clipLabelCounter)});
        addOverlay({type:'text', kind:'subtitle', content:clip.text, xPct:50, yPct:86, size:20, color:'#ffffff', font:"-apple-system,Arial,sans-serif", bg:true, motion:'fadeIn', timeStart:cursor, timeEnd:cursor+segDur});
        cursor += segDur;
        addedAny = true;
      }catch(err){
        console.error('[script-to-video] clip failed', err);
      }
    }

    if(!addedAny){
      s2vErrorText.textContent = 'Clips were found but none could be loaded into the editor.';
      s2vShowStep('error');
      return;
    }

    highlightWindows = null;
    renderFileList();
    hasVideo = true; emptyState.style.display = 'none'; canvasWrap.classList.add('has-video');
    exportBtn.disabled = false;
    uploadZone.classList.add('compact');
    uploadZoneText.innerHTML = 'Add more videos';
    projectDuration = Math.min(MAX_PROJECT_SECONDS, Math.max(5, Math.round(cursor)));
    inPoint = 0; outPoint = projectDuration;
    buildRuler(); renderVideoLane(); renderOverlayLane();
    await updatePlayheadUI();
    pushHistory();
    scriptToVideoModal.classList.remove('show');
    const skipped = data.errors ? data.errors.length : 0;
    showToast('Generated '+data.clips.length+' clip(s)'+(skipped ? ' — '+skipped+' line(s) had no match' : ''));
  });


  const lengthConfirmInput = document.getElementById('lengthConfirmInput');
  const lengthConfirmBtn = document.getElementById('lengthConfirmBtn');
  function openLengthConfirmModal(suggestedSeconds){
    lengthConfirmInput.value = fmtMMSS(suggestedSeconds);
    lengthConfirmModal.classList.add('show');
  }
  lengthConfirmBtn.addEventListener('click', ()=>{
    const secs = parseMMSS(lengthConfirmInput.value);
    if(secs===null){ showToast('Enter a valid length as MM:SS'); return; }
    projectDuration = Math.max(1, Math.min(MAX_PROJECT_SECONDS, secs));
    inPoint = 0; outPoint = projectDuration;
    lengthConfirmModal.classList.remove('show');
    buildRuler(); renderVideoLane(); renderOverlayLane();
    updatePlayheadUI();
    pushHistory();
  });

  // ---------- Background (Add overlay / Insert into video) ----------
  const backgroundModal = document.getElementById('backgroundModal');
  const backgroundCloseBtn = document.getElementById('backgroundCloseBtn');
  const bgColorInput = document.getElementById('bgColorInput');
  const bgColorHex = document.getElementById('bgColorHex');
  const bgOpacitySlider = document.getElementById('bgOpacitySlider');
  const bgOpacityLabel = document.getElementById('bgOpacityLabel');
  const bgAddBtn = document.getElementById('bgAddBtn');
  const bgInsertBtn = document.getElementById('bgInsertBtn');
  const BG_DEFAULT_LEN = 2;

  function openBackgroundModal(){
    bgColorInput.value = '#000000';
    bgColorHex.value = '#000000';
    bgOpacitySlider.value = 100;
    bgOpacityLabel.textContent = '100%';
    backgroundModal.classList.add('show');
  }
  backgroundCloseBtn.addEventListener('click', ()=>backgroundModal.classList.remove('show'));
  backgroundModal.addEventListener('click', e=>{ if(e.target===backgroundModal) backgroundModal.classList.remove('show'); });
  linkColorHex(bgColorInput, bgColorHex);
  bgOpacitySlider.addEventListener('input', ()=>{ bgOpacityLabel.textContent = bgOpacitySlider.value+'%'; });

  bgAddBtn.addEventListener('click', ()=>{
    const color = bgColorInput.value;
    const opacity = parseInt(bgOpacitySlider.value,10)/100;
    const total = outputDuration();
    const timeStart = scrubTime;
    const timeEnd = Math.min(total, scrubTime+BG_DEFAULT_LEN);
    const id = 'ov'+Math.random().toString(36).slice(2,9);
    const el = document.createElement('div');
    el.className = 'overlay-el bg-el';
    el.style.background = color;
    el.style.opacity = opacity;
    canvasWrap.insertBefore(el, video.nextSibling);
    const entry = { id, kind:'background', type:'bg', el, timeStart, timeEnd, data:{color, opacity} };
    overlays.push(entry);
    selectOverlay(entry);
    applyOverlayVisibility();
    pushHistory();
    renderOverlayLane();
    backgroundModal.classList.remove('show');
    showToast('Background added');
  });

  bgInsertBtn.addEventListener('click', ()=>{
    if(segments.length===0) return;
    const color = bgColorInput.value;
    const opacity = parseInt(bgOpacitySlider.value,10)/100;
    const found = outputTimeToSource(scrubTime);
    const segment = found.segment, sourceTime = found.sourceTime;
    const idx = segments.indexOf(segment);
    const colorSeg = {id:'seg'+Math.random().toString(36).slice(2,7), type:'color', fileId:null, color, opacity, start:0, end:BG_DEFAULT_LEN, volume:100};
    if(sourceTime-segment.start < 0.3){
      segments.splice(idx, 0, colorSeg);
    } else if(segment.end-sourceTime < 0.3){
      segments.splice(idx+1, 0, colorSeg);
    } else {
      const newSeg = {id:'seg'+Math.random().toString(36).slice(2,7), fileId:segment.fileId, start:sourceTime, end:segment.end, panX:segment.panX, panY:segment.panY, zoom:segment.zoom, muted:segment.muted, volume:segment.volume!==undefined?segment.volume:100, label:segment.label};
      segment.end = sourceTime;
      segments.splice(idx+1, 0, colorSeg, newSeg);
    }
    projectDuration = Math.min(MAX_PROJECT_SECONDS, projectDuration + BG_DEFAULT_LEN);
    outPoint = Math.min(MAX_PROJECT_SECONDS, outPoint + BG_DEFAULT_LEN);
    renderVideoLane(); renderOverlayLane(); buildRuler(); updatePlayheadUI();
    selectSegment(colorSeg);
    pushHistory();
    backgroundModal.classList.remove('show');
    showToast('Background inserted into the clip');
  });

  // Total-duration label doubles as an editable field
  totalDurLabel.setAttribute('contenteditable', 'true');
  totalDurLabel.setAttribute('spellcheck', 'false');
  totalDurLabel.addEventListener('focus', ()=>{ totalDurLabel.textContent = fmtMMSS(projectDuration); });
  totalDurLabel.addEventListener('keydown', e=>{
    if(e.key==='Enter'){ e.preventDefault(); totalDurLabel.blur(); }
  });
  totalDurLabel.addEventListener('blur', ()=>{
    const secs = parseMMSS(totalDurLabel.textContent);
    if(secs===null){ showToast('Enter length as MM:SS (5:00 max)'); }
    else { setProjectDuration(secs); return; }
    totalDurLabel.textContent = fmtMMSS(projectDuration);
  });

  function parseTimecode(str){
    const m = String(str).trim().match(/^(\d{1,3}):([0-5]?\d):(\d{1,2})$/);
    if(!m) return null;
    const mins = parseInt(m[1],10), secs = parseInt(m[2],10), frames = parseInt(m[3],10);
    if(frames >= FPS) return null;
    return mins*60 + secs + frames/FPS;
  }
  playheadLabel.setAttribute('contenteditable', 'true');
  playheadLabel.setAttribute('spellcheck', 'false');
  playheadLabel.title = 'Click to jump to a specific time';
  playheadLabel.addEventListener('focus', ()=>{ playheadLabel.textContent = fmtTimecode(scrubTime); });
  playheadLabel.addEventListener('keydown', e=>{
    if(e.key==='Enter'){ e.preventDefault(); playheadLabel.blur(); }
  });
  playheadLabel.addEventListener('blur', ()=>{
    const secs = parseTimecode(playheadLabel.textContent);
    if(secs===null){ showToast('Enter a time as MM:SS:FF'); }
    else {
      scrubTime = Math.max(0, Math.min(outputDuration(), secs));
      updatePlayheadUI();
      return;
    }
    playheadLabel.textContent = fmtTimecode(scrubTime);
  });

  canvasWrap.addEventListener('contextmenu', e=>{
    const el = e.target.closest('.overlay-el');
    if(!el) return;
    e.preventDefault(); e.stopPropagation();
    const entry = overlays.find(o=>o.el===el);
    if(entry) openContextMenu(e.clientX, e.clientY, {type:'overlay', ref:entry});
  });
  overlayLane.addEventListener('contextmenu', e=>{
    const block = e.target.closest('.overlay-block');
    if(!block) return;
    e.preventDefault(); e.stopPropagation();
    const idx = Array.from(overlayLane.children).indexOf(block);
    const entry = overlays[idx];
    if(entry) openContextMenu(e.clientX, e.clientY, {type:'overlay', ref:entry});
  });
  videoLane.addEventListener('contextmenu', e=>{
    const block = e.target.closest('.segment-block');
    if(!block) return;
    e.preventDefault(); e.stopPropagation();
    const idx = parseInt(block.dataset.index, 10);
    const seg = segments[idx];
    if(seg) openContextMenu(e.clientX, e.clientY, {type:'segment', ref:seg});
  });
  audioLane.addEventListener('contextmenu', e=>{
    const block = e.target.closest('.audio-clip-block');
    if(!block) return;
    e.preventDefault(); e.stopPropagation();
    const idx = Array.from(audioLane.querySelectorAll('.audio-clip-block')).indexOf(block);
    const clip = audioClips[idx];
    if(clip) openContextMenu(e.clientX, e.clientY, {type:'audioClip', ref:clip});
  });

  updateHistoryButtons();

  // ---------- Tutorial video bubble ----------
  const tutorialBubble = document.getElementById('tutorialBubble');
  const tutorialModal = document.getElementById('tutorialModal');
  const tutorialCloseBtn = document.getElementById('tutorialCloseBtn');
  const tutorialVideo = document.getElementById('tutorialVideo');
  tutorialBubble.addEventListener('click', ()=>{
    tutorialModal.classList.add('show');
    tutorialVideo.play().catch(()=>{});
  });
  function closeTutorial(){
    tutorialModal.classList.remove('show');
    tutorialVideo.pause();
  }
  tutorialCloseBtn.addEventListener('click', closeTutorial);
  tutorialModal.addEventListener('click', e=>{ if(e.target===tutorialModal) closeTutorial(); });

  // ---------- Pricing / About us ----------
  const pricingModal = document.getElementById('pricingModal');
  const aboutModal = document.getElementById('aboutModal');
  document.getElementById('pricingLink').addEventListener('click', e=>{ e.preventDefault(); pricingModal.classList.add('show'); });
  document.getElementById('aboutLink').addEventListener('click', e=>{ e.preventDefault(); aboutModal.classList.add('show'); });
  document.getElementById('pricingCloseBtn').addEventListener('click', ()=>pricingModal.classList.remove('show'));
  document.getElementById('aboutCloseBtn').addEventListener('click', ()=>aboutModal.classList.remove('show'));
  pricingModal.addEventListener('click', e=>{ if(e.target===pricingModal) pricingModal.classList.remove('show'); });

  document.querySelectorAll('[data-plan]').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const plan = btn.dataset.plan;
      let email = (authToken && accountLabel.textContent) ? accountLabel.textContent.trim() : '';
      if(!email){
        email = window.prompt('Enter your email to continue with the '+plan+' plan:');
        if(!email) return;
      }
      try{
        await fetch(apiBase()+'/api/leads/plan-interest', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ email, plan, source:'pricing-page' })
        });
        showToast('Thanks! We\u2019ve noted your interest in '+plan+' — we\u2019ll be in touch.');
      }catch(err){
        showToast('Could not reach the server right now — please try again shortly.');
      }
    });
  });
  aboutModal.addEventListener('click', e=>{ if(e.target===aboutModal) aboutModal.classList.remove('show'); });

  // ---------- Save / Workspace ----------
  const WORKSPACE_KEY = 'vid-workspace-projects';
  const saveBtn = document.getElementById('saveBtn');
  const saveModal = document.getElementById('saveModal');
  const saveCloseBtn = document.getElementById('saveCloseBtn');
  const saveNameInput = document.getElementById('saveNameInput');
  const saveConfirmBtn = document.getElementById('saveConfirmBtn');
  const savedStateIcon = document.getElementById('savedStateIcon');
  const savedIconUnsaved = document.getElementById('savedIconUnsaved');
  const savedIconSaved = document.getElementById('savedIconSaved');
  const workspaceLink = document.getElementById('workspaceLink');
  const workspaceModal = document.getElementById('workspaceModal');
  const workspaceCloseBtn = document.getElementById('workspaceCloseBtn');
  const workspaceList = document.getElementById('workspaceList');
  const workspaceEmpty = document.getElementById('workspaceEmpty');

  function getWorkspaceProjects(){
    try { return JSON.parse(localStorage.getItem(WORKSPACE_KEY)) || []; } catch(e){ return []; }
  }
  function setWorkspaceProjects(list){
    try { localStorage.setItem(WORKSPACE_KEY, JSON.stringify(list)); } catch(e){ showToast('Could not save — browser storage may be full'); }
  }
  function markSaved(isSaved){
    savedStateIcon.classList.toggle('is-saved', isSaved);
    savedStateIcon.title = isSaved ? 'Saved to Workspace' : 'Not saved yet';
    savedIconUnsaved.style.display = isSaved ? 'none' : '';
    savedIconSaved.style.display = isSaved ? '' : 'none';
  }

  saveBtn.addEventListener('click', ()=>{
    saveNameInput.value = (projectTitle.textContent||'').trim() === 'Untitled' ? '' : projectTitle.textContent.trim();
    saveModal.classList.add('show');
    setTimeout(()=>saveNameInput.focus(), 50);
  });
  saveCloseBtn.addEventListener('click', ()=>saveModal.classList.remove('show'));
  saveModal.addEventListener('click', e=>{ if(e.target===saveModal) saveModal.classList.remove('show'); });
  saveNameInput.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); saveConfirmBtn.click(); } });

  saveConfirmBtn.addEventListener('click', ()=>{
    const name = saveNameInput.value.trim() || 'Untitled project';
    const projectData = {
      name,
      savedAt: Date.now(),
      currentRatio,
      projectDuration,
      inPoint,
      outPoint,
      segments: JSON.parse(JSON.stringify(segments)),
      overlays: overlays.map(o=>({ kind:o.kind, type:o.type, timeStart:o.timeStart, timeEnd:o.timeEnd, data: JSON.parse(JSON.stringify(o.data)) }))
    };
    const list = getWorkspaceProjects();
    const existingIdx = list.findIndex(p=>p.name===name);
    if(existingIdx>=0) list[existingIdx] = projectData; else list.unshift(projectData);
    setWorkspaceProjects(list);
    projectTitle.textContent = name;
    markSaved(true);
    saveModal.classList.remove('show');
    showToast('Saved to Workspace');
  });

  // Any meaningful edit marks the project unsaved again
  const _origPushHistory = pushHistory;
  pushHistory = function(){
    _origPushHistory();
    markSaved(false);
  };

  function renderWorkspaceList(){
    const list = getWorkspaceProjects();
    workspaceList.innerHTML = '';
    workspaceEmpty.style.display = list.length ? 'none' : 'block';
    list.forEach((p, i)=>{
      const item = document.createElement('div');
      item.className = 'workspace-item';
      const date = new Date(p.savedAt);
      item.innerHTML = '<div><div class="workspace-item-name">'+p.name.replace(/</g,'&lt;')+'</div>'+
        '<div class="workspace-item-meta">Saved '+date.toLocaleDateString()+' '+date.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})+' · '+p.overlays.length+' overlay(s)</div></div>'+
        '<div class="workspace-item-actions"><button class="btn" data-act="load">Load</button><button class="icon-btn" data-act="delete" title="Delete">&times;</button></div>';
      item.querySelector('[data-act="load"]').addEventListener('click', ()=>loadWorkspaceProject(p));
      item.querySelector('[data-act="delete"]').addEventListener('click', ()=>{
        const l = getWorkspaceProjects();
        l.splice(i,1);
        setWorkspaceProjects(l);
        renderWorkspaceList();
      });
      workspaceList.appendChild(item);
    });
  }

  function loadWorkspaceProject(p){
    projectTitle.textContent = p.name;
    currentRatio = p.currentRatio;
    document.querySelectorAll('.ratio-btn').forEach(b=>b.classList.toggle('active', b.dataset.ratio===currentRatio));
    canvasWrap.style.aspectRatio = currentRatio;
    projectDuration = p.projectDuration;
    inPoint = p.inPoint; outPoint = p.outPoint;
    overlays.forEach(o=>o.el.remove());
    overlays = [];
    selectedOverlay = null;
    elementControls.classList.remove('show');
    p.overlays.forEach(item=>addOverlay(Object.assign({}, item.data, {kind:item.kind, type:item.type, timeStart:item.timeStart, timeEnd:item.timeEnd})));
    buildRuler(); renderOverlayLane(); updatePlayheadUI();
    markSaved(true);
    workspaceModal.classList.remove('show');
    showToast('Project loaded — re-upload your video source(s) to continue editing');
  }

  workspaceLink.addEventListener('click', e=>{
    e.preventDefault();
    renderWorkspaceList();
    workspaceModal.classList.add('show');
  });
  workspaceCloseBtn.addEventListener('click', ()=>workspaceModal.classList.remove('show'));

  buildRuler();
  updatePlayheadUI();
})();
