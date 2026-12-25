const FORMATS = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
const FPS = 60;
const BITRATE = 7_000_000;

const format = (): string | undefined =>
  typeof MediaRecorder === 'undefined' ? undefined : FORMATS.find((f) => MediaRecorder.isTypeSupported(f));

export const videoCaptureAvailable = (): boolean =>
  format() !== undefined && 'captureStream' in HTMLCanvasElement.prototype;

/** Merekam kanvas (dan suara) jadi berkas video di perangkat pemain; tidak ada yang dikirim ke mana pun. */
export class VideoCapture {
  private readonly recorder: MediaRecorder;
  private readonly chunks: Blob[] = [];
  private readonly picture: MediaStream;

  constructor(canvas: HTMLCanvasElement, sound: MediaStream | null) {
    this.picture = canvas.captureStream(FPS);
    const stream = new MediaStream([...this.picture.getVideoTracks(), ...(sound?.getAudioTracks() ?? [])]);
    this.recorder = new MediaRecorder(stream, { mimeType: format(), videoBitsPerSecond: BITRATE });
    this.recorder.addEventListener('dataavailable', (e) => { if (e.data.size > 0) this.chunks.push(e.data); });
    this.recorder.start(500);
  }

  async finish(): Promise<{ blob: Blob; extension: string }> {
    await this.stop();
    const type = this.recorder.mimeType;
    return { blob: new Blob(this.chunks, { type }), extension: type.includes('mp4') ? 'mp4' : 'webm' };
  }

  cancel(): void { void this.stop(); }

  private stop(): Promise<void> {
    return new Promise((resolve) => {
      const end = () => {
        this.picture.getTracks().forEach((track) => track.stop());
        resolve();
      };
      if (this.recorder.state === 'inactive') return end();
      this.recorder.addEventListener('stop', end, { once: true });
      this.recorder.stop();
    });
  }
}
