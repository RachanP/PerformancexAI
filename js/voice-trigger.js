/**
 * Silenced Voices — Scene 13 (Q13) Web Speech API Keyword Trigger Engine
 * Runs in operator.html (Chrome/Edge, th-TH) and emits real-time transcripts + matched trigger states.
 */
(function () {
  class VoiceTriggerEngine {
    constructor(config = {}, callbacks = {}) {
      this.lang = config.lang || "th-TH";
      this.cooldownMs = Math.max(200, Number(config.cooldownMs) || 1200);
      this.states = Array.isArray(config.states) ? config.states : [];
      this.onTranscript = typeof callbacks.onTranscript === "function" ? callbacks.onTranscript : () => {};
      this.onMatch = typeof callbacks.onMatch === "function" ? callbacks.onMatch : () => {};
      this.onStatusChange = typeof callbacks.onStatusChange === "function" ? callbacks.onStatusChange : () => {};

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
      this.supported = Boolean(SpeechRec);
      this.SpeechRec = SpeechRec;

      this.recognition = null;
      this.wantListening = false;
      this.isListening = false;
      this.restartTimer = null;
      this.lastError = null;
      this.activeStateId = config.defaultStateId || "default";
      this.lastTriggerMs = 0;
      this.lastMatchedKey = "";

      // Flatten and sort keywords longest-first so compound words (e.g. "ฟ้าผ่า", "ไฟไหม้") match before shorter ones
      this.keywordIndex = [];
      for (const st of this.states) {
        const kws = Array.isArray(st.keywords) ? st.keywords : [];
        for (const rawKw of kws) {
          const kw = String(rawKw || "").trim().toLowerCase();
          if (!kw) continue;
          this.keywordIndex.push({ kw, state: st });
        }
      }
      this.keywordIndex.sort((a, b) => b.kw.length - a.kw.length);
    }

    setActiveStateId(stateId) {
      if (stateId) this.activeStateId = stateId;
    }

    emitStatus() {
      this.onStatusChange({
        supported: this.supported,
        listening: this.isListening,
        wantListening: this.wantListening,
        lang: this.lang,
        error: this.lastError
      });
    }

    start() {
      if (!this.supported) {
        this.lastError = "เบราว์เซอร์นี้ไม่รองรับ Web Speech API (กรุณาใช้ Chrome หรือ Edge)";
        this.emitStatus();
        return false;
      }
      this.wantListening = true;
      this.lastError = null;
      clearTimeout(this.restartTimer);
      this._spawnRecognition();
      return true;
    }

    stop() {
      this.wantListening = false;
      this.isListening = false;
      clearTimeout(this.restartTimer);
      if (this.recognition) {
        try {
          this.recognition.onend = null;
          this.recognition.onerror = null;
          this.recognition.onresult = null;
          this.recognition.stop();
        } catch (_) {}
        this.recognition = null;
      }
      this.emitStatus();
    }

    toggle() {
      if (this.wantListening) {
        this.stop();
        return false;
      }
      return this.start();
    }

    _spawnRecognition() {
      if (!this.wantListening || !this.SpeechRec) return;
      if (this.recognition) {
        try {
          this.recognition.onend = null;
          this.recognition.stop();
        } catch (_) {}
      }

      const rec = new this.SpeechRec();
      rec.lang = this.lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 3;

      rec.onstart = () => {
        this.isListening = true;
        this.lastError = null;
        this.emitStatus();
      };

      rec.onresult = (event) => {
        let finalText = "";
        let interimText = "";
        const candidateChunks = [];

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const primary = (res[0]?.transcript || "").trim();
          if (res.isFinal) {
            finalText += (finalText ? " " : "") + primary;
          } else {
            interimText += (interimText ? " " : "") + primary;
          }
          for (let alt = 0; alt < Math.min(3, res.length); alt++) {
            const altText = (res[alt]?.transcript || "").trim();
            if (altText) candidateChunks.push(altText);
          }
        }

        this.onTranscript({ finalText, interimText });

        // Scan newest recognized chunks for the latest keyword spoken
        for (const chunk of candidateChunks) {
          if (this._tryMatchText(chunk)) {
            break;
          }
        }
      };

      rec.onerror = (ev) => {
        const errCode = ev?.error || "unknown";
        if (errCode === "no-speech" || errCode === "aborted") {
          // Normal silence timeout — let onend auto-restart silently
          return;
        }
        if (errCode === "not-allowed" || errCode === "service-not-allowed") {
          this.wantListening = false;
          this.isListening = false;
          this.lastError = "ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน (กรุณากดอนุญาตไมค์ในแถบ URL)";
          this.emitStatus();
          return;
        }
        if (errCode === "audio-capture") {
          this.wantListening = false;
          this.isListening = false;
          this.lastError = "ไม่พบไมโครโฟนที่เชื่อมต่ออยู่";
          this.emitStatus();
          return;
        }
        if (errCode === "network") {
          this.lastError = "เชื่อมต่อเน็ตไม่ได้ (Web Speech API ต้องใช้อินเทอร์เน็ต)";
        } else {
          this.lastError = `ข้อผิดพลาดไมค์: ${errCode}`;
        }
        this.emitStatus();
      };

      rec.onend = () => {
        this.isListening = false;
        this.emitStatus();
        if (this.wantListening) {
          clearTimeout(this.restartTimer);
          this.restartTimer = setTimeout(() => {
            if (this.wantListening) this._spawnRecognition();
          }, 300);
        }
      };

      this.recognition = rec;
      try {
        rec.start();
      } catch (err) {
        this.lastError = err?.message || "ไม่สามารถเปิดไมค์ได้";
        this.emitStatus();
      }
    }

    _tryMatchText(rawText) {
      const normalized = String(rawText || "").trim().toLowerCase();
      if (!normalized) return false;

      // Find the LAST occurrence among all keywords so if someone says "ฝน... แล้วฟ้าผ่า" we pick "ฟ้าผ่า"
      let bestMatch = null;
      for (const entry of this.keywordIndex) {
        const idx = normalized.lastIndexOf(entry.kw);
        if (idx === -1) continue;
        if (
          !bestMatch ||
          idx > bestMatch.idx ||
          (idx === bestMatch.idx && entry.kw.length > bestMatch.kw.length)
        ) {
          bestMatch = { idx, kw: entry.kw, state: entry.state };
        }
      }

      if (!bestMatch) return false;

      const now = performance.now();
      const sameState = bestMatch.state.id === this.activeStateId;
      if (sameState) return false;
      if (now - this.lastTriggerMs < this.cooldownMs && bestMatch.kw === this.lastMatchedKey) {
        return false;
      }

      this.activeStateId = bestMatch.state.id;
      this.lastTriggerMs = now;
      this.lastMatchedKey = bestMatch.kw;
      this.onMatch({
        state: bestMatch.state,
        matchedKeyword: bestMatch.kw,
        transcript: rawText
      });
      return true;
    }
  }

  window.SV_VoiceTrigger = VoiceTriggerEngine;
})();
