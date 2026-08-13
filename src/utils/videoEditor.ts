/**
 * In-browser video editing helpers using FFmpeg.wasm.
 *
 * FFmpeg.wasm runs entirely in the browser (WebAssembly) — nothing to install
 * on the server. Các file core (ffmpeg-core.js / ffmpeg-core.wasm ~32MB) được
 * phục vụ tĩnh từ public/ffmpeg/ và nạp một lần qua toBlobURL().
 *
 * Các dòng import động bằng URL tuyệt đối để Vite không bundle lại worker của
 * FFmpeg (tránh lỗi khi build). Xem public/ffmpeg/ cách tổ chức folder.
 */

const FFMPEG_MODULE_URL = '/ffmpeg/ffmpeg/index.js';
const UTIL_MODULE_URL = '/ffmpeg/util/index.js';
const CORE_JS_URL = '/ffmpeg/core/ffmpeg-core.js';
const CORE_WASM_URL = '/ffmpeg/core/ffmpeg-core.wasm';

export interface RenderVideoOptions {
  file: File;
  /** giây cắt đầu (0..) */
  start?: number;
  /** giây cắt cuối (end > start) */
  end?: number;
  /** file nhạc nền (mxh) hoặc null nếu không có */
  audioFile?: File | null;
  /** độ to nhạc nền 0..2 (1 = giữ nguyên) */
  audioVolume?: number;
  /** callback % hoàn thành (0..1) */
  onProgress?: (pct: number) => void;
}

export interface RenderVideoResult {
  blob: Blob;
  filename: string;
  /** thời lượng đoạn mới (giây) */
  duration: number;
  /** true nếu do ffmpeg xử lý lại, false nếu trả nguyên file gốc */
  wasProcessed: boolean;
}

let ffmpegPromise: Promise<any> | null = null;

/**
 * Lấy singleton FFmpeg instance (nạp core 32MB một lần). Lần đầu tiên hơi
 * chậm do phải download & init wasm; các lần sau tái sử dụng ngay.
 */
async function getFFmpeg(): Promise<any> {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const ffmpegMod: any = await import(/* @vite-ignore */ FFMPEG_MODULE_URL);
      const utilMod: any = await import(/* @vite-ignore */ UTIL_MODULE_URL);
      const ffmpeg = new ffmpegMod.FFmpeg();
      await ffmpeg.load({
        coreURL: await utilMod.toBlobURL(CORE_JS_URL, 'text/javascript'),
        wasmURL: await utilMod.toBlobURL(CORE_WASM_URL, 'application/wasm'),
      });
      return ffmpeg;
    })();
  }
  return ffmpegPromise;
}

const toSeconds = (v: number | undefined, fallback: number) =>
  typeof v === 'number' && isFinite(v) ? v : fallback;

/**
 * Xuất video: cắt theo [start, end] + gắn nhạc nền (tuỳ chọn).
 * - Nếu không cắt và không cần nhạc → trả nguyên file gốc (nhanh, không mất chất lượng).
 * - Nếu có cắt/nhạc → chạy FFmpeg.wasm trong worker (UI không bị đứng).
 */
export async function renderVideo(opts: RenderVideoOptions): Promise<RenderVideoResult> {
  const { file, start = 0, end = Infinity, audioFile = null, audioVolume = 1, onProgress } = opts;

  const clipStart = Math.max(0, start);
  const clipEnd = end && isFinite(end) ? Math.max(clipStart + 0.1, end) : Infinity;
  const clipDuration = isFinite(clipEnd) ? clipEnd - clipStart : null;

  // Không cần xử lý gì: trả nguyên file gốc.
  if (clipStart === 0 && clipDuration === null && !audioFile) {
    return {
      blob: file,
      filename: file.name,
      duration: 0, // chưa đọc metadata — UI sẽ cập nhật sau
      wasProcessed: false,
    };
  }

  const ffmpeg = await getFFmpeg();
  let ffProgress: ((d: any) => void) | null = null;
  if (onProgress) {
    ffProgress = (d: any) => {
      if (d && typeof d.progress === 'number') onProgress(d.progress);
    };
    ffmpeg.on('progress', ffProgress);
  }

  try {
    await ffmpeg.writeFile('in.mp4', new Uint8Array(await file.arrayBuffer()));

    const args: string[] = ['-nostdin', '-y'];
    if (clipStart !== 0) args.push('-ss', String(clipStart));

    const hasAudio = !!audioFile;
    if (hasAudio) {
      const audioExt = (audioFile!.name.match(/\.(\w+)$/)?.[1] || 'mp3').toLowerCase();
      await ffmpeg.writeFile(`bg.${audioExt}`, new Uint8Array(await audioFile!.arrayBuffer()));
    }

    // Combo filter: anullsrc đảm bảo luôn có track âm thanh để amix không lỗi
    // dù video gốc không có audio. duration=first giữ theo độ dài video cắt.
    let filterIndexed = '';
    let mapArgs: string[] = [];
    args.push('-i', 'in.mp4');
    if (hasAudio) {
      const dur = clipDuration ?? 10;
      args.push('-f', 'lavfi', '-t', String(dur), '-i', 'anullsrc=r=44100:cl=stereo');
      args.push('-i', `bg.${(audioFile!.name.match(/\.(\w+)$/)?.[1] || 'mp3').toLowerCase()}`);
      const vol = toSeconds(audioVolume, 1);
      filterIndexed =
        `[2:a]aresample=44100,volume=${vol}[bg];` +
        `[1:a][bg]amix=inputs=2:duration=first:dropout_transition=2[aout]`;
      mapArgs = ['-map', '0:v', '-map', '[aout]'];
    }

    if (clipDuration !== null) args.push('-t', String(clipDuration));

    // Encode: h264 + aac, movflags faststart để stream trên web mượt.
    args.push(
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
    );
    if (hasAudio) {
      if (filterIndexed) args.push('-filter_complex', filterIndexed);
      args.push(...mapArgs, '-c:a', 'aac', '-b:a', '128k');
    } else {
      args.push('-c:a', 'aac', '-b:a', '128k');
    }
    args.push('-shortest', '-movflags', '+faststart', 'out.mp4');

    const ret = await ffmpeg.exec(args);
    if (typeof ret === 'number' && ret !== 0) {
      throw new Error(`FFmpeg return code ${ret} — có thể định dạng video/audio không hỗ trợ.`);
    }

    const data = await ffmpeg.readFile('out.mp4');
    const bytes = new Uint8Array(data);
    const blob = new Blob([bytes], { type: 'video/mp4' });

    // dọn file tạm trong bộ nhớ wasm
    try {
      await ffmpeg.deleteFile('in.mp4');
      await ffmpeg.deleteFile('out.mp4');
      if (audioFile) await ffmpeg.deleteFile('bg.' + (audioFile.name.match(/\.(\w+)$/)?.[1] || 'mp3').toLowerCase());
    } catch {
      /* không quan trọng — ở lần render sau sẽ ghi đè */
    }

    const ext = (file.name.match(/\.(\w+)$/)?.[1] || 'mp4').toLowerCase();
    return {
      blob,
      filename: file.name.replace(/\.[^.]+$/, '') + `-clip.${ext}`,
      duration: clipDuration ?? 0,
      wasProcessed: true,
    };
  } finally {
    if (ffProgress) ffmpeg.off('progress', ffProgress);
  }
}

/** Lấy background music mặc định? Không có — người dùng tự chọn file nhạc. */
export const MAX_VIDEO_UPLOAD_MB = 200;
