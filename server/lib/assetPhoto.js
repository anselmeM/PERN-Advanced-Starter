const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const photoPattern = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

function detectMime(buffer) {
  if (
    buffer.length >= 3
    && buffer[0] === 0xff
    && buffer[1] === 0xd8
    && buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  if (
    buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }

  if (
    buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

function parsePhoto(photo) {
  if (!photo) {
    return null;
  }

  const match = photo.match(photoPattern);
  if (!match) {
    const error = new Error('Photo must be a JPEG, PNG, or WebP data URL.');
    error.status = 422;
    throw error;
  }

  const data = Buffer.from(match[2], 'base64');
  if (data.length === 0 || data.length > MAX_PHOTO_BYTES) {
    const error = new Error('Photo must be smaller than 5 MB.');
    error.status = 422;
    throw error;
  }

  const detectedMime = detectMime(data);
  if (detectedMime !== match[1]) {
    const error = new Error('Photo contents do not match the declared file type.');
    error.status = 422;
    throw error;
  }

  return {
    data,
    mime: detectedMime,
    size: data.length
  };
}

function redactSensitiveText(value) {
  if (!value) {
    return value;
  }

  return String(value)
    .replace(
      /\b(password|passcode|admin(?:istrator)?\s*password|admin(?:\s*key)?|pwd)\s*[:=]\s*[^;\s]+/gi,
      '$1=[redacted]'
    )
    .replace(/([;Pp]:)[^;]+/g, '$1[redacted]');
}

module.exports = {
  parsePhoto,
  redactSensitiveText
};
