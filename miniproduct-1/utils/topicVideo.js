const { APP_ICON, DOWNLOAD_QR, getImageInfo } = require('./topicPoster.js')
const { WIDTH, HEIGHT, SCALE, PHOTO, DOTS, drawSlide, drawProgress } = require('./topicVideoSlides.js')

const FPS = 30
const FRAME_TRANSITION = 0.35 * FPS
const EXPORT_TIMEOUT = 120000
const CANCELLED = '视频生成已取消'
const FAILED = '视频生成失败，请重试'
const LOAD_FAILED = '图片加载失败，请重试'
const TIMED_OUT = '视频生成超时，请重试'

const VERTEX = `
attribute vec2 a_point;
uniform vec4 u_rect;
uniform vec2 u_size;
varying mediump vec2 v_point;
varying mediump vec2 v_uv;
void main() {
  v_point = u_rect.xy + a_point * u_rect.zw;
  v_uv = a_point;
  gl_Position = vec4(v_point / u_size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}
`

const FRAGMENT = `
precision mediump float;
uniform sampler2D u_texture;
uniform vec4 u_clip;
uniform float u_radius;
uniform vec2 u_blur;
uniform float u_alpha;
uniform bool u_flip;
varying mediump vec2 v_point;
varying mediump vec2 v_uv;
void main() {
  float opacity = u_alpha;
  if (u_radius > 0.0) {
    vec2 nearest = clamp(v_point, u_clip.xy + u_radius, u_clip.zw - u_radius);
    opacity *= 1.0 - smoothstep(u_radius - 0.75, u_radius + 0.75, distance(v_point, nearest));
    if (opacity <= 0.0) discard;
  }
  vec2 uv = vec2(v_uv.x, u_flip ? 1.0 - v_uv.y : v_uv.y);
  vec4 color = texture2D(u_texture, uv);
  if (u_blur.x > 0.0) {
    color *= 4.0;
    color += 2.0 * texture2D(u_texture, uv + vec2(u_blur.x, 0.0));
    color += 2.0 * texture2D(u_texture, uv - vec2(u_blur.x, 0.0));
    color += 2.0 * texture2D(u_texture, uv + vec2(0.0, u_blur.y));
    color += 2.0 * texture2D(u_texture, uv - vec2(0.0, u_blur.y));
    color += texture2D(u_texture, uv + u_blur);
    color += texture2D(u_texture, uv - u_blur);
    color += texture2D(u_texture, uv + vec2(u_blur.x, -u_blur.y));
    color += texture2D(u_texture, uv + vec2(-u_blur.x, u_blur.y));
    color = mix(color / 16.0, vec4(1.0), 0.18);
  }
  gl_FragColor = vec4(color.rgb, color.a * opacity);
}
`

function supported() {
  if (typeof wx.createMediaRecorder !== 'function' || typeof wx.createOffscreenCanvas !== 'function') return false
  const info = typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo() : wx.getSystemInfoSync()
  const [major, minor, patch] = String(info.SDKVersion || '').split('.').map(Number)
  return major > 2 || (major === 2 && (minor > 16 || (minor === 16 && patch >= 1)))
}

function loadImage(canvas, path) {
  return new Promise((resolve, reject) => {
    const image = canvas.createImage()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(LOAD_FAILED))
    image.src = path
  })
}

function photoSource(url, baseURL) {
  return url.startsWith(baseURL) && !url.includes('?')
    ? url + '?imageView2/2/w/1280/h/1280'
    : url
}

async function loadPhotos(urls, baseURL, checkActive) {
  const paths = []
  try {
    for (let index = 0; index < urls.length; index += 4) {
      checkActive()
      const batch = await Promise.all(urls.slice(index, index + 4).map(url => getImageInfo(photoSource(url, baseURL))))
      for (const info of batch) {
        if (!info.path || !(info.width > 0 && info.height > 0)) throw new Error(LOAD_FAILED)
        paths.push(info.path)
      }
    }
  } catch (error) {
    checkActive()
    throw new Error(LOAD_FAILED)
  }
  return paths
}

function createProgram(gl) {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader)
      gl.deleteShader(shader)
      gl.deleteProgram(program)
      throw new Error(log)
    }
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program)
    gl.deleteProgram(program)
    throw new Error(log)
  }
  return program
}

function photoRect(width, height, cover, zoom = 1) {
  const horizontal = PHOTO.width / width
  const vertical = PHOTO.height / height
  const scale = (cover ? Math.max(horizontal, vertical) : Math.min(horizontal, vertical)) * zoom
  const w = width * scale
  const h = height * scale
  return { x: PHOTO.x + (PHOTO.width - w) / 2, y: PHOTO.y + (PHOTO.height - h) / 2, width: w, height: h }
}

function createRenderer(gl) {
  const program = createProgram(gl)
  const vertices = gl.createBuffer()
  const textures = {}
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
  const point = gl.getAttribLocation(program, 'a_point')
  gl.enableVertexAttribArray(point)
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0)
  const uniform = name => gl.getUniformLocation(program, 'u_' + name)
  const rectLocation = uniform('rect')
  const radiusLocation = uniform('radius')
  const blurLocation = uniform('blur')
  const alphaLocation = uniform('alpha')
  const flipLocation = uniform('flip')
  gl.uniform2f(uniform('size'), WIDTH, HEIGHT)
  gl.uniform4f(uniform('clip'), PHOTO.x * SCALE, PHOTO.y * SCALE,
    (PHOTO.x + PHOTO.width) * SCALE, (PHOTO.y + PHOTO.height) * SCALE)
  gl.uniform1i(uniform('texture'), 0)
  gl.activeTexture(gl.TEXTURE0)
  gl.viewport(0, 0, WIDTH, HEIGHT)
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  // The default drawing buffer can be copied before handing each final slide frame to the recorder.
  const screen = { x: 0, y: 0, width: WIDTH / SCALE, height: HEIGHT / SCALE }

  function bind(name) {
    if (!textures[name]) {
      textures[name] = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, textures[name])
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    } else {
      gl.bindTexture(gl.TEXTURE_2D, textures[name])
    }
  }

  function upload(name, pixels) {
    bind(name)
    const bytes = new Uint8Array(pixels.data.buffer, pixels.data.byteOffset, pixels.data.byteLength)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, pixels.width, pixels.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
  }

  function draw(name, rect = screen, { clipped = false, blur = 0, alpha = 1, flip = false } = {}) {
    bind(name)
    gl.uniform4f(rectLocation, rect.x * SCALE, rect.y * SCALE, rect.width * SCALE, rect.height * SCALE)
    gl.uniform1f(radiusLocation, clipped ? PHOTO.radius * SCALE : 0)
    gl.uniform2f(blurLocation, blur / rect.width, blur / rect.height)
    gl.uniform1f(alphaLocation, alpha)
    gl.uniform1i(flipLocation, flip ? 1 : 0)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  return {
    upload,
    frame(photo, showDots, zoom, fade, remember) {
      draw('slide')
      if (photo) {
        draw('photo', photo.background, { clipped: true, blur: 12 })
        draw('photo', photoRect(photo.width, photo.height, false, zoom), { clipped: true })
        if (showDots) draw('dots', DOTS)
      }
      if (fade > 0) draw('previous', screen, { alpha: fade, flip: true })
      if (remember) {
        bind('previous')
        gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, WIDTH, HEIGHT, 0)
      }
      gl.flush()
    },
    destroy() {
      Object.keys(textures).forEach(name => gl.deleteTexture(textures[name]))
      gl.deleteBuffer(vertices)
      gl.deleteProgram(program)
    }
  }
}

function uploadPhoto(canvas, renderer, image) {
  const scale = Math.min(1, HEIGHT / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0, width, height)
  renderer.upload('photo', ctx.getImageData(0, 0, width, height))
  return { width, height, background: photoRect(width, height, true, 1.06) }
}

function discardVideo(path) {
  if (!path) return
  wx.getFileSystemManager().unlink({ filePath: path, fail() {} })
}

function exportVideo(topic, workflow, urls, baseURL, onProgress) {
  let recorder
  let renderer
  let stopped = false
  let timeout
  let interrupt
  const interrupted = new Promise((resolve, reject) => { interrupt = reject })

  function checkActive() {
    if (stopped) throw new Error(CANCELLED)
  }

  async function run() {
    const paths = await loadPhotos(urls, baseURL, checkActive)
    checkActive()
    const canvas = wx.createOffscreenCanvas({ type: '2d', width: WIDTH, height: HEIGHT })
    const scratch = wx.createOffscreenCanvas({ type: '2d', width: 1, height: 1 })
    const [icon, qr] = await Promise.all([loadImage(canvas, APP_ICON), loadImage(canvas, DOWNLOAD_QR)])
    checkActive()
    const glCanvas = wx.createOffscreenCanvas({ type: 'webgl', width: WIDTH, height: HEIGHT })
    const gl = glCanvas.getContext('webgl', { preserveDrawingBuffer: true })
    if (!gl) throw new Error(FAILED)
    renderer = createRenderer(gl)
    recorder = wx.createMediaRecorder(glCanvas, {
      width: WIDTH,
      height: HEIGHT,
      fps: FPS,
      duration: EXPORT_TIMEOUT / 1000 + 5,
      videoBitsPerSecond: 2800
    })
    await recorder.start()
    checkActive()
    const ctx = canvas.getContext('2d')
    const hasId = topic.topic_id > 0
    const slides = paths.map(path => ({ kind: 'photo', path, seconds: 3 }))
    slides.push({ kind: 'intro', seconds: 5 })
    if (hasId) slides.push({ kind: 'search', seconds: 2 })
    slides.push({ kind: 'download', seconds: hasId ? 3 : 5 })
    const total = slides.reduce((frames, slide) => frames + slide.seconds * FPS, 0)
    let done = 0
    onProgress(0)
    for (let index = 0; index < slides.length; index++) {
      const slide = slides[index]
      let photo
      const showDots = slide.kind === 'photo' && paths.length > 1
      if (slide.kind === 'photo') {
        const image = await loadImage(scratch, slide.path)
        checkActive()
        if (!image.width || !image.height) throw new Error(LOAD_FAILED)
        photo = uploadPhoto(scratch, renderer, image)
      }
      renderer.upload('slide', drawSlide(ctx, slide.kind, topic, workflow, icon, qr))
      if (showDots) renderer.upload('dots', drawProgress(ctx, index, paths.length))
      const frames = slide.seconds * FPS
      for (let frame = 0; frame < frames; frame++) {
        const zoom = (1 + 0.04 * frame / (frames - 1)) / 1.04
        const fade = index > 0 ? Math.max(0, 1 - frame / FRAME_TRANSITION) : 0
        const remember = frame === frames - 1 && index < slides.length - 1
        await recorder.requestFrame(() => {
          if (!stopped) renderer.frame(photo, showDots, zoom, fade, remember)
        })
        checkActive()
        done++
        if (done % FPS === 0) onProgress(Math.min(99, Math.floor(done * 100 / total)))
      }
    }
    const result = await recorder.stop()
    if (stopped && result) discardVideo(result.tempFilePath)
    checkActive()
    if (!result || !result.tempFilePath) throw new Error(FAILED)
    return result.tempFilePath
  }

  timeout = setTimeout(() => interrupt(new Error(TIMED_OUT)), EXPORT_TIMEOUT)
  const result = Promise.race([run(), interrupted]).finally(() => {
    stopped = true
    clearTimeout(timeout)
    if (recorder) Promise.resolve().then(() => recorder.destroy()).catch(() => {})
    if (renderer) renderer.destroy()
  })
  return { result, cancel: () => interrupt(new Error(CANCELLED)) }
}

module.exports = { supported, exportVideo, discardVideo, LOAD_FAILED, FAILED, TIMED_OUT }
