import { describe, expect, it } from 'vitest';
import { bundleErrorText } from './applications';
import { ApiError } from './client';

describe('bundleErrorText', () => {
  it('says what a refused bundle upload means', () => {
    expect(bundleErrorText(new ApiError('error.bundle.tooLarge', 'ERROR', 200))).toBe(
      'Los APK del paquete superan los 4 GB al descomprimirse.',
    );
  });

  it('passes other messages through', () => {
    expect(bundleErrorText(new Error('Network error'))).toBe('Network error');
  });
});
