import '@testing-library/jest-dom';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

/**
 * Node 18 compatibility shims for newer jsdom/webidl expectations.
 * These are no-ops on Node versions that already support them (e.g. Node 20+).
 */
const defineBooleanGetterIfMissing = (
  target: object,
  property: string,
  value: boolean
) => {
  const descriptor = Object.getOwnPropertyDescriptor(target, property);
  if (!descriptor) {
    Object.defineProperty(target, property, {
      configurable: true,
      enumerable: false,
      get: () => value,
    });
  }
};

const defineNumberGetterIfMissing = (
  target: object,
  property: string,
  value: number
) => {
  const descriptor = Object.getOwnPropertyDescriptor(target, property);
  if (!descriptor) {
    Object.defineProperty(target, property, {
      configurable: true,
      enumerable: false,
      get: () => value,
    });
  }
};

defineBooleanGetterIfMissing(ArrayBuffer.prototype, 'resizable', false);
defineNumberGetterIfMissing(ArrayBuffer.prototype, 'maxByteLength', 0);
if (typeof SharedArrayBuffer !== 'undefined') {
  defineBooleanGetterIfMissing(SharedArrayBuffer.prototype, 'growable', false);
  defineNumberGetterIfMissing(SharedArrayBuffer.prototype, 'maxByteLength', 0);
}

// Cleanup after each test
afterEach(() => {
  cleanup();
});

/**
 * AudioParam stand-in carrying the scheduling surface the real one has.
 *
 * Without these methods, any code that ramps a value over time rather than
 * assigning it outright throws. That used to surface as logged errors inside
 * otherwise-passing tests, which made the suite look healthier than it was.
 */
const createAudioParam = (initialValue: number) => {
  const param = {
    value: initialValue,
    setValueAtTime: vi.fn((value: number) => {
      param.value = value;
      return param;
    }),
    linearRampToValueAtTime: vi.fn((value: number) => {
      param.value = value;
      return param;
    }),
    exponentialRampToValueAtTime: vi.fn((value: number) => {
      param.value = value;
      return param;
    }),
    setTargetAtTime: vi.fn((value: number) => {
      param.value = value;
      return param;
    }),
    setValueCurveAtTime: vi.fn(() => param),
    cancelScheduledValues: vi.fn(() => param),
    cancelAndHoldAtTime: vi.fn(() => param),
  };

  return param;
};

// Mock Web Audio API
global.AudioContext = class MockAudioContext {
  state = 'running';
  sampleRate = 44100;
  currentTime = 0;
  destination = {} as AudioDestinationNode;

  createOscillator() {
    return {
      type: 'sine',
      frequency: createAudioParam(440),
      detune: createAudioParam(0),
      onended: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    } as unknown as OscillatorNode;
  }

  createGain() {
    return {
      gain: createAudioParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as GainNode;
  }

  createBiquadFilter() {
    return {
      type: 'lowpass',
      frequency: createAudioParam(1000),
      Q: createAudioParam(1),
      gain: createAudioParam(0),
      detune: createAudioParam(0),
      connect: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as BiquadFilterNode;
  }

  createStereoPanner() {
    return {
      pan: createAudioParam(0),
      connect: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as StereoPannerNode;
  }

  createBufferSource() {
    return {
      buffer: null,
      loop: false,
      playbackRate: createAudioParam(1),
      detune: createAudioParam(0),
      onended: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    } as unknown as AudioBufferSourceNode;
  }

  createConstantSource() {
    return {
      offset: createAudioParam(0),
      onended: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    } as unknown as ConstantSourceNode;
  }

  createBuffer(channels: number, length: number, sampleRate: number) {
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: () => new Float32Array(length),
    } as AudioBuffer;
  }

  decodeAudioData(_arrayBuffer: ArrayBuffer) {
    return Promise.resolve(this.createBuffer(2, 44100, this.sampleRate));
  }

  resume() {
    return Promise.resolve();
  }

  close() {
    return Promise.resolve();
  }
} as unknown as typeof AudioContext;

global.window.AudioContext = global.AudioContext;
(
  global.window as unknown as { webkitAudioContext: typeof AudioContext }
).webkitAudioContext = global.AudioContext;
