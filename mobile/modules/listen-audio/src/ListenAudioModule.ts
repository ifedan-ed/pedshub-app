import { NativeModule, requireNativeModule } from "expo";

import type { ListenAudioApi, ListenAudioEvents, ListenClip, ListenPosition, NowPlaying, StartOptions } from "./ListenAudio.types";

/** The native side's own event: a timer of setTimer's ran out. */
type NativeEvents = ListenAudioEvents & { onWake(e: { id: number }): void };

declare class ListenAudioNative extends NativeModule<NativeEvents> {
  start(clips: ListenClip[], offset: number, options: StartOptions): Promise<{ playing: boolean }>;
  append(clip: ListenClip): void;
  play(): void;
  pause(): void;
  stop(): void;
  seek(seconds: number): Promise<void>;
  setRate(rate: number): void;
  setMuted(muted: boolean): void;
  updateNowPlaying(p: NowPlaying): void;
  position(): ListenPosition;
  wakeAfter(id: number, ms: number): void;
  cancelWake(id: number): void;
}

const native = requireNativeModule<ListenAudioNative>("ListenAudio");

// setTimer's callbacks, by id, until their onWake.
const timers = new Map<number, () => void>();
let lastTimer = 0;
let waking: { remove(): void } | null = null;

const ListenAudio: ListenAudioApi = {
  start: (clips, offset, options) => native.start(clips, offset, options),
  append: (clip) => native.append(clip),
  play: () => native.play(),
  pause: () => native.pause(),
  stop: () => native.stop(),
  seek: (seconds) => native.seek(seconds),
  setRate: (rate) => native.setRate(rate),
  setMuted: (muted) => native.setMuted(muted),
  updateNowPlaying: (p) => native.updateNowPlaying(p),
  // The native side says "" for no clip.
  position: () => {
    const p = native.position();
    return { id: p.id || null, time: p.time || 0, duration: p.duration || 0, playing: !!p.playing };
  },
  setTimer: (fn, ms) => {
    if (!waking) {
      waking = native.addListener("onWake", ({ id }) => {
        const due = timers.get(id);
        timers.delete(id);
        due?.();
      });
    }
    lastTimer += 1;
    timers.set(lastTimer, fn);
    native.wakeAfter(lastTimer, Math.max(0, ms));
    return lastTimer;
  },
  clearTimer: (id) => {
    if (!timers.delete(id)) return;
    native.cancelWake(id);
  },
  // Only a browser needs unlocking (ListenAudioModule.web.ts).
  unlock: () => {},
  addListener: (event, listener) => native.addListener(event, listener as NativeEvents[typeof event]),
};

export default ListenAudio;
