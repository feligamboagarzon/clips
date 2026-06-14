# Detector y Recortador Automático de Escenas de Video (Soporte YouTube)

Este script en Python analiza cualquier video (local o directamente desde un enlace de YouTube) y detecta automáticamente las transiciones y cortes de escena para guardarlos como clips individuales `.mp4`.

## Características
* **Descarga de YouTube Integrada:** Solo pega el enlace en la cabecera y el script descargará el video en máxima calidad usando `yt-dlp` antes de procesarlo.
* **Detección Automática:** Utiliza `PySceneDetect` con algoritmos basados en OpenCV para encontrar cortes bruscos.
* **Recorte Inteligente:** Usa `imageio-ffmpeg` para descargar un binario estático de FFmpeg, lo que elimina la necesidad de instalar FFmpeg de forma global en tu sistema operativo y sirve de puente para que `yt-dlp` fusione audio y video.
* **Recorte sin Pérdida (Lossless):** Por defecto copia los códecs directos del video (`-c copy`), lo cual realiza la división en milisegundos sin re-codificar.
* **Modo Preciso:** Soporta re-codificación automática para asegurar cortes exactos a nivel de fotograma.
* **Filtros Personalizados:** Ignora fragmentos que duren menos de un tiempo configurado (por ejemplo, transiciones rápidas o flashes de pantalla).
* **Limpieza Automática:** Elimina el archivo descargado de YouTube al finalizar la división si así se configura, ahorrando espacio en disco.

---

## Requisitos e Instalación

### 1. Clonar/Ubicar el directorio del proyecto
Asegúrate de estar en el directorio del proyecto en la terminal.

### 2. Crear y activar un entorno virtual (Recomendado)
Para evitar conflictos de librerías, es recomendable usar un entorno virtual de Python (`venv`):

```bash
# Crear el entorno virtual
python3 -m venv venv

# Activar el entorno virtual
# En macOS / Linux:
source venv/bin/activate
# En Windows:
# venv\Scripts\activate
```

### 3. Instalar las dependencias
Instala los paquetes necesarios definidos en `requirements.txt`:

```bash
pip install -r requirements.txt
```

---

## Configuración y Afinación de Parámetros

Abre el archivo [split_scenes.py](file:///Users/feli/Desktop/AntiGrav/clips/split_scenes.py) en tu editor. Al principio del archivo encontrarás las variables configurables principales:

```python
# ENLACE DE YOUTUBE (Opcional)
# Si pegas aquí un enlace de YouTube, el script descargará automáticamente el video
# en máxima calidad MP4 antes de procesarlo.
YOUTUBE_URL = "https://www.youtube.com/watch?v=XXXXXXX"

# Ruta del video original local (Solo se usa si YOUTUBE_URL está vacío)
INPUT_VIDEO_PATH = "compilacion.mp4"

# Mantener el video de YouTube descargado después de dividirlo
# - True: Mantiene el archivo "youtube_download.mp4".
# - False: Elimina el archivo original descargado para no ocupar espacio en disco.
KEEP_ORIGINAL_DOWNLOAD = False

# Carpeta de salida donde se guardarán los clips individuales
OUTPUT_DIR = "clips_extraidos"

# Umbral de detección (Sensibilidad)
# - Valores menores (ej. 15-20): Mayor sensibilidad (detecta más cortes).
# - Valores mayores (ej. 35-40): Menor sensibilidad (detecta menos cortes).
THRESHOLD = 27.0

# Duración mínima de cada clip (en segundos)
MIN_SCENE_LEN_SECONDS = 2.0

# Modo de recorte rápido y sin pérdida (Lossless)
# - True: Copia instantánea de códecs (puede fallar por décimas de segundo al no alinear con Keyframes).
# - False: Re-codifica el video para precisión exacta a nivel de fotograma.
LOSSLESS = True
```

### ¿Cómo ajustar la sensibilidad (`THRESHOLD`)?
El detector compara la diferencia de color y brillo entre fotogramas consecutivos.
* **Si detecta demasiados clips (cortes falsos):**
  * Esto ocurre porque los movimientos rápidos de cámara o cambios repentinos de luz dentro de un mismo clip se interpretan como cortes.
  * **Solución:** Incrementa el valor de `THRESHOLD` a `32.0`, `35.0` o `40.0` para que requiera cambios más drásticos para detectar un corte.
* **Si no detecta suficientes clips (omite transiciones reales):**
  * Ocurre si las transiciones son suaves o el estilo visual de los clips individuales es muy similar.
  * **Solución:** Disminuye el valor de `THRESHOLD` a `22.0`, `18.0` o `15.0`.

---

## Ejecución del Script

1. Con el entorno virtual activado, ejecuta:

```bash
python split_scenes.py
```

El script imprimirá el progreso en la terminal y creará la carpeta `/clips_extraidos/` con los archivos secuenciales `clip_01.mp4`, `clip_02.mp4`, etc.
