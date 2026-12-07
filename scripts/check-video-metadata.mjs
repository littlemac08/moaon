import assert from 'node:assert/strict';
import { readVideoDuration } from '../lib/video-metadata.mjs';

// This script runs in its own Node process. Drive DOM events and the timeout separately.
let video, onTimeout;
const timer = {};
globalThis.setTimeout = callback => { onTimeout = callback; return timer; };
globalThis.clearTimeout = id => { assert.equal(id, timer); onTimeout = null; };
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, 'video');
    video = {
      loads: 0,
      removeAttribute(name) {
        assert.equal(name, 'src');
        assert.equal(this.onerror, null);
        assert.equal(this.onloadedmetadata, null);
        delete this.src;
      },
      load() {
        assert.equal(this.src, undefined);
        this.loads++;
      },
    };
    return video;
  },
};

for (const scenario of ['success', 'invalid duration', 'error', 'timeout']) {
  const pending = readVideoDuration('blob:test');
  assert.equal(video.src, 'blob:test');
  assert.equal(video.preload, 'metadata');
  if (scenario === 'timeout') onTimeout();
  else if (scenario === 'error') video.onerror();
  else {
    video.duration = scenario === 'success' ? 2.5 : Infinity;
    video.onloadedmetadata();
  }
  if (scenario === 'success') assert.equal(await pending, 2.5);
  else await assert.rejects(pending, {
    message: {
      'invalid duration': '이 영상 형식은 미리보기를 지원하지 않아요.',
      error: 'MP4 또는 MOV 영상을 선택해주세요.',
      timeout: '영상 정보를 읽을 수 없어요.',
    }[scenario],
  });
  assert.equal(onTimeout, null);
  assert.equal(video.loads, 1);
}
console.log('PASS: video metadata cleanup after success, invalid duration, media error and timeout.');
