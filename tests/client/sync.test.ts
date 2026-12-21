import { describe, expect, it } from 'vitest';
import { deviceName } from '../../client/src/lib/sync';

describe('deviceName', () => {
  it('erkennt iPad auch im Desktop-Modus von Safari', () => {
    expect(deviceName('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', 5)).toBe('iPad');
    expect(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', 5)).toBe('iPad');
    expect(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', 0)).toBe('Mac');
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', 0)).toBe('Windows-PC');
  });
});
