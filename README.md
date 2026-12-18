# Silenced Voices — AI × Live Performance Stage Projection & Operator Console

ระบบควบคุมและฉายภาพเวทีแบบ Real-Time สำหรับละครเวที **"Silenced Voices"** (เวอร์ชันปัจจุบัน **`v60`**)  
สร้างด้วย **HTML5 / CSS3 / p5.js / MediaPipe + ml5.js (MoveNet) / WebRTC / BroadcastChannel** รองรับการทำงานแบบ **2 หน้าต่าง** (หน้าจอคุมคิว Operator + หน้าจอฉายโปรเจกเตอร์ พร้อม 4-Corner Keystone และ 4-Corner Camera Mapping)

---

## 1. วิธีรันระบบบนเครื่อง (Quick Start)

> **สำคัญ:** เบราว์เซอร์ไม่อนุญาตให้เปิดกล้องเว็บแคมหรือ `BroadcastChannel` ผ่าน `file://` โดยตรง ต้องรันผ่าน Local HTTP Server เสมอ

### วิธีที่ 1 (ง่ายสุดบน Windows)
ดับเบิลคลิกไฟล์ **[start-server.bat](start-server.bat)** — จะเปิดเซิร์ฟเวอร์พอร์ต `3030` และเปิดหน้า Operator ให้ทันที (`http://localhost:3030/operator.html`)

### วิธีที่ 2 (ผ่าน Terminal — Windows / macOS)
```bash
# ใช้ Python (แนะนำ)
python -m http.server 3030

# หรือใช้ Node.js
npm start
```

### การตั้งค่า 2 หน้าจอ (โน้ตบุ๊ก + โปรเจกเตอร์ Extended Display)
1. เปิด **`http://localhost:3030/operator.html`** บนหน้าจอโน้ตบุ๊กหลัก
2. กดปุ่มเปิดหน้าต่างฉายภาพ (**`http://localhost:3030/index.html`** หรือ `backdrop.html`) แล้วลากหน้าต่างนั้นไปไว้บน **จอโปรเจกเตอร์ (Extended Display)**
3. คลิกที่หน้าต่างจอโปรเจกเตอร์แล้วกด **`F`** เพื่อเข้าโหมด **Fullscreen**
4. กด **`C`** เพื่อปรับ **4-Corner Keystone** ดึงมุมทั้ง 4 (`TL / TR / BR / BL`) ให้ภาพฉายพอดีกับฉากหลังเวที (ค่าจะถูกบันทึกอัตโนมัติใน `localStorage`)

---

## 2. โครงสร้างโปรเจกต์ (Project Structure)

```text
PerformancexAI/
├── operator.html                     # หน้าจอ Operator คุมคิว/เสียง/วิดีโอ/คาลิเบรตกล้อง
├── index.html                        # หน้าจอฉายภาพขึ้นโปรเจกเตอร์ (Backdrop Projection)
├── backdrop.html                     # สำเนาหน้าจอฉายภาพ (ใช้งานเหมือน index.html)
├── start-server.bat                  # สคริปต์รัน Local Server บน Windows (พอร์ต 3030)
├── AGENTS.md                         # ข้อมูล Ground Truth ฮาร์ดแวร์/โปรโตคอล/สตอรี่บอร์ดสำหรับ AI Agent & ทีม
├── css/
│   ├── operator.css                  # สไตล์หน้าจอ Operator โทนมืดสำหรับบูธคุมแสง
│   └── projection.css                # สไตล์จอฉายภาพ, CSS matrix3d Homography, 4K Q00 Title Stack
├── js/
│   ├── config.js                     # [ไฟล์หลักแก้คิว] รายการคิว SV_CONFIG.cues, เวอร์ชัน cache-bust, ค่ากล้อง
│   ├── backdrop-sketch.js            # [เอนจินฉายภาพหลัก] p5.js draw loop, สลับคิว, วิดีโอ/เสียง, VFX, BroadcastChannel
│   ├── operator.js                   # ลอจิกหน้า operator.html (ปุ่มคิว, ไทม์ไลน์วิดีโอ, แท็บคาลิเบรตกล้อง)
│   ├── tracking.js                   # ระบบ AI Vision (Off / MoveNet BodyPose / MediaPipe Hand / Motion / Color / Mouse)
│   └── keystone.js                   # 4-Corner Keystone Homography (8-DOF CSS matrix3d + localStorage)
├── assets/
│   ├── q00_preshow_loop.mp4          # วิดีโอวนลูป Pre-Show (Q00)
│   ├── q00_title_silenced_voices.png # โลโก้ชื่อเรื่อง 4K RGBA โปร่งใส (Q00)
│   ├── q00_brush_slash.png           # รอยแปรงแดงขีดฆ่าชื่อเรื่องแบบโปร่งใส (Q00)
│   ├── q01_broadcast_intro.mp4       # ฟุตเทจ Intro 10.1 วิ (ตั้งกล้อง 3วิ + นับ 5-1 + ชัตเตอร์แฟลชขาว)
│   ├── newspaper_scene_kok_maesai_3d.mp4 # คลิปหนังสือพิมพ์ 3D 33 วิ (มิกซ์ BGM แฟนตาซี + 4 ชั้น SFX ครบ)
│   └── audio/                        # แหล่งเสียงต้นฉบับ (BGM, Whoosh/Paper/Typewriter/Highlighter, Countdown)
├── DaVinci_Newspaper_Promo_Template/ # เทมเพลต DaVinci Resolve สำหรับทำคลิปหนังสือพิมพ์เพิ่ม
└── (ไฟล์ Prototype เก่าเก็บไว้อ้างอิง ไม่ได้ใช้ในโชว์หลัก)
    ├── floor.html, js/sketch.js, js/ros-bridge.js, js/scenes/, js/backdrop/
```

---

## 3. สถานะคิวการแสดงทั้งหมด (`Q00` – `Q12`)

| คิว | ชื่อฉาก / Storyboard Beat | สถานะ | รายละเอียดการทำงานจริง |
| :---: | :--- | :---: | :--- |
| **`Q00`** | Pre-Show · รอเริ่มการแสดง | **เสร็จแล้ว** | วิดีโอม่านหมอกวนลูป + ชื่อเรื่อง 4K `SILENCED VOICES` (เอฟเฟกต์ Glitch + แปรงแดงขีดฆ่า) + เพลง BGM วนลูป (เปิด/ปิดชื่อและเพลงแยกได้) |
| **`Q01`** | ฉายภาพข่าวภาคสนาม (สารหนู) | **เสร็จแล้ว** | Intro ฟุตเทจจริง (`3วิ ตั้งกล้อง` → `LED 5-4-3-2-1 เสียงหุ่นยนต์` → `ชัตเตอร์+แฟลชขาว`) ละลายไร้รอยต่อเข้าคลิปหนังสือพิมพ์ 3D `33วิ` (มิกซ์เพลง BG + Whoosh + พลิกกระดาษ + พิมพ์ดีด + ปาดไฮไลท์) พร้อม `Freeze [P]` และ `Hold + Living Overlay` ตอนจบคลิป |
| **`Q02`** | ข่าวตัดสลับ (คนเดินเข้า) | **เสร็จแล้ว** | ใช้คลิปข่าวเดียวกับ `Q01` แบบสลับ 0ms พร้อมโหมด Auto Cut Strobe (`Hz`) และกดค้างตัดดำ `[X]` |
| **`Q03`** | ตัดดับ · นักข่าวเปิดประตู | **เสร็จแล้ว** | Hard Cut (`0 ms`) ตัดภาพและเสียงดับทันที |
| **`Q04`** | ลงพื้นที่ (`movement`) | **รอทีมพัฒนา** | วางคิวว่างไว้แล้ว — เตรียมเปิด `BodyPose / Motion Tracking` → Real-Time VFX ตอบสนองนักแสดง |
| **`Q05`** | พ่อ (ส.ส.) ให้สัมภาษณ์ / หาเสียง | **รอทีมพัฒนา** | Backdrop หาเสียง/แถลงข่าว + ซิงค์ไฟเวที |
| **`Q06`** | ทดลองน้ำ + ไชโย | **รอทีมพัฒนา** | หุ่นยนต์ **Kebbi Air** (สั่งผ่าน **NUWA CodeLab บน Android**) สแกนน้ำแล้วรายงานผลปลอมว่า "ปลอดภัย" |
| **`Q07`** | ในสภา — **Face Projection Mapping** | **รอทีมพัฒนา** | ฉายวิดีโอใบหน้าพูด + เสียงซิงค์ ลงบน **จุดมาร์กเดียว (Single Fixed Hotspot)** พื้นหลังดำ + ขอบฟุ้ง (Vignette) ขณะนักแสดงยืนนิ่ง |
| **`Q08`** | พ่อ (ส.ส.) + ลูก (นักข่าว) ทะเลาะกัน | **รอทีมพัฒนา** | Backdrop อารมณ์ตึงเครียด / แสงตัดครึ่ง |
| **`Q09`** | สับสน วุ่นวาย ตีกันในหัว | **รอทีมพัฒนา** | Chaos Escalation (ภาพชาวบ้านเจ็บป่วยเร่งจังหวะ + Glitch + เสียงวี้หว่อ/ไอ) |
| **`Q10`** | ภาวะกดดัน เลือก "ช่วยพ่อ" | **รอทีมพัฒนา** | Hard Hit เงียบ → กด Resume เฟรมข่าวที่ `Freeze` ค้างไว้จาก `Q01` |
| **`Q11`** | ภวังค์ (`โชว์เส้น`) | **รอทีมพัฒนา** | **BodyPose / Motion Tracking** → เส้นคลื่นแนวนอนฟุ้ง ๆ กระเพื่อมตามจังหวะพ่อลูกเดินสวนกัน |
| **`Q12`** | ตาย / จบเรื่อง | **รอทีมพัฒนา** | โปรเจกเตอร์ Blackout สนิท + บอร์ดไฟ Avolites Quartz ยิงไฟสปอตไลต์ดวงเดียวลงกลางตัวน้ำ |

---

## 4. คู่มือสำหรับเพื่อนในกลุ่มที่จะทำฉากเพิ่ม (Scene Developer Guide)

### แบบที่ 1: เพิ่มฉากวิดีโอ หรือภาพนิ่ง (เช่น `Q05`, `Q08`, `Q09`)
ไม่ต้องแก้โค้ดระบบฉายภาพเลย ทำแค่ **3 ขั้นตอน**:
1. วางไฟล์วิดีโอ (`.mp4`) หรือรูปภาพ (`.png` / `.jpg`) ไว้ในโฟลเดอร์ `assets/`
2. เปิดไฟล์ **[js/config.js](js/config.js)** แล้วเพิ่มคิวต่อท้ายในอาร์เรย์ `SV_CONFIG.cues`:
   ```js
   {
     id: 5,
     code: "Q05",
     hotkey: "5",
     name: "พ่อ (ส.ส.) ให้สัมภาษณ์",
     subtitle: "Backdrop หาเสียง / แถลงข่าว",
     kind: "video",                       // "video" | "image" | "blank" | "blackout_cut"
     mediaSrc: "assets/q05_campaign.mp4", // path ไฟล์ใน assets/
     loop: true,                          // true = วนลูป, false = เล่นครั้งเดียว
     autoPlay: true,
     restartOnEnter: true,
     livingHoldOnEnd: false,              // true = จบคลิปแล้วค้างเฟรมสุดท้ายพร้อมเอฟเฟกต์ขยับเบาๆ
     trackingMode: "off",                 // ปิด AI ไว้เสมอถ้าฉากนี้ไม่ใช้กล้องตรวจจับ
     defaultTransition: "fade",           // "cut" | "fade" | "dip_hold"
     accentColor: "#3b82f6"
   }
   ```
3. ปุ่มคิวใหม่ + คีย์ลัดจะไปโผล่บนหน้า `operator.html` และโหลดไฟล์ล่วงหน้าใน `index.html` **ให้อัตโนมัติ**!

---

### แบบที่ 2: เพิ่มฉาก Interactive VFX ที่ขยับตามคนแสดง (เช่น `Q04`, `Q11`)
ระบบ Tracking (`js/tracking.js`) ทำ **4-Corner Camera-to-Stage Mapping** และปรับพิกัดให้เสร็จแล้ว เพื่อนแค่ดึงพิกัดไปวาดได้เลย:

1. ใน **[js/config.js](js/config.js)** ตั้ง `trackingMode` ของคิวนั้นเป็นโหมดที่ต้องการ:
   - `"bodypose"` — ตรวจจับโครงกระดูกทั้งตัว (ml5 MoveNet) **แนะนำสำหรับเวทีจริง (`Q04`, `Q11`)**
   - `"motion"` — ตรวจจับการเคลื่อนไหวในที่มืด (ไม่พึ่งโมเดล AI แนะนำเป็นตัวสำรองตอนเวทีมืดมาก)
   - `"handpose"` — ตรวจจับนิ้วมือ (MediaPipe HandLandmarker — ระยะใกล้)
   - `"color"` — จับสีเฉพาะจุด (HSV Color Tracking)
   - `"mouse"` — ใช้เมาส์จำลองพิกัดแทนกล้อง (สะดวกมากเวลาเขียนโค้ดทดสอบที่หอ!)
2. ใน **[js/backdrop-sketch.js](js/backdrop-sketch.js)** ภายในฟังก์ชัน `p.draw` (หลังบรรทัด `tracker.update();`) ดึงรายชื่อนักแสดงบนเวทีได้ทันที:
   ```js
   if (cue?.code === "Q04" && masterVisibility > 0.01) {
     const actors = tracker.getActors();
     for (const a of actors) {
       // พิกัดที่แปลงเข้ากรอบ 1280x720 ของจอฉายเรียบร้อยแล้ว:
       const px = a.x * STAGE_W; // 0 .. 1280
       const py = a.y * STAGE_H; // 0 .. 720
       const speed = a.speed;    // ความเร็วการเคลื่อนที่ (0..1)
       // a.keypoints -> จุดข้อต่อ MoveNet (เมื่อใช้ bodypose)
       // วาดลง Canvas 2D (ctx) หรือ p5.js (p) ได้เลย!
     }
   }
   ```
3. **ข้อควรระวัง:** ห้ามเปิด AI Tracking ในฉากที่ไม่จำเป็น (ตั้ง `trackingMode: "off"`) เพื่อไม่ให้เครื่องหน่วงตอนเล่นวิดีโอ 1080p/4K

---

### แบบที่ 3: ข้อกำหนดไฟล์ Media & กฎสำคัญก่อน Push ขึ้น GitHub
1. **มาตรฐานไฟล์วิดีโอ:**
   - ความละเอียด **`1920×1080`**, `30 fps`, Codec **`H.264 (mp4)`** + เสียง **`AAC 48kHz`** (แนะนำใส่ `-movflags +faststart` เพื่อให้เบราว์เซอร์เล่นได้ทันทีไม่กระตุก)
   - ขนาดไฟล์แต่ละไฟล์ **ต้องไม่เกิน `100 MB`** (ข้อจำกัด GitHub — แนะนำไม่เกิน 20–50 MB ต่อคลิป)
   - ห้าม commit ไฟล์ดิบขนาดใหญ่ (`.mov`, `.wav`) — `.gitignore` กันไว้ให้แล้ว
2. **ภาพ Overlay โปร่งใส:** ใช้ **PNG RGBA** (1920×1080 หรือ 4K) แทน GIF เพื่อขอบคมไม่เป็นรอยหยักเวลาฉายโปรเจกเตอร์ใหญ่
3. **Cache-Busting ทุกครั้งที่ทับไฟล์ชื่อเดิม:**
   - ถ้าแก้ไฟล์วิดีโอ/รูป/โค้ด ให้ขยับเลขเวอร์ชัน (`v60` → `v61`) ใน 4 จุด: `js/config.js` (`version`), `operator.html`, `index.html`, `backdrop.html` (`?v=61`) แล้วกด **`Ctrl + Shift + R`** ใน Chrome
4. **Offline Venue Prep (สำคัญก่อนวันแสดงจริง):**
   - ปัจจุบัน `index.html` และ `backdrop.html` โหลดไลบรารี `p5.js`, `ml5.js`, `MediaPipe` จาก CDN ออนไลน์ — **ก่อนเข้าโรงละครจริง** ต้องโหลดไลบรารีเหล่านี้มาเก็บเป็นไฟล์ Local (`vendor/`) เพื่อให้โชว์รันได้ 100% โดยไม่พึ่งอินเทอร์เน็ต

---

## 5. ฮาร์ดแวร์และโปรโตคอลที่ยืนยันแล้ว (Stage Setup)

> รายละเอียดเต็มดูใน **[AGENTS.md](AGENTS.md)** (ห้ามใส่ข้อมูลเท็จ เช่น Thermal Camera, ROS บน Kebbi, หรือ Art-Net In บน Avolites)

- **เครื่องคุมหลัก:** `Acer Nitro V15` — รัน Local Server, `operator.html`, จอฉาย `index.html` (HDMI Extended Display), AI Vision, และปล่อยเสียงโชว์เข้า Mixer/PA โรงละคร
- **กล้องจับเวที:** `DJI Osmo Pocket 4` ในโหมด **USB-C Webcam** (กล้อง RGB ปกติ ไม่ใช่กล้อง Thermal/IR)
- **โปรเจกเตอร์:** **1 ตัว (Single Backdrop Projector)** ตั้งข้างเวที ปรับภาพตรงด้วย **4-Corner Keystone** ในซอฟต์แวร์
- **หุ่นยนต์ (`Q06`):** **Kebbi Air** (รัน **Android OS** — **ไม่ใช่ ROS**) สั่งงานผ่าน **NUWA CodeLab** จากโน้ตบุ๊ก/iPad เครื่องสำรอง
- **ระบบไฟเวที:** บอร์ด **Avolites Quartz (Titan OS)** ต่อผ่านสาย **LAN**
  - โปรโตคอลที่รองรับจริงสำหรับสั่งคิวอัตโนมัติ: **Titan WebAPI (HTTP พอร์ต `4430`)** หรือ **sACN In (UDP พอร์ต `5568`)** *(Titan ไม่รองรับ Art-Net Input Trigger และไม่รองรับ OSC โดยตรง)*

---

## 6. คีย์ลัดใช้งานจริง (Hotkeys)

### หน้าจอ Operator (`operator.html`)
| ปุ่ม | หน้าที่ |
| :--- | :--- |
| **`0` – `4`** | สลับคิว `Q00` – `Q04` (คิวใหม่ที่เพิ่มใน `config.js` จะได้คีย์ลัดอัตโนมัติ) |
| **`P`** | **Freeze / Play** — หยุดค้างเฟรมวิดีโอข่าว (จำเวลาไว้สำหรับ Resume) |
| **`X` (กดค้าง)** | **Cut Hold** — กดค้างเพื่อตัดภาพข่าวดำชั่วคราว ปล่อยแล้วกลับมาทันที |
| **`B`** | สลับ **Blackout** (`#000000` สนิท) |
| **`G`** | ยิง **Glitch Pulse** ชั่วคราว |
| **`C`** | เปิด/ปิด **4-Corner Keystone Calibration** บนจอฉาย |
| **`R`** | **Restart** วิดีโอคิวปัจจุบันกลับไป `00:00` |
| **`Tab` + `ลูกศร`** | (ในแท็บคาลิเบรตกล้อง) ขยับมุมสี่เหลี่ยมกรอบกล้องทีละนิด |

### หน้าจอฉายภาพ (`index.html` / `backdrop.html`)
| ปุ่ม | หน้าที่ |
| :--- | :--- |
| **`F`** | เข้า/ออก โหมด **Fullscreen** |
| **`C`** | เปิด/ปิดโหมดลากมุม **4-Corner Keystone** (`Tab` สลับมุม, `ลูกศร` ขยับ, `Shift+ลูกศร` ขยับเร็ว, `S` บันทึก, `R` รีเซ็ต, `Esc` ปิด) |
| **`M`** | สลับโหมดกล้อง Tracking (`Off` → `BodyPose` → `HandPose` → `Motion` → `Color` → `Mouse`) |
| **`X` / `Y`** | กลับด้านกล้องแนวนอน (`Flip X`) / แนวตั้ง (`Flip Y`) |
| **`D`** | เปิด/ปิด Debug HUD บนจอฉาย |
| **`B` / `P` / `G`** | Blackout / Freeze-Play / Glitch Pulse |

---

## 7. ขั้นตอนการทำงานร่วมกันบน Git (สำหรับทีม)

```bash
# 1. ดึงอัปเดตล่าสุดก่อนเริ่มทำฉากทุกครั้ง
git pull origin main

# 2. สร้าง Branch แยกตามฉากที่ตัวเองรับผิดชอบ (ลดปัญหาโค้ดชนกัน)
git checkout -b feat/q04-movement-vfx

# 3. แก้โค้ด / ใส่ไฟล์ใน assets/ แล้วทดสอบบน http://localhost:3030/operator.html
# 4. Commit และ Push ขึ้น GitHub
git add .
git commit -m "feat(Q04): add BodyPose movement wave VFX"
git push -u origin feat/q04-movement-vfx
```
