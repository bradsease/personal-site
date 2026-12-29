import type { WebGLRenderer } from 'three';

export type Renderer = WebGLRenderer | CanvasRenderingContext2D;

export interface SceneModule<R extends Renderer = Renderer> {
  mount(context: SceneContext<R, unknown>): Scene;
}

export interface SceneContext<R extends Renderer, State> {
  canvas: HTMLCanvasElement;
  renderer: R;
  controls: HTMLElement;
  signal: AbortSignal;
  state?: State;
  invalidate(): void;
  announce(message: string): void;
  paused: boolean;
}

export interface Scene<State = unknown> {
  resize(width: number, height: number, pixelRatio: number): void;
  update(dt: number): boolean;
  draw(): void;
  snapshot(): State;
  dispose(): void;
  setPaused?(value: boolean): void;
  escape?(): boolean;
}
