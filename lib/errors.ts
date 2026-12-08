export type ErrorCode =
  | 'CAMERA_UNREACHABLE'
  | 'CAMERA_TIMEOUT'
  | 'CAMERA_BAD_RESPONSE'
  | 'PERMISSION_DENIED'
  | 'BLUETOOTH_UNSUPPORTED'
  | 'BLUETOOTH_OFF'
  | 'PHONE_CAMERA_DENIED'
  | 'PHONE_CAMERA_NOT_FOUND'
  | 'PHONE_CAMERA_UNSUPPORTED'
  | 'PHONE_CAMERA_FAILED'
  | 'CANCELLED'
  | 'ABORTED'
  | 'OFFLINE'
  | 'NETWORK'
  | 'AI_NOT_CONFIGURED'
  | 'UNAUTHORIZED'
  | 'RATE_LIMIT_EXCEEDED'
  | 'TIMEOUT'
  | 'AI_ERROR'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNKNOWN';

const KNOWN: ErrorCode[] = [
  'CAMERA_UNREACHABLE', 'CAMERA_TIMEOUT', 'CAMERA_BAD_RESPONSE', 'PERMISSION_DENIED', 'BLUETOOTH_UNSUPPORTED', 'BLUETOOTH_OFF', 'PHONE_CAMERA_DENIED', 'PHONE_CAMERA_NOT_FOUND', 'PHONE_CAMERA_UNSUPPORTED', 'PHONE_CAMERA_FAILED', 'CANCELLED', 'ABORTED',
  'OFFLINE', 'NETWORK', 'AI_NOT_CONFIGURED', 'UNAUTHORIZED', 'RATE_LIMIT_EXCEEDED', 'TIMEOUT',
  'AI_ERROR', 'PAYLOAD_TOO_LARGE', 'UNKNOWN',
];

export class AppError extends Error {
  code: ErrorCode;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = 'AppError';
    this.code = (KNOWN as string[]).includes(code) ? (code as ErrorCode) : 'UNKNOWN';
  }
}

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof Error && e.name === 'AbortError') return new AppError('ABORTED');
  return new AppError('UNKNOWN', e instanceof Error ? e.message : String(e));
}
