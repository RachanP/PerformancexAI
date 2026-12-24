/**
 * Silenced Voices — Global Stage Configuration (v61)
 * Shared by Multi-Zone Projector #1 (index.html / backdrop.html) and Operator Console (operator.html).
 */
window.SV_CONFIG = {
  projectTitle: "Silenced Voices",
  version: "v87",

  stage: {
    // Logical drawing resolution of Center Backdrop surface
    width: 1280,
    height: 720,
    wingWidth: 512,
    wingHeight: 512,
    platformWidth: 1280,
    platformHeight: 360,
    physicalMeters: { width: 5.0, depth: 5.0 }
  },

  // Multi-Zone Projection Mapping Presets (Projector #1)
  zonePresets: {
    pearly_3zone: {
      name: "แบบ 2 · ปีกซ้าย-ขวา (3 โซน)",
      zones: {
        center: {
          enabled: true,
          corners: [
            { x: 0.14, y: 0.03 },
            { x: 0.86, y: 0.03 },
            { x: 0.86, y: 0.78 },
            { x: 0.14, y: 0.78 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ]
        },
        left: {
          enabled: true,
          corners: [
            { x: 0.01, y: 0.44 },
            { x: 0.23, y: 0.44 },
            { x: 0.23, y: 0.96 },
            { x: 0.01, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 0.5, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 0.5 },
            { x: 1.0, y: 1.0 },
            { x: 0.5, y: 1.0 },
            { x: 0.0, y: 1.0 },
            { x: 0.0, y: 0.5 }
          ]
        },
        right: {
          enabled: true,
          corners: [
            { x: 0.77, y: 0.44 },
            { x: 0.99, y: 0.44 },
            { x: 0.99, y: 0.96 },
            { x: 0.77, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 0.5, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 0.5 },
            { x: 1.0, y: 1.0 },
            { x: 0.5, y: 1.0 },
            { x: 0.0, y: 1.0 },
            { x: 0.0, y: 0.5 }
          ]
        },
        platform: {
          enabled: false,
          corners: [
            { x: 0.09, y: 0.75 },
            { x: 0.91, y: 0.75 },
            { x: 0.92, y: 0.96 },
            { x: 0.08, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ]
        }
      }
    },
    raised_stage: {
      name: "แบบ 1 · ยกพื้นแท่นกลาง (2 โซน)",
      zones: {
        center: {
          enabled: true,
          corners: [
            { x: 0.14, y: 0.03 },
            { x: 0.86, y: 0.03 },
            { x: 0.86, y: 0.73 },
            { x: 0.14, y: 0.73 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ]
        },
        left: {
          enabled: false,
          corners: [
            { x: 0.01, y: 0.44 },
            { x: 0.23, y: 0.44 },
            { x: 0.23, y: 0.96 },
            { x: 0.01, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 0.5, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 0.5 },
            { x: 1.0, y: 1.0 },
            { x: 0.5, y: 1.0 },
            { x: 0.0, y: 1.0 },
            { x: 0.0, y: 0.5 }
          ]
        },
        right: {
          enabled: false,
          corners: [
            { x: 0.77, y: 0.44 },
            { x: 0.99, y: 0.44 },
            { x: 0.99, y: 0.96 },
            { x: 0.77, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 0.5, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 0.5 },
            { x: 1.0, y: 1.0 },
            { x: 0.5, y: 1.0 },
            { x: 0.0, y: 1.0 },
            { x: 0.0, y: 0.5 }
          ]
        },
        platform: {
          enabled: true,
          corners: [
            { x: 0.09, y: 0.75 },
            { x: 0.91, y: 0.75 },
            { x: 0.92, y: 0.96 },
            { x: 0.08, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ]
        }
      }
    },
    hybrid_stage: {
      name: "แบบผสม Hybrid · ปีก + แท่นเตี้ย (4 โซน)",
      zones: {
        center: {
          enabled: true,
          corners: [
            { x: 0.16, y: 0.03 },
            { x: 0.84, y: 0.03 },
            { x: 0.84, y: 0.72 },
            { x: 0.16, y: 0.72 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ]
        },
        left: {
          enabled: true,
          corners: [
            { x: 0.01, y: 0.44 },
            { x: 0.23, y: 0.44 },
            { x: 0.23, y: 0.96 },
            { x: 0.01, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 0.5, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 0.5 },
            { x: 1.0, y: 1.0 },
            { x: 0.5, y: 1.0 },
            { x: 0.0, y: 1.0 },
            { x: 0.0, y: 0.5 }
          ]
        },
        right: {
          enabled: true,
          corners: [
            { x: 0.77, y: 0.44 },
            { x: 0.99, y: 0.44 },
            { x: 0.99, y: 0.96 },
            { x: 0.77, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 0.5, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 0.5 },
            { x: 1.0, y: 1.0 },
            { x: 0.5, y: 1.0 },
            { x: 0.0, y: 1.0 },
            { x: 0.0, y: 0.5 }
          ]
        },
        platform: {
          enabled: true,
          corners: [
            { x: 0.27, y: 0.75 },
            { x: 0.73, y: 0.75 },
            { x: 0.74, y: 0.95 },
            { x: 0.26, y: 0.95 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ]
        }
      }
    },
    single_full: {
      name: "เต็มจอเดี่ยว (Center 100%)",
      zones: {
        center: {
          enabled: true,
          corners: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ]
        },
        left: {
          enabled: false,
          corners: [
            { x: 0.01, y: 0.44 },
            { x: 0.23, y: 0.44 },
            { x: 0.23, y: 0.96 },
            { x: 0.01, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 0.5, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 0.5 },
            { x: 1.0, y: 1.0 },
            { x: 0.5, y: 1.0 },
            { x: 0.0, y: 1.0 },
            { x: 0.0, y: 0.5 }
          ]
        },
        right: {
          enabled: false,
          corners: [
            { x: 0.77, y: 0.44 },
            { x: 0.99, y: 0.44 },
            { x: 0.99, y: 0.96 },
            { x: 0.77, y: 0.96 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 0.5, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 0.5 },
            { x: 1.0, y: 1.0 },
            { x: 0.5, y: 1.0 },
            { x: 0.0, y: 1.0 },
            { x: 0.0, y: 0.5 }
          ]
        },
        platform: {
          enabled: false,
          corners: [
            { x: 0.10, y: 0.59 },
            { x: 0.90, y: 0.59 },
            { x: 0.92, y: 0.94 },
            { x: 0.08, y: 0.94 }
          ],
          mask: [
            { x: 0.0, y: 0.0 },
            { x: 1.0, y: 0.0 },
            { x: 1.0, y: 1.0 },
            { x: 0.0, y: 1.0 }
          ]
        }
      }
    }
  },

  // Complete 12-Scene Sequential Cue List (Q00 Pre-Show + Q01..Q12 matching Pearly's Storyboard)
  cues: [
    {
      id: 0,
      code: "Q00",
      hotkey: "0",
      name: "Pre-Show · รอเริ่มการแสดง",
      subtitle: "ม่านหมอกมืดวนลูปทั้ง 3 โซน + ชื่อเรื่อง 4K SILENCED VOICES + เพลงรอ",
      kind: "preshow_loop",
      mediaSrc: "assets/q00_preshow_loop.mp4",
      titleOverlaySrc: "assets/q00_title_silenced_voices.png",
      bgmAudioSrc: "assets/audio/q00_preshow_bgm.mp3",
      leftMediaSrc: "assets/wing_left_letters.mp4",
      rightMediaSrc: "assets/wing_right_letters.mp4",
      platformMediaSrc: "assets/platform_water_caustics.mp4",
      wingMediaOpacity: 0.88,
      rightMirror: false,
      loop: true,
      autoPlay: true,
      wingsActive: false,
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#38bdf8"
    },
    {
      id: 1,
      code: "Q01",
      hotkey: "1",
      name: "S1 · ฉายข่าวภาคสนาม → ซูมเข้าไลฟ์สด",
      subtitle: "Intro ตั้งกล้อง+5-1 → หนังสือพิมพ์ 3D → ซูมเข้ากรอบ ส.ส. กลายเป็นช่องข่าวไลฟ์สด",
      kind: "video",
      mediaSrc: "assets/newspaper_scene_kok_maesai_3d.mp4?v=70",
      introVideoSrc: "assets/q01_broadcast_intro.mp4",
      // ซูมเข้ากรอบ ส.ส. + คลิปสัมภาษณ์สดถูก Composite ต่อเนื่องไร้รอยต่อในไฟล์หลักแล้ว (กด [Z] ข้ามไปวินาทีซูม 32.5s ได้ทันที)
      liveZoomJumpSec: 32.5,
      leftMediaSrc: "assets/wing_left_letters_news.mp4",
      rightMediaSrc: "assets/wing_right_letters_news.mp4",
      platformMediaSrc: "assets/platform_water_caustics.mp4",
      wingMediaOpacity: 0.85,
      rightMirror: false,
      loop: false,
      autoPlay: true,
      restartOnEnter: true,
      livingHoldOnEnd: true,
      wingsActive: false,
      trackingMode: "off",
      defaultTransition: "dip_hold",
      accentColor: "#ef4444"
    },
    {
      id: 2,
      code: "Q02",
      hotkey: "2",
      name: "S2 · ข่าวกระตุก Glitch จริง (ชาวบ้านเข้า)",
      subtitle: "ตัดสลับภาพข่าว-ดำ + ฟุตเทจ Pixabay Glitch จริงทับทั้งจอหลังและปีกซ้าย-ขวา",
      kind: "video_cut",
      mediaSrc: "assets/newspaper_scene_kok_maesai_3d.mp4?v=70",
      liveZoomJumpSec: 32.5,
      centerOverlayVideoSrc: "assets/q02_glitch_real_loop.mp4",
      leftMediaSrc: "assets/q02_glitch_real_loop.mp4",
      rightMediaSrc: "assets/q02_glitch_real_loop.mp4",
      platformMediaSrc: "assets/q02_glitch_real_loop.mp4",
      wingMediaOpacity: 0.92,
      rightMirror: true,
      loop: false,
      autoPlay: true,
      livingHoldOnEnd: true,
      wingsActive: false,
      trackingMode: "off",
      defaultTransition: "cut",
      accentColor: "#f59e0b"
    },
    {
      id: 3,
      code: "Q03",
      hotkey: "3",
      name: "S3 · นักข่าวเปิดประตู (ตัดดับ)",
      subtitle: "Hard Cut ตัดภาพและเสียงดับสนิททุกโซน เข้าสู่การแสดงสด",
      kind: "blackout_cut",
      mediaSrc: null,
      wingsActive: false,
      trackingMode: "off",
      defaultTransition: "cut",
      accentColor: "#64748b"
    },
    {
      id: 4,
      code: "Q04",
      hotkey: "4",
      name: "S4 · Movement / ลงพื้นที่ (ความไม่สบายใจ)",
      subtitle: "จอหลังแผนที่/บรรยากาศ + ปีกซ้าย FIELD REPORT + ปีกขวา SAMPLE / STRESS %",
      kind: "procedural",
      mediaSrc: null,
      platformMediaSrc: "assets/platform_water_caustics.mp4",
      wingsActive: true,
      sceneVisual: "field_unease",
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#22c55e"
    },
    {
      id: 5,
      code: "Q05",
      hotkey: "5",
      name: "S5 · ส.ส. แถลง + จับเท็จ (Interrogation)",
      subtitle: "จอหลัง FACE SCAN + ปีกซ้าย 3D สแกนสมอง (แดง) + ปีกขวา HUD เรดาร์ (แดง) + แท่นล่างกราฟชีพจร ECG (แดง)",
      kind: "procedural",
      mediaSrc: null,
      leftMediaSrc: "assets/q05_wing_left_brain.mp4?v=73",
      rightMediaSrc: "assets/q05_wing_right_hud.mp4",
      platformMediaSrc: "assets/q05_platform_ecg.mp4",
      wingMediaOpacity: 0.94,
      platformMediaOpacity: 0.96,
      rightMirror: false,
      tensionReactiveMedia: true,
      wingsActive: false,
      sceneVisual: "interrogation",
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#ef4444"
    },
    {
      id: 6,
      code: "Q06",
      hotkey: "6",
      name: "S6 · ตรวจสารในน้ำ (NOT DETECTED)",
      subtitle: "จอหลังบีกเกอร์ WATER ANALYSIS + ปีกซ้ายหลอดทดลอง + ปีกขวา RISK 0%",
      kind: "procedural",
      mediaSrc: null,
      platformMediaSrc: "assets/platform_water_caustics.mp4",
      wingsActive: true,
      sceneVisual: "water_test",
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#10b981"
    },
    {
      id: 7,
      code: "Q07",
      hotkey: "7",
      name: "S7 · แมพปิ้งหน้า (นั่งเก้าอี้จุดเดียว)",
      subtitle: "พื้นดำสนิททุกโซน + วงฉายแมพปิ้งหน้าขอบฟุ้งปรับ X/Y/Scale ได้หน้างาน",
      kind: "procedural",
      mediaSrc: null,
      wingsActive: false,
      sceneVisual: "face_mapping",
      trackingMode: "off",
      defaultTransition: "cut",
      accentColor: "#a855f7"
    },
    {
      id: 8,
      code: "Q08",
      hotkey: "8",
      name: "S8 · ส.ส. + นักข่าวทะเลาะกัน",
      subtitle: "ฉากตึงเครียดโทนมืด-แดง เน้นแสงเวที (ปีกซ้ายขวาคลื่นชีพจรแดงเบาๆ)",
      kind: "procedural",
      mediaSrc: null,
      wingsActive: true,
      sceneVisual: "argument_tension",
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#f97316"
    },
    {
      id: 9,
      code: "Q09",
      hotkey: "9",
      name: "S9 · สับสน วุ่นวาย ตีกันในหัว",
      subtitle: "Chaos Escalation · Glitch + ข้อความกดดัน + คลื่นเครียดพุ่งทุกโซน",
      kind: "procedural",
      mediaSrc: null,
      wingsActive: true,
      sceneVisual: "chaos_mind",
      trackingMode: "off",
      defaultTransition: "cut",
      accentColor: "#dc2626"
    },
    {
      id: 10,
      code: "Q10",
      hotkey: "-",
      name: "S10 · กดดันต้องเลือก → นับถอยหลังไลฟ์สด",
      subtitle: "จอนับถอยหลัง ON AIR กดดัน (หรือกด Resume เฟรมข่าวค้างจาก Q01)",
      kind: "procedural",
      mediaSrc: null,
      wingsActive: true,
      sceneVisual: "live_pressure",
      trackingMode: "off",
      defaultTransition: "cut",
      accentColor: "#eab308"
    },
    {
      id: 11,
      code: "Q11",
      hotkey: "=",
      name: "S11 · ช่วยพ่อ · คลื่นน้ำกดดัน",
      subtitle: "ปิดปีกฉายฉากหลังตรง · หมึกดำย้อนคลิป + เส้นคลื่นบีบตามตำแหน่งนักแสดงใน 30 วิ",
      kind: "procedural",
      mediaSrc: "assets/q11_water_loop.mp4",
      inkMaskSrc: "assets/q11_ink_mask.mp4",
      platformMediaSrc: "assets/q11_water_loop.mp4",
      platformMediaOpacity: 0.94,
      loop: true,
      autoPlay: true,
      muteMedia: true,
      wingsActive: false,
      sceneVisual: "trance_waves",
      durationSec: 30,
      encroachEdges: "all",
      interactionMode: "chase",
      trackingMode: "bodypose",
      defaultTransition: "fade",
      accentColor: "#0ea5e9"
    },
    {
      id: 12,
      code: "Q12",
      hotkey: "Backspace",
      name: "S12 · ภาพดับ · หลอดความจริงลด (จบเรื่อง)",
      subtitle: "หลอด TRUTH/HP ลดตามการทรุดตัวหรือสไลเดอร์ → กด Blackout [B] ปิดจบ",
      kind: "procedural",
      mediaSrc: null,
      wingsActive: true,
      sceneVisual: "final_collapse",
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#991b1b"
    },
    {
      id: 13,
      code: "Q13",
      hotkey: "]",
      name: "S13 · ทดสอบจับเสียงไมค์ (Voice Trigger)",
      subtitle: "พูดคำว่า ไฟ / ฝน / ฟ้าผ่า / ปกติ เพื่อสลับฉากหลัง Center แบบ Crossfade",
      kind: "voice_trigger",
      mediaSrc: null,
      wingsActive: false,
      sceneVisual: "voice_trigger",
      trackingMode: "off",
      defaultTransition: "fade",
      accentColor: "#ec4899",
      voiceConfig: {
        lang: "th-TH",
        cooldownMs: 1200,
        crossfadeMs: 650,
        defaultStateId: "default",
        states: [
          {
            id: "default",
            label: "เริ่มต้น (จอดำ)",
            keywords: ["ปกติ", "รีเซ็ต", "เริ่มต้น", "จอดำ", "ดับ", "มืด"],
            mediaSrc: null,
            fallbackTheme: "idle",
            accentColor: "#64748b"
          },
          {
            id: "fire",
            label: "ไฟ",
            keywords: ["ไฟไหม้", "เปลวไฟ", "เพลิง", "ไฟ"],
            mediaSrc: "assets/q13_fire.mp4",
            fallbackTheme: "fire",
            accentColor: "#f97316"
          },
          {
            id: "rain",
            label: "ฝน",
            keywords: ["พายุฝน", "ฝนตก", "สายฝน", "ฝน"],
            mediaSrc: "assets/q13_rain.mp4",
            fallbackTheme: "rain",
            accentColor: "#38bdf8"
          },
          {
            id: "lightning",
            label: "ฟ้าผ่า",
            keywords: ["ฟ้าผ่า", "ฟ้าร้อง", "สายฟ้า", "ฟ้าแลบ"],
            mediaSrc: "assets/q13_lightning.mp4",
            fallbackTheme: "lightning",
            accentColor: "#a855f7"
          }
        ]
      }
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
    multiZone: "sv_multizone_mapping_v3",
    trackingSettings: "sv_tracking_settings_v1"
  },

  channelName: "silenced-voices-cue-sync"
};
