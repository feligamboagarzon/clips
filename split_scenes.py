#!/usr/bin/env python3
"""
================================================================================
                    DETECTOR Y RECORTADOR DE ESCENAS DE VIDEO
================================================================================
Este script analiza un video de entrada (como una compilación de videos graciosos)
y lo divide automáticamente en clips individuales basados en cambios bruscos de escena.

Soporta descarga directa de videos de YouTube ingresando su enlace.

Dependencias:
    pip install scenedetect[opencv] imageio-ffmpeg yt-dlp

Uso:
    python split_scenes.py
================================================================================
"""

import os
import sys
import time
import subprocess
from pathlib import Path

# ================================================================================
#                             CONFIGURACIÓN AJUSTABLE
# ================================================================================

# ENLACE DE YOUTUBE (Opcional)
# Si pegas aquí un enlace de YouTube, el script descargará automáticamente el video
# en máxima calidad MP4 antes de procesarlo.
# Ejemplo: YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
YOUTUBE_URL = "https://www.youtube.com/watch?v=j-88jrkyszQ"

# Ruta del video original local (Solo se usa si YOUTUBE_URL está vacío)
INPUT_VIDEO_PATH = "compilacion.mp4"

# Mantener el video de YouTube descargado después de dividirlo
# - True: Mantiene el archivo "youtube_download.mp4".
# - False: Elimina el archivo original descargado para no ocupar espacio en disco.
KEEP_ORIGINAL_DOWNLOAD = False

# Carpeta de salida donde se guardarán los clips individuales
OUTPUT_DIR = "clips_extraidos"

# Umbral de detección (Threshold)
# - Valores menores (ej. 15-20): Mayor sensibilidad (detecta más cortes).
# - Valores mayores (ej. 35-40): Menor sensibilidad (detecta menos cortes).
# - 27.0 es el valor recomendado para ContentDetector.
THRESHOLD = 27.0

# Duración mínima de cada clip (en segundos)
# Se ignorará cualquier fragmento detectado que dure menos de este tiempo.
MIN_SCENE_LEN_SECONDS = 2.0

# Duración objetivo para cada clip (en segundos)
# - Si es mayor a 0 (ej. 45.0): Agrupa escenas consecutivas cortas para crear clips coherentes de al menos esta duración.
#   Esto evita fragmentar una misma broma o historia y es ideal para subir clips individuales a TikTok/Shorts/Reels.
# - Si es 0: Exporta cada escena individualmente (comportamiento anterior).
TARGET_CLIP_DURATION = 45.0

# Título de los clips y archivos (Opcional)
# - Si se especifica (ej. "Tom y Jerry"): Los archivos se llamarán "Tom_y_Jerry_clip_01.mp4"
#   y se quemará "Tom y Jerry - Clip 01" como texto dentro del video.
# - Si se deja vacío (""): Se usará automáticamente el título del video de YouTube
#   (o el nombre del archivo si es local) para nombrar los clips y poner el texto.
CLIP_TITLE = "Tom and Jerry"

# Modo de recorte: Sin pérdida de calidad (Lossless)
# - True: Usa la función "-c copy" de FFmpeg. El recorte es instantáneo y sin pérdida de calidad.
# - False: Re-codifica el video (libx264). Es más lento, pero garantiza cortes exactos a nivel de fotogramas.
LOSSLESS = False

# ================================================================================

def check_dependencies():
    """Verifica que las librerías necesarias estén instaladas."""
    missing = []
    try:
        import scenedetect
    except ImportError:
        missing.append("scenedetect[opencv]")
    
    try:
        import imageio_ffmpeg
    except ImportError:
        missing.append("imageio-ffmpeg")
        
    try:
        import yt_dlp
    except ImportError:
        missing.append("yt-dlp")
        
    if missing:
        print("\n[!] Error: Faltan dependencias indispensables para ejecutar este script.")
        print("    Por favor, instala los paquetes necesarios ejecutando:")
        print(f"    pip install {' '.join(missing)}\n")
        sys.exit(1)

def download_youtube_video(url, output_filename, ffmpeg_exe):
    """Descarga un video de YouTube en el formato de mejor calidad mp4 usando subprocess.
    Retorna una tupla (success, video_title)."""
    import tempfile
    import shutil
    
    print(f"\n[+] Obteniendo información del video...")
    video_title = ""
    try:
        # Intentamos obtener el título del video de forma rápida
        title_cmd = [
            sys.executable, "-m", "yt_dlp",
            "--js-runtimes", "node",
            "--remote-components", "ejs:github",
            "--print", "title",
            url
        ]
        res = subprocess.run(title_cmd, capture_output=True, text=True)
        if res.returncode == 0:
            video_title = res.stdout.strip()
            print(f"[✓] Título detectado: {video_title}")
    except Exception as e:
        print(f"[⚠️] No se pudo obtener el título automáticamente: {e}")

    print(f"\n[+] Descargando video de YouTube: {url}")
    print("    (Esto puede tomar un momento...)")
    
    # yt-dlp necesita que el ejecutable de FFmpeg se llame exactamente "ffmpeg" en la ruta indicada por --ffmpeg-location.
    # Como imageio-ffmpeg le da nombres con versión y arquitectura (ej: ffmpeg-macos-aarch64-v7.1),
    # creamos una carpeta temporal y creamos un enlace simbólico o copia llamado "ffmpeg" en ella.
    temp_dir = tempfile.mkdtemp()
    ffmpeg_temp_path = os.path.join(temp_dir, "ffmpeg")
    
    try:
        try:
            os.symlink(ffmpeg_exe, ffmpeg_temp_path)
        except OSError:
            shutil.copy(ffmpeg_exe, ffmpeg_temp_path)
            os.chmod(ffmpeg_temp_path, 0o755)
            
        cmd = [
            sys.executable, "-m", "yt_dlp",
            "--js-runtimes", "node",
            "--remote-components", "ejs:github",
            "--ffmpeg-location", temp_dir,
            "-f", "bestvideo[vcodec*=avc]+bestaudio[acodec*=mp4a]/best[vcodec*=avc]/best",
            "--merge-output-format", "mp4",
            "-o", f"{output_filename}.%(ext)s",
            url
        ]
        
        # Ejecutamos yt-dlp compartiendo la salida estándar para ver el progreso real
        result = subprocess.run(cmd)
        if result.returncode == 0:
            print("[✓] Descarga completada con éxito.")
            return True, video_title
        else:
            print(f"[❌] Error en yt-dlp: Retornó código de salida {result.returncode}")
            return False, ""
    except Exception as e:
        print(f"[❌] Error al ejecutar el proceso de descarga: {e}")
        return False, ""
    finally:
        # Limpiar la carpeta temporal
        try:
            shutil.rmtree(temp_dir)
        except OSError:
            pass

def format_duration(seconds):
    """Da formato legible a una duración en segundos."""
    mins, secs = divmod(seconds, 60)
    hours, mins = divmod(mins, 60)
    if hours > 0:
        return f"{int(hours):02d}:{int(mins):02d}:{secs:05.2f}"
    return f"{int(mins):02d}:{secs:05.2f}"

def main():
    # 1. Comprobar librerías instaladas
    check_dependencies()
    
    from scenedetect import open_video, SceneManager, ContentDetector
    import imageio_ffmpeg
    
    # Obtener el binario de FFmpeg y su directorio
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    ffmpeg_dir = os.path.dirname(ffmpeg_exe)
    
    # 2. Gestionar entrada (YouTube o Local)
    input_file_path = INPUT_VIDEO_PATH
    is_temp_download = False
    detected_title = ""
    
    if YOUTUBE_URL.strip():
        temp_download_name = "youtube_download"
        # yt-dlp puede renombrar la extensión final a .mp4 al fusionar
        expected_output = f"{temp_download_name}.mp4"
        
        # Eliminar descarga previa si existe para evitar conflictos
        if os.path.exists(expected_output):
            try:
                os.remove(expected_output)
            except OSError:
                pass
                
        success, yt_title = download_youtube_video(YOUTUBE_URL, temp_download_name, ffmpeg_exe)
        if not success or not os.path.exists(expected_output):
            print("[❌] Cancelando proceso debido a fallo en la descarga del video.")
            sys.exit(1)
            
        detected_title = yt_title
        input_file_path = expected_output
        is_temp_download = True
    else:
        detected_title = Path(input_file_path).stem
        
    input_file = Path(input_file_path)
    if not input_file.exists():
        print(f"\n[❌] Error: El archivo de video de entrada '{input_file_path}' no existe.")
        print("    Por favor, coloca el archivo local correcto, edita INPUT_VIDEO_PATH,")
        print("    o proporciona un enlace en YOUTUBE_URL al principio del código.\n")
        sys.exit(1)
        
    # 3. Preparar carpeta de salida
    output_path = Path(OUTPUT_DIR)
    if output_path.exists():
        print(f"\n[-] Limpiando carpeta de salida '{OUTPUT_DIR}' para evitar mezclar clips nuevos con antiguos...")
        for file in output_path.glob("*.mp4"):
            try:
                file.unlink()
            except OSError:
                pass
    output_path.mkdir(parents=True, exist_ok=True)
    
    print("=" * 80)
    print(f" Iniciando procesamiento de: {input_file.name}")
    print(f"   - Umbral de detección (Sensibilidad): {THRESHOLD}")
    print(f"   - Duración de clip objetivo: {f'{TARGET_CLIP_DURATION}s (Agrupación activa)' if TARGET_CLIP_DURATION > 0 else 'Individual por escena'}")
    print(f"   - Duración mínima de clip (si no hay agrupación): {MIN_SCENE_LEN_SECONDS} segundos")
    print(f"   - Modo de recorte: {'Rápido y sin pérdida (Lossless)' if LOSSLESS else 'Preciso con re-codificación'}")
    print(f"   - Carpeta de salida: {output_path.resolve()}")
    print("=" * 80)
    
    # 4. Cargar video y configurar el SceneManager
    print("\n[1/3] Analizando video para detectar transiciones de escena...")
    start_detect_time = time.time()
    
    video = open_video(str(input_file))
    scene_manager = SceneManager()
    scene_manager.add_detector(ContentDetector(threshold=THRESHOLD))
    
    # Ejecutar la detección
    scene_manager.detect_scenes(video, show_progress=True)
    scene_list = scene_manager.get_scene_list()
    
    detect_duration = time.time() - start_detect_time
    print(f"[✓] Análisis completado en {detect_duration:.2f} segundos.")
    print(f"[✓] Se detectaron originalmente {len(scene_list)} escenas.")
    
    # 5. Agrupar o filtrar escenas
    valid_scenes = []
    if TARGET_CLIP_DURATION > 0:
        if scene_list:
            print(f"\n[+] Agrupando {len(scene_list)} escenas detectadas para alcanzar la duración de clip objetivo de ~{TARGET_CLIP_DURATION}s...")
            current_start = scene_list[0][0]
            for i in range(len(scene_list)):
                start_time, end_time = scene_list[i][0], scene_list[i][1]
                duration = (end_time - current_start).get_seconds()
                
                # Si el fragmento acumulado alcanza el target o es la última escena del video
                if duration >= TARGET_CLIP_DURATION or i == len(scene_list) - 1:
                    valid_scenes.append((current_start, end_time, duration))
                    if i < len(scene_list) - 1:
                        current_start = scene_list[i+1][0]
        else:
            # Fallback en caso de que no haya ninguna escena detectada (usar el video completo)
            duration = video.duration.get_seconds()
            valid_scenes.append((video.base_timecode, video.duration, duration))
            
        print(f"[✓] Se generaron {len(valid_scenes)} clips agrupados de forma coherente.")
    else:
        # Comportamiento anterior (filtrar escenas individuales por duración mínima)
        for scene in scene_list:
            start_time, end_time = scene[0], scene[1]
            duration = (end_time - start_time).get_seconds()
            if duration >= MIN_SCENE_LEN_SECONDS:
                valid_scenes.append((start_time, end_time, duration))
        print(f"[✓] {len(valid_scenes)} escenas superan el filtro de duración mínima (>={MIN_SCENE_LEN_SECONDS}s).")
    
    if not valid_scenes:
        print("\n[⚠️] No se encontraron escenas válidas que cumplan con los criterios actuales.")
        print("    Prueba disminuyendo el valor de THRESHOLD o MIN_SCENE_LEN_SECONDS.")
        # Limpieza si es necesario
        if is_temp_download and not KEEP_ORIGINAL_DOWNLOAD:
            try:
                os.remove(input_file)
            except OSError:
                pass
        sys.exit(0)
        
    # 6. Recortar y exportar escenas
    print("\n[2/3] Recortando y exportando clips individuales con títulos...")
    start_export_time = time.time()
    
    # Determinar el título final para los archivos y el texto quemado
    final_title = CLIP_TITLE.strip() if CLIP_TITLE.strip() else detected_title
    
    # Limpiar el título para nombres de archivos
    import re
    def sanitize_filename(title_str):
        # Reemplazar caracteres no permitidos en nombres de archivo
        cleaned = re.sub(r'[\\/*?:"<>|]', "", title_str)
        cleaned = cleaned.replace(" ", "_")
        return cleaned[:50].strip("_")
        
    sanitized_title = sanitize_filename(final_title)
    
    padding = len(str(len(valid_scenes)))
    padding = max(padding, 2)
    
    successful_clips = 0
    for idx, (start_time, end_time, duration) in enumerate(valid_scenes, start=1):
        # Usar el título sanitizado en el nombre del archivo si existe
        if sanitized_title:
            clip_name = f"{sanitized_title}_clip_{idx:0{padding}d}.mp4"
        else:
            clip_name = f"clip_{idx:0{padding}d}.mp4"
            
        clip_output_path = output_path / clip_name
        
        start_secs = start_time.get_seconds()
        end_secs = end_time.get_seconds()
        
        # El texto que se quemará en el clip
        overlay_text = f"{final_title} - Clip {idx:0{padding}d}" if final_title else f"Clip {idx:0{padding}d}"
        
        print(f"  → [{idx}/{len(valid_scenes)}] Exportando {clip_name} | Duración: {format_duration(duration)} | "
              f"Rango: {start_time.get_timecode()} -> {end_time.get_timecode()}")
        
        # Construir comando FFmpeg
        if LOSSLESS:
            duration_secs = end_secs - start_secs
            cmd = [
                ffmpeg_exe,
                "-ss", f"{start_secs:.3f}",
                "-i", str(input_file),
                "-t", f"{duration_secs:.3f}",
                "-c", "copy",
                "-map", "0",
                "-avoid_negative_ts", "make_zero",
                "-y",
                str(clip_output_path)
            ]
            if final_title:
                print("    [⚠️] Advertencia: El modo LOSSLESS está activo, no se quemará el título en el video.")
        else:
            duration_secs = end_secs - start_secs
            cmd = [
                ffmpeg_exe,
                "-ss", f"{start_secs:.3f}",
                "-i", str(input_file),
                "-t", f"{duration_secs:.3f}",
                "-c:v", "libx264",
                "-preset", "veryfast",
                "-crf", "23",
                "-c:a", "aac",
                "-pix_fmt", "yuv420p"
            ]
            
            # Agregar el overlay de texto si hay un título a colocar
            if final_title:
                # Buscar fuente Arial o similar en macOS para mejor estética
                font_path = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
                if not os.path.exists(font_path):
                    font_path = "/System/Library/Fonts/Supplemental/Arial.ttf"
                if not os.path.exists(font_path):
                    font_path = "/System/Library/Fonts/Helvetica.dfont"
                if not os.path.exists(font_path):
                    font_path = None
                
                # Escapar comillas y dos puntos para la sintaxis de drawtext de FFmpeg
                escaped_text = overlay_text.replace("'", "'\\''").replace(":", "\\:")
                
                # Filtro drawtext con outline negro y sombra para máxima legibilidad y diseño premium
                drawtext_filter = (
                    f"drawtext=text='{escaped_text}':fontcolor=white:fontsize=36:"
                    f"borderw=3:bordercolor=black:"
                    f"shadowx=2:shadowy=2:shadowcolor=black:"
                    f"x=(w-text_w)/2:y=60"
                )
                if font_path:
                    drawtext_filter += f":fontfile='{font_path}'"
                    
                cmd.extend(["-vf", drawtext_filter])
                
            cmd.extend([
                "-y",
                str(clip_output_path)
            ])
            
        result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if result.returncode == 0:
            successful_clips += 1
        else:
            print(f"    [❌] Error al exportar {clip_name}: {result.stderr.decode('utf-8', errors='ignore')}")
            
    export_duration = time.time() - start_export_time
    
    # 7. Limpieza del video descargado de YouTube si corresponde
    if is_temp_download and not KEEP_ORIGINAL_DOWNLOAD:
        print("\n[-] Limpiando archivo original descargado...")
        try:
            os.remove(input_file)
            print("[✓] Archivo original eliminado.")
        except OSError as e:
            print(f"[⚠️] No se pudo eliminar el archivo original: {e}")
            
    # Resumen final
    print("\n" + "=" * 80)
    print(" [3/3] PROCESO TERMINADO CON ÉXITO")
    print(f"   - Clips exportados correctamente: {successful_clips}/{len(valid_scenes)}")
    print(f"   - Tiempo total de exportación: {export_duration:.2f} segundos")
    print(f"   - Ubicación de los clips: {output_path.resolve()}")
    print("=" * 80 + "\n")

if __name__ == "__main__":
    main()
