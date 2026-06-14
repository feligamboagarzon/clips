#!/usr/bin/env python3
"""
================================================================================
                    CLIP EDITOR — FLASK BACKEND API
================================================================================
Flask server that wraps the split_scenes.py logic into a REST API for the
web-based clip editor frontend.

Endpoints:
    GET  /                          → Serve frontend
    GET  /static/<path>             → Serve static assets
    POST /api/process               → Start YouTube video processing
    GET  /api/status                → SSE stream of processing progress
    GET  /api/clips                 → List all clips with metadata
    GET  /api/clips/<name>          → Serve clip video (supports Range)
    POST /api/clips/<name>/trim     → Trim a clip
    POST /api/clips/<name>/text     → Add text overlay to a clip
    DELETE /api/clips/<name>        → Delete a clip
    GET  /api/clips/<name>/download → Download a clip as attachment
================================================================================
"""

import os
import re
import sys
import json
import time
import shutil
import tempfile
import subprocess
import threading
from pathlib import Path

from google import genai
from google.genai import types

from flask import (
    Flask,
    request,
    jsonify,
    send_from_directory,
    Response,
    abort,
    make_response,
)
import imageio_ffmpeg

# =============================================================================
#                              APP SETUP
# =============================================================================

app = Flask(__name__, static_folder="static")

CLIPS_DIR = "clips_extraidos"
IG_SESSION_FILE = "ig_session.json"
IG_SETTINGS_TEMP_FILE = "ig_settings_temp.json"
pending_challenges = {}
FFMPEG_EXE = imageio_ffmpeg.get_ffmpeg_exe()
FFPROBE_EXE = FFMPEG_EXE.replace("ffmpeg", "ffprobe")

# Verify ffprobe exists; if not we'll fall back to ffmpeg -i for duration
if not os.path.isfile(FFPROBE_EXE):
    FFPROBE_EXE = None

# =============================================================================
#                         GLOBAL PROCESSING STATE
# =============================================================================

processing_state = {
    "status": "idle",       # idle | downloading | detecting | exporting | done | error
    "progress": 0,          # 0-100
    "message": "",
    "current_clip": 0,
    "total_clips": 0,
    "clips": [],
}
processing_lock = threading.Lock()


def update_state(**kwargs):
    """Thread-safe update of global processing state."""
    with processing_lock:
        processing_state.update(kwargs)


def get_state():
    """Thread-safe read of global processing state."""
    with processing_lock:
        return dict(processing_state)


# =============================================================================
#                           HELPER FUNCTIONS
# =============================================================================

def sanitize_filename(title_str: str) -> str:
    """Clean a string so it's safe for use as a filename."""
    cleaned = re.sub(r'[\\/*?:"<>|]', "", title_str)
    cleaned = cleaned.replace(" ", "_")
    return cleaned[:50].strip("_")


def get_clip_duration(filepath: str) -> float:
    """Get the duration of a video file in seconds using ffprobe (or ffmpeg fallback)."""
    try:
        if FFPROBE_EXE:
            result = subprocess.run(
                [FFPROBE_EXE, "-v", "error", "-show_entries",
                 "format=duration", "-of", "csv=p=0", filepath],
                capture_output=True, text=True, timeout=15,
            )
            if result.returncode == 0 and result.stdout.strip():
                return float(result.stdout.strip())

        # Fallback: parse ffmpeg -i output
        result = subprocess.run(
            [FFMPEG_EXE, "-i", filepath],
            capture_output=True, text=True, timeout=15,
        )
        stderr = result.stderr
        match = re.search(r"Duration:\s*(\d+):(\d+):(\d+)\.(\d+)", stderr)
        if match:
            h, m, s, cs = match.groups()
            return int(h) * 3600 + int(m) * 60 + int(s) + int(cs) / 100.0
    except Exception:
        pass
    return 0.0


def download_youtube_video(url: str, output_filename: str) -> tuple[bool, str]:
    """
    Download a YouTube video using yt-dlp. Returns (success, video_title).
    Replicates the logic from split_scenes.py.
    """
    video_title = ""

    # --- Get video title ---
    update_state(status="downloading", progress=5, message="Fetching video info…")
    try:
        title_cmd = [
            sys.executable, "-m", "yt_dlp",
            "--js-runtimes", "node",
            "--remote-components", "ejs:github",
            "--print", "title",
            url,
        ]
        res = subprocess.run(title_cmd, capture_output=True, text=True, timeout=30)
        if res.returncode == 0:
            video_title = res.stdout.strip()
    except Exception:
        pass

    # --- Prepare FFmpeg symlink for yt-dlp ---
    update_state(progress=10, message="Downloading video…")
    temp_dir = tempfile.mkdtemp()
    ffmpeg_temp_path = os.path.join(temp_dir, "ffmpeg")

    try:
        try:
            os.symlink(FFMPEG_EXE, ffmpeg_temp_path)
        except OSError:
            shutil.copy(FFMPEG_EXE, ffmpeg_temp_path)
            os.chmod(ffmpeg_temp_path, 0o755)

        cmd = [
            sys.executable, "-m", "yt_dlp",
            "--js-runtimes", "node",
            "--remote-components", "ejs:github",
            "--ffmpeg-location", temp_dir,
            "-f", "bestvideo[vcodec*=avc]+bestaudio[acodec*=mp4a]/best[vcodec*=avc]/best",
            "--merge-output-format", "mp4",
            "-o", f"{output_filename}.%(ext)s",
            url,
        ]

        result = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
        if result.returncode == 0:
            update_state(progress=30, message="Download complete.")
            return True, video_title
        else:
            update_state(
                status="error", progress=0,
                message=f"yt-dlp failed (exit {result.returncode}): {result.stderr[:300]}",
            )
            return False, ""
    except subprocess.TimeoutExpired:
        update_state(status="error", progress=0, message="Download timed out (>10 min).")
        return False, ""
    except Exception as e:
        update_state(status="error", progress=0, message=f"Download error: {e}")
        return False, ""
    finally:
        try:
            shutil.rmtree(temp_dir)
        except OSError:
            pass


def detect_scenes(input_file: str, threshold: float, min_duration: float,
                  target_duration: float):
    """
    Run PySceneDetect on a video file. Returns a list of
    (start_seconds, end_seconds, duration_seconds) tuples.
    """
    from scenedetect import open_video, SceneManager, ContentDetector

    update_state(status="detecting", progress=35, message="Analyzing video for scene changes…")

    video = open_video(input_file)
    scene_manager = SceneManager()
    scene_manager.add_detector(ContentDetector(threshold=threshold))
    scene_manager.detect_scenes(video)
    scene_list = scene_manager.get_scene_list()

    update_state(progress=50, message=f"Found {len(scene_list)} raw scenes. Grouping…")

    valid_scenes = []
    if target_duration > 0:
        if scene_list:
            current_start = scene_list[0][0]
            for i in range(len(scene_list)):
                end_time = scene_list[i][1]
                duration = (end_time - current_start).get_seconds()
                if duration >= target_duration or i == len(scene_list) - 1:
                    valid_scenes.append((
                        current_start.get_seconds(),
                        end_time.get_seconds(),
                        duration,
                    ))
                    if i < len(scene_list) - 1:
                        current_start = scene_list[i + 1][0]
        else:
            dur = video.duration.get_seconds()
            valid_scenes.append((0.0, dur, dur))
    else:
        for start_time, end_time in scene_list:
            duration = (end_time - start_time).get_seconds()
            if duration >= min_duration:
                valid_scenes.append((
                    start_time.get_seconds(),
                    end_time.get_seconds(),
                    duration,
                ))

    update_state(progress=55, message=f"{len(valid_scenes)} clips after grouping.")
    return valid_scenes


def export_clips(input_file: str, scenes: list, lossless: bool,
                 clip_title: str) -> list[str]:
    """
    Export each scene from the input video as a separate clip.
    Returns a list of clip filenames that were created.
    """
    output_path = Path(CLIPS_DIR)
    output_path.mkdir(parents=True, exist_ok=True)

    sanitized = sanitize_filename(clip_title) if clip_title else ""
    padding = max(len(str(len(scenes))), 2)
    created_clips = []
    total = len(scenes)

    update_state(
        status="exporting", progress=60, message="Exporting clips…",
        current_clip=0, total_clips=total,
    )

    for idx, (start_secs, end_secs, duration) in enumerate(scenes, start=1):
        # Filename
        if sanitized:
            clip_name = f"{sanitized}_clip_{idx:0{padding}d}.mp4"
        else:
            clip_name = f"clip_{idx:0{padding}d}.mp4"

        clip_output = str(output_path / clip_name)
        duration_secs = end_secs - start_secs

        # Progress
        pct = 60 + int(35 * idx / total)
        update_state(
            progress=pct,
            message=f"Exporting clip {idx}/{total}: {clip_name}",
            current_clip=idx,
        )

        # Build FFmpeg command
        if lossless:
            cmd = [
                FFMPEG_EXE,
                "-ss", f"{start_secs:.3f}",
                "-i", input_file,
                "-t", f"{duration_secs:.3f}",
                "-c", "copy",
                "-map", "0",
                "-avoid_negative_ts", "make_zero",
                "-y",
                clip_output,
            ]
        else:
            overlay_text = (
                f"{clip_title} - Clip {idx:0{padding}d}" if clip_title
                else f"Clip {idx:0{padding}d}"
            )

            cmd = [
                FFMPEG_EXE,
                "-ss", f"{start_secs:.3f}",
                "-i", input_file,
                "-t", f"{duration_secs:.3f}",
                "-c:v", "libx264",
                "-preset", "veryfast",
                "-crf", "23",
                "-c:a", "aac",
                "-pix_fmt", "yuv420p",
            ]

            # Add drawtext filter if there is a title
            if clip_title:
                escaped_text = overlay_text.replace("'", "'\\''").replace(":", "\\:")
                drawtext_filter = (
                    f"drawtext=text='{escaped_text}':fontcolor=white:fontsize=36:"
                    f"borderw=3:bordercolor=black:"
                    f"shadowx=2:shadowy=2:shadowcolor=black:"
                    f"x=(w-text_w)/2:y=60"
                )
                # Try to find a suitable font on macOS
                for font in [
                    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
                    "/System/Library/Fonts/Supplemental/Arial.ttf",
                    "/System/Library/Fonts/Helvetica.dfont",
                ]:
                    if os.path.exists(font):
                        drawtext_filter += f":fontfile='{font}'"
                        break
                cmd.extend(["-vf", drawtext_filter])

            cmd.extend(["-y", clip_output])

        result = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        if result.returncode == 0:
            created_clips.append(clip_name)

    return created_clips


# =============================================================================
#                      BACKGROUND PROCESSING THREAD
# =============================================================================

def process_video_task(url: str, threshold: float, min_duration: float,
                       target_duration: float, lossless: bool, clip_title: str):
    """Background thread: download → detect → export → cleanup."""
    try:
        temp_download = "youtube_download"
        expected_file = f"{temp_download}.mp4"

        # Remove stale download
        if os.path.exists(expected_file):
            try:
                os.remove(expected_file)
            except OSError:
                pass

        # ---- 1. Download ----
        success, yt_title = download_youtube_video(url, temp_download)
        if not success or not os.path.exists(expected_file):
            if get_state()["status"] != "error":
                update_state(status="error", progress=0, message="Download failed.")
            return

        # Resolve title
        final_title = clip_title.strip() if clip_title.strip() else yt_title

        # ---- 2. Detect Scenes ----
        scenes = detect_scenes(expected_file, threshold, min_duration, target_duration)
        if not scenes:
            update_state(
                status="error", progress=0,
                message="No valid scenes found. Try a lower threshold.",
            )
            return

        # ---- 3. Export Clips ----
        clip_names = export_clips(expected_file, scenes, lossless, final_title)

        # ---- 4. Cleanup ----
        try:
            os.remove(expected_file)
        except OSError:
            pass

        # ---- 5. Build clip list ----
        clips_info = []
        for name in clip_names:
            filepath = os.path.join(CLIPS_DIR, name)
            dur = get_clip_duration(filepath)
            size = os.path.getsize(filepath) if os.path.exists(filepath) else 0
            clips_info.append({
                "name": name,
                "size": size,
                "duration": round(dur, 2),
                "url": f"/api/clips/{name}",
            })

        update_state(
            status="done", progress=100,
            message=f"Finished! {len(clip_names)} clips exported.",
            current_clip=len(clip_names),
            total_clips=len(clip_names),
            clips=clips_info,
        )

    except Exception as e:
        update_state(status="error", progress=0, message=f"Unexpected error: {e}")


# =============================================================================
#                               ROUTES
# =============================================================================

# ---- Static / Frontend ----

@app.route("/")
def index():
    return send_from_directory("static", "index.html")


@app.route("/static/<path:path>")
def serve_static(path):
    return send_from_directory("static", path)


# ---- Processing ----

@app.route("/api/process", methods=["POST"])
def start_processing():
    """Start processing a YouTube URL in a background thread."""
    current = get_state()
    if current["status"] in ("downloading", "detecting", "exporting"):
        return jsonify({"status": "error", "message": "A process is already running."}), 409

    data = request.get_json(silent=True) or {}
    url = data.get("url", "").strip()
    if not url:
        return jsonify({"status": "error", "message": "Missing 'url' field."}), 400

    threshold = float(data.get("threshold", 27.0))
    min_duration = float(data.get("min_duration", 2.0))
    target_duration = float(data.get("target_duration", 45.0))
    lossless = bool(data.get("lossless", False))
    clip_title = str(data.get("clip_title", ""))

    # Reset state
    update_state(
        status="downloading", progress=0, message="Starting…",
        current_clip=0, total_clips=0, clips=[],
    )

    thread = threading.Thread(
        target=process_video_task,
        args=(url, threshold, min_duration, target_duration, lossless, clip_title),
        daemon=True,
    )
    thread.start()

    return jsonify({"status": "processing", "message": "Started"})


@app.route("/api/status")
def status_sse():
    """Server-Sent Events stream for processing progress."""
    def generate():
        last_sent = None
        while True:
            state = get_state()
            state_json = json.dumps(state)
            if state_json != last_sent:
                yield f"data: {state_json}\n\n"
                last_sent = state_json
                if state["status"] in ("done", "error", "idle"):
                    break
            time.sleep(0.5)

    resp = Response(generate(), mimetype="text/event-stream")
    resp.headers["Cache-Control"] = "no-cache"
    resp.headers["X-Accel-Buffering"] = "no"
    resp.headers["Access-Control-Allow-Origin"] = "*"
    return resp


# ---- Clips CRUD ----

@app.route("/api/clips")
def list_clips():
    """List all clips in the clips_extraidos directory with metadata."""
    clips_path = Path(CLIPS_DIR)
    if not clips_path.exists():
        return jsonify({"clips": []})

    clips = []
    for f in sorted(clips_path.glob("*.mp4")):
        clip_data = {
            "name": f.name,
            "size": f.stat().st_size,
            "duration": round(get_clip_duration(str(f)), 2),
            "url": f"/api/clips/{f.name}",
        }
        json_path = f.with_suffix(".mp4.json")
        if json_path.exists():
            try:
                with open(json_path, "r", encoding="utf-8") as jf:
                    meta = json.load(jf)
                    clip_data["metadata"] = meta
            except Exception:
                pass
        clips.append(clip_data)

    return jsonify({"clips": clips})


@app.route("/api/clips/<name>")
def serve_clip(name):
    """Serve a clip video file with HTTP Range request support for seeking."""
    filepath = os.path.join(CLIPS_DIR, name)
    if not os.path.isfile(filepath):
        abort(404)

    file_size = os.path.getsize(filepath)
    range_header = request.headers.get("Range")

    if range_header:
        # Parse byte range
        match = re.search(r"bytes=(\d+)-(\d*)", range_header)
        if not match:
            abort(416)

        start = int(match.group(1))
        end = int(match.group(2)) if match.group(2) else file_size - 1
        end = min(end, file_size - 1)

        if start > end or start >= file_size:
            abort(416)

        length = end - start + 1

        def stream_range():
            with open(filepath, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk_size = min(8192, remaining)
                    data = f.read(chunk_size)
                    if not data:
                        break
                    remaining -= len(data)
                    yield data

        resp = Response(stream_range(), status=206, mimetype="video/mp4")
        resp.headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"
        resp.headers["Content-Length"] = str(length)
        resp.headers["Accept-Ranges"] = "bytes"
        resp.headers["Access-Control-Allow-Origin"] = "*"
        return resp

    # No Range — return full file
    resp = make_response(send_from_directory(CLIPS_DIR, name, mimetype="video/mp4"))
    resp.headers["Accept-Ranges"] = "bytes"
    resp.headers["Content-Length"] = str(file_size)
    resp.headers["Access-Control-Allow-Origin"] = "*"
    return resp


@app.route("/api/clips/<name>/trim", methods=["POST"])
def trim_clip(name):
    """Trim a clip to a new start/end time range."""
    filepath = os.path.join(CLIPS_DIR, name)
    if not os.path.isfile(filepath):
        abort(404)

    data = request.get_json(silent=True) or {}
    start = data.get("start")
    end = data.get("end")

    if start is None or end is None:
        return jsonify({"success": False, "message": "Missing 'start' or 'end'."}), 400

    start = float(start)
    end = float(end)
    if start < 0 or end <= start:
        return jsonify({"success": False, "message": "Invalid time range."}), 400

    duration = end - start

    # Use temp file to avoid corruption
    fd, temp_path = tempfile.mkstemp(suffix=".mp4")
    os.close(fd)

    try:
        cmd = [
            FFMPEG_EXE,
            "-ss", f"{start:.3f}",
            "-i", filepath,
            "-t", f"{duration:.3f}",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-c:a", "aac",
            "-pix_fmt", "yuv420p",
            "-y",
            temp_path,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)

        if result.returncode != 0:
            return jsonify({
                "success": False,
                "message": f"FFmpeg error: {result.stderr[:300]}",
            }), 500

        # Replace original with trimmed version
        shutil.move(temp_path, filepath)
        new_duration = get_clip_duration(filepath)

        return jsonify({"success": True, "duration": round(new_duration, 2)})

    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass


@app.route("/api/clips/<name>/text", methods=["POST"])
def add_text_overlay(name):
    """Add a text overlay to a clip using FFmpeg drawtext filter."""
    filepath = os.path.join(CLIPS_DIR, name)
    if not os.path.isfile(filepath):
        abort(404)

    data = request.get_json(silent=True) or {}
    text = data.get("text", "").strip()
    if not text:
        return jsonify({"success": False, "message": "Missing 'text' field."}), 400

    position = data.get("position", "top")
    font_size = int(data.get("fontSize", 36))
    color = data.get("color", "white")

    # Map position to y-coordinate expression
    position_map = {
        "top": "60",
        "center": "(h-text_h)/2",
        "bottom": "h-text_h-60",
    }
    y_expr = position_map.get(position, "60")

    # Escape text for FFmpeg drawtext
    escaped_text = text.replace("'", "'\\''").replace(":", "\\:")

    drawtext_filter = (
        f"drawtext=text='{escaped_text}':"
        f"fontcolor={color}:fontsize={font_size}:"
        f"borderw=3:bordercolor=black:"
        f"shadowx=2:shadowy=2:shadowcolor=black:"
        f"x=(w-text_w)/2:y={y_expr}"
    )

    # Try to find a suitable font on macOS
    for font in [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.dfont",
    ]:
        if os.path.exists(font):
            drawtext_filter += f":fontfile='{font}'"
            break

    fd, temp_path = tempfile.mkstemp(suffix=".mp4")
    os.close(fd)

    try:
        cmd = [
            FFMPEG_EXE,
            "-i", filepath,
            "-vf", drawtext_filter,
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-c:a", "aac",
            "-pix_fmt", "yuv420p",
            "-y",
            temp_path,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)

        if result.returncode != 0:
            return jsonify({
                "success": False,
                "message": f"FFmpeg error: {result.stderr[:300]}",
            }), 500

        shutil.move(temp_path, filepath)
        return jsonify({"success": True})

    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass


@app.route("/api/clips/<name>", methods=["DELETE"])
def delete_clip(name):
    """Delete a clip from the clips directory."""
    filepath = os.path.join(CLIPS_DIR, name)
    if not os.path.isfile(filepath):
        abort(404)

    try:
        os.remove(filepath)
        return jsonify({"success": True})
    except OSError as e:
        return jsonify({"success": False, "message": str(e)}), 500


@app.route("/api/clips/<name>/download")
def download_clip(name):
    """Download a clip as an attachment."""
    filepath = os.path.join(CLIPS_DIR, name)
    if not os.path.isfile(filepath):
        abort(404)

    return send_from_directory(
        CLIPS_DIR, name,
        mimetype="video/mp4",
        as_attachment=True,
        download_name=name,
    )

def my_challenge_code_handler(username, choice):
    """Wait for the user to submit the challenge code via the API."""
    try:
        from instagrapi.mixins.challenge import ChallengeChoice
        choice_str = "SMS" if choice == ChallengeChoice.SMS else ("EMAIL" if choice == ChallengeChoice.EMAIL else str(choice))
    except Exception:
        choice_str = str(choice)

    # Register the pending challenge
    event = threading.Event()
    pending_challenges[username] = {
        "event": event,
        "code": None,
        "choice": choice_str
    }

    # Wait for the event to be set (timeout after 120 seconds)
    success = event.wait(timeout=120)

    if not success:
        pending_challenges.pop(username, None)
        raise Exception("El tiempo de espera para el código de verificación expiró.")

    code_data = pending_challenges.pop(username, None)
    if not code_data or not code_data["code"]:
        raise Exception("No se recibió ningún código de verificación.")

    return code_data["code"]


@app.route("/api/instagram/status", methods=["GET"])
def instagram_status():
    """Check if there is an active Instagram session."""
    if os.path.exists(IG_SESSION_FILE):
        return jsonify({"logged_in": True})
    return jsonify({"logged_in": False})


@app.route("/api/instagram/login", methods=["POST"])
def instagram_login():
    """Login to Instagram, supporting 2FA, challenges, and persistent device fingerprint."""
    data = request.get_json(silent=True) or {}
    username = data.get("username", "").strip()
    password = data.get("password", "")
    verification_code = data.get("verification_code", "").strip()

    if not username or not password:
        return jsonify({"success": False, "message": "Faltan credenciales."}), 400

    try:
        from instagrapi import Client
        from instagrapi.exceptions import TwoFactorRequired, ChallengeRequired

        cl = Client()

        # Consistent device settings: load if exists
        if os.path.exists(IG_SETTINGS_TEMP_FILE):
            try:
                cl.load_settings(IG_SETTINGS_TEMP_FILE)
            except Exception:
                pass
        else:
            # Save the newly generated settings so subsequent retries use the same device
            cl.dump_settings(IG_SETTINGS_TEMP_FILE)

        # Configure challenge handler
        def handler(choice):
            return my_challenge_code_handler(username, choice)

        cl.challenge_code_handler = handler

        if verification_code:
            cl.login(username, password, verification_code=verification_code)
        else:
            cl.login(username, password)

        # Login succeeded! Delete the temp settings file and save the final session
        if os.path.exists(IG_SETTINGS_TEMP_FILE):
            try:
                os.remove(IG_SETTINGS_TEMP_FILE)
            except Exception:
                pass

        cl.dump_settings(IG_SESSION_FILE)
        return jsonify({"success": True})

    except TwoFactorRequired as e:
        # Keep IG_SETTINGS_TEMP_FILE so the 2FA code verification uses the same device
        return jsonify({
            "success": False,
            "requires_2fa": True,
            "message": "Se requiere código de verificación de 2 factores (2FA)."
        })
    except Exception as e:
        # If it's a regular error, we can remove the temp file
        if "challenge" not in str(e).lower() and "two-factor" not in str(e).lower():
            if os.path.exists(IG_SETTINGS_TEMP_FILE):
                try:
                    os.remove(IG_SETTINGS_TEMP_FILE)
                except Exception:
                    pass
        return jsonify({"success": False, "message": str(e)}), 500


@app.route("/api/instagram/challenge-status/<username>", methods=["GET"])
def instagram_challenge_status(username):
    """Check if there is a pending challenge for the user."""
    status = pending_challenges.get(username)
    if status:
        return jsonify({
            "pending": True,
            "choice": status["choice"]
        })
    return jsonify({"pending": False})


@app.route("/api/instagram/challenge-submit", methods=["POST"])
def instagram_challenge_submit():
    """Submit the verification code for the pending challenge."""
    data = request.get_json(silent=True) or {}
    username = data.get("username", "").strip()
    code = data.get("code", "").strip()

    if not username or not code:
        return jsonify({"success": False, "message": "Faltan datos."}), 400

    status = pending_challenges.get(username)
    if status:
        status["code"] = code
        status["event"].set()
        return jsonify({"success": True})

    return jsonify({"success": False, "message": "No hay ningún desafío de seguridad pendiente para este usuario."}), 404


@app.route("/api/instagram/logout", methods=["POST"])
def instagram_logout():
    """Logout from Instagram by removing session files."""
    for filename in [IG_SESSION_FILE, IG_SETTINGS_TEMP_FILE]:
        if os.path.exists(filename):
            try:
                os.remove(filename)
            except Exception:
                pass
    return jsonify({"success": True})


@app.route("/api/clips/<name>/instagram", methods=["POST"])
def upload_instagram(name):
    """Upload a clip to Instagram using saved session."""
    filepath = os.path.join(CLIPS_DIR, name)
    if not os.path.isfile(filepath):
        abort(404)

    if not os.path.exists(IG_SESSION_FILE):
        return jsonify({"success": False, "message": "No hay sesión de Instagram. Conéctate primero."}), 401

    data = request.get_json(silent=True) or {}
    caption = data.get("caption", "").strip()

    try:
        from instagrapi import Client
        cl = Client()
        cl.load_settings(IG_SESSION_FILE)
        
        # We must login again to fetch the latest tokens using the session
        # If the session is fully valid, instagrapi avoids sending the password
        # but the standard load_settings doesn't automatically authenticate.
        # However, instagrapi typically requires `cl.login(username, password)` after load_settings
        # if the session isn't fully valid. But a simple trick is to try an action, and if it fails, it needs login.
        # Actually, `cl.get_timeline_feed()` can test if login is valid. If it fails, login is required.
        # Let's just try uploading directly. If load_settings is sufficient (which it usually is if cookies are fresh), it works.
        # Wait, instagrapi documentation recommends:
        # cl.load_settings("session.json")
        # cl.login(USERNAME, PASSWORD) # It will use the session to avoid 2FA/login challenge
        # If we don't store the password, `cl.login()` isn't possible. But `cl.get_timeline_feed()` works if session is fresh.
        # Let's try `cl.get_timeline_feed()` to ensure session is loaded correctly.
        try:
            cl.get_timeline_feed()
        except Exception:
            return jsonify({"success": False, "message": "La sesión expiró o es inválida. Cierra sesión y vuelve a conectar."}), 401
            
        cl.clip_upload(filepath, caption)
        return jsonify({"success": True})
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500


@app.route("/api/clips/<name>/metadata", methods=["POST"])
def generate_metadata(name):
    """Generate AI description and hashtags using Gemini."""
    filepath = os.path.join(CLIPS_DIR, name)
    if not os.path.isfile(filepath):
        abort(404)

    json_path = os.path.join(CLIPS_DIR, f"{name}.json")
    
    # If already generated, return it
    if os.path.exists(json_path):
        try:
            with open(json_path, "r", encoding="utf-8") as jf:
                return jsonify({"success": True, "metadata": json.load(jf)})
        except Exception:
            pass
            
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        return jsonify({"success": False, "message": "Falta la variable de entorno GEMINI_API_KEY en el servidor."}), 400

    try:
        client = genai.Client()
        # Upload video to Gemini
        video_file = client.files.upload(file=filepath)
        
        # Wait for processing if needed (small clips are usually fast, but just in case)
        while video_file.state.name == "PROCESSING":
            time.sleep(2)
            video_file = client.files.get(name=video_file.name)
            
        if video_file.state.name == "FAILED":
            return jsonify({"success": False, "message": "Gemini no pudo procesar el video."}), 500

        prompt = (
            "Eres un experto en redes sociales. "
            "Genera una breve descripción de lo que pasa en este clip de video y una lista de hashtags sugeridos "
            "para subirlo a TikTok, Instagram Reels o YouTube Shorts. "
            "Devuelve tu respuesta en formato JSON puro (sin bloques de código markdown) con las llaves 'descripcion' (string) "
            "y 'hashtags' (arreglo de strings)."
        )

        response = client.models.generate_content(
            model='gemini-2.5-flash',
            contents=[video_file, prompt],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
            ),
        )

        # Parse output
        raw_text = response.text.strip()
        # Clean markdown codeblocks just in case
        if raw_text.startswith("```"):
            lines = raw_text.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].startswith("```"):
                lines = lines[:-1]
            raw_text = "\\n".join(lines)
            
        metadata = json.loads(raw_text)

        # Save to file
        with open(json_path, "w", encoding="utf-8") as jf:
            json.dump(metadata, jf, ensure_ascii=False, indent=2)
            
        # Clean up file from Gemini to save space
        try:
            client.files.delete(name=video_file.name)
        except Exception:
            pass

        return jsonify({"success": True, "metadata": metadata})

    except Exception as e:
        return jsonify({"success": False, "message": f"Error de Gemini: {str(e)}"}), 500


# =============================================================================
#                         CORS AFTER-REQUEST HOOK
# =============================================================================

@app.after_request
def add_cors_headers(response):
    """Add CORS headers to every response."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Range"
    return response


# =============================================================================
#                               ENTRY POINT
# =============================================================================

if __name__ == "__main__":
    # Ensure clips directory exists
    Path(CLIPS_DIR).mkdir(parents=True, exist_ok=True)
    app.run(debug=True, port=5001, threaded=True)
