/** @param {string} url @returns {Promise<number>} */
export async function readVideoDuration(url) {
  const video = document.createElement('video');
  video.preload = 'metadata';
  let timeout;
  try {
    const duration = await new Promise((resolve, reject) => {
      video.onloadedmetadata = () => resolve(video.duration);
      video.onerror = () => reject(new Error('MP4 또는 MOV 영상을 선택해주세요.'));
      timeout = setTimeout(() => reject(new Error('영상 정보를 읽을 수 없어요.')), 15000);
      video.src = url;
    });
    if (!Number.isFinite(duration) || duration < 0.1) {
      throw new Error('이 영상 형식은 미리보기를 지원하지 않아요.');
    }
    return duration;
  } finally {
    clearTimeout(timeout);
    video.onloadedmetadata = null;
    video.onerror = null;
    video.removeAttribute('src');
    video.load();
  }
}
