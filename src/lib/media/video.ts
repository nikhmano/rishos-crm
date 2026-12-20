// Re-encodes a phone video on the phone itself, with the hardware encoder
// (WebCodecs, through mediabunny): H.264 in MP4, long edge 720 px, about
// 1 Mbps, mono AAC at 64 kbps, 60 seconds at most. A minute of 4K comes out
// near 8 MB. Also grabs the first frame as a small still for the poster.

import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  CanvasSink,
  Conversion,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeAudio,
  canEncodeVideo,
} from "mediabunny";
import { draw, encode, fit, type Shrunk } from "./photo";

export const VIDEO_EDGE = 720;
export const MAX_SECONDS = 60;
/** Same limit as the server's. */
export const MAX_VIDEO_BYTES = 12 * 1024 * 1024;
const VIDEO_BITRATE = 1_000_000;
const AUDIO_BITRATE = 64_000;

export type ShrunkVideo = Shrunk & {
  durationS?: number;
  /** First frame, as a small WebP or JPEG. Missing if the phone couldn't draw it. */
  poster?: Shrunk;
  /** False when the phone couldn't re-encode and the original goes up as it is. */
  shrunk: boolean;
};

export class TooBig extends Error {}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** True when this browser can write H.264 and AAC itself. */
async function canShrink(width: number, height: number) {
  if (
    typeof VideoEncoder === "undefined" ||
    typeof AudioEncoder === "undefined"
  )
    return false;
  try {
    const [video, audio] = await Promise.all([
      canEncodeVideo("avc", {
        width,
        height,
        quality: new Quality({ bitrate: VIDEO_BITRATE }),
      }),
      canEncodeAudio("aac", {
        numberOfChannels: 1,
        sampleRate: 48000,
        quality: new Quality({ bitrate: AUDIO_BITRATE }),
      }),
    ]);
    return video && audio;
  } catch {
    return false;
  }
}

async function posterFrom(
  sink: CanvasSink,
  at: number,
): Promise<Shrunk | undefined> {
  try {
    const frame = await sink.getCanvas(at);
    if (!frame) return undefined;
    const { width, height } = frame.canvas;
    const size = fit(width, height, VIDEO_EDGE);
    return {
      blob: await encode(draw(frame.canvas, size.width, size.height)),
      ...size,
    };
  } catch {
    return undefined;
  }
}

/**
 * Shrinks a video. `onProgress` gets 0 to 1. Abort the signal to stop.
 * Throws TooBig when the phone can't shrink it and the original is over 12 MB.
 */
export async function shrinkVideo(
  file: Blob,
  {
    onProgress,
    signal,
  }: { onProgress?: (p: number) => void; signal?: AbortSignal } = {},
): Promise<ShrunkVideo> {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track) return await asIs(file, signal);
    const [w, h, duration] = await Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      input.computeDuration(),
    ]);
    const size = fit(w, h, VIDEO_EDGE);
    const out = { width: even(size.width), height: even(size.height) };

    if (
      !(await track.canDecode()) ||
      !(await canShrink(out.width, out.height))
    ) {
      return await asIs(file, signal);
    }

    const poster = posterFrom(
      new CanvasSink(track, {
        width: out.width,
        height: out.height,
        fit: "fill",
      }),
      await track.getFirstTimestamp(),
    );

    const target = new BufferTarget();
    const output = new Output({
      // Index at the front, so it starts playing before it has fully loaded.
      format: new Mp4OutputFormat({ fastStart: "in-memory" }),
      target,
    });
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      video: {
        codec: "avc",
        width: out.width,
        height: out.height,
        fit: "fill",
        frameRate: 30,
        quality: new Quality({ bitrate: VIDEO_BITRATE }),
        // Turn the frames upright instead of leaving a rotation flag behind.
        allowTransformationMetadata: false,
        forceTranscode: true,
      },
      audio: {
        codec: "aac",
        numberOfChannels: 1,
        sampleRate: 48000,
        quality: new Quality({ bitrate: AUDIO_BITRATE }),
        forceTranscode: true,
      },
      trim: duration > MAX_SECONDS ? { end: MAX_SECONDS } : undefined,
      tags: {},
      showWarnings: false,
    });
    if (!conversion.isValid) return await asIs(file, signal);

    if (onProgress) conversion.onProgress = (p) => onProgress(Math.min(1, p));
    const stop = () => void conversion.cancel();
    signal?.addEventListener("abort", stop, { once: true });
    try {
      await conversion.execute();
    } finally {
      signal?.removeEventListener("abort", stop);
    }
    signal?.throwIfAborted();
    if (!target.buffer) throw new Error("The video didn't finish. Try again.");
    const blob = new Blob([target.buffer], { type: "video/mp4" });
    if (blob.size > MAX_VIDEO_BYTES)
      throw new TooBig("That video is still too big. Record a shorter one.");
    return {
      blob,
      ...out,
      durationS: Math.round(Math.min(duration, MAX_SECONDS) * 10) / 10,
      poster: await poster,
      shrunk: true,
    };
  } catch (err) {
    if (err instanceof ConversionCanceledError)
      throw new DOMException("Stopped", "AbortError");
    throw err;
  } finally {
    input.dispose();
  }
}

/**
 * For phones that can't re-encode: send the original if it's small enough.
 * Size, length and a still come from a plain <video> element.
 */
async function asIs(file: Blob, signal?: AbortSignal): Promise<ShrunkVideo> {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new TooBig(
      "This phone can't shrink videos and that one is over 12 MB. Record a shorter clip.",
    );
  }
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await new Promise<void>((done, fail) => {
      video.onloadeddata = () => done();
      video.onerror = () => fail(new Error("Couldn't open that video."));
      signal?.addEventListener(
        "abort",
        () => fail(new DOMException("Stopped", "AbortError")),
        { once: true },
      );
    });
    const width = video.videoWidth || VIDEO_EDGE;
    const height = video.videoHeight || VIDEO_EDGE;
    let poster: Shrunk | undefined;
    try {
      const size = fit(width, height, VIDEO_EDGE);
      poster = {
        blob: await encode(draw(video, size.width, size.height)),
        ...size,
      };
    } catch {
      poster = undefined;
    }
    const durationS =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.round(video.duration * 10) / 10
        : undefined;
    return { blob: file, width, height, durationS, poster, shrunk: false };
  } finally {
    URL.revokeObjectURL(url);
  }
}
