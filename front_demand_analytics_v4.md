# 微信小程序 V4：埋点规则与接入清单

修订日期：2026-11-27。代码根目录：`miniproduct-1/`。

完整协议见同目录 [API_analytics_v4.md](API_analytics_v4.md)，本次复制自后端 rest_framework 仓库的当前版本。所有事件由客户端主动上报，后端不在登录、发布流程中自动记录事件。

**当前状态：已发现现有采集工具及部分页面接入，本次只复制和补充规则文档，不修改小程序代码，也不代表已完成开发者工具、真机或后端 Admin 联调。** 当前工具中的发布事件和对应页面编码已被注释，不能视为已实现。后端最新清理策略是全站约10,000条原始事件，历史可能提前消失，不能保证完整90天趋势。

## 1. 启动与身份

- 启动即默认开启采集，不新增埋点同意弹窗，不以登录、头像昵称、手机号、定位授权为前置条件；尚未登录时匿名上报。
- `anonymous_id` 首次运行生成随机 UUID，保存到小程序本地缓存，登录、退出不更换。它代表本地使用实例，不是 openid、unionid 或自然人；清缓存、卸载或设备变化可能改变。
- `session_id` 使用随机 UUID，连续闲置30分钟后下次操作更换；后台达到30分钟恢复时先换会话再记 app_open。短暂前后台切换沿用会话，不重复记录 app_open。
- 冷启动进入前台记一次 app_open。App.onLaunch 负责初始化，App.onShow 负责前台事件，不能两处各记一次；App.onHide 尽力记 app_quit，不保证后台或进程终止时送达。
- 匿名到登录成功沿用会话，退出或更换账号结束旧会话。sequence 从1递增，和会话持久保存。业务响应、自动刷新和上报完成不应当作用户交互来延长会话。
- 事件创建时固定 UUID、会话、时间及当时账号/Token，不在稍后发送时读取新账号凭证。恢复本地已保存账号、wx.login 返回 code、获取微信资料均不代表本系统登录成功。
- 内部 setEnabled 控制继续保留；关闭时停止新事件，重新开启不补报关闭期间行为。默认采集要求不等于新增跨小程序跟踪或设备指纹。

## 2. 网络与平台

`POST /api/v4/analytics/events/`，使用 `config/api.js` 的 baseUrl，每个事件单独发送 JSON 对象，不使用 events 数组或表单编码。当前实际请求位于 `utils/analytics.js`，直接调用 wx.request，超时5秒，失败静默，不重试、不缓存离线队列。

埋点不要通过 `config/network.js` 的业务封装；该封装处理401时会清除登录态、跳转和弹 Toast，埋点不得触发这些副作用。采集也不能阻塞导航、登录、发布和权限处理。上线需在微信小程序配置当前环境 API 的 request 合法域名，并分别验证开发与正式环境。

**当前平台填 `other`。** 后端只接受 ios / android / other / unknown；不能填 wechat、miniprogram 或根据手机系统填 ios/android。现有实现也发送 other。Admin 中它与其他 other 客户端合并，如后续需要独立小程序筛选，另行统一扩展后端、统计和客户端枚举。

app_version 由现有工具读取小程序版本信息，开发版拿不到版本时允许空字符串。occurred_at 使用带时区 ISO 8601，允许最近10分钟至未来5分钟。总请求不超过8 KiB，properties 不超过2 KiB，按UTF-8字节计算，不能仅按JS字符串字符数估算。

认证使用本系统 Token：已登录时传 Authorization: Bearer，匿名不传。不得上传 user_id、openid、unionid、session_key、wx.login code、IP、source、密码、手机号、联系方式或业务自由文本。login_success、publish_success、logOff、click_video_ad、video_ad_success 必须有有效 Token。

## 3. 当前页面映射

| 实际文件（相对 miniproduct-1） | page / properties | 当前观察 |
| --- | --- | --- |
| app.js / utils/analytics.js | app_open、app_quit | 已有前后台接入 |
| pages/homeinfo/homepage/homepage.js | home | 已有 pageView |
| pages/login/login.js、pages/phonelogin/phonelogin.js | login | 已有 pageView 和登录结果采集 |
| pages/homeinfo/topicdetail/topicdetail.js | topic_detail；object_id 为帖子ID | 已有 pageView |
| pages/messageinfo/message/message.js | messages | 消息首页，不能填 message_list |
| pages/messageinfo/messageinfo/messageinfo.js | message_list；message_list_type=like/collect/comment | 已有原1/2/3类型映射 |
| pages/messageinfo/system/systemmsg.js | message_list；message_list_type=system | 已有 pageView |
| pages/adoption/profile/profile.js | adoption_profile | 已有 pageView |
| pages/adoption/myapplications/myapplications.js | message_list；message_list_type=my_applications | 已有 pageView |
| pages/adoption/receivedapplications/receivedapplications.js | message_list；message_list_type=received_applications | 已有 pageView |
| pages/myinfo/userinfo/userinfo.js | profile | 当前 app.json 的“我的”Tab 指向该页 |

页面实际可见时采集，不在网络加载、setData、列表重绘、分页或已读更新时重复采集。列表类型切换要计入去重键。message_list_type 还支持 find_pet（我的找宠推荐列表），仅在对应页面真实存在并接入时发送。

后端允许的页面还包括 publish_selector、publish_adoption、publish_find_pet、publish_show_pet；不能将任意实际路由、中文标题或尚未支持的页面编码发给后端。properties.referrer_page 使用同一页面白名单，消息列表类型描述当前页面而非来源。

## 4. 事件规则

沿用后端15个事件及属性白名单，不在小程序自行起别名：

| 事件 | 触发规则 |
| --- | --- |
| app_open / app_quit | 小程序冷启动或符合会话规则的前台进入 / 退出前台 |
| page_view | 实际进入白名单页面；message_list 时 message_list_type 必填 |
| login_click | 用户点击登录入口；当前只发现工具方法，后续核对各入口是否实际调用 |
| login_success | 本系统业务登录成功并保存新 Token 后；微信方式 login_method=wechat，密码方式为 password |
| login_failed | 本次登录明确失败；reason_code 按协议枚举，不携带原始错误或微信回调全文 |
| publish_click / publish_page_view | 点击发布入口 / 发布表单实际可见；只针对真实存在的发布能力 |
| publish_success | 新建成功且取得可靠 object_id；编辑不是新发布，不使用草稿/用户ID或0代替 |
| logout / logOff | 用户确认主动退出 / 确认发起注销，在凭证清除前尽力发送 |
| export_image / export_video | 用户点击详情分享图/视频生成操作；类型与对象ID必填，不把生成或保存回调重复计点击 |
| click_video_ad | 用户点击观看推广激励视频按钮，ad_placement、object_id 必填 |
| video_ad_success | 原观看请求的推广接口确认成功后，ad_placement、object_id、reward_attempt_id 必填 |

广告来源仅支持 my_posts / publish_success。视频播放结束、关闭或 SDK 奖励回调不能直接代表推广权益已取得。成功事件同一 reward_attempt_id 只记一次，建议成功 event_id 沿用原 attempt UUID，点击使用另一随机 UUID。不得为了接入埋点新增尚不存在的广告、发布或导出功能。

目前 `pages/homeinfo/createtopic/createtopic.js` 的埋点调用及工具里的发布事件已注释，页面也不在当前 app.json 注册清单中；现状应记录为未启用，不要批量取消注释并声称已完成。找宠/秀宠、注销、导出、推广等都需按真实功能逐项核对，不因存在通用 track 方法就视为全部覆盖。

## 5. 上报示例

以下为完整消息列表曝光请求示例，时间仅为格式示意；实际换成事件发生时间和本次标识：

```json
{
  "event_id": "14b921cb-458b-457e-a655-04aec062d8f0",
  "event_name": "page_view",
  "anonymous_id": "21a2cfc1-0304-4ecb-a52c-67b471095d9e",
  "session_id": "75477b3d-4fa8-43bc-8094-a86cba8a6f6d",
  "sequence": 4,
  "occurred_at": "2026-11-27T10:00:00+08:00",
  "platform": "other",
  "app_version": "1.0.0",
  "page": "message_list",
  "properties": {"message_list_type": "like", "referrer_page": "messages"}
}
```

HTTP200 且 status 为 accepted / duplicate 均结束发送。400、401、403、413、415、429、503及网络错误均静默结束，不重试、不弹窗、不改变登录态。原业务请求仍按原协议处理，不把埋点的错误策略套到业务接口。

## 6. 待联调验收

1. 首次未登录启动即有一次 app_open；短暂切换微信前后台不重复计打开，后台30分钟后换会话，前台持续交互不定时硬切会话。
2. 同一使用过程 anonymous_id/session_id 一致，sequence 递增；本系统登录成功带新 Token，wx.login 或缓存恢复不虚报成功，退出/切号后新会话不混入旧账号。
3. 各消息列表分类、领养资料、首页、帖子详情、个人中心的 page/属性合法；刷新、分页、setData、权限弹层返回不重复计同一次曝光，真实返回页面按规则采集。
4. 验证实际 wx.request JSON、UTF-8大小、发生时间、合法域名、5秒超时及各失败路径；不触发 network.js 的登录清理。
5. 核对未启用功能清单及全部入口覆盖，使用开发者工具和真机检查；在 Admin 按 other 和版本查询并对照事件序列，不能声称已经能单独筛选小程序。

本轮交付规则复制与现状说明，未执行代码修改、发布上传、真机或线上联调。
