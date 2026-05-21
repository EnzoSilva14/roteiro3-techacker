/**
 * injected.js — executes in the PAGE'S JavaScript world (not the extension world).
 * Hooks fingerprinting APIs and posts events back to content.js via window.postMessage.
 */
(function () {
  'use strict';

  function notify(method, detail) {
    window.postMessage(
      { source: 'PRIVACY_GUARD_INJECTED', method, detail: detail || {} },
      window.location.origin || '*'
    );
  }

  // ── Canvas fingerprinting ────────────────────────────────────────────────────

  const _toDataURL = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function () {
    notify('canvas.toDataURL', { width: this.width, height: this.height, type: arguments[0] || 'image/png' });
    return _toDataURL.apply(this, arguments);
  };

  if (HTMLCanvasElement.prototype.toBlob) {
    const _toBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function () {
      notify('canvas.toBlob', { width: this.width, height: this.height });
      return _toBlob.apply(this, arguments);
    };
  }

  const _getImageData = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function () {
    notify('canvas.getImageData', { x: arguments[0], y: arguments[1], w: arguments[2], h: arguments[3] });
    return _getImageData.apply(this, arguments);
  };

  // ── WebGL fingerprinting ─────────────────────────────────────────────────────

  // UNMASKED_VENDOR_WEBGL / UNMASKED_RENDERER_WEBGL constants
  const UNMASKED_VENDOR   = 0x9245;
  const UNMASKED_RENDERER = 0x9246;

  function hookWebGLProto(proto) {
    if (!proto) return;

    const _getParam = proto.getParameter;
    proto.getParameter = function (param) {
      if (param === UNMASKED_VENDOR || param === UNMASKED_RENDERER) {
        notify('webgl.getParameter.rendererInfo', { param: '0x' + param.toString(16) });
      }
      return _getParam.apply(this, arguments);
    };

    const _getExt = proto.getExtension;
    proto.getExtension = function (name) {
      if (name === 'WEBGL_debug_renderer_info') {
        notify('webgl.WEBGL_debug_renderer_info', { name });
      }
      return _getExt.apply(this, arguments);
    };

    const _getSupportedExt = proto.getSupportedExtensions;
    proto.getSupportedExtensions = function () {
      notify('webgl.getSupportedExtensions', {});
      return _getSupportedExt.apply(this, arguments);
    };
  }

  if (window.WebGLRenderingContext)  hookWebGLProto(WebGLRenderingContext.prototype);
  if (window.WebGL2RenderingContext) hookWebGLProto(WebGL2RenderingContext.prototype);

  // Hook getContext so we know when a WebGL context is created
  const _getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type) {
    const ctx = _getContext.apply(this, arguments);
    if (ctx && (type === 'webgl' || type === 'experimental-webgl' || type === 'webgl2')) {
      notify('webgl.contextCreated', { type });
    }
    return ctx;
  };

  // ── AudioContext fingerprinting ──────────────────────────────────────────────

  function hookAudioProto(proto, label) {
    if (!proto) return;

    const _createOsc = proto.createOscillator;
    if (_createOsc) {
      proto.createOscillator = function () {
        notify('audio.createOscillator', { context: label, sampleRate: this.sampleRate });
        return _createOsc.apply(this, arguments);
      };
    }

    const _createDC = proto.createDynamicsCompressor;
    if (_createDC) {
      proto.createDynamicsCompressor = function () {
        notify('audio.createDynamicsCompressor', { context: label, sampleRate: this.sampleRate });
        return _createDC.apply(this, arguments);
      };
    }

    const _createAnalyser = proto.createAnalyser;
    if (_createAnalyser) {
      proto.createAnalyser = function () {
        notify('audio.createAnalyser', { context: label, sampleRate: this.sampleRate });
        return _createAnalyser.apply(this, arguments);
      };
    }
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (AudioCtx) hookAudioProto(AudioCtx.prototype, 'AudioContext');
  if (window.OfflineAudioContext) hookAudioProto(OfflineAudioContext.prototype, 'OfflineAudioContext');

})();
