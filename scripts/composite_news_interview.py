"""
Silenced Voices — Seamless Newspaper Box Compositor + Optical Zoom into Live Broadcast
Tracks the 16:9 Politician placeholder box on Page 2 of the 3D newspaper video using
dual-reference SIFT planar homography, composites the live interview video inside the
moving box with authentic newsprint ink blending, and renders a continuous 2.2s optical
zoom directly into full-screen HD Live Broadcast with zero frame discontinuity.

Usage:
  python scripts/composite_news_interview.py [interview_mp4_path]
"""
import os
import sys
import subprocess
import cv2
import numpy as np

WORK_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH_DIR = r"C:\Users\WINDOWS\.gemini\antigravity\brain\a743d8a6-389d-4d06-893a-c83831355419\scratch"

NEWS_BACKUP = os.path.join(SCRATCH_DIR, "newspaper_scene_kok_maesai_3d_noaudio_backup.mp4")
NEWS_AUDIO_33S = os.path.join(WORK_DIR, "assets", "audio", "news_3d_master_mix.mp3")
DEFAULT_INTERVIEW = os.path.join(WORK_DIR, "assets", "q01_live_interview.mp4")
OUT_VIDEO_ONLY = os.path.join(SCRATCH_DIR, "q01_seamless_video_only.mp4")
OUT_AUDIO_MIX = os.path.join(SCRATCH_DIR, "q01_seamless_audio_mix.aac")
OUT_MASTER_MP4 = os.path.join(WORK_DIR, "assets", "newspaper_scene_kok_maesai_3d.mp4")
QA_DIR = os.path.join(SCRATCH_DIR, "box_track")

# Exact 4 corners of solid black photo box on frame 720 (24.0s) — inset 3px to preserve crisp black border
BOX_PTS_REF = np.array(
    [[623.0, 338.0], [1661.0, 369.0], [1654.0, 1012.0], [607.0, 981.0]],
    dtype=np.float32,
).reshape(-1, 1, 2)


def ease_in_out_cubic(u: float) -> float:
    u = max(0.0, min(1.0, u))
    return 4 * u * u * u if u < 0.5 else 1 - ((-2 * u + 2) ** 3) / 2


def grade_newsprint(img_bgr: np.ndarray, weight: float) -> np.ndarray:
    """Apply subtle warm newsprint ink grade (weight=1.0 on paper, 0.0 full vibrant live TV)."""
    if weight <= 0.005:
        return img_bgr
    f = img_bgr.astype(np.float32)
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    # Slightly desaturated warm archival ink tone matching surrounding newspaper paper
    desat = f * (1.0 - 0.32 * weight) + np.stack([gray * 0.94, gray * 0.97, gray * 1.00], axis=-1) * (0.32 * weight)
    # Lift blacks slightly + soft paper contrast so it sits naturally on printed paper
    graded = desat * (1.0 - 0.10 * weight) + (14.0 * weight)
    return np.clip(graded, 0, 255).astype(np.uint8)


def quad_is_valid(pts: np.ndarray, W: int, H: int) -> bool:
    """Sanity check projected 4 corners: convex, positive area, intersects viewport."""
    p = pts.reshape(4, 2)
    if not np.all(np.isfinite(p)):
        return False
    area = cv2.contourArea(p.astype(np.float32))
    if area < 4500 or area > W * H * 4.0:
        return False
    if not cv2.isContourConvex(p.astype(np.float32)):
        return False
    # Check intersection with screen bounds
    xs, ys = p[:, 0], p[:, 1]
    if xs.max() < 2 or xs.min() > W - 2 or ys.max() < 2 or ys.min() > H - 2:
        return False
    # Check reasonable aspect ratio of opposite edges
    top_w = np.linalg.norm(p[1] - p[0])
    bot_w = np.linalg.norm(p[2] - p[3])
    left_h = np.linalg.norm(p[3] - p[0])
    right_h = np.linalg.norm(p[2] - p[1])
    if min(top_w, bot_w, left_h, right_h) < 30:
        return False
    if max(top_w, bot_w) / min(top_w, bot_w) > 1.45:
        return False
    if max(left_h, right_h) / min(left_h, right_h) > 1.45:
        return False
    return True


def composite_into_quad(base_bgr: np.ndarray, clip_bgr: np.ndarray, dst_quad: np.ndarray, newsprint_w: float) -> np.ndarray:
    """Warp clip_bgr (cover-cropped to match box aspect) cleanly into dst_quad with 2px feathered mask."""
    H, W = base_bgr.shape[:2]
    ch, cw = clip_bgr.shape[:2]
    graded = grade_newsprint(clip_bgr, newsprint_w)

    src_pts = np.array([[0, 0], [cw, 0], [cw, ch], [0, ch]], dtype=np.float32)
    dst_pts = dst_quad.reshape(4, 2).astype(np.float32)
    M = cv2.getPerspectiveTransform(src_pts, dst_pts)

    warped = cv2.warpPerspective(graded, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mask = np.zeros((H, W), dtype=np.uint8)
    cv2.fillConvexPoly(mask, np.int32(np.round(dst_pts)), 255, lineType=cv2.LINE_AA)
    # Soft 1.5px edge blend so border integrates cleanly onto paper
    mask_f = (cv2.GaussianBlur(mask, (3, 3), 0).astype(np.float32) / 255.0)[..., None]

    # Subtle paper lighting match from original placeholder gray luminance
    if newsprint_w > 0.05:
        base_lum = cv2.cvtColor(base_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
        # Smooth lighting field across box (ignores text/red tag, preserves page-turn shadow!)
        light_field = cv2.GaussianBlur(base_lum, (151, 151), 0)
        shade = np.clip(light_field / 182.0, 0.58, 1.06)[..., None]
        warped = np.clip(warped.astype(np.float32) * (1.0 - newsprint_w * 0.55 + shade * newsprint_w * 0.55), 0, 255)

    out = base_bgr.astype(np.float32) * (1.0 - mask_f) + warped.astype(np.float32) * mask_f
    return np.clip(out, 0, 255).astype(np.uint8)


def main():
    interview_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_INTERVIEW
    for p in [NEWS_BACKUP, NEWS_AUDIO_33S, interview_path]:
        if not os.path.exists(p):
            raise FileNotFoundError(f"Missing required input: {p}")

    os.makedirs(QA_DIR, exist_ok=True)

    # Open source videos
    cap_news = cv2.VideoCapture(NEWS_BACKUP)
    fps = cap_news.get(cv2.CAP_PROP_FPS) or 30.0
    total_news = int(cap_news.get(cv2.CAP_PROP_FRAME_COUNT))
    W = int(cap_news.get(cv2.CAP_PROP_FRAME_WIDTH))
    H = int(cap_news.get(cv2.CAP_PROP_FRAME_HEIGHT))

    cap_int = cv2.VideoCapture(interview_path)
    int_fps = cap_int.get(cv2.CAP_PROP_FPS) or 30.0
    total_int = int(cap_int.get(cv2.CAP_PROP_FRAME_COUNT))
    int_dur = total_int / int_fps
    print(f"News: {W}x{H} @ {fps:.2f}fps ({total_news} frames)")
    print(f"Interview: {int(cap_int.get(3))}x{int(cap_int.get(4))} @ {int_fps:.2f}fps ({total_int} frames, {int_dur:.2f}s)")

    # Load all news frames 0..total_news-1 (990 frames; we only track 570..989)
    # Prepare 2 SIFT reference frames: frame 720 (24.0s close-up) & frame 984 (32.8s wide Page 2)
    cap_news.set(cv2.CAP_PROP_POS_FRAMES, 720)
    ok, ref1 = cap_news.read()
    assert ok
    ref1_gray = cv2.cvtColor(ref1, cv2.COLOR_BGR2GRAY)

    cap_news.set(cv2.CAP_PROP_POS_FRAMES, 984)
    ok, ref2 = cap_news.read()
    assert ok
    ref2_gray = cv2.cvtColor(ref2, cv2.COLOR_BGR2GRAY)

    sift = cv2.SIFT_create(nfeatures=2400)
    mask1 = np.zeros_like(ref1_gray)
    mask1[20:1060, 140:1700] = 255
    kp1, des1 = sift.detectAndCompute(ref1_gray, mask1)

    mask2 = np.zeros_like(ref2_gray)
    mask2[0:1080, 400:1760] = 255
    kp2, des2 = sift.detectAndCompute(ref2_gray, mask2)

    bf = cv2.BFMatcher()

    # Map BOX_PTS_REF onto ref2 via SIFT so both references share exact identical corners
    m12 = [m for m, n in bf.knnMatch(des1, des2, k=2) if m.distance < 0.70 * n.distance]
    H12, _ = cv2.findHomography(
        np.float32([kp1[m.queryIdx].pt for m in m12]).reshape(-1, 1, 2),
        np.float32([kp2[m.trainIdx].pt for m in m12]).reshape(-1, 1, 2),
        cv2.RANSAC,
        3.0,
    )
    assert H12 is not None
    BOX_PTS_REF2 = cv2.perspectiveTransform(BOX_PTS_REF, H12)
    print("Ref2 (32.8s) exact box corners:", np.round(BOX_PTS_REF2.reshape(4, 2), 1).tolist())

    # Pass 1: Track box corners across frames 570..989 using dual-reference SIFT
    print("Tracking placeholder box across frames 570..989...")
    tracked_quads = {}
    cap_news.set(cv2.CAP_PROP_POS_FRAMES, 570)
    for fidx in range(570, total_news):
        ok, frame = cap_news.read()
        if not ok:
            break
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        kp, des = sift.detectAndCompute(gray, None)
        if des is None or len(des) < 12:
            continue

        best_quad = None
        best_inl = 0

        # Try ref1 (close-up) and ref2 (wide Page 2), keep whichever gets more inliers
        for ref_kp, ref_des, ref_box in [(kp1, des1, BOX_PTS_REF), (kp2, des2, BOX_PTS_REF2)]:
            matches = bf.knnMatch(ref_des, des, k=2)
            good = [m for m, n in matches if m.distance < 0.72 * n.distance]
            if len(good) < 20:
                continue
            src_pts = np.float32([ref_kp[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
            dst_pts = np.float32([kp[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
            H_mat, inl_mask = cv2.findHomography(src_pts, dst_pts, cv2.RANSAC, 3.5)
            if H_mat is None or inl_mask is None:
                continue
            inl = int(inl_mask.sum())
            if inl > best_inl and inl >= 55:
                proj = cv2.perspectiveTransform(ref_box, H_mat)
                if quad_is_valid(proj, W, H):
                    best_inl = inl
                    best_quad = proj.reshape(4, 2)

        if best_quad is not None:
            tracked_quads[fidx] = best_quad

        if fidx % 60 == 0:
            print(f"  tracked frame {fidx}/{total_news-1} (hits so far: {len(tracked_quads)})")

    # Fill tiny 1-2 frame gaps via linear interpolation & smooth slight micro-jitter
    sorted_keys = sorted(tracked_quads.keys())
    print(f"Tracked {len(sorted_keys)} visible box frames. Range: {sorted_keys[0]}..{sorted_keys[-1]}")
    for i in range(len(sorted_keys) - 1):
        a, b = sorted_keys[i], sorted_keys[i + 1]
        if 1 < (b - a) <= 4:
            qa, qb = tracked_quads[a], tracked_quads[b]
            for k in range(a + 1, b):
                t = (k - a) / (b - a)
                tracked_quads[k] = qa * (1.0 - t) + qb * t

    # Mild 3-frame Gaussian smoothing (0.25, 0.50, 0.25) within contiguous runs
    smoothed = {}
    for k, q in tracked_quads.items():
        if (k - 1) in tracked_quads and (k + 1) in tracked_quads:
            if np.max(np.abs(tracked_quads[k - 1] - q)) < 90 and np.max(np.abs(tracked_quads[k + 1] - q)) < 90:
                smoothed[k] = 0.25 * tracked_quads[k - 1] + 0.50 * q + 0.25 * tracked_quads[k + 1]
                continue
        smoothed[k] = q
    tracked_quads = smoothed

    # Determine where Pass 2 (zoom-out reveal) starts cleanly
    pass2_frames = [f for f in sorted(tracked_quads.keys()) if f >= 900]
    pass2_start = pass2_frames[0] if pass2_frames else 955
    pass1_frames = [f for f in sorted(tracked_quads.keys()) if f < 900]
    pass1_start = pass1_frames[0] if pass1_frames else 580
    print(f"Pass 1 box frames: {pass1_start}..{pass1_frames[-1]} | Pass 2 continuous start: frame {pass2_start} ({pass2_start/fps:.2f}s)")

    # Helper to read interview frame at exact timestamp (cached sequentially or seeked)
    int_cache = {}
    def get_interview_frame(t_sec: float) -> np.ndarray:
        idx = max(0, min(total_int - 1, int(round(t_sec * int_fps))))
        if idx in int_cache:
            return int_cache[idx]
        cap_int.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok_i, fr = cap_int.read()
        if not ok_i:
            fr = np.zeros((720, 1280, 3), dtype=np.uint8)
        if len(int_cache) > 60:
            int_cache.clear()
        int_cache[idx] = fr
        return fr

    # Stream raw BGR frames directly into FFmpeg H.264 encoder for crisp 1080p quality
    zoom_frames = 66  # 2.20 seconds smooth optical zoom (33.00s -> 35.20s)
    # Continuous interview timeline starts at t_interview = 0.00s on frame pass2_start!
    t_int_at_end_of_news = (total_news - pass2_start) / fps
    t_int_after_zoom = t_int_at_end_of_news + zoom_frames / fps
    remain_full_frames = max(0, int(round((int_dur - t_int_after_zoom) * fps)))
    total_out_frames = total_news + zoom_frames + remain_full_frames
    print(
        f"Rendering {total_out_frames} frames ({total_out_frames/fps:.2f}s total): "
        f"news={total_news}, zoom={zoom_frames}, full_live={remain_full_frames} "
        f"(interview audio starts at t_video={pass2_start/fps:.2f}s)"
    )

    ffmpeg_proc = subprocess.Popen(
        [
            "ffmpeg", "-y", "-v", "warning",
            "-f", "rawvideo", "-pix_fmt", "bgr24",
            "-s", f"{W}x{H}", "-r", f"{fps:.6f}", "-i", "-",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            OUT_VIDEO_ONLY,
        ],
        stdin=subprocess.PIPE,
    )

    qa_samples = {}
    last_news_frame = None
    last_quad = tracked_quads.get(total_news - 1, BOX_PTS_REF2.reshape(4, 2))

    # 1) Render Newspaper Frames 0..989
    cap_news.set(cv2.CAP_PROP_POS_FRAMES, 0)
    for fidx in range(total_news):
        ok, frame = cap_news.read()
        if not ok:
            break
        if fidx == total_news - 1:
            last_news_frame = frame.copy()

        out_frame = frame
        if fidx in tracked_quads:
            if fidx < 900:
                # Pass 1 preview inside newspaper (plays from 6.0s of clip so it's lively motion, then Pass 2 starts fresh from 0.0s!)
                t_int = 6.0 + (fidx - pass1_start) / fps
                clip_fr = get_interview_frame(t_int % max(1.0, int_dur - 1.0))
            else:
                # Pass 2: continuous timeline starting at 0.0s right as box enters wide view!
                t_int = (fidx - pass2_start) / fps
                clip_fr = get_interview_frame(t_int)
            out_frame = composite_into_quad(frame, clip_fr, tracked_quads[fidx], newsprint_w=1.0)

        if fidx in (595, 720, 765, 975, 989):
            qa_samples[f"f_{fidx:04d}"] = out_frame.copy()
        ffmpeg_proc.stdin.write(out_frame.tobytes())

    # 2) Render 2.2s Continuous Optical Zoom (frames 990..1055):
    #    Camera smoothly zooms from last_quad -> full 1920x1080 while interview keeps playing frame-by-frame!
    dst_full = np.array([[0, 0], [W, 0], [W, H], [0, H]], dtype=np.float32)
    src_quad = last_quad.astype(np.float32)

    for zf in range(zoom_frames):
        u = (zf + 1) / float(zoom_frames)
        ease = ease_in_out_cubic(u)
        cur_quad = src_quad * (1.0 - ease) + dst_full * ease

        # Warp surrounding newspaper background so headlines glide smoothly off-screen around the expanding box
        H_bg = cv2.getPerspectiveTransform(src_quad, cur_quad)
        bg_zoomed = cv2.warpPerspective(
            last_news_frame, H_bg, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(8, 8, 8)
        )

        # Continuous interview frame (0ms skip from frame 989!)
        t_int = (total_news + zf - pass2_start) / fps
        clip_fr = get_interview_frame(t_int)
        # Smoothly dissolve newsprint ink grade -> crisp vibrant full-HD live TV!
        np_weight = max(0.0, 1.0 - ease * 1.15)
        out_frame = composite_into_quad(bg_zoomed, clip_fr, cur_quad, newsprint_w=np_weight)

        if zf in (18, 36, 52, 65):
            qa_samples[f"zoom_{zf:02d}"] = out_frame.copy()
        ffmpeg_proc.stdin.write(out_frame.tobytes())

    # 3) Render remaining Full-Screen Live Interview seamlessly (t_int_after_zoom -> end)
    # Read sequentially for speed!
    start_int_idx = int(round(t_int_after_zoom * int_fps))
    cap_int.set(cv2.CAP_PROP_POS_FRAMES, start_int_idx)
    for k in range(remain_full_frames):
        ok_i, fr = cap_int.read()
        if not ok_i:
            break
        full_hd = cv2.resize(fr, (W, H), interpolation=cv2.INTER_LANCZOS4)
        if k == 15:
            qa_samples["full_live"] = full_hd.copy()
        ffmpeg_proc.stdin.write(full_hd.tobytes())

    ffmpeg_proc.stdin.close()
    ret = ffmpeg_proc.wait()
    assert ret == 0, f"FFmpeg video encode failed with {ret}"
    cap_news.release()
    cap_int.release()
    print("Video-only seamless composite encoded OK:", OUT_VIDEO_ONLY)

    # Save visual QA contact sheet of tracked box + optical zoom + full live!
    keys_order = [k for k in ["f_0595", "f_0720", "f_0765", "f_0975", "zoom_18", "zoom_36", "zoom_52", "full_live"] if k in qa_samples]
    tiles = []
    for k in keys_order:
        t_im = cv2.resize(qa_samples[k], (480, 270))
        cv2.putText(t_im, k, (14, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 255, 255), 2)
        tiles.append(t_im)
    while len(tiles) < 8:
        tiles.append(np.zeros((270, 480, 3), dtype=np.uint8))
    qa_sheet = np.vstack([np.hstack(tiles[:4]), np.hstack(tiles[4:8])])
    cv2.imwrite(os.path.join(QA_DIR, "composite_qa_sheet.jpg"), qa_sheet)
    print("Saved visual QA sheet:", os.path.join(QA_DIR, "composite_qa_sheet.jpg"))

    # 4) Mix Audio:
    #    [0:a] = news_3d_master_mix.mp3 (0.0s .. 33.0s, already fades out smoothly at 31.8s..33.0s)
    #    [1:a] = interview audio delayed by pass2_start/fps seconds so LIP-SYNC IS EXACT TO 0.000ms!!
    #            Keep interview audio muted while still tiny inside newspaper (pass2_start..32.6s),
    #            then smoothly fade interview audio IN over 32.6s -> 34.3s as camera dives full-screen!
    delay_ms = int(round((pass2_start / fps) * 1000))
    fade_in_start_in_clip = max(0.0, 32.60 - (pass2_start / fps))
    total_dur_sec = total_out_frames / fps

    fc_audio = (
        f"[0:a]aresample=48000,apad=whole_dur={total_dur_sec:.3f}[news_a];"
        f"[1:a]aresample=48000,"
        f"volume='if(lt(t,{fade_in_start_in_clip:.3f}),0,if(lt(t,{fade_in_start_in_clip+1.5:.3f}),(t-{fade_in_start_in_clip:.3f})/1.5,1))':eval=frame,"
        f"adelay={delay_ms}|{delay_ms},apad=whole_dur={total_dur_sec:.3f}[int_a];"
        f"[news_a][int_a]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,"
        f"atrim=0:{total_dur_sec:.3f},alimiter=limit=0.94:attack=2:release=40[aout]"
    )

    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "warning",
            "-i", NEWS_AUDIO_33S,
            "-i", interview_path,
            "-filter_complex", fc_audio,
            "-map", "[aout]",
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
            OUT_AUDIO_MIX,
        ],
        check=True,
    )
    print("Mixed continuous audio OK:", OUT_AUDIO_MIX)

    # 5) Final lossless mux into assets/newspaper_scene_kok_maesai_3d.mp4
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "warning",
            "-i", OUT_VIDEO_ONLY,
            "-i", OUT_AUDIO_MIX,
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "copy", "-c:a", "copy",
            "-shortest", "-movflags", "+faststart",
            OUT_MASTER_MP4,
        ],
        check=True,
    )
    size_mb = os.path.getsize(OUT_MASTER_MP4) / (1024 * 1024)
    print(f"FINAL SEAMLESS MASTER READY: {OUT_MASTER_MP4} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
