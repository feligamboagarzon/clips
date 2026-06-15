# clip-splitter (Cloud Run)

Servicio que recibe una **compilación larga** ya subida a Firebase Storage, la
**analiza con ffmpeg nativo** (negro + silencio + cortes de escena en un solo
pase), la divide en clips individuales y crea **un borrador por clip** en la
colección `posts` (el mismo flujo que lee el dashboard).

## Endpoints

- `GET /health` → `ok` (readiness).
- `POST /process` — body `{ "jobId": "<id>" }`, header
  `Authorization: Bearer <Firebase ID token>`. Procesa el job de forma síncrona
  (mantiene el request abierto) y va escribiendo el progreso en
  `splitJobs/{jobId}` para que el cliente lo siga en vivo con `onSnapshot`.

## Cómo funciona

1. Verifica el ID token de Firebase y que el `jobId` pertenezca al usuario.
2. Descarga `users/{uid}/sources/{jobId}.mp4` de Storage.
3. Un pase de análisis: `blackdetect` + `silencedetect` + `select(scene)`.
4. `computeSegments` fusiona las señales:
   - si hay separadores (negro/silencio) → corta entre ellos (recorta el padding);
   - si no → cae a cortes de escena fuertes filtrados por duración mínima;
   - si nada → devuelve el video entero como un clip.
5. Por cada segmento: corta (`-c copy` por defecto), sube a
   `users/{uid}/clips/{postId}.mp4` y crea el borrador.
6. Borra el source y marca el job `done`.

Parámetros por defecto en `src/types.ts` (`DEFAULT_DETECT`, `DEFAULT_SEGMENT`).

## Desarrollo local

```bash
cd services/splitter
npm install
npm run build          # tsc → lib/
# Credenciales admin para correr fuera de GCP:
export GOOGLE_APPLICATION_CREDENTIALS=/ruta/service-account.json
export STORAGE_BUCKET=clipload-app-1234.firebasestorage.app
npm start              # escucha en :8080
```

Requiere `ffmpeg` y `ffprobe` en el PATH (en el contenedor se instalan vía apt).

## Despliegue

```bash
gcloud run deploy clip-splitter \
  --source services/splitter \
  --region us-central1 \
  --allow-unauthenticated \
  --timeout 3600 \
  --memory 4Gi \
  --cpu 2 \
  --concurrency 1
```

- `--allow-unauthenticated`: la autorización es a nivel de app (ID token de
  Firebase verificado en `/process`), no a nivel IAM.
- La cuenta de servicio por defecto de Cloud Run necesita acceso a Firestore y
  Storage del proyecto (en un proyecto único suele bastar con los roles por
  defecto). No requiere permiso de firma porque las URLs de descarga usan un
  token de descarga, no URLs firmadas.
- `--timeout 3600` (máx. Cloud Run): suficiente para ~1 h de video porque el
  corte es stream-copy. Si activas re-encode, vigila el tiempo.

Tras desplegar, copia la URL del servicio en `SPLITTER_URL`
(`src/lib/firebase.ts`) y reconstruye/redeploya la web.
