/**
 * Silenced Voices — Global Stage Configuration
 * Shared by Backdrop Projection (index.html / backdrop.html) and Operator Console (operator.html).
 */
window.SV_CONFIG = {
  projectTitle: "Silenced Voices",
  version: "v60",

  stage: {
    // Logical drawing resolution of the p5.js canvas (mapped via 4-corner homography to projector)
    width: 1280,
    height: 720,
    physicalMeters: { width: 5.0, depth: 5.0 }
  },

  // Sequential Cue List (add Q05..Q12 here as each scene visual is built)
  cues: [
    {
      id: 0,
      code: "Q00",
      hotkey: "0",
      name: "Pre-Show · รอเริ่มการแสดง",
      subtitle: "ม่านหมอกมืดวนลูป + ชื่อเรื่อง SILENCED VOICES (เปิด/ปิดได้)",
      kind: "preshow_loop",
      mediaSrc: "assets/q00_preshow_loop.mp4",
      titleOverlaySrc: "assets/q00_title_silenced_voices.png",
      bgmAudioSrc: "assets/audio/q00_preshow_bgm.mp3",
      loop: true,
      autoPlay: true,
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#38bdf8"
    },
    {
      id: 1,
      code: "Q01",
      hotkey: "1",
      name: "ฉายภาพข่าวภาคสนาม",
      subtitle: "Intro ฟุตเทจจริง (ตั้งกล้อง 3วิ + หุ่นยนต์นับ 5-1) → ข่าว 3D",
      kind: "video",
      mediaSrc: "assets/newspaper_scene_kok_maesai_3d.mp4",
      introVideoSrc: "assets/q01_broadcast_intro.mp4",
      loop: false,
      autoPlay: true,
      restartOnEnter: true,
      livingHoldOnEnd: true,
      trackingMode: "off",
      defaultTransition: "dip_hold",
      accentColor: "#ef4444"
    },
    {
      id: 2,
      code: "Q02",
      hotkey: "2",
      name: "ข่าวตัดสลับ (คนเดินเข้า)",
      subtitle: "ตัดสลับภาพข่าว-ดำ เป็นจังหวะระหว่างคนเดินเข้าฉาก",
      kind: "video_cut",
      mediaSrc: "assets/newspaper_scene_kok_maesai_3d.mp4",
      loop: false,
      autoPlay: true,
      livingHoldOnEnd: true,
      trackingMode: "off",
      defaultTransition: "cut",
      accentColor: "#f59e0b"
    },
    {
      id: 3,
      code: "Q03",
      hotkey: "3",
      name: "ตัดดับ · นักข่าวเปิดประตู",
      subtitle: "Hard Cut ตัดข่าวดับทันที เข้าสู่ฉากการแสดง",
      kind: "blackout_cut",
      mediaSrc: null,
      trackingMode: "off",
      defaultTransition: "cut",
      accentColor: "#64748b"
    },
    {
      id: 4,
      code: "Q04",
      hotkey: "4",
      name: "ฉากถัดไป (รอใส่เอฟเฟกต์)",
      subtitle: "พื้นที่ว่างสีดำ · เตรียมพร้อมสำหรับซีน movement ถัดไป",
      kind: "blank",
      mediaSrc: null,
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#22c55e"
    }
  ],

  tracking: {
    defaultMode: "off", // 'off' | 'bodypose' | 'handpose' | 'motion' | 'color' | 'mouse'
    videoWidth: 640,
    videoHeight: 360,
    minConfidence: 0.22,
    smoothing: 0.28,
    maxActors: 6,
    motionThreshold: 28,
    motionGridCols: 32,
    motionGridRows: 18
  },

  storageKeys: {
    keystone: "sv_backdrop_keystone_v1",
    trackingSettings: "sv_tracking_settings_v1"
  },

  channelName: "silenced-voices-cue-sync"
};
