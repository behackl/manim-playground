// Encodes a run into a video file in the browser (WebCodecs, muxed by
// Mediabunny): H.264 in MP4 where the browser can encode it, else VP9, AV1 or
// VP8 in WebM. Mediabunny (about 250 kB) loads on the first export only.

// Mediabunny's codec names, with a WebCodecs codec string to ask the browser.
const FORMATS = [
  { codec: "avc", probe: "avc1.640028", extension: "mp4", type: "video/mp4" },
  { codec: "vp9", probe: "vp09.00.40.08", extension: "webm", type: "video/webm" },
  { codec: "av1", probe: "av01.0.08M.08", extension: "webm", type: "video/webm" },
  { codec: "vp8", probe: "vp8", extension: "webm", type: "video/webm" },
];

/** The format a video download will have, or null if the browser can't encode any. */
export async function videoFormat({ width, height, frameRate }) {
  if (typeof VideoEncoder === "undefined") return null;
  for (const format of FORMATS) {
    const config = { codec: format.probe, width, height, framerate: frameRate, bitrate: 8e6 };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return format;
    } catch { /* not this one */ }
  }
  return null;
}

/**
 * `eachFrame(frame)` calls `frame(image, index, count)` for every frame
 * (stage.js). Returns the file as a Blob. `progress(done, count)` is called
 * along the way.
 */
export async function encodeVideo(eachFrame, { width, height, frameRate }, progress = () => {}) {
  const format = await videoFormat({ width, height, frameRate });
  if (!format) throw new Error("This browser cannot encode video (no WebCodecs encoder for H.264, VP9, AV1 or VP8).");
  const {
    BufferTarget, Mp4OutputFormat, Output, QUALITY_HIGH, VideoSample, VideoSampleSource, WebMOutputFormat,
  } = await import("mediabunny");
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
