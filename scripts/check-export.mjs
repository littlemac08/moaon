import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url),
  ff = require("ffmpeg-static"),
  probe = require("ffprobe-static").path;
const dir = await mkdtemp(join(tmpdir(), "morrow-check-"));
const url = process.env.TEST_URL || "http://localhost:3000";
const before = (await readdir(tmpdir()))
  .filter((x) => x.startsWith("morrow-"))
  .sort();
try {
  execFileSync(
    ff,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "nullsrc=s=320x568:r=30,geq=lum='if(between(X,32+42*T,48+42*T),230,70)':cb=128:cr=128",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:sample_rate=44100",
      "-t",
      "5",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      join(dir, "a.mp4"),
    ],
    { stdio: "ignore" },
  );
  execFileSync(
    ff,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=orange:s=568x320:r=24",
      "-t",
      "2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      join(dir, "b.mp4"),
    ],
    { stdio: "ignore" },
  );
  async function send(cuts, {invalid = false, muteAudio = false, sources = ["a.mp4", "b.mp4"]} = {}) {
    const form = new FormData();
    for (const f of sources)
      form.append(
        "files",
        new Blob([invalid ? "invalid video" : await readFile(join(dir, f))], {
          type: "video/mp4",
        }),
        f,
      );
    form.append("cuts", JSON.stringify(cuts));
    form.append("design", JSON.stringify({muteAudio,theme:"night",percent:75,minutes:60,goal:80,start:"2026-10-19",end:"2026-10-25"}));
    return fetch(url + "/api/export", { method: "POST", body: form });
  }
  const cuts = [
    { start: 0.5, end: 4.5 },
    { start: 0.5, end: 2 },
  ];
  const response = await send(cuts);
  assert.equal(
    response.status,
    200,
    await response
      .clone()
      .text()
      .then((t) => t.slice(0, 200)),
  );
  await writeFile(
    join(dir, "output.mp4"),
    Buffer.from(await response.arrayBuffer()),
  );
  function markerPosition(path, time) {
    // Recover the center of a white bar moving 42 source pixels per second.
    // This scanline is clear of cover typography and stays visible through its tint.
    const line = execFileSync(ff, ["-v", "error", "-ss", String(time), "-i", path, "-vf",
      "crop=720:2:0:280,scale=720:1,format=gray", "-frames:v", "1", "-f", "rawvideo", "-"]);
    assert.equal(line.length, 720);
    const peak = Math.max(...line);
    const positions = [...line.keys()].filter(x => line[x] >= peak - 12);
    return positions.reduce((sum, x) => sum + x, 0) / positions.length;
  }
  function checkMotion(path, times, trimStart) {
    for (const t of times) {
      const expected = (40 + 42 * (trimStart + t)) * 720 / 320;
      assert(Math.abs(markerPosition(path, t) - expected) < 11, `Source clock jumped at ${t}s`);
    }
  }
  function audioPeak(path, time) {
    const pcm = execFileSync(ff, ["-v", "error", "-ss", String(time), "-i", path, "-t", "0.1",
      "-vn", "-ac", "1", "-f", "s16le", "-"]);
    assert(pcm.length > 0);
    let peak = 0;
    for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
    return peak;
  }
  function graphicPeak(path, time, crop) {
    const pixels = execFileSync(ff, ["-v", "error", "-ss", String(time), "-i", path,
      "-vf", `crop=${crop},scale=64:36,format=gray`, "-frames:v", "1", "-f", "rawvideo", "-"]);
    return Math.max(...pixels);
  }
  const output = join(dir, "output.mp4");
  checkMotion(output, [0.3, 2.9, 3.1, 3.6], 0.5);
  const logoArea = "146:68:55:55";
  assert(graphicPeak(output, 1.4, logoArea) > 145, "The opening wordmark must appear over the moving source");
  assert(graphicPeak(output, 3.15, logoArea) < 100, "The opening wordmark must clear without restarting footage");
  assert(audioPeak(output, 0.5) > 800, "The opening must keep the source tone");
  assert(audioPeak(output, 4.5) < 10, "A silent final source must remain silent");
  if (process.env.SAVE_DEMO) await writeFile(process.env.SAVE_DEMO, await readFile(join(dir, 'output.mp4')));
  const meta = JSON.parse(
    execFileSync(probe, [
      "-v",
      "error",
      "-show_streams",
      "-show_format",
      "-of",
      "json",
      join(dir, "output.mp4"),
    ]),
  );
  const video = meta.streams.find((s) => s.codec_type === "video");
  assert.equal(video.width, 720);
  assert.equal(video.height, 1280);
  assert.equal(video.codec_name, "h264");
  assert(meta.streams.some((s) => s.codec_name === "aac"));
  assert(Math.abs(Number(meta.format.duration) - 5.5) < 0.15);
  const single = await send([{ start: 0.3, end: 4 }], { sources: ["a.mp4"], muteAudio: true });
  assert.equal(single.status, 200);
  const solo = join(dir, "solo.mp4");
  await writeFile(solo, Buffer.from(await single.arrayBuffer()));
  checkMotion(solo, [0.25, 2, 2.45, 3.45], 0.3);
  assert(graphicPeak(solo, 3, "170:70:155:635") > 170, "The ticket must appear above the final source frames");
  assert(audioPeak(solo, 3) < 10, "Mute must apply during the closing");
  const short = await send([{start: 1, end: 1.7}], {sources: ["a.mp4"]});
  assert.equal(short.status, 200);
  const shortPath = join(dir, "short.mp4");
  await writeFile(shortPath, Buffer.from(await short.arrayBuffer()));
  assert(audioPeak(shortPath, 0.52) > 800, "Short closing overlays must preserve source audio");
  const tooLong = await send([{start:0,end:40},{start:0,end:30}]);
  assert.equal(tooLong.status, 400);
  assert.match((await tooLong.json()).error, /60초/);
  const beyondSource = await send([{start:0,end:28},{start:0,end:28}]);
  assert.equal(beyondSource.status, 400);
  assert.match((await beyondSource.json()).error, /영상 길이/);
  assert.equal((await send(cuts, { invalid: true })).status, 400);
  assert.deepEqual(
    (await readdir(tmpdir())).filter((x) => x.startsWith("morrow-")).sort(),
    before,
  );
  console.log(
    "PASS: continuous trimmed source motion through both covers, source/muted audio, mixed aspect, H.264/AAC 720x1280, 60s limit, invalid media, cleanup.",
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
