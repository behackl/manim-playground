import {
  BufferTarget, Mp4OutputFormat, Output, QUALITY_HIGH, VideoSample, VideoSampleSource,
  WebMOutputFormat, getFirstEncodableVideoCodec,
} from "mediabunny";

// Encodes a run into a video file in the browser (WebCodecs, muxed by
// Mediabunny): H.264 in MP4 where the browser can encode it, else VP9 or AV1
// in WebM.

/** The format a video download will have, or null if the browser can't encode any. */
export async function videoFormat({ width, height }) {
  const mp4 = await getFirstEncodableVideoCodec(["avc"], { width, height });
  if (mp4) return { codec: mp4, extension: "mp4", type: "video/mp4" };
  const webm = await getFirstEncodableVideoCodec(["vp9", "av1", "vp8"], { width, height });
  if (webm) return { codec: webm, extension: "webm", type: "video/webm" };
  return null;
}

/**
 * `eachFrame(frame)` calls `frame(image, index, count)` for every frame
 * (stage.js). Returns the file as a Blob. `progress(done, count)` is called
 * along the way.
 */
export async function encodeVideo(eachFrame, { width, height, frameRate }, progress = () => {}) {
  const format = await videoFormat({ width, height });
  if (!format) throw new Error("This browser cannot encode video (no WebCodecs encoder for H.264, VP9 or AV1).");
  const output = new Output({
    format: format.extension === "mp4" ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const source = new VideoSampleSource({ codec: format.codec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate });
  await output.start();
  try {
    await eachFrame(async (image, index, count) => {
      // A sample owns its frame and closes it; frozen waits reuse `image`.
      const sample = new VideoSample(image.clone(), { timestamp: index / frameRate, duration: 1 / frameRate });
      try {
        await source.add(sample);
      } finally {
        sample.close();
      }
      progress(index + 1, count);
    });
    await output.finalize();
  } catch (error) {
    await output.cancel();
    throw error;
  }
  return { blob: new Blob([output.target.buffer], { type: format.type }), extension: format.extension };
}
