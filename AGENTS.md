# Silenced Voices (`AI x Performance`) — Project Ground Truth & Technical Context

This file preserves verified hardware, protocol, and architecture decisions for all conversations working in this workspace (`c:\Users\WINDOWS\Desktop\AI x Performance`).

---

## 1. Confirmed Hardware & Live Stage Setup

- **Main Control Laptop:** `Acer Nitro V15` — runs the local HTTP server, `operator.html`, projection output (`backdrop.html` / `index.html`), real-time AI vision, synchronized show audio/SFX output (to venue Mixer/PA), and lighting sync.
- **Support Laptop / iPad:** Secondary device dedicated to robot control (`Kebbi Air`) via **NUWA CodeLab (Android)**.
- **Stage Camera:** `DJI Osmo Pocket 4` in **USB-C Webcam Mode** (standard RGB camera — **NOT** a thermal/IR camera).
- **Projection:** **Single Backdrop Projector (Side-Stand Setup)** over Extended Display HDMI, aligned via software **4-Corner Keystone** (`js/keystone.js`).
  - Also serves **Static / Single-Mark Face Projection Mapping (`Q07`)**: projects a lip-synced speaking face video with a soft vignette mask onto a **single fixed stage hotspot** (black background) while the performer stands still.
  - *Note:* `floor.html` exists in the repo as a floor-projection prototype, while the confirmed live stage setup uses the single backdrop projector.
- **Robotics:** **Kebbi Air** robot (runs **Android OS**, **NOT ROS**), programmed and triggered via **NUWA CodeLab** on Support Laptop / iPad.
  - **Confirmed Stage Role:** Acts as a **deceptive/rigged water-testing unit** (`Q06`) — scans arsenic-contaminated water on stage and outputs a falsified "Safe / Passed" expression + voice result to mislead the villagers (optional glitch/echo lie callback in `Q09`).
  - *Note:* Legacy prototype code (`js/ros-bridge.js`, `js/config.js`) still contains `roslibjs` / 5-robot roster stubs (`kebbi_1`, `kebbi_2`, `ainex_1`, `dog_1`, `dog_2`), which are **not** used in the confirmed Android/NUWA CodeLab workflow.
- **Stage Lighting:** **Multi-Angle Fixed Stage Lights** controlled by an **Avolites Quartz** console connected over **LAN (Ethernet)**.
- **Stage Audio:** Venue PA / Mixer receiving synchronized audio from `Acer Nitro V15` (so Face Mapping speech, news cut/freeze SFX, and chaos escalation audio lock 1:1 with visuals).

---

## 2. Confirmed Storyboard & 12-Cue Flow (`Q01`–`Q12`)

Story centers on journalist **Nam** (น้ำ) and her politician **Father (MP / ส.ส.)** covering up arsenic water contamination:

| Cue | Storyboard Beat | Confirmed Visual / AI / Robot / Lighting Behavior |
|---|---|---|
| `Q01` | Field News Report (Arsenic) | News broadcast visual/video on backdrop + **Freeze Frame** before Nam finishes speaking |
| `Q02` | News Cuts + Crowd Enters | Rapid news Cut/Strobe/Glitch interleaved as ensemble walks onstage |
| `Q03` | Journalist Opens Door | News cuts to Blackout + hard SFX hit as Nam enters |
| `Q04` | Field Investigation (`movement`) | **BodyPose / Motion Tracking → Real-Time VFX** timeline reacting to Nam surrounded by villagers |
| `Q05` | Father (MP) Interview / Campaign | Political campaign / press backdrop + stage lighting |
| `Q06` | Water Test + Cheering | **Kebbi Air** (`NUWA CodeLab`) performs rigged water scan and announces falsified "Safe" result → villagers cheer |
| `Q07` | Parliament / Senate — **Face Mapping** | **Static Single-Mark Face Projection Mapping** (single projector, black surround, soft vignette, speaking face video + synced audio onto 1 still performer at center-upstage mark; multiple characters swap via video cues on the same mark) |
| `Q08` | Father & Daughter Argument | High-tension backdrop / split lighting contrast |
| `Q09` | Confusion & Hallucination | **Chaos Escalation** (accelerating sick-villager imagery, Glitch, siren/coughing SFX; optional Kebbi echo-lie glitch) |
| `Q10` | Pressure — Chooses to "Help Father" | **Hard Hit / Silence**, then **Resume Frozen Live Broadcast (`Q01`)** as Nam delivers father's scripted lie |
| `Q11` | Trance / Crosswalk (`ภวังค์`) | **BodyPose / Motion Tracking → Dreamlike Horizontal Wave Line** (`เส้น`) rippling reactively as Father & Nam walk past each other |
| `Q12` | Collapse / Death (`ตาย`) | Projector **Blackout** + **Avolites Quartz** single overhead spotlight cone on fallen Nam |

---

## 3. Software Stack & Architecture

- **AI Computer Vision & Tracking (`js/tracking.js`):**
  - `MediaPipe` (`HandLandmarker`) + `ml5.js` (`MoveNet` BodyPose)
  - Low-light fallbacks: Motion centroid tracking, Background Subtraction, HSV Color Tracking, Mouse simulation, and 4-corner Camera-to-Stage Homography.
- **Interactive Projection & Visuals (`backdrop.html`, `index.html`, `js/backdrop-sketch.js`, `js/keystone.js`):**
  - `p5.js` real-time generative visuals + media backdrops + lower-third captions
  - `4-Corner Keystone` (8-DOF CSS `matrix3d` Homography persisted in `localStorage`)
  - *Current Code Status:* `js/config.js` and `js/backdrop-sketch.js` still contain the initial 3-scene prototype (`SCENE_01_SCAN`, `SCENE_02_SILENCED`, `SCENE_03_TOXIC_FLOW`). Upgrading to the confirmed `Q01`–`Q12` cue list (News Freeze/Resume, Static Face Mapping hotspot controls `X/Y/Scale/Vignette`, Chaos Escalation + Hard Hit, and `Q11` Dreamlike Wave Line) is pending implementation.
- **Stage Control Console (`operator.html`, `js/operator.js`):**
  - Custom web-based operator UI synced with projection windows via `BroadcastChannel`.
- **Robot Control (Confirmed Android / NUWA CodeLab — NOT ROS):**
  - Kebbi Air runs **Android** and is controlled via **NUWA CodeLab** (from Support Laptop or iPad), NOT `rosbridge_websocket`.
  - Existing `js/ros-bridge.js` stays harmlessly in offline Simulation Log mode until refactored or replaced with a Lighting (`Avolites Quartz`) cue panel.

---

## 4. Verified Protocol Rules — Avolites Quartz (Titan OS)

Verified against official Avolites Titan documentation (`manual.avolites.com`):

- **Do NOT claim or implement direct Art-Net In or native OSC triggers to Avolites Quartz:**
  - Titan supports **Art-Net Out**, **NOT** native **Art-Net Input Triggers**.
  - Titan does **NOT** natively support **OSC** for firing cues directly.
- **Native LAN Protocols Supported by Avolites Quartz (use these instead):**
  1. **Titan WebAPI (HTTP) — TCP Port `4430` (Preferred for `operator.html`):**
     - Supports HTTP `GET` / `SET` endpoints (e.g. `http://<console_ip>:4430/titan/script/...`) to trigger playbacks/cues and query status over LAN.
     - Best implemented via a lightweight local **Node.js server/proxy** running on the Nitro V15 (serves `operator.html` and relays cue requests to `:4430` without browser CORS issues).
  2. **sACN (Streaming ACN / ANSI E1.31) In — UDP Port `5568`:**
     - Native trigger input in Titan (`System > Triggers > Streaming ACN In` and `DMX Settings`).
  3. **Translator Bridge (only if OSC/Art-Net source is mandatory):** Use `Bitfocus Companion`, `Chataigne`, or a custom Node.js bridge converting OSC/Art-Net to **Titan WebAPI** or **sACN**.
- **Current Code Status:** Automated Avolites Quartz cue sync is **not yet coded** in `operator.html` / server scripts.

---

## 5. Guardrails & Pre-Show Checklist

- **No Fake Claims:** Never add `Thermal Camera`, `LED Display`, `Audio-Reactive Input`, `Face Emotion / Expression Detection`, `Unconstrained 3D Multi-Person Face Tracking`, or `ROS` (for Kebbi) to docs/slides unless actually added to the system.
  - *Allowed & Confirmed:* **Static / Single-Mark Face Projection Mapping** (`Q07`, single hotspot + still performer + soft vignette + synced audio) and **AI Face Position / Landmarks** for alignment.
- **Offline Venue Prep:** `index.html` and `backdrop.html` currently load `p5.js`, `ml5.js`, `roslibjs`, and MediaPipe from online CDNs — vendor these locally before theatre rehearsal so the show runs 100% offline.
- **Kebbi Sync Check:** Program `Q06` rigged water-test cue (and optional `Q09` glitch echo) in **NUWA CodeLab** on Support Laptop/iPad and rehearse manual sync with the water-test actor.
- **Camera, Audio & Projector Check:** Verify `DJI Osmo Pocket 4` Webcam Mode thermal/power endurance, test `Q07` Face Mapping focus sharpness & blackout backdrop spill on the single center-upstage mark, and verify 0 ms audio-video sync from `Acer Nitro V15` into the venue Mixer/PA.
