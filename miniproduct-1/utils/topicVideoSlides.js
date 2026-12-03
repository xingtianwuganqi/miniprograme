const { ColorsUntil: colors } = require('../config/colors.js')
const { wrapText, roundedRect, getStatus } = require('./topicPoster.js')

const WIDTH = 720
const HEIGHT = 1280
const SCALE = WIDTH / 390
const BRAND_Y = HEIGHT / SCALE - 112
const PHOTO = { x: 20, y: 20, width: 350, height: BRAND_Y - 40, radius: 12 }
const DOTS = { x: 110, y: Math.floor(PHOTO.y + PHOTO.height - 29), width: 170, height: 23 }

function label(ctx, value, x, y, size, color, align = 'left', weight = 'normal') {
  ctx.font = `${weight} ${size}px sans-serif`
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'top'
  ctx.fillText(value, x, y)
}

function pill(ctx, x, y, width, height, radius, color) {
  roundedRect(ctx, x, y, width, height, radius)
  ctx.fillStyle = color
  ctx.fill()
}

function drawBrand(ctx, icon) {
  ctx.fillStyle = colors.tableBack
  ctx.fillRect(20, BRAND_Y, 350, 0.5)
  ctx.save()
  roundedRect(ctx, 20, BRAND_Y + 24, 56, 56, 12)
  ctx.clip()
  ctx.drawImage(icon, 20, BRAND_Y + 24, 56, 56)
  ctx.restore()
  label(ctx, '帮宠物找个家', 90, BRAND_Y + 27, 22, colors.title, 'left', 'bold')
  label(ctx, '真命天喵 App', 90, BRAND_Y + 61, 13, colors.timeColor)
}

function drawCard(ctx, color) {
  pill(ctx, PHOTO.x, PHOTO.y, PHOTO.width, PHOTO.height, 20, color)
  ctx.strokeStyle = '#eddeca'
  ctx.lineWidth = 1
  ctx.stroke()
}

function layoutTags(ctx, tags, maxRows) {
  const pills = []
  let x = 0
  let row = 0
  let truncated = false
  ctx.font = '12px sans-serif'
  for (const tag of tags) {
    const preview = wrapText(ctx, tag, 282, 1)
    const text = preview.lines[0]
    const width = Math.min(302, Math.ceil(ctx.measureText(text).width) + 20)
    if (x && x + width > 302) {
      x = 0
      row++
    }
    if (row >= maxRows) return { pills, height: maxRows * 34 + 10, truncated: true }
    pills.push({ text, x, y: row * 34, width })
    x += width + 8
    truncated = truncated || preview.truncated
  }
  return { pills, height: pills.length ? (row + 1) * 34 + 10 : 0, truncated }
}

function drawIntroduction(ctx, topic, workflow) {
  drawCard(ctx, '#fffaf0')
  const status = getStatus(workflow, topic.is_complete == true)
  const tagNames = (topic.tagInfos || []).map(tag => tag && tag.tag_name)
    .filter(tag => typeof tag === 'string' && tag.trim())
  ctx.font = '16px sans-serif'
  const content = typeof topic.content === 'string' && topic.content.trim()
    ? topic.content : '更多宠物信息，请在 App 内查看。'
  const body = wrapText(ctx, content, 302, 8)
  ctx.font = '13px sans-serif'
  const address = typeof topic.address_info === 'string' ? topic.address_info.trim() : ''
  const location = wrapText(ctx, address ? '地点  ' + address : '', 302, 1).lines[0]
  const tags = layoutTags(ctx, tagNames, location ? 2 : 3)
  const guide = body.truncated || tags.truncated
  const totalHeight = (status ? 42 : 0) + tags.height + body.lines.length * 25 + (location ? 34 : 0) + (guide ? 40 : 0)
  const left = 44
  let y = PHOTO.y + (PHOTO.height - totalHeight) / 2

  if (status) {
    ctx.font = 'bold 12px sans-serif'
    const active = workflow === 'open'
    pill(ctx, left, y, ctx.measureText(status).width + 22, 28, 14, active ? '#e1f2e4' : colors.tableBack)
    label(ctx, status, left + 11, y + 6, 12, active ? '#337a4a' : colors.content, 'left', 'bold')
    y += 42
  }
  tags.pills.forEach(tag => {
    pill(ctx, left + tag.x, y + tag.y, tag.width, 26, 8, '#fff')
    ctx.strokeStyle = '#eddeca'
    ctx.lineWidth = 0.5
    ctx.stroke()
    label(ctx, tag.text, left + tag.x + 10, y + tag.y + 5, 12, '#786142')
  })
  y += tags.height
  body.lines.forEach((line, index) => label(ctx, line, left, y + index * 25, 16, colors.content))
  y += body.lines.length * 25
  if (location) {
    label(ctx, location, left, y + 14, 13, colors.note)
    y += 34
  }
  if (guide) label(ctx, '下载 App 查看完整介绍', 195, y + 16, 13, '#ba641e', 'center')
}

function drawEndCard(ctx, kind, topicId, qr) {
  drawCard(ctx, '#fffdf7')
  const centered = (value, y, size, color = colors.title, weight = 'normal') =>
    label(ctx, value, 195, y, size, color, 'center', weight)
  if (kind === 'search') {
    centered('想了解它？', 139, 26, colors.title, 'bold')
    centered('打开真命天喵 App，搜索', 204, 18)
    centered(String(topicId), 250, Math.min(64, 480 / String(topicId).length), colors.system, 'bold')
    centered('查看详情与最新送养状态', 344, 15, colors.timeColor)
    return
  }
  const hasId = topicId > 0
  const offset = hasId ? 0 : 60
  centered('扫码下载真命天喵 App', 100 + offset, 22, colors.title, 'bold')
  centered('最新状态以 App 内为准', 137 + offset, 13, colors.timeColor)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(qr, 99, 186 + offset, 192, 192)
  ctx.imageSmoothingEnabled = true
  if (hasId) {
    centered('打开真命天喵 App，搜索', 400, 15, colors.content)
    centered(`「${topicId}」`, 432, Math.min(38, 450 / String(topicId).length), colors.system, 'bold')
    centered('查看详情', 486, 13, colors.timeColor)
  }
}

function drawSlide(ctx, kind, topic, workflow, icon, qr) {
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 390, HEIGHT / SCALE)
  if (kind === 'intro') drawIntroduction(ctx, topic, workflow)
  if (kind === 'search' || kind === 'download') drawEndCard(ctx, kind, topic.topic_id, qr)
  drawBrand(ctx, icon)
  return ctx.getImageData(0, 0, WIDTH, HEIGHT)
}

function drawProgress(ctx, index, count) {
  const width = Math.ceil(DOTS.width * SCALE)
  const height = Math.ceil(DOTS.height * SCALE)
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  ctx.clearRect(0, 0, DOTS.width + 1, DOTS.height + 1)
  const visible = Math.min(count, 7)
  const start = Math.min(Math.max(0, index - Math.floor(visible / 2)), count - visible)
  const indicatorsWidth = visible * 12
  let x = (DOTS.width - indicatorsWidth) / 2
  pill(ctx, x - 9, 1, indicatorsWidth + 18, 20, 10, 'rgba(0,0,0,0.24)')
  for (let item = start; item < start + visible; item++) {
    const active = item === index
    const indicatorWidth = active ? 12 : 5
    pill(ctx, x, 8.5, indicatorWidth, 5, 2.5, active ? '#fff' : 'rgba(255,255,255,0.5)')
    x += indicatorWidth + 7
  }
  return ctx.getImageData(0, 0, width, height)
}

module.exports = { WIDTH, HEIGHT, SCALE, PHOTO, DOTS, drawSlide, drawProgress }
