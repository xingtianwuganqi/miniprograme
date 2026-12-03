const { ColorsUntil: colors } = require('../config/colors.js')

const CANVAS_ID = 'topic-share-poster'
const WIDTH = 390
const MARGIN = 20
const CONTENT_WIDTH = WIDTH - MARGIN * 2
const APP_ICON = '/icons/topic_poster_app_icon.png'
const DOWNLOAD_QR = '/icons/topic_poster_download_qr.png'

function imageURL(path, baseURL) {
  if (typeof path !== 'string' || !path.trim()) return ''
  const value = path.trim()
  if (/^https?:\/\//i.test(value)) return value
  if (value.startsWith('//')) return 'https:' + value
  return baseURL + value.replace(/^\/+/, '')
}

function getImageInfo(src) {
  return new Promise((resolve, reject) => wx.getImageInfo({ src, success: resolve, fail: reject }))
}

function wrapText(ctx, text, width, maxLines) {
  const source = text.trim().replace(/\r\n?/g, '\n')
  if (!source) return { lines: [], truncated: false }

  const segments = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(source)
    : Array.from(source, segment => ({ segment }))
  const lines = []
  let line = []
  for (const { segment } of segments) {
    if (segment !== '\n' && (!line.length || ctx.measureText(line.join('') + segment).width <= width)) {
      line.push(segment)
      continue
    }
    if (lines.length === maxLines - 1) {
      while (line.length && ctx.measureText(line.join('').replace(/\s+$/, '') + '…').width > width) line.pop()
      lines.push(line.join('').replace(/\s+$/, '') + '…')
      return { lines, truncated: true }
    }
    lines.push(line.join('').replace(/\s+$/, ''))
    line = segment.trim() ? [segment] : []
  }
  lines.push(line.join(''))
  return { lines, truncated: false }
}

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function roundedImage(ctx, path, x, y, width, height) {
  ctx.save()
  roundedRect(ctx, x, y, width, height, 12)
  ctx.clip()
  ctx.drawImage(path, x, y, width, height)
  ctx.restore()
}

function write(ctx, text, x, y, size, color, align = 'left') {
  ctx.setTextBaseline('top')
  ctx.setTextAlign(align)
  ctx.setFontSize(size)
  ctx.setFillStyle(color)
  ctx.fillText(text, x, y)
}

function getStatus(workflow, complete) {
  if (workflow === 'open') return '送养中'
  if (workflow === 'adopted') return '送养已结束 · 已完成送养'
  if (workflow === 'closed') return '送养已结束 · 已关闭送养'
  return complete ? '送养已结束' : ''
}

function drawPoster(ctx, topic, workflow, photo) {
  const tags = (topic.tagInfos || []).map(tag => tag && tag.tag_name).filter(Boolean).join(' · ')
  const description = [tags, topic.content].filter(text => typeof text === 'string' && text.trim()).join('\n\n')
  const status = getStatus(workflow, topic.is_complete == true)

  ctx.setFontSize(16)
  const preview = wrapText(ctx, description, CONTENT_WIDTH, 8)
  ctx.setFontSize(13)
  const address = wrapText(ctx, typeof topic.address_info === 'string' ? topic.address_info : '', CONTENT_WIDTH - 22, 3)
  const textY = status ? 156 : 112
  const hintY = textY + preview.lines.length * 24
  const addressY = hintY + (preview.truncated ? 28 : 0) + (preview.lines.length ? 14 : 0)
  const imageY = addressY + address.lines.length * 20 + 20
  const imageHeight = Math.max(1, Math.min(900, CONTENT_WIDTH * photo.height / photo.width))
  const imageWidth = Math.max(1, Math.min(CONTENT_WIDTH, imageHeight * photo.width / photo.height))
  const topicId = Number(topic.topic_id)
  const instructionY = imageY + imageHeight + 24
  const footerY = instructionY + (topicId > 0 ? 48 : 0)
  const height = Math.ceil(footerY + 218)

  ctx.setFillStyle('#ffffff')
  ctx.fillRect(0, 0, WIDTH, height)
  roundedImage(ctx, APP_ICON, MARGIN, 24, 56, 56)
  write(ctx, '帮宠物找个家', 90, 27, 22, colors.title)
  write(ctx, '真命天喵 App', 90, 61, 13, colors.timeColor)
  if (status) {
    ctx.setFontSize(13)
    roundedRect(ctx, MARGIN, 104, Math.ceil(ctx.measureText(status).width) + 24, 30, 8)
    ctx.setFillStyle(workflow === 'open' ? '#e8f7eb' : colors.tableBack)
    ctx.fill()
    write(ctx, status, MARGIN + 12, 111, 13, workflow === 'open' ? '#2e7a40' : colors.content)
  }
  preview.lines.forEach((line, index) => write(ctx, line, MARGIN, textY + index * 24, 16, colors.content))
  if (preview.truncated) write(ctx, '完整介绍请在 App 中查看', MARGIN, hintY + 4, 13, colors.timeColor)
  if (address.lines.length) {
    write(ctx, '地点', MARGIN, addressY, 10, colors.timeColor)
    address.lines.forEach((line, index) => write(ctx, line, MARGIN + 22, addressY + index * 20, 13, colors.timeColor))
  }
  roundedImage(ctx, photo.path, (WIDTH - imageWidth) / 2, imageY, imageWidth, imageHeight)

  if (topicId > 0) {
    const prefix = '打开真命天喵 App，搜索「'
    const suffix = '」查看详情'
    ctx.setFontSize(16)
    const prefixWidth = ctx.measureText(prefix).width
    const suffixWidth = ctx.measureText(suffix).width
    ctx.setFontSize(20)
    const numberWidth = ctx.measureText(String(topicId)).width
    const startX = (WIDTH - prefixWidth - numberWidth - suffixWidth) / 2
    write(ctx, prefix, startX, instructionY + 2, 16, colors.content)
    write(ctx, String(topicId), startX + prefixWidth, instructionY, 20, colors.system)
    write(ctx, suffix, startX + prefixWidth + numberWidth, instructionY + 2, 16, colors.content)
  }
  ctx.setFillStyle(colors.tableBack)
  ctx.fillRect(MARGIN, footerY, CONTENT_WIDTH, 1)
  write(ctx, '扫码下载真命天喵 App', WIDTH / 2, footerY + 20, 14, colors.timeColor, 'center')
  write(ctx, '最新状态以 App 内为准', WIDTH / 2, footerY + 44, 12, colors.desc, 'center')
  ctx.drawImage(DOWNLOAD_QR, (WIDTH - 120) / 2, footerY + 74, 120, 120)
  return height
}

async function exportPoster(page, topic, workflow, source, task) {
  const photo = await getImageInfo(source)
  if (!photo.path || !(photo.width > 0 && photo.height > 0)) throw new Error('Invalid poster photo')
  if (page.posterExport !== task) return

  const ctx = wx.createCanvasContext(CANVAS_ID, page)
  const height = drawPoster(ctx, topic, workflow, photo)
  await new Promise(resolve => page.setData({ posterCanvasHeight: height }, resolve))
  if (page.posterExport !== task) return

  await new Promise(resolve => ctx.draw(false, resolve))
  if (page.posterExport !== task) return

  return new Promise((resolve, reject) => wx.canvasToTempFilePath({
    canvasId: CANVAS_ID,
    width: WIDTH,
    height,
    destWidth: WIDTH * 2,
    destHeight: height * 2,
    fileType: 'png',
    success: res => resolve(res.tempFilePath),
    fail: reject
  }, page))
}

module.exports = { APP_ICON, DOWNLOAD_QR, imageURL, getImageInfo, wrapText, roundedRect, getStatus, exportPoster }
