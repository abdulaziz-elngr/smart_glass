// ============================================================
// Smart AI Glasses — Shared Types
// ============================================================

export type AIMode = 'scene' | 'obstacle' | 'ocr' | 'currency' | 'general';
export type SpeechLanguage = 'ar' | 'en';
export type MessagePriority = 'critical' | 'warning' | 'normal' | 'info';

export const PRIORITY_ORDER: Record<MessagePriority, number> = {
  critical: 0,
  warning: 1,
  normal: 2,
  info: 3,
};

// ------ AI ------
export interface AIAnalysisResponse {
  text: string;
  priority: MessagePriority;
  mode: AIMode;
  confidence: number; // 0-1
  timestamp: number;
  objects?: string[];
  rawResponse?: string;
  model?: string;
  latencyMs?: number;
}

export interface APIErrorResponse {
  error: string;
  code: string;
  details?: string;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  timestamp: number;
  aiConfigured: boolean;
  mock: boolean;
  accessCodeRequired: boolean;
  version: string;
}

export interface DeepHealthResponse {
  ok: boolean;
  latencyMs?: number;
  model?: string;
  error?: string;
  code?: string;
}

// ------ ESP32-CAM ------
export interface ESP32Config {
  /** Bluetooth LE name (or name prefix) the glasses advertise, e.g. "SmartGlass". */
  deviceName: string;
  /** Max time to receive one full JPEG over Bluetooth, in ms. */
  transferTimeout: number;
  retryAttempts: number;
  retryDelay: number; // ms
}

export type ESP32ConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'error';

export interface ESP32DeviceInfo {
  device?: string;
  fw?: string;
  name?: string;
  transport?: string;
  framesize?: string;
  psram?: boolean;
  uptime?: number;
  [key: string]: unknown;
}

export interface ESP32State {
  status: ESP32ConnectionStatus;
  /** false when this browser has no Web Bluetooth (e.g. iOS Safari, Firefox). */
  supported: boolean;
  /** Name of the paired glasses (as chosen in the Bluetooth chooser). */
  deviceName: string | null;
  info: ESP32DeviceInfo | null;
  latencyMs: number | null;
  /** Size of the last received JPEG, in bytes. */
  lastFrameBytes: number | null;
  lastCapture: number | null;
  lastErrorCode: string | null;
  /** Raw browser error (name: message) to help diagnose Bluetooth problems. */
  lastErrorDetail: string | null;
  frameCount: number;
}

// ------ Settings ------
export type CameraSource = 'glasses' | 'phone';

export interface AppSettings {
  esp32: ESP32Config;
  camera: {
    /** Where images come from: the Bluetooth glasses or the phone's own camera. */
    source: CameraSource;
    /** Which phone camera to use. */
    facing: 'environment' | 'user';
  };
  speech: {
    language: SpeechLanguage;
    rate: number; // 0.5-2
    volume: number; // 0-1
    repeatInterval: number; // ms
  };
  image: {
    maxWidth: number;
    maxHeight: number;
    quality: number; // 0-1
    format: 'jpeg' | 'webp';
    maxSizeBytes: number;
  };
  ai: {
    /** Mode used by the continuous "live guidance" loop. */
    mode: AIMode;
  };
  monitoring: {
    intervalMs: number;
    suppressDuplicates: boolean;
    duplicateThresholdMs: number;
  };
  interface: {
    language: SpeechLanguage;
    highContrast: boolean;
    largeText: boolean;
  };
  security: {
    /** Optional shared passcode (NOT the AI key). Sent as x-access-code. */
    accessCode: string;
  };
  dev: {
    mockMode: boolean;
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  esp32: {
    deviceName: 'SmartGlass',
    transferTimeout: 15000,
    retryAttempts: 2,
    retryDelay: 600,
  },
  camera: { source: 'glasses', facing: 'environment' },
  speech: { language: 'ar', rate: 1.0, volume: 1.0, repeatInterval: 10000 },
  image: { maxWidth: 800, maxHeight: 600, quality: 0.8, format: 'jpeg', maxSizeBytes: 900_000 },
  ai: { mode: 'obstacle' },
  monitoring: { intervalMs: 3000, suppressDuplicates: true, duplicateThresholdMs: 15000 },
  interface: { language: 'ar', highContrast: false, largeText: false },
  security: { accessCode: '' },
  dev: { mockMode: false },
};

// ------ Assistant ------
export type AssistantStatus = 'idle' | 'capturing' | 'analyzing' | 'error';
