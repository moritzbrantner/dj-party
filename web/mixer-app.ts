import { AudioOutputRouter, outputDeviceLabel } from "./output-routing.js";
import {
  deckHasTrack,
  enableDeckLoading,
  renderDeckMessage,
  renderDeckState,
  showDeck,
  showMixerFailure,
} from "./desk.js";
import { DeckEffects, installDeckEffectsUi } from "./effects.js";
import { type DeckLoad, isSupportedAudioFile } from "./library.js";
import { applyMediaPlayState, seekSettled, subscribeMediaTransport } from "./media-transport.js";
import { PerformanceControls } from "./performance.js";
import { sharedSession } from "./shared-session.js";
import init, {
  CuePoint,
  Mixer,
  MonitorMixer,
  effective_bpm,
  plan_beat_loop,
  plan_sync,
  playback_rate_for_tempo,
  tempo_percent_for_rate,
} from "./pkg/dj_party.js";

const SHARED_LOOP_TOLERANCE_SECONDS = 0.02;
const LONG_TRACK_SECONDS = 15 * 60;
const SOUND_BLOCKED_NOTICE_MS = 1_000;
const SOUND_BLOCKED_MESSAGE = "The browser is holding back the sound. Press Play to allow it.";
const SAME_TEMPO_BPM = 0.05;
// Two limits, so the "beats aligned" light does not flicker around one value.
const ALIGNED_BELOW_BEATS = 0.08;
const ALIGNMENT_LOST_ABOVE_BEATS = 0.14;

const state = {
  audioContext: null,
  decodeContext: null,
  mixer: null,
  monitor: null,
  outputRouter: null,
  monitoringReady: false,
  outputLabels: {
    master: "System default",
    headphones: null,
  },
  decks: new Map(),
  analysisWorker: null,
  nextAnalysisRequestId: 0,
  beatsAligned: false,
};

const deckLoadListeners = new Set<(load: DeckLoad) => void>();

class Deck {
  declare activeLoop: any;
  declare analysisRequestId: any;
  declare analysisStatus: any;
  declare animationFrame: any;
  declare audio: any;
  declare baseBpm: any;
  declare beats: any;
  declare bpm: any;
  declare cue: any;
  declare cueButton: any;
  declare cueGainNode: any;
  declare cueTime: any;
  declare current: any;
  declare analyzing: boolean;
  declare busy: any;
  declare downbeats: any;
  declare dropZone: any;
  declare duration: any;
  declare effectiveBpm: any;
  declare effects: any;
  declare fileInput: any;
  declare gainNode: any;
  declare id: any;
  declare keyLock: any;
  declare level: any;
  declare levelValue: any;
  declare loadingFile: File | null;
  declare loopButtons: any;
  declare loopControls: any;
  declare loopOffButton: any;
  declare loopStatus: any;
  declare loopWrapTarget: any;
  declare mixerGainGetter: any;
  declare mixerLevelSetter: any;
  declare monitorCueButton: any;
  declare objectUrl: any;
  declare performance: any;
  declare performanceTransportListeners: any;
  declare platter: any;
  declare playButton: any;
  declare resizeObserver: any;
  declare restartButton: any;
  declare seek: any;
  declare setCueButton: any;
  declare sourceNode: any;
  declare syncButton: any;
  declare tempo: any;
  declare tempoReset: any;
  declare tempoValue: any;
  declare timingStatus: any;
  declare title: any;
  declare waveform: any;
  declare waveformData: any;
  constructor(id, mixerLevelSetter, mixerGainGetter) {
    this.id = id;
    this.mixerLevelSetter = mixerLevelSetter;
    this.mixerGainGetter = mixerGainGetter;
    this.audio = new Audio();
    this.audio.preload = "metadata";
    this.cue = new CuePoint();
    this.sourceNode = null;
    this.gainNode = null;
    this.cueGainNode = null;
    this.objectUrl = null;
    this.loadingFile = null;
    this.analysisRequestId = 0;
    this.analyzing = false;
    this.waveformData = null;
    this.beats = new Float64Array();
    this.downbeats = new Float64Array();
    this.baseBpm = null;
    this.activeLoop = null;
    this.loopWrapTarget = null;
    this.animationFrame = null;
    this.performanceTransportListeners = new Set();

    this.fileInput = document.querySelector(`#deck-${id}-file`);
    this.dropZone = document.querySelector(`#deck-${id}-drop-zone`);
    this.title = document.querySelector(`#deck-${id}-title`);
    this.current = document.querySelector(`#deck-${id}-current`);
    this.duration = document.querySelector(`#deck-${id}-duration`);
    this.seek = document.querySelector(`#deck-${id}-seek`);
    this.playButton = document.querySelector(`#deck-${id}-play`);
    this.restartButton = document.querySelector(`#deck-${id}-restart`);
    this.setCueButton = document.querySelector(`#deck-${id}-set-cue`);
    this.cueButton = document.querySelector(`#deck-${id}-cue`);
    this.cueTime = document.querySelector(`#deck-${id}-cue-time`);
    this.monitorCueButton = document.querySelector(`#deck-${id}-monitor-cue`);
    this.level = document.querySelector(`#deck-${id}-level`);
    this.levelValue = document.querySelector(`#deck-${id}-level-value`);
    this.busy = document.querySelector(`#deck-${id}-busy`);
    this.platter = document.querySelector(`#deck-${id}-platter`);
    this.waveform = document.querySelector(`#deck-${id}-waveform`);
    this.bpm = document.querySelector(`#deck-${id}-bpm`);
    this.analysisStatus = document.querySelector(`#deck-${id}-analysis-status`);
    this.tempo = document.querySelector(`#deck-${id}-tempo`);
    this.tempoReset = document.querySelector(`#deck-${id}-tempo-reset`);
    this.tempoValue = document.querySelector(`#deck-${id}-tempo-value`);
    this.effectiveBpm = document.querySelector(`#deck-${id}-effective-bpm`);
    this.keyLock = document.querySelector(`#deck-${id}-key-lock`);
    this.syncButton = document.querySelector(`#deck-${id}-sync`);
    this.timingStatus = document.querySelector(`#deck-${id}-timing-status`);
    this.loopControls = document.querySelector(`#deck-${id}-loop-controls`);
    this.loopButtons = [...this.loopControls.querySelectorAll("[data-loop-beats]")];
    this.loopOffButton = document.querySelector(`#deck-${id}-loop-off`);
    this.loopStatus = document.querySelector(`#deck-${id}-loop-status`);
    this.performance = new PerformanceControls(
      this,
      () => state.decks.get(this.id === "a" ? "b" : "a"),
    );
    this.effects = new DeckEffects(id);

    setPitchPreservation(this.audio, true);
    this.resizeObserver = new ResizeObserver(() => this.drawWaveform());
    this.resizeObserver.observe(this.waveform);
    this.bindEvents();
    this.drawWaveform();
    this.updateTimingReadout();
    this.updateLoopAvailability();
    this.setState("empty");
  }

  setState(deckState) {
    renderDeckState(this.id, deckState);
    this.refreshToneControls();
  }

  // Another DJ may steer this deck in a shared session, so its controls then work without a local track.
  refreshToneControls() {
    const usable = deckHasTrack(this.id) || sharedSession.snapshot().active;
    for (const control of [this.tempo, this.keyLock, this.tempoReset]) {
      control.disabled = !usable;
    }
    this.effects.setEnabled(usable);
  }

  setBusy(message) {
    this.analyzing = message !== null;
    this.busy.textContent = message ?? "";
    this.busy.hidden = message === null;
  }

  beatHint() {
    if (!deckHasTrack(this.id)) {
      return "Load a track first";
    }
    return this.analyzing ? "Finding the beat…" : "No beat found";
  }

  bindEvents() {
    this.fileInput.addEventListener("change", () => {
      const [file] = this.fileInput.files;
      if (file) {
        this.loadFile(file);
      }
    });

    for (const eventName of ["dragenter", "dragover"]) {
      this.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        this.dropZone.classList.add("is-dragging");
      });
    }

    for (const eventName of ["dragleave", "drop"]) {
      this.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        this.dropZone.classList.remove("is-dragging");
      });
    }

    this.dropZone.addEventListener("drop", (event) => {
      const [file] = event.dataTransfer?.files ?? [];
      if (file) {
        this.loadFile(file);
      }
    });

    this.playButton.addEventListener("click", async () => {
      if (this.audio.paused) {
        await this.play();
      } else {
        this.audio.pause();
      }
    });

    this.restartButton.addEventListener("click", () => {
      this.audio.currentTime = 0;
      this.updateProgress();
    });

    this.setCueButton.addEventListener("click", () => {
      if (!Number.isFinite(this.audio.duration) || this.audio.duration <= 0) {
        return;
      }

      const cueSeconds = Math.min(this.audio.currentTime, this.audio.duration);
      if (this.cue.set_seconds(cueSeconds)) {
        this.cueButton.disabled = false;
        this.cueTime.textContent = formatTime(cueSeconds);
        this.drawWaveform();
      }
    });

    this.cueButton.addEventListener("click", () => {
      if (!this.cue.has_cue()) {
        return;
      }

      this.performance.seekTransportTarget(
        Math.min(this.cue.seconds(), this.audio.duration || this.cue.seconds()),
        { source: "cue", share: true },
      );
    });

    this.monitorCueButton.addEventListener("click", () => {
      if (!state.monitoringReady) {
        return;
      }

      if (this.id === "a") {
        state.monitor.set_deck_a_cue(!state.monitor.deck_a_cue_enabled());
      } else {
        state.monitor.set_deck_b_cue(!state.monitor.deck_b_cue_enabled());
      }
      updateMonitorCueButtons();
      applyMonitoringGains();
    });

    this.seek.addEventListener("input", () => {
      if (!Number.isFinite(this.audio.duration) || this.audio.duration <= 0) {
        return;
      }

      this.audio.currentTime = (Number(this.seek.value) / 1000) * this.audio.duration;
      this.enforceLoop();
      this.updateProgress();
    });

    // Jump on release, so a finger that scrolls the page over the waveform does not move the track.
    this.waveform.addEventListener("click", (event) => {
      if (!Number.isFinite(this.audio.duration) || this.audio.duration <= 0) {
        return;
      }

      const bounds = this.waveform.getBoundingClientRect();
      const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
      this.audio.currentTime = fraction * this.audio.duration;
      this.enforceLoop();
      this.updateProgress();
    });

    this.level.addEventListener("input", () => {
      const level = Number(this.level.value) / 100;
      this.mixerLevelSetter(level);
      this.levelValue.textContent = `${this.level.value}%`;
      applyMixerGains();
    });

    this.tempo.addEventListener("input", () => {
      const rate = playback_rate_for_tempo(Number(this.tempo.value));
      this.setPlaybackRate(rate);
      this.timingStatus.textContent = "";
      refreshSyncButtons();
    });

    this.keyLock.addEventListener("change", () => {
      setPitchPreservation(this.audio, this.keyLock.checked);
      this.timingStatus.textContent = this.keyLock.checked
        ? "The pitch stays the same when the tempo changes"
        : "The pitch rises and falls with the tempo";
    });

    this.syncButton.addEventListener("click", () => this.syncToOtherDeck());

    for (const button of this.loopButtons) {
      button.addEventListener("click", () => this.activateBeatLoop(Number(button.dataset.loopBeats)));
    }

    this.loopOffButton.addEventListener("click", () => this.disableLoop());

    this.audio.addEventListener("loadedmetadata", () => {
      this.duration.textContent = formatTime(this.audio.duration);
      this.seek.disabled = false;
      this.setCueButton.disabled = false;
      if (this.audio.paused) {
        this.setState("ready");
      }
      if (this.analyzing && this.audio.duration > LONG_TRACK_SECONDS) {
        this.setBusy("Long track: finding the beat can take a minute. You can already play it.");
      }
      this.drawWaveform();
      this.settleLoad(true);
    });

    this.audio.addEventListener("durationchange", () => {
      this.duration.textContent = formatTime(this.audio.duration);
      this.drawWaveform();
    });

    this.audio.addEventListener("timeupdate", () => this.updateProgress());

    this.audio.addEventListener("play", () => {
      this.setState("playing");
      this.platter.classList.add("is-playing");
      this.startPlaybackAnimation();
    });

    this.audio.addEventListener("pause", () => {
      // Replacing a playing track also fires "pause", after the new track started loading.
      if (this.audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
        this.setState(this.audio.ended ? "ended" : "paused");
      }
      this.platter.classList.remove("is-playing");
      this.stopPlaybackAnimation();
      renderTempoMatch();
    });

    this.audio.addEventListener("ended", () => {
      this.setState("ended");
      this.platter.classList.remove("is-playing");
      this.stopPlaybackAnimation();
      this.updateProgress();
    });

    this.audio.addEventListener("error", () => this.rejectTrack());
  }

  rejectTrack() {
    const name = this.title.textContent;
    this.analysisRequestId = ++state.nextAnalysisRequestId;
    this.setBusy(null);
    this.title.textContent = "No track loaded";
    this.analysisStatus.textContent = "";
    this.playButton.disabled = true;
    this.restartButton.disabled = true;
    this.setCueButton.disabled = true;
    this.setState("error");
    renderDeckMessage(
      this.id,
      `This browser cannot play “${name}”. The file may be damaged or in a format the browser does not know. Try an MP3 or WAV file.`,
    );
    this.updateLoopAvailability();
    this.performance.refreshAvailability();
    this.settleLoad(false);
  }

  /** Reports, once per loaded file, whether this deck can play it. A file that was replaced first is never reported. */
  settleLoad(loaded: boolean) {
    const file = this.loadingFile;
    if (!file) {
      return;
    }
    this.loadingFile = null;
    for (const listener of deckLoadListeners) {
      listener({ deckId: this.id, file, loaded });
    }
  }

  notifyPerformanceTransport(action) {
    for (const listener of this.performanceTransportListeners) {
      listener(action);
    }
  }

  subscribePerformanceTransport(listener) {
    if (typeof listener !== "function") {
      return () => {};
    }
    this.performanceTransportListeners.add(listener);
    return () => this.performanceTransportListeners.delete(listener);
  }

  loadFile(file) {
    showDeck(this.id);
    if (!isSupportedAudioFile(file)) {
      renderDeckMessage(this.id, `“${file.name}” is not an audio file. Use MP3, WAV, FLAC, OGG or M4A.`);
      return;
    }
    renderDeckMessage(this.id, null);

    this.audio.pause();
    this.audio.currentTime = 0;
    this.setPlaybackRate(1.0);
    this.analysisRequestId = ++state.nextAnalysisRequestId;
    this.waveformData = null;
    this.beats = new Float64Array();
    this.downbeats = new Float64Array();
    this.baseBpm = null;
    this.cue.clear();
    this.disableLoop();
    this.performance.reset();

    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
    }

    this.loadingFile = file;
    this.objectUrl = URL.createObjectURL(file);
    this.audio.src = this.objectUrl;
    this.audio.load();

    this.title.textContent = stripExtension(file.name);
    this.current.textContent = "0:00";
    this.duration.textContent = "0:00";
    this.seek.value = "0";
    this.seek.disabled = true;
    this.playButton.disabled = false;
    this.restartButton.disabled = false;
    this.setCueButton.disabled = true;
    this.cueButton.disabled = true;
    this.cueTime.textContent = "—";
    this.bpm.textContent = "—";
    this.analysisStatus.textContent = "";
    this.timingStatus.textContent = "";
    this.setBusy("Reading the file…");
    this.setState("loading");
    this.platter.classList.remove("is-playing");
    this.updateTimingReadout();
    this.updateLoopAvailability();
    refreshSyncButtons();
    this.drawWaveform();

    void this.analyzeFile(file, this.analysisRequestId);
  }

  async analyzeFile(file, requestId) {
    try {
      const context = getDecodeContext();
      const encoded = await file.arrayBuffer();
      const buffer = await context.decodeAudioData(encoded);
      if (requestId !== this.analysisRequestId) {
        return;
      }

      const mono = mixToMono(buffer);
      if (buffer.duration <= LONG_TRACK_SECONDS) {
        this.setBusy("Finding the beat…");
      }
      state.analysisWorker.postMessage(
        {
          type: "analyze",
          deckId: this.id,
          requestId,
          samples: mono,
          sampleRate: buffer.sampleRate,
        },
        [mono.buffer],
      );
    } catch (error) {
      if (requestId !== this.analysisRequestId) {
        return;
      }
      console.error(`Could not analyze deck ${this.id.toUpperCase()}`, error);
      this.renderAnalysisFailure();
    }
  }

  renderAnalysisFailure() {
    this.setBusy(null);
    this.analysisStatus.textContent = "Could not find the beat. You can still play this track and set a cue.";
    this.updateLoopAvailability();
    this.performance.refreshAvailability();
  }

  applyAnalysis(message) {
    if (message.requestId !== this.analysisRequestId) {
      return;
    }

    this.waveformData = message.extrema;
    this.beats = message.beats;
    this.downbeats = message.downbeats;
    this.baseBpm = Number.isFinite(message.bpm) ? message.bpm : null;
    this.bpm.textContent = this.baseBpm === null ? "—" : this.baseBpm.toFixed(1);

    this.setBusy(null);
    if (this.baseBpm !== null) {
      const confidence = Math.round(Math.max(0, Math.min(1, message.confidence)) * 100);
      this.analysisStatus.textContent = message.analysisLimited
        ? `${confidence}% sure · beats found for the first 15 minutes`
        : `${confidence}% sure`;
    } else {
      this.analysisStatus.textContent = "No steady tempo found, so tempo matching is off for this track.";
    }

    this.updateTimingReadout();
    this.updateLoopAvailability();
    this.performance.refreshAvailability();
    refreshSyncButtons();
    this.drawWaveform();
  }

  applyAnalysisError(message) {
    if (message.requestId !== this.analysisRequestId) {
      return;
    }

    console.error(`Rhythm analysis failed for deck ${this.id.toUpperCase()}: ${message.message}`);
    this.baseBpm = null;
    this.renderAnalysisFailure();
    this.updateTimingReadout();
    refreshSyncButtons();
  }

  async play() {
    // Without a click on the page the browser never resumes the sound, and gives no error either.
    const blockedNotice = setTimeout(
      () => renderDeckMessage(this.id, SOUND_BLOCKED_MESSAGE),
      SOUND_BLOCKED_NOTICE_MS,
    );
    try {
      await ensureAudioContext();
    } finally {
      clearTimeout(blockedNotice);
    }
    this.ensureAudioGraph();
    applyMixerGains();
    applyMonitoringGains();

    try {
      await this.audio.play();
      renderDeckMessage(this.id, null);
    } catch (error) {
      if (error?.name === "AbortError" || this.audio.error) {
        return;
      }
      console.error(`Could not play deck ${this.id.toUpperCase()}`, error);
      renderDeckMessage(this.id, SOUND_BLOCKED_MESSAGE);
    }
  }

  ensureAudioGraph() {
    if (this.sourceNode || !state.audioContext) {
      return;
    }

    const cueDestination = state.outputRouter.cueDestination();
    const masterMonitorInput = state.outputRouter.masterMonitorInput();
    if (!cueDestination || !masterMonitorInput) {
      throw new Error("Monitoring graph was not initialized with the playback AudioContext");
    }

    this.sourceNode = state.audioContext.createMediaElementSource(this.audio);
    this.gainNode = state.audioContext.createGain();
    this.cueGainNode = state.audioContext.createGain();
    this.cueGainNode.gain.value = 0;

    this.effects.connect(state.audioContext, this.sourceNode, this.gainNode, this.cueGainNode);
    this.gainNode.connect(state.audioContext.destination);
    this.gainNode.connect(masterMonitorInput);
    this.cueGainNode.connect(cueDestination);
  }

  applyGain() {
    if (!this.gainNode || !state.audioContext) {
      return;
    }

    const gain = this.mixerGainGetter();
    this.gainNode.gain.setTargetAtTime(gain, state.audioContext.currentTime, 0.012);
  }

  applyCueGain() {
    if (!this.cueGainNode || !state.audioContext) {
      return;
    }

    const gain = this.id === "a" ? state.monitor.deck_a_cue_gain() : state.monitor.deck_b_cue_gain();
    this.cueGainNode.gain.setTargetAtTime(gain, state.audioContext.currentTime, 0.012);
  }

  setPlaybackRate(rate) {
    const tempoPercent = tempo_percent_for_rate(rate);
    const normalizedRate = playback_rate_for_tempo(tempoPercent);
    this.audio.playbackRate = normalizedRate;
    this.tempo.value = tempoPercent.toFixed(1);
    this.tempoValue.textContent = formatTempoPercent(tempoPercent);
    this.updateTimingReadout();
  }

  currentBpm() {
    return this.baseBpm === null ? Number.NaN : effective_bpm(this.baseBpm, this.audio.playbackRate);
  }

  updateTimingReadout() {
    const bpm = this.currentBpm();
    this.effectiveBpm.textContent = Number.isFinite(bpm) ? `${bpm.toFixed(1)} BPM` : "— BPM";
    renderTempoMatch();
  }

  syncToOtherDeck() {
    const otherDeck = state.decks.get(this.id === "a" ? "b" : "a");
    if (this.baseBpm === null || otherDeck?.baseBpm === null || !otherDeck) {
      return;
    }

    const plan = plan_sync(this.baseBpm, otherDeck.baseBpm, otherDeck.audio.playbackRate);
    try {
      if (!plan.valid()) {
        this.timingStatus.textContent = "These two tempos cannot be matched";
        return;
      }

      this.setPlaybackRate(plan.playback_rate());
      this.timingStatus.textContent = plan.limited()
        ? `As close as the tempo slider allows. Deck ${otherDeck.id.toUpperCase()} runs at ${plan.target_bpm().toFixed(1)} BPM`
        : `Tempo set to Deck ${otherDeck.id.toUpperCase()}: ${plan.target_bpm().toFixed(1)} BPM`;
    } finally {
      plan.free();
    }
  }

  activateBeatLoop(beatCount) {
    if (!Number.isFinite(this.audio.duration) || this.audio.duration <= 0) {
      return;
    }

    const plan = plan_beat_loop(this.beats, this.audio.currentTime, beatCount, this.audio.duration);
    try {
      if (!plan.valid()) {
        this.loopStatus.textContent = "Not enough beats here";
        return;
      }

      this.applyLoopState({
        start: plan.start_seconds(),
        end: plan.end_seconds(),
        beatCount: plan.beat_count(),
      });
      this.audio.currentTime = this.activeLoop.start;
      this.updateProgress();
    } finally {
      plan.free();
    }
  }

  applyLoopState(loop) {
    this.activeLoop = loop;
    this.loopOffButton.disabled = false;
    this.loopStatus.textContent = `Looping ${formatTimePrecise(loop.start)}–${formatTimePrecise(loop.end)}`;
    for (const button of this.loopButtons) {
      setPressed(button, Number(button.dataset.loopBeats) === loop.beatCount);
    }
    this.drawWaveform();
  }

  disableLoop() {
    this.activeLoop = null;
    this.loopOffButton.disabled = true;
    this.loopStatus.textContent = "Loop off";
    for (const button of this.loopButtons) {
      setPressed(button, false);
    }
    this.drawWaveform();
  }

  updateLoopAvailability() {
    const available = this.beats.length >= 2;
    for (const button of this.loopButtons) {
      const beatCount = Number(button.dataset.loopBeats);
      button.disabled = !available || this.beats.length <= beatCount;
    }
    if (!available && !this.activeLoop) {
      this.loopStatus.textContent = this.beatHint();
    } else if (!this.activeLoop) {
      this.loopStatus.textContent = "Loop off";
    }
  }

  enforceLoop() {
    if (!this.activeLoop) {
      return;
    }

    const { start, end } = this.activeLoop;
    const span = end - start;
    if (!Number.isFinite(span) || span <= 0) {
      this.disableLoop();
      return;
    }

    const current = this.audio.currentTime;
    if (current < start) {
      this.audio.currentTime = start;
    } else if (current >= end) {
      this.audio.currentTime = start + ((current - end) % span);
    }
  }

  takeLoopWrapTarget() {
    const target = this.loopWrapTarget;
    this.loopWrapTarget = null;
    return target;
  }

  startPlaybackAnimation() {
    if (this.animationFrame !== null) {
      return;
    }

    const frame = () => {
      this.animationFrame = null;
      if (this.audio.paused) {
        return;
      }

      const position = this.audio.currentTime;
      this.enforceLoop();
      if (this.audio.currentTime < position) {
        this.loopWrapTarget = this.audio.currentTime;
      }
      this.updateProgress();
      this.animationFrame = requestAnimationFrame(frame);
    };

    this.animationFrame = requestAnimationFrame(frame);
  }

  stopPlaybackAnimation() {
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
  }

  updateProgress() {
    this.current.textContent = formatTime(this.audio.currentTime);
    this.performance.updatePositionReadout();
    renderTempoMatch();

    if (!Number.isFinite(this.audio.duration) || this.audio.duration <= 0) {
      this.seek.value = "0";
      this.drawWaveform();
      return;
    }

    const progress = Math.round((this.audio.currentTime / this.audio.duration) * 1000);
    this.seek.value = String(progress);
    this.drawWaveform();
  }

  drawWaveform() {
    const bounds = this.waveform.getBoundingClientRect();
    const width = Math.max(1, bounds.width);
    const height = Math.max(1, bounds.height);
    const pixelRatio = window.devicePixelRatio || 1;
    const targetWidth = Math.max(1, Math.round(width * pixelRatio));
    const targetHeight = Math.max(1, Math.round(height * pixelRatio));

    if (this.waveform.width !== targetWidth || this.waveform.height !== targetHeight) {
      this.waveform.width = targetWidth;
      this.waveform.height = targetHeight;
    }

    const context = this.waveform.getContext("2d");
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);

    const rootStyle = getComputedStyle(document.documentElement);
    const accent = rootStyle.getPropertyValue(this.id === "a" ? "--accent-a" : "--accent-b").trim();
    const mixAccent = rootStyle.getPropertyValue("--accent-mix").trim();
    const playheadColor = rootStyle.getPropertyValue("--text").trim();
    const center = height / 2;

    context.strokeStyle = rootStyle.getPropertyValue("--line").trim();
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, center);
    context.lineTo(width, center);
    context.stroke();

    const duration = Number.isFinite(this.audio.duration) && this.audio.duration > 0 ? this.audio.duration : 0;
    if (duration > 0 && this.activeLoop) {
      const startX = (this.activeLoop.start / duration) * width;
      const endX = (this.activeLoop.end / duration) * width;
      context.fillStyle = mixAccent;
      context.globalAlpha = 0.1;
      context.fillRect(startX, 0, Math.max(1, endX - startX), height);
      context.globalAlpha = 0.75;
      context.strokeStyle = mixAccent;
      context.lineWidth = 1.5;
      for (const x of [startX, endX]) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, height);
        context.stroke();
      }
      context.globalAlpha = 1;
    }

    if (duration > 0) {
      context.strokeStyle = accent;
      context.globalAlpha = 0.22;
      context.lineWidth = 1;
      for (const beat of this.beats) {
        const x = (beat / duration) * width;
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, height);
        context.stroke();
      }

      context.globalAlpha = 0.5;
      context.lineWidth = 1.5;
      for (const downbeat of this.downbeats) {
        const x = (downbeat / duration) * width;
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, height);
        context.stroke();
      }
      context.globalAlpha = 1;
    }

    if (this.waveformData?.length >= 2) {
      const points = Math.floor(this.waveformData.length / 2);
      context.strokeStyle = accent;
      context.lineWidth = Math.max(1, width / points + 0.2);
      context.globalAlpha = 0.9;
      context.beginPath();
      for (let index = 0; index < points; index += 1) {
        const minimum = this.waveformData[index * 2];
        const maximum = this.waveformData[index * 2 + 1];
        const x = ((index + 0.5) / points) * width;
        context.moveTo(x, center - maximum * center * 0.88);
        context.lineTo(x, center - minimum * center * 0.88);
      }
      context.stroke();
      context.globalAlpha = 1;
    }

    this.performance.drawMarkers(context, width, height, duration, accent);

    if (duration > 0 && this.cue.has_cue()) {
      const cueX = (this.cue.seconds() / duration) * width;
      context.strokeStyle = mixAccent;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(cueX, 0);
      context.lineTo(cueX, height);
      context.stroke();
    }

    if (duration > 0) {
      const playheadX = (this.audio.currentTime / duration) * width;
      context.strokeStyle = playheadColor;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(playheadX, 0);
      context.lineTo(playheadX, height);
      context.stroke();
    }
  }

  destroy() {
    this.stopPlaybackAnimation();
    this.resizeObserver.disconnect();
    this.performance.destroy();
    this.effects.destroy();
    this.sourceNode?.disconnect();
    this.gainNode?.disconnect();
    this.cueGainNode?.disconnect();
    this.cue.free();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }
}

function stripExtension(fileName) {
  return fileName.replace(/\.[^.]+$/, "") || fileName;
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = String(wholeSeconds % 60).padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function formatTimePrecise(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00.0";
  }

  const minutes = Math.floor(seconds / 60);
  const remainder = (seconds - minutes * 60).toFixed(1).padStart(4, "0");
  return `${minutes}:${remainder}`;
}

function formatTempoPercent(value) {
  const normalized = Math.abs(value) < 0.05 ? 0 : value;
  return `${normalized > 0 ? "+" : ""}${normalized.toFixed(1)}%`;
}

function setPitchPreservation(audio, enabled) {
  if ("preservesPitch" in audio) {
    audio.preservesPitch = enabled;
  }
  if ("mozPreservesPitch" in audio) {
    audio.mozPreservesPitch = enabled;
  }
  if ("webkitPreservesPitch" in audio) {
    audio.webkitPreservesPitch = enabled;
  }
}

function getDecodeContext() {
  if (!state.decodeContext) {
    state.decodeContext = new AudioContext({ latencyHint: "playback" });
  }
  return state.decodeContext;
}

function mixToMono(buffer) {
  const mono = new Float32Array(buffer.length);
  if (buffer.numberOfChannels === 0) {
    return mono;
  }

  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel);
    const scale = 1 / buffer.numberOfChannels;
    for (let index = 0; index < samples.length; index += 1) {
      mono[index] += samples[index] * scale;
    }
  }

  return mono;
}

async function ensureAudioContext() {
  if (!state.audioContext) {
    state.audioContext = new AudioContext({ latencyHint: "interactive" });
    state.outputRouter.attachContext(state.audioContext);
  }

  if (state.audioContext.state === "suspended") {
    await state.audioContext.resume();
  }
}

function applyMixerGains() {
  const deckA = state.decks.get("a");
  const deckB = state.decks.get("b");

  deckA?.applyGain();
  deckB?.applyGain();

  renderChannelOutput("a", state.mixer.deck_a_gain());
  renderChannelOutput("b", state.mixer.deck_b_gain());
}

function renderChannelOutput(id, gain) {
  const silent = gain < 0.001;
  const volumeOff = Number(document.querySelector<HTMLInputElement>(`#deck-${id}-level`).value) === 0;
  const label = document.querySelector<HTMLElement>(`#gain-${id}`);
  label.textContent = silent
    ? volumeOff
      ? "Silent: volume is at 0"
      : `Silent: crossfader is fully on ${id === "a" ? "B" : "A"}`
    : "In the mix";
  label.classList.toggle("is-silent", silent);
  document.querySelector<HTMLElement>(`#gain-${id}-bar`).style.width = `${Math.round(gain * 100)}%`;
}

function setPressed(button, pressed) {
  button.classList.toggle("is-active", pressed);
  button.setAttribute("aria-pressed", String(pressed));
}

function renderTempoMatch() {
  const deckA = state.decks.get("a");
  const deckB = state.decks.get("b");
  if (!deckA || !deckB) {
    return;
  }

  const difference = Math.abs(deckA.currentBpm() - deckB.currentBpm());
  const sameTempo = difference < SAME_TEMPO_BPM;
  const beatDistance = deckA.audio.paused || deckB.audio.paused
    ? null
    : beatPhaseDistance(deckA.performance.beatPhase, deckB.performance.beatPhase);
  const wereAligned = state.beatsAligned;
  state.beatsAligned =
    sameTempo &&
    beatDistance !== null &&
    beatDistance < (wereAligned ? ALIGNMENT_LOST_ABOVE_BEATS : ALIGNED_BELOW_BEATS);

  for (const deck of [deckA, deckB]) {
    if (wereAligned && !state.beatsAligned) {
      deck.timingStatus.textContent = "";
    }
    setPressed(deck.syncButton, sameTempo);
    setPressed(deck.performance.phaseSyncButton, state.beatsAligned);
  }

  const output = document.querySelector<HTMLElement>("#tempo-match");
  const text = Number.isNaN(difference)
    ? describeMissingTempo(deckA, deckB)
    : state.beatsAligned
      ? "Same tempo, beats aligned"
      : sameTempo
        ? "Same tempo"
        : `${difference.toFixed(1)} BPM apart`;
  if (output.textContent !== text) {
    output.textContent = text;
  }
  output.classList.toggle("is-matched", sameTempo);
}

function describeMissingTempo(deckA, deckB) {
  if (!deckHasTrack("a") || !deckHasTrack("b")) {
    return "Load two tracks to compare their tempo.";
  }
  return deckA.analyzing || deckB.analyzing ? "Finding the beat…" : "One track has no steady tempo to match.";
}

function beatPhaseDistance(left, right) {
  if (left === null || right === null) {
    return null;
  }
  const distance = Math.abs(left - right);
  return Math.min(distance, 1 - distance);
}

function applyMonitoringGains() {
  state.outputRouter.setMasterMonitorGain(state.monitor.master_gain());
  state.decks.get("a")?.applyCueGain();
  state.decks.get("b")?.applyCueGain();
}

function refreshSyncButtons() {
  const deckA = state.decks.get("a");
  const deckB = state.decks.get("b");
  if (!deckA || !deckB) {
    return;
  }

  const ready = deckA.baseBpm !== null && deckB.baseBpm !== null;
  deckA.syncButton.disabled = !ready;
  deckB.syncButton.disabled = !ready;
  deckA.performance.refreshAvailability();
  deckB.performance.refreshAvailability();
  renderTempoMatch();
}

function bindCrossfader() {
  const crossfader = document.querySelector<HTMLInputElement>("#crossfader");
  const output = document.querySelector("#crossfader-value");

  crossfader.addEventListener("input", () => {
    const value = Number(crossfader.value);
    state.mixer.set_crossfader(value / 100);
    output.textContent = describeCrossfader(value);
    applyMixerGains();
  });
}

function installMonitoringUi() {
  if (!document.querySelector('link[data-monitoring-styles]')) {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = new URL("./monitoring.css", import.meta.url).href;
    stylesheet.dataset.monitoringStyles = "true";
    document.head.append(stylesheet);
  }

  for (const id of ["a", "b"]) {
    document.querySelector(`[data-deck="${id}"] .transport`).insertAdjacentHTML(
      "afterend",
      `<div class="monitor-cue-row monitor-only">
        <span>Hear this deck in the headphones only</span>
        <button id="deck-${id}-monitor-cue" class="mini-button monitor-cue-button" type="button" aria-pressed="false" disabled>
          Headphones: off
        </button>
      </div>`,
    );
  }

  document.querySelector(".mixer-center").insertAdjacentHTML(
    "beforeend",
    `<section class="monitoring-panel" aria-label="Headphones">
      <div class="monitoring-heading">
        <strong>Headphones</strong>
        <output id="monitor-routing-status" class="monitor-routing-status" aria-live="polite"></output>
      </div>
      <div class="monitor-routing-actions monitor-only">
        <button id="choose-headphones" class="mini-button" type="button">Choose headphones</button>
        <button id="choose-master-output" class="mini-button" type="button">Choose speakers</button>
      </div>
      <label class="monitor-control monitor-only" for="monitor-mix">
        <span class="monitor-control-heading"><span>In the headphones</span><output id="monitor-mix-value">Chosen deck</output></span>
        <input id="monitor-mix" type="range" min="0" max="100" value="0" disabled />
      </label>
      <label class="monitor-control monitor-only" for="monitor-level">
        <span class="monitor-control-heading"><span>Headphone volume</span><output id="monitor-level-value">75%</output></span>
        <input id="monitor-level" type="range" min="0" max="100" value="75" disabled />
      </label>
    </section>`,
  );

  // Most browsers cannot play to a second output. There the controls could never work, so only the reason is shown.
  const supported = state.outputRouter.supportsOutputSelection();
  for (const element of document.querySelectorAll<HTMLElement>(".monitor-only")) {
    element.hidden = !supported;
  }
}

function bindMonitoring() {
  const chooseHeadphones = document.querySelector<HTMLButtonElement>("#choose-headphones");
  const chooseMaster = document.querySelector<HTMLButtonElement>("#choose-master-output");
  const mix = document.querySelector<HTMLInputElement>("#monitor-mix");
  const mixValue = document.querySelector("#monitor-mix-value");
  const level = document.querySelector<HTMLInputElement>("#monitor-level");
  const levelValue = document.querySelector("#monitor-level-value");

  chooseHeadphones.disabled = !state.outputRouter.supportsOutputSelection();
  chooseMaster.disabled = !state.outputRouter.supportsMasterOutputSelection();
  if (!state.outputRouter.supportsMasterOutputSelection()) {
    chooseMaster.title = "This browser keeps the master on the system default output";
  }

  chooseHeadphones.addEventListener("click", async () => {
    try {
      const device = await state.outputRouter.selectOutput();
      await ensureAudioContext();
      await state.outputRouter.useHeadphoneOutput(device);
      state.monitoringReady = true;
      state.outputLabels.headphones = outputDeviceLabel(device, "Selected headphones");
      setMonitoringControlsEnabled(true);
      renderRoutingStatus();
      applyMonitoringGains();
    } catch (error) {
      console.error("Could not select headphone output", error);
      renderRoutingStatus(describeOutputError(error, "Headphone output selection failed"));
    }
  });

  chooseMaster.addEventListener("click", async () => {
    try {
      const device = await state.outputRouter.selectOutput();
      await ensureAudioContext();
      await state.outputRouter.useMasterOutput(device);
      state.outputLabels.master = outputDeviceLabel(device, "Selected master output");
      renderRoutingStatus();
    } catch (error) {
      console.error("Could not select master output", error);
      renderRoutingStatus(describeOutputError(error, "Master output selection failed"));
    }
  });

  mix.addEventListener("input", () => {
    const value = Number(mix.value);
    state.monitor.set_mix(value / 100);
    mixValue.textContent = describeMonitorMix(value);
    applyMonitoringGains();
  });

  level.addEventListener("input", () => {
    state.monitor.set_level(Number(level.value) / 100);
    levelValue.textContent = `${level.value}%`;
    applyMonitoringGains();
  });

  state.outputRouter.addEventListener("headphoneoutputlost", () => {
    state.monitoringReady = false;
    state.outputLabels.headphones = null;
    state.monitor.set_deck_a_cue(false);
    state.monitor.set_deck_b_cue(false);
    setMonitoringControlsEnabled(false);
    updateMonitorCueButtons();
    applyMonitoringGains();
    renderRoutingStatus("The headphones were disconnected. Choose them again to listen ahead.");
  });

  state.outputRouter.addEventListener("masteroutputlost", () => {
    state.outputLabels.master = "System default";
    renderRoutingStatus("The chosen speakers were disconnected. The mix plays on the system's default output.");
  });

  setMonitoringControlsEnabled(false);
  updateMonitorCueButtons();
  renderRoutingStatus();
}

function setMonitoringControlsEnabled(enabled) {
  document.querySelector<HTMLInputElement>("#monitor-mix")!.disabled = !enabled;
  document.querySelector<HTMLInputElement>("#monitor-level")!.disabled = !enabled;
  for (const deck of state.decks.values()) {
    deck.monitorCueButton.disabled = !enabled;
  }
}

function updateMonitorCueButtons() {
  for (const deck of state.decks.values()) {
    const enabled = deck.id === "a" ? state.monitor.deck_a_cue_enabled() : state.monitor.deck_b_cue_enabled();
    deck.monitorCueButton.setAttribute("aria-pressed", String(enabled));
    deck.monitorCueButton.textContent = enabled ? "Headphones: on" : "Headphones: off";
  }
}

function renderRoutingStatus(override = null) {
  const output = document.querySelector("#monitor-routing-status");
  if (override) {
    output.textContent = override;
    return;
  }

  if (!state.outputRouter.supportsOutputSelection()) {
    output.textContent =
      "This browser plays everything on one output, so you cannot listen ahead on headphones. Firefox on a computer can.";
    return;
  }

  const headphones = state.outputLabels.headphones ?? "not chosen";
  output.textContent = `Speakers: ${state.outputLabels.master} · Headphones: ${headphones}`;
}

function describeOutputError(error, fallback) {
  if (error?.name === "NotAllowedError") {
    return "Audio output selection was not granted";
  }
  if (error?.name === "NotFoundError") {
    return "No selectable audio output was found";
  }
  return fallback;
}

function describeMonitorMix(value) {
  if (value <= 0) {
    return "Chosen deck";
  }
  if (value >= 100) {
    return "Full mix";
  }
  return `${value}% full mix`;
}

function bindAnalysisWorker() {
  state.analysisWorker = new Worker(new URL("./analysis-worker.js", import.meta.url), { type: "module" });
  state.analysisWorker.addEventListener("message", (event) => {
    const message = event.data ?? {};
    const deck = state.decks.get(message.deckId);
    if (!deck) {
      return;
    }

    if (message.type === "analysis-result") {
      deck.applyAnalysis(message);
    } else if (message.type === "analysis-error") {
      deck.applyAnalysisError(message);
    }
  });

  state.analysisWorker.addEventListener("error", (error) => {
    console.error("Track analysis worker failed", error);
    for (const deck of state.decks.values()) {
      if (deck.analyzing) {
        deck.renderAnalysisFailure();
      }
    }
  });
}

function describeCrossfader(value) {
  if (value === 0) {
    return "Center: both decks";
  }
  const deck = value < 0 ? "A" : "B";
  return Math.abs(value) === 100 ? `Only Deck ${deck}` : `${Math.abs(value)}% toward ${deck}`;
}

async function start() {
  await init();
  state.mixer = new Mixer();
  state.monitor = new MonitorMixer();
  state.outputRouter = new AudioOutputRouter();
  installMonitoringUi();
  installDeckEffectsUi();

  state.decks.set(
    "a",
    new Deck(
      "a",
      (value) => state.mixer.set_deck_a_level(value),
      () => state.mixer.deck_a_gain(),
    ),
  );
  state.decks.set(
    "b",
    new Deck(
      "b",
      (value) => state.mixer.set_deck_b_level(value),
      () => state.mixer.deck_b_gain(),
    ),
  );

  bindAnalysisWorker();
  bindCrossfader();
  bindMonitoring();
  refreshSyncButtons();
  applyMixerGains();
  applyMonitoringGains();
  bindAppearance();
  enableDeckLoading();
}

function bindAppearance() {
  // The waveforms are painted with the theme colours, so repaint them when the theme changes.
  new MutationObserver(() => {
    for (const deck of state.decks.values()) {
      deck.drawWaveform();
    }
  }).observe(document.documentElement, { attributeFilter: ["data-color-scheme", "data-contrast", "data-color-vision"] });

  sharedSession.addEventListener("change", () => {
    for (const deck of state.decks.values()) {
      deck.refreshToneControls();
    }
  });
}

start().catch((error) => {
  console.error("DJ Party failed to initialize", error);
  showMixerFailure();
});

window.addEventListener("beforeunload", () => {
  state.analysisWorker?.terminate();
  state.outputRouter?.destroy();
  state.decodeContext?.close();
  state.audioContext?.close();
  state.monitor?.free();
  for (const deck of state.decks.values()) {
    deck.destroy();
  }
});

/** Calls the listener for each file a deck was given, once the deck can play it or has rejected it. */
export function subscribeDeckLoads(listener: (load: DeckLoad) => void) {
  deckLoadListeners.add(listener);
  return () => deckLoadListeners.delete(listener);
}

export function subscribeDeckPerformanceTransport(deckId, listener) {
  const deck = state.decks.get(deckId);
  return deck?.subscribePerformanceTransport(listener) ?? (() => {});
}

export async function applyDeckPerformanceAction(deckId, action) {
  const deck = state.decks.get(deckId);
  if (!deck || !action || typeof action !== "object") {
    return false;
  }
  let applied = false;
  if (action.kind === "beat-jump") {
    applied = deck.performance.beatJump(action.delta, {
      share: false,
      originPositionSeconds: action.originPositionSeconds,
    }) === true;
  } else if (action.kind === "seek") {
    applied = deck.performance.seekTransportTarget(action.positionSeconds, { share: false }) === true;
  }
  await seekSettled(deck.audio);
  return applied;
}

export function captureDeckTransport(deckId) {
  const deck = state.decks.get(deckId);
  if (!deck) {
    return null;
  }
  const durationSeconds = Number(deck.audio.duration);
  const positionSeconds = Number(deck.audio.currentTime);
  return {
    playing: !deck.audio.paused && !deck.audio.ended,
    positionSeconds: Number.isFinite(positionSeconds) && positionSeconds >= 0 ? positionSeconds : 0,
    durationSeconds: Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0,
    playbackRate: Number.isFinite(deck.audio.playbackRate) ? deck.audio.playbackRate : 1,
    loopActive: Boolean(deck.activeLoop),
    loop: deck.activeLoop
      ? {
          startSeconds: deck.activeLoop.start,
          endSeconds: deck.activeLoop.end,
          beatCount: deck.activeLoop.beatCount,
        }
      : null,
  };
}

export function subscribeDeckTransport(deckId, listener) {
  const deck = state.decks.get(deckId);
  if (!deck || typeof listener !== "function") {
    return () => {};
  }
  return subscribeMediaTransport(
    deck.audio,
    () => deck.takeLoopWrapTarget(),
    () => listener(captureDeckTransport(deckId)),
  );
}

export async function applyDeckTransport(deckId, value, { elapsedMs = 0 } = {}) {
  const deck = state.decks.get(deckId);
  if (!deck || !value || typeof value !== "object") {
    return false;
  }
  const duration = Number(deck.audio.duration);
  const position = Number(value.positionSeconds);
  const playbackRate = Number(value.playbackRate);
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Number.isFinite(position) ||
    position < 0 ||
    !Number.isFinite(playbackRate) ||
    playbackRate < 0.84 ||
    playbackRate > 1.16 ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    elapsedMs > 10_000
  ) {
    return false;
  }

  const loop = resolveSharedLoop(deck, value.loop, duration);
  if (loop === undefined) {
    return false;
  }

  const projected = position + (value.playing === true ? (elapsedMs / 1000) * playbackRate : 0);
  const target = loop
    ? projectLoopPosition(projected, loop, value.playing === true)
    : Math.min(Math.max(0, projected), Math.max(0, duration - (value.playing === true ? 0.001 : 0)));
  if (loop) {
    deck.applyLoopState(loop);
  } else if (deck.activeLoop) {
    deck.disableLoop();
  }
  deck.setPlaybackRate(playbackRate);
  deck.audio.currentTime = target;
  deck.updateProgress();

  return applyMediaPlayState(deck.audio, value.playing === true, () => deck.play());
}

function resolveSharedLoop(deck, value, durationSeconds) {
  if (value == null) {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const startSeconds = Number(value.startSeconds);
  const endSeconds = Number(value.endSeconds);
  const beatCount = Number(value.beatCount);
  if (
    !Number.isFinite(startSeconds) ||
    startSeconds < 0 ||
    !Number.isFinite(endSeconds) ||
    endSeconds <= startSeconds ||
    endSeconds > durationSeconds ||
    !Number.isSafeInteger(beatCount)
  ) {
    return undefined;
  }

  const plan = plan_beat_loop(deck.beats, startSeconds, beatCount, durationSeconds);
  try {
    if (!plan.valid() || plan.beat_count() !== beatCount) {
      return undefined;
    }
    const start = plan.start_seconds();
    const end = plan.end_seconds();
    if (
      Math.abs(start - startSeconds) > SHARED_LOOP_TOLERANCE_SECONDS ||
      Math.abs(end - endSeconds) > SHARED_LOOP_TOLERANCE_SECONDS
    ) {
      return undefined;
    }
    return { start, end, beatCount };
  } finally {
    plan.free();
  }
}

function projectLoopPosition(positionSeconds, loop, playing) {
  if (!playing) {
    return Math.min(Math.max(positionSeconds, loop.start), loop.end);
  }
  const span = loop.end - loop.start;
  const offset = ((positionSeconds - loop.start) % span + span) % span;
  return loop.start + offset;
}
